'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {EventEmitter,once}=require('node:events');
const {serve}=require('../src/live/worker.cjs');
const {start}=require('../src/live/controller.cjs');
const {localNeighbors,query}=require('../src/live/neighbors.cjs');
const {matchAddress}=require('../src/live/video.cjs');
const mac='00:01:02:03:04:05';
test('Live controller rejects credentials in URLs, public IPs and unsafe identities before launch',async()=>{
  const args={signal:AbortSignal.abort(),base:'http://c64-test',deviceId:'unit-64'};
  for(const change of [{base:'http://x@y'},{base:'http://8.8.8.8'},{base:'https://test'},{base:'http://127.0.0.1'},
    {base:'http://test/v1'},{deviceId:'x/y'},{password:'abc\r\n'}])assert.throws(()=>start({...args,...change}),/VIC_DEVICE/);
  assert.deepEqual(await start(args),{cancelled:true});
});
test('Live worker does not drop its recovery when the desktop goes away',async()=>{
  const channel=new EventEmitter();
  channel.connected=true;
  const results=[];
  channel.send=(m,cb)=>{results.push(m);cb();};
  let recovered;
  const finished=new Promise(resolve=>{recovered=resolve;});
  await serve(channel,async({signal,preferLan,emit})=>{
    assert.equal(preferLan,false);
    emit({state:'paused'});
    await once(signal,'abort');
    emit({state:'restoring'});
    recovered(true);
    return {restored:true};
  });
  channel.emit('message',{type:'begin',pauseWifi:true,deviceId:'unit-64',journalDir:require('node:os').tmpdir()});
  channel.connected=false;
  channel.emit('disconnect');
  assert.equal(await finished,true);
  assert.deepEqual(results,[{state:'paused'}]);
});
const line='? (192.168.9.4) at 0:1:2:3:4:5 on en0\n';
test('Live LAN only returns paired adapters and never picks between duplicate routes',async()=>{
  let t=line+'? (192.168.9.7) at aa:bb:cc:dd:ee:ff on en0\n? (192.168.9.8) at 0:1:2:3:4:6 on en0\n';
  const dev=localNeighbors({local:async()=>t});
  const data={ethernet_mac:mac,wifi_mac:'00-01-02-03-04-06'};
  const reply=await dev.read({info:data});
  assert.equal(matchAddress(mac,reply),'192.168.9.4');
  assert.equal(matchAddress(data.wifi_mac,reply),'192.168.9.8');
  assert.doesNotMatch(reply,/\.9\.7|aa:bb/);
  t+=line.replace('9.4','9.5');
  assert.equal(matchAddress(mac,await dev.read(data)),null);
  t=line.replace('9.4','9.6');
  assert.equal(matchAddress(mac,await dev.read(data)),'192.168.9.6');
  assert.equal(matchAddress(data.wifi_mac,await dev.read(data)),null);
  await assert.rejects(dev.read({...data,ethernet_mac:'10:11:12:13:14:15'}),/VIC_WIRE/);
  dev.close();
  await assert.rejects(dev.read(data),/VIC_WIRE/);
});
test('Live LAN rejects invalid hardware addresses before invoking the service',async()=>{
  let calls=0;
  const dev=localNeighbors({local:()=>{calls++;return '';}});
  for(const ethernet_mac of [null,'','bad',mac+'\n','0:0:0:0:0:0','ff:ff:ff:ff:ff:ff']){
    await assert.rejects(dev.read({ethernet_mac}),/VIC_WIRE/);
  }
  await assert.rejects(dev.read({ethernet_mac:mac,wifi_mac:mac}),/VIC_WIRE/);
  assert.equal(calls,0);
});
test('Live LAN has no shell or terminal launch route',()=>{
  const base=path.resolve(__dirname,'../src/live');
  assert.equal(fs.existsSync(path.join(base,'LAN.command')),false);
  for(const name of fs.readdirSync(base).filter(f=>f.endsWith('.cjs'))){
    assert.doesNotMatch(fs.readFileSync(path.join(base,name),'utf8'),/Terminal\.app|com\.apple\.Terminal|\/bin\/zsh|\/bin\/sh|osascript|\/usr\/bin\/open|LAN\.command/);
  }
});
test('Live LAN removes its one-shot launchd job and private FIFO on success, failed start, partial read and timeout',
 {skip:process.platform!=='darwin'},async()=>{
  const exec=require('node:util').promisify(require('node:child_process').execFile);
  const seen=new Set();
  for(const mode of ['ok','fail','partial','timeout','delayed']){
    let pipe,label,removed=false,checked=false,pending;
    const run=async(cmd,args,opts)=>{
      if(cmd==='/usr/bin/mkfifo')return exec(cmd,args,opts);
      assert.equal(cmd,'/bin/launchctl');
      if(args[0]==='remove'){
        assert.equal(args[1],label);removed=true;
        return;
      }
      label=args[2];pipe=args[4];
      assert.deepEqual(args,['submit','-l',label,'-o',pipe,'--','/usr/sbin/arp','-an']);
      assert.match(label,/^local\.c64\.command\.lan\.[0-9a-f-]+$/);
      assert(!seen.has(label));seen.add(label);
      assert(fs.statSync(pipe).isFIFO());
      assert.equal(fs.statSync(pipe).mode&0o077,0);
      assert.equal(fs.statSync(path.dirname(pipe)).mode&0o077,0);
      checked=true;
      if(mode==='fail')throw Error('launch refused');
      if(mode==='timeout')return;
      if(mode==='delayed'){
        const fd=fs.openSync(pipe,'w');
        fs.writeSync(fd,line);
        pending=setTimeout(()=>{fs.writeSync(fd,line.replace('9.4','9.5'));fs.closeSync(fd);},40);
      }else fs.writeFileSync(pipe,mode==='partial'?line.trimEnd():line);
    };
    const dev=localNeighbors({local:()=>query({run,timeout:mode==='timeout'?60:1000})});
    try{
      const answer=dev.read({ethernet_mac:mac});
      if(mode==='ok')assert.equal(matchAddress(mac,await answer),'192.168.9.4');
      else if(mode==='delayed')assert.equal(matchAddress(mac,await answer),null);
      else await assert.rejects(answer,/VIC_WIRE/);
      assert(checked&&removed&&!fs.existsSync(path.dirname(pipe)));
    }finally{clearTimeout(pending);dev.close();}
  }
});

