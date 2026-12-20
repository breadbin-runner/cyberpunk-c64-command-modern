'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {refresh}=require('../src/live/windows-lan.cjs');
const target={hostname:'C64-Test',ip:'192.168.1.30'};
async function run(addresses){
  const seen=[];
  await refresh(target,{
    lookup:async name=>{assert.equal(name,'c64-test');return addresses.map(address=>({address}));},
    interfaces:()=>({lan:[{address:'192.168.1.12',netmask:'255.255.255.0'}]}),
    probe:ip=>seen.push(ip)
  });
  return seen;
}
test('Windows refreshes only the second local adapter of the discovered host',async()=>{
  assert.deepEqual(await run(['192.168.1.50',target.ip]),['192.168.1.50']);
  for(const ip of ['192.168.1.12','192.168.1.255','192.168.1.0','192.168.2.50','127.0.0.1','8.8.8.8',target.ip])
    assert.deepEqual(await run([target.ip,ip]),[]);
  assert.deepEqual(await run(['192.168.1.42','192.168.1.50']),[]);
  assert.deepEqual(await run([target.ip,'192.168.1.42','192.168.1.50']),[]);
});

const os=require('node:os');
const {EventEmitter}=require('node:events');
const {resolveWire,startRefresh,onLink,helperPath}=require('../src/live/windows-lan.cjs');
const {wiredPeer}=require('../src/live/video.cjs');
const {receive,decoder}=require('../src/live/vic-stream.cjs');
const lan='192.168.1.50',src='192.168.1.12',mac='02:11:12:13:14:15';
const interfaces=()=>({vpn:[{address:'10.0.0.1',netmask:'255.0.0.0'}],
  wifi:[{family:'IPv4',address:src,netmask:'255.255.255.0'}]});