test('DHCP renewal checks the fresh Wi-Fi reply while keeping Ethernet and conflicting rows strict',async()=>{
  const {matchesWifiReply}=require('../src/live/video.cjs');
  const {verifyRestore}=require('../src/live/direct.cjs');
  const info={unique_id:'unit-64',firmware_version:'1.2.1',ethernet_mac:'02:10:20:30:40:50',wifi_mac:'02:10:20:30:40:51'};
  const wire='192.168.9.4',old='192.168.9.8',ip='192.168.9.9';
  const arp=(addr,mac)=>'('+addr+') at '+mac+' on LAN\n';
  const first=arp(wire,info.ethernet_mac),second=arp(old,info.wifi_mac),fresh=arp(ip,info.wifi_mac);
  const table=first+second+fresh;
  assert.equal(matchAddress(info.wifi_mac,table),null);
  assert.equal(matchesWifiReply(info,ip,table),true);
  assert.equal(matchesWifiReply(info,ip,fresh+first+second),true);
  for(const rows of [first+second,table+fresh,table+first,table+arp(ip,info.ethernet_mac),second+fresh])
    assert.equal(matchesWifiReply(info,ip,rows),false);
  assert.equal(matchesWifiReply(info,wire,table),false);
  assert.equal(matchesWifiReply(info,'192.168.9.25',table),false);
  const confirm=(out,reply,rows=table)=>verifyRestore(out,old,async options=>{
    assert.equal(options.preferWifi,true);
    return {target:{ip,deviceId:info.unique_id},read:async route=>{
      assert.equal(route,'info');return {status:200,body:Buffer.from(JSON.stringify(reply))};
    }};
  },{read:async()=>rows});
  const out={};
  assert.equal(await confirm(out,info),ip);assert.ok(out.newDhcpAddress&&out.wifiResponds);
  await assert.rejects(confirm({},{...info,unique_id:'another'}),/VIC_DEVICE/);
  assert.equal(await confirm({},{...info,firmware_version:'1.2.2'}),undefined);
  assert.equal(await confirm({},info,table+fresh),undefined);
});