const info={ethernet_mac:mac,wifi_mac:'02:21:22:23:24:25',unique_id:'fixture'};
const row=ip=>'('+ip+') at '+mac+' on LAN\n';
test('Cache is rechecked on Windows, including renewed DHCP addresses. Conflicts fail closed',async()=>{
  for(const [initial,after,want] of [['',row(lan),lan],[row(lan),'',lan],['',row('192.168.1.99'),'192.168.1.99'],
    ['','',null],['',row(lan)+row('192.168.1.99'),null],[row(lan)+row(lan),'',null],
    [row('127.0.0.1'),'',null],[row('192.168.1.255'),'',null],['',row(lan).replace(mac,info.wifi_mac),null]]){
    let table=initial,calls=0;
    const dev={target:{...target,deviceId:'fixture'},read:async()=>({status:200,body:JSON.stringify(info)})};
    const result=wiredPeer(dev,{read:async()=>table},{windows:true,interfaces,refresh:async()=>{calls++;table=after;}});
    if(want)assert.equal(await result,want);
    else await assert.rejects(result,/VIC_WIRE/);
    assert.equal(calls,initial?0:1);
  }
});
test('Only the selected local adapter can resolve the paired MAC, no credentials or shell',async()=>{
  const ran=[];
  const run=async(file,args,opts)=>{
    ran.push({file,args,opts});
    return {stdout:'02-11-12-13-14-15\r\n'};
  };
  const signal=new AbortController().signal;
  assert.equal(onLink(interfaces,[lan],src),true);
  assert.equal(onLink(interfaces,[lan],'10.0.0.1'),false);
  assert.equal(onLink(interfaces,[src],src),false);
  await assert.rejects(resolveWire(lan,mac,'10.0.0.1',signal,{run,interfaces}),/VIC_WIRE/);
  assert.equal(ran.length,0);
  await resolveWire(lan,mac,src,signal,{run,interfaces});
  assert.equal(ran[0].file,helperPath());
  assert.equal(helperPath(require('node:path').resolve('app.asar')),require('node:path').resolve('c64-windows-lan.exe'));
  assert.deepEqual(ran[0].args,[src,lan]);
  assert.ok(ran[0].opts.windowsHide&&!ran[0].opts.shell&&ran[0].opts.signal===signal);
  await assert.rejects(resolveWire(lan,info.wifi_mac,src,signal,{run,interfaces}),/VIC_WIRE/);
});
test('Cancelling during DNS stops the candidate contact',async()=>{
  const task=new AbortController();
  const result=refresh(target,{signal:task.signal,interfaces,lookup:()=>new Promise(()=>{}),probe:assert.fail});
  task.abort();
  await assert.rejects(result,{name:'AbortError'});
});
test('Active lookup never overlaps, aborts in-flight and ends on the deadline or wrong MAC',async t=>{
  t.mock.timers.enable({apis:['setInterval','setTimeout']});
  for(const mode of ['frame','cancel','deadline','error']){
    const task=new AbortController();
    let calls=0,fault,pending;
    const stop=await startRefresh(async(_,signal)=>{
      if(++calls===1)return;
      if(mode==='error')throw Error('wrong');
      pending=signal;
      await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
    },src,task.signal,e=>{fault=e;});
    t.mock.timers.tick(749);assert.equal(calls,1);
    t.mock.timers.tick(751);await Promise.resolve();
    assert.equal(calls,2);
    if(mode==='frame')stop();
    if(mode==='cancel')task.abort();
    t.mock.timers.tick(6000);await Promise.resolve();
    if(mode==='error')assert.equal(fault.message,'VIC_WIRE');
    else{assert.ok(pending.aborted);assert.equal(fault,undefined);}
    assert.equal(calls,2);
    stop();
  }
});
function pal(n,accept,omit=-1){
  const packet=Buffer.alloc(780);
  packet.writeUInt16LE(n&65535,2);packet.writeUInt16LE(384,6);
  packet[8]=packet[9]=4;
  for(let y=0;y<272;y+=4){
    if(y===omit)continue;
    packet.writeUInt16LE(y===268?y|32768:y,4);
    accept(packet);
  }
}
test('Two guarded starts, fully decoded PAL only, no audio, shutdown and restart',async t=>{
  const dgram=require('node:dgram');
  let udp;
  t.mock.method(dgram,'createSocket',()=>{
    const s=new EventEmitter();
    s.connect=()=>queueMicrotask(()=>s.emit('connect'));
    s.address=()=>({address:src,port:11000});
    s.close=()=>{s.closed=true;};
    s.bind=(port,ip)=>{udp=s;assert.equal(port,11000);assert.equal(ip,src);queueMicrotask(()=>s.emit('listening'));};
    return s;
  });
  const calls=[];
  let active;
  const dev={target:{ip:lan},verify:async()=>calls.push('verify'),
    resolveWire:async(address,signal)=>{assert.equal(address,src);active=signal;calls.push('resolve');},
    stream:async endpoint=>{
      if(!endpoint){calls.push('stop');return;}
      calls.push('start');assert.equal(endpoint.port,11000);
      const accept=packet=>udp.emit('message',packet,{address:lan});
      accept(Buffer.alloc(2));pal(0,accept,4);assert.ok(!active.aborted);
      pal(1,accept);assert.ok(active.aborted);
      pal(2,accept);pal(3,accept);
    }};
  for(let i=0;i<2;i++){
    const report={};
    await receive(dev,report,async latest=>assert.equal(latest().number,3),new AbortController().signal);
    assert.ok(udp.closed);assert.equal(report.format,'384 × 272');
    assert.equal(report.packets.complete,3);assert.equal(report.packets.probes,1);
  }
  assert.deepEqual(calls,['verify','resolve','start','stop','verify','resolve','start','stop']);
  dev.resolveWire=async()=>{throw Error('VIC_WIRE');};
  await assert.rejects(receive(dev,{},assert.fail,new AbortController().signal),/VIC_WIRE/);
  assert.ok(udp.closed);assert.equal(calls.length,9);
});
test('Five simulated PAL minutes including 62 s and 16-bit rollover with controlled loss',()=>{
  let frames=0;
  const {accept,stats}=decoder(()=>frames++);
  for(let i=0;i<15000;i++){
    pal(i+62500,accept);
    if([3000,3100,15000].includes(i+1)){
      assert.equal(frames,i+1);assert.equal(stats.incomplete,0);
    }
  }
  assert.equal(stats.packets,1020000);
  for(let i=15000;i<15010;i++)pal(i+62500,accept,i===15000?8:-1);
  assert.equal(stats.incomplete,1);assert.equal(frames,15009);
});
test('Before switching REST, require the same paired device, active Ethernet MAC and a fresh Ident',async t=>{
  const services=require('../src/services.cjs');
  const discovery=require('../src/device/ultimate-discovery.cjs');
  const api=require('../src/live/windows-lan.cjs');
  const previous=Object.getOwnPropertyDescriptor(process,'platform');
  const file=require.resolve('../src/live/device.cjs');
  const old=require.cache[file];
  t.after(()=>{Object.defineProperty(process,'platform',previous);if(old)require.cache[file]=old;else delete require.cache[file];});
  t.mock.method(os,'networkInterfaces',interfaces);
  const paired={...target,product:'C64 Ultimate',deviceId:'fixture',firmware:'1.2.1'};
  const data={...info,firmware_version:paired.firmware,hostname:paired.hostname,product:paired.product};
  const credentials=[];
  let mode;
  t.mock.method(services,'createServices',()=>({handleRequest:async({url,headers})=>{
    if(headers['x-password'])credentials.push(new URL(url).hostname);
    return {status:200,body:JSON.stringify(data)};
  }}));
  t.mock.method(discovery,'createDiscovery',options=>async()=>{
    if(!options.addresses)return [paired];
    assert.deepEqual(options.addresses(),[lan]);
    if(mode==='other')return [{...paired,deviceId:'other'}];
    if(mode==='ambiguous')return [paired,{...paired,ip:lan}];
    return [paired];
  });
  t.mock.method(api,'resolveWire',async()=>{if(mode==='wrong')throw Error('VIC_WIRE');});
  t.mock.method(require('../src/live/vic-stream.cjs'),'routeAddress',async()=>src);
  Object.defineProperty(process,'platform',{value:'win32'});
  delete require.cache[file];
  const {connect}=require(file);
  const neighbors={read:async()=>row(lan)+row(paired.ip).replace(mac,info.wifi_mac)};
  for(mode of ['wrong','other','ambiguous','wifi']){
    credentials.length=0;
    const dev=await connect({host:paired.hostname,deviceId:paired.deviceId,password:'fixture',neighbors});
    if(mode==='wifi'){
      assert.equal((await dev.useVerifiedWire()).ip,lan);
      assert.equal((await dev.verifyStream()).ip,lan);
      assert.equal(credentials.at(-1),lan);
    }else{
      await assert.rejects(dev.useVerifiedWire(),/VIC_WIRE/);
      assert.ok(credentials.every(ip=>ip===paired.ip));
    }
  }
});
