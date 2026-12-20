'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {monitor}=require('../src/live/wifi-session.cjs');
const {fixture,ip,renewed}=require('./live/wifi-fixture.cjs');
const {setTimeout:pause}=require('node:timers/promises');
const vic=require('../src/live/vic-session.cjs');

async function trial(dev,changes={}){
  const states=[];
  const controller=new AbortController();
  const result=await monitor({host:dev.target.ip,deviceId:'test-64',signal:controller.signal,emit:m=>states.push(m.state),
    open:async()=>dev,restore:dev.restored,wait:async()=>{},preferLan:false,
    video:async(d,report)=>{assert.equal(dev.state().wifi,false);report.stopped=true;controller.abort();},
    ...changes});
  return {states,result};
}
for(const opened of [true,false])test('Auto Wi-Fi · already off on Ethernet, preserve menu and never re-enable '+opened,async()=>{
  const d=fixture({opened,page:'files',wifi:false});
  const before=d.state();
  const {states,result}=await trial(d,{restore:async()=>assert.fail('Unexpected Wi-Fi recovery')});
  assert.deepEqual(states,['off']);
  assert.deepEqual(d.state(),before);
  assert.equal(result.wifiBefore,false);
  assert.equal(result.wifiError,undefined);
  assert.ok(result.stopped&&result.menuRestored&&!result.restored);
  assert.equal(result.address,undefined);
  assert.ok(!d.events.includes('enable')&&!d.events.includes('disable'));
});
test('Auto Wi-Fi · a LAN-only video error leaves the radio off',async()=>{
  const d=fixture({opened:false,wifi:false});
  const {result}=await trial(d,{video:async()=>{throw Error('VIC_TIMEOUT');}});
  assert.equal(result.wifiError,'VIC_TIMEOUT');
  assert.equal(result.wifiBefore,false);
  assert.equal(d.state().wifi,false);
  assert.deepEqual(d.events,['open','close']);
});
test('Auto Wi-Fi · discovery on Ethernet first still pauses active Wi-Fi and preserves the LAN target',async()=>{
  const d=fixture({lanFirst:true});
  const {states,result}=await trial(d);
  assert.equal(result.address,undefined);
  assert.deepEqual(states,['paused','restoring']);
  assert.ok(result.wifiBefore&&result.restored);
  assert.deepEqual(d.events,['disable','close','open','enable']);
});
test('Auto Wi-Fi · only the verified Ethernet target is passed to the live controls',async()=>{
  const d=fixture({opened:false});
  const wireless=d.target.ip,updates=[];
  await trial(d,{emit:event=>updates.push(event)});
  assert.notEqual(d.target.ip,wireless);
  assert.deepEqual(updates,[{state:'paused',wireAddress:d.target.ip},{state:'restoring'}]);
});
test('Auto Wi-Fi · ambiguous state or unverified interface never sends an action',async()=>{
  for(const status of ['Status Connecting','Status Not Disabled','Status No Link Up','Status Disconnected','']){
    const d=fixture({status});
    const {result,states}=await trial(d);
    assert.equal(result.wifiError,'VIC_STATUS');
    assert.deepEqual(states,[]);assert.deepEqual(d.events,[]);assert.deepEqual(d.keys,[]);
  }
  const d=fixture({wifi:false});
  d.useVerifiedWire=async()=>d.target;
  assert.ok((await trial(d)).result.wifiError);
  assert.deepEqual(d.events,[]);assert.deepEqual(d.keys,[]);
});
test('Live Wi-Fi · no other device, changed firmware, incorrect menu, missing LAN or credentials',async()=>{
  for(const key of ['device','host','firmware','menu','wire','login']){
    const dev=fixture({wrong:key==='menu',wire:key!=='wire'});
    if(key==='firmware')dev.target.firmware='0';
    const {result}=await trial(dev,{...(key==='device'?{deviceId:'other'}:{}),
      ...(key==='host'?{host:'192.168.44.7'}:{}),...(key==='login'?{open:async()=>{throw Error('No key');}}:{})});
    assert.ok(result.wifiError,key);assert.deepEqual(dev.events,[],key);
  }
});
for(const opened of [true,false])test('Live Wi-Fi · return to previous menu '+opened+' on cancellation',async()=>{
  const dev=fixture({opened});
  const {states,result}=await trial(dev);
  assert.deepEqual(states,['paused','restoring']);
  assert.ok(result.restored&&result.cancelled&&result.stopped);
  assert.equal(result.address,renewed);assert.equal(result.wifiError,undefined);
  assert.deepEqual(dev.state(),{opened,row:3,wifi:true,page:'wifi'});
});
test('Live Wi-Fi · cancelled during setup, before disabling',async()=>{
  const d=fixture(),ctrl=new AbortController(),key=d.key;
  d.key=async k=>{await key(k);if(k==='down')ctrl.abort();};
  const {result}=await trial(d,{signal:ctrl.signal});
  assert.equal(result.cancelled,true);assert.deepEqual(d.events,[]);assert.equal(d.state().row,3);
});
test('Live Wi-Fi · ambiguous disable still restores after a read failure',async()=>{
  const d=fixture(),read=d.read;
  let once=true;
  d.read=async route=>{if(!d.state().wifi&&once){once=false;throw Error('link down');}return read(route);};
  const {result}=await trial(d);
  assert.ok(result.wifiError&&result.restored);assert.equal(d.state().wifi,true);
});
test('Live Wi-Fi · stream start error restores Wi-Fi and preserves device hostname',async()=>{
  const {result}=await trial(fixture(),{host:'c64-test.local',video:async()=>{throw Error('no packets');}});
  assert.equal(result.wifiError,'VIC_LAN');assert.equal(result.address,undefined);assert.ok(result.restored);
});
test('Live Wi-Fi · stays active until stopped, verifies renewed DHCP after a retry',async()=>{
  const d=fixture();let calls=0;
  const ctrl=new AbortController();
  const {result}=await trial(d,{signal:ctrl.signal,video:async(d,s,consume,signal)=>{
    assert.equal(signal,ctrl.signal);assert.equal(signal.aborted,false);
    ctrl.abort();s.stopped=true;
  },restore:async out=>{if(++calls===1)throw Error('DHCP pending');return d.restored(out);}});
  assert.ok(result.restored&&result.stopped);assert.equal(calls,2);assert.equal(result.address,renewed);
});
for(const [page,cursor,opened] of [['files',3,false],['home',16,true],['wifi',8,true],['wifi',14,false]]){
 test('Live Wi-Fi · auto navigation and cursor restoration '+page+' '+cursor,async()=>{
  const d=fixture({page,cursor,opened});
  const {result}=await trial(d);
  assert.ok(result.restored&&result.menuRestored&&!result.wifiError);
  assert.deepEqual(d.state(),{opened,row:cursor,wifi:true,page});
  assert.deepEqual(d.keys.filter(k=>k[2]==='ok'&&k[0]==='wifi').map(k=>k[1]),[4,3]);
  assert.ok(d.keys.every(k=>k[0]!=='files'||k[2]==='back'));
 });
}
test('Live Wi-Fi · no input through overlay, ambiguous cursor or stalled navigation',async()=>{
  for(const options of [{page:'files',dialog:true},{page:'home',dialog:true},{cursor:0},{page:'wifi',dialog:true}]){
    const d=fixture(options),{result}=await trial(d);
    assert.ok(result.wifiError);assert.deepEqual(d.keys,[]);
  }
  const d=fixture({page:'home',cursor:10});
  const key=d.key;d.key=async k=>{if(k!=='down')await key(k);};
  assert.ok((await trial(d)).result.wifiError);assert.equal(d.keys.length,0);
});
test('Live Wi-Fi · no Return after cancelling while navigating the main menu',async()=>{
  const d=fixture({page:'home',cursor:8}),ctrl=new AbortController(),key=d.key;
  d.key=async k=>{await key(k);ctrl.abort();};
  await trial(d,{signal:ctrl.signal});
  assert.deepEqual(d.keys.map(k=>k[2]),['down','up']);assert.equal(d.state().row,8);
});
test('Leaving Wi-Fi setup declines only a stable flash prompt after Back',async()=>{
  const {restorePage,snapshot}=require('../src/live/wifi-navigation.cjs');
  for(const scenario of ['flash','other','changed']){
    const d=fixture({page:'wifi',cursor:3});
    const read=d.read,key=d.key,inputs=[];
    let prompt=false,observations=0;
    d.key=async name=>{
      inputs.push(name);
      if(name==='back')prompt=true;
      else if(name==='declineFlash'&&prompt){prompt=false;await key('back');}
      else throw Error('Unexpected input');
    };
    d.read=async route=>{
      const r=await read(route);
      if(prompt){
        observations++;
        const flash=scenario==='flash'||(scenario==='changed'&&observations===1);
        r.body[10*40+8]=7;
        r.body.write(flash?'Save changes to Flash?':'Forget all networks?',11*40+10);
        r.body.write('Yes  No',13*40+17);
      }
      return r;
    };
    const original={kind:'home',current:13,path:''};
    if(scenario==='flash'){
      await restorePage(d,original);
      assert.deepEqual(inputs,['back','declineFlash']);
      assert.equal((await snapshot(d)).kind,'home');
    }else{
      await assert.rejects(restorePage(d,original));
      assert.deepEqual(inputs,['back']);
    }
  }
});
test('Live Wi-Fi · never report success without Wi-Fi confirmation, even on cancel',async()=>{
  const {result}=await trial(fixture(),{restore:async out=>{out.wifiResponds=false;}});
  assert.equal(result.wifiError,'VIC_RESTORE');assert.equal(result.restored,false);assert.equal(result.address,undefined);
});
test('Live Wi-Fi · stop failure remains visible after recovery',async()=>{
  const {result}=await trial(fixture(),{video:async(d,s)=>{s.stopped=false;throw Error('No stop reply');}});
  assert.equal(result.wifiError,'VIC_STOP');assert.equal(result.restored,true);
});
test('Live Wi-Fi · IPC feature gate, session ownership and shutdown',async()=>{
  const ctrl=new AbortController(),owner={pending:new Map([['one',ctrl]])};
  const args=[owner,ctrl.signal,'one','http://c64-test','',{pause:true,deviceId:'test-64'}];
  await assert.rejects(vic.run(...args),/VIC_DEVICE/);
  owner.vicWifi=async ({signal,update})=>{
    update({state:'paused'});update({frame:{count:1}});
    while(!signal.aborted)await pause(5);
    return {restored:true};
  };
  const running=vic.run(...args);
  assert.equal(vic.next({},'one',0),null);
  assert.equal(vic.next(owner,'one',0).wifi,'paused');
  assert.equal(vic.next(owner,'one',0).count,1);
  await assert.rejects(vic.run(...args),/VIC_BUSY/);
  await vic.shutdown();
  assert.ok((await running).restored);
});
test('Live disk and keyboard requests use only the verified LAN and owning window',async()=>{
  const origin='http://c64-test.local',wireAddress='192.168.44.40';
  const mount={url:origin+'/v1/drives/a:mount?type=d64&mode=readonly&image=%2FSD%2Fdisk%202.d64',method:'PUT'};
  const owner={vicWifi:async({update})=>{
    for(const state of ['direct','off','paused']){
      update({state,wireAddress:'8.8.8.8'});
      assert.equal(vic.liveRequest(owner,mount),mount);
      update({state,wireAddress});
      for(const req of [mount,{url:origin+'/v1/drives'}, {url:origin+'/v1/machine:input',method:'GET'},
        {url:origin+'/v1/machine:input',method:'POST',body:Buffer.from('data')},
        {url:origin+'/v1/drives/b:mount?mode=readonly&type=d64',method:'POST'}]){
        assert.deepEqual(vic.liveRequest(owner,req),{...req,url:req.url.replace(origin,'http://'+wireAddress)});
        assert.equal(vic.liveRequest({},req),req);
      }
      for(const url of [origin+'/v1/machine:reset',mount.url.replace('c64-test','another'),
        mount.url.replace('readonly','readwrite'),mount.url+'&mode=readwrite',mount.url.replace('http:','https:')]){
        const req={...mount,url};
        assert.equal(vic.liveRequest(owner,req),req);
      }
    }
    update({state:'restoring'});
    assert.equal(vic.liveRequest(owner,mount),mount);
    return {restored:true};
  }};
  await vic.run(owner,new AbortController().signal,'one',origin,'',{pause:true,deviceId:'test-64'});
  assert.equal(vic.liveRequest(owner,mount),mount);
});

test('Command OS and studio traffic follows the paired LAN only during the owning live session',async()=>{
  const origin='http://192.168.10.11',wireAddress='192.168.10.12',wired='http://'+wireAddress;
  const poll={url:origin+'/v1/machine:readmem?address=c000&length=14',method:'GET'};
  const writes=[['c007',1],['c009',2],['c00c',1],['c00d',1],['c020',16],['c040',94],['c09e',1],
    ['c0a0',80],['c19c',4],['8400',15168],['c200',1056]].map(([address,n])=>({
      url:origin+'/v1/machine:writemem?address='+address,method:'POST',body:Buffer.alloc(n)}));
  const owner={vicWifi:async({update})=>{
    for(const state of ['direct','off','paused']){
      update({state,wireAddress});
      for(const req of [poll,...writes,{url:origin+'/v1/configs'},{url:origin+'/v1/configs/Audio%20Mixer'}]){
        assert.deepEqual(vic.liveRequest(owner,req),{...req,url:req.url.replace(origin,wired)});
        assert.equal(vic.liveRequest({},req),req);
      }
      for(const req of [{...poll,url:poll.url+'&length=33'}, {...poll,url:poll.url.replace('c000','0400')},
        {...writes[0],body:Buffer.alloc(64)}, {...writes[0],url:writes[0].url.replace('c007','0200')},
        {...writes[0],url:writes[0].url+'&address=1234'}, {url:origin+'/v1/configs',method:'POST'},
        {url:origin+'/v1/runners:run_prg',method:'POST'}, {url:origin+'/v1/configs/Unrelated'}]){
        assert.equal(vic.liveRequest(owner,req),req);
      }
      assert.equal(vic.liveHost(owner,origin),wired);
      assert.equal(vic.liveHost({},origin),origin);
      assert.equal(vic.liveHost(owner,origin+'/other'),origin+'/other');
      assert.equal(vic.liveHost(owner,'http://other.local'),'http://other.local');
    }
    update({state:'restoring'});
    assert.equal(vic.liveHost(owner,origin),origin);
    assert.equal(vic.liveRequest(owner,poll),poll);
    return {restored:true};
  }};
  await vic.run(owner,new AbortController().signal,'studio',origin,'',{pause:true,deviceId:'test-64'});
  assert.equal(vic.liveRequest(owner,poll),poll);
});

const {matchesStreamReply,parse}=require('../src/live/device.cjs');
test('Live LAN · accept only the wired reply or the same authenticated machine’s Wi-Fi reply',()=>{
  const target={ip:'192.168.44.66',product:'C64 Ultimate',firmware:'1.2.1',hostname:'c64-test',deviceId:'test-64'};
  const info={unique_id:'TEST-64',ethernet_mac:'eth',wifi_mac:'wifi'};
  const valid=(replies,detail=info)=>matchesStreamReply(target,detail,replies,(mac,addr)=>
    (mac==='eth'&&addr===target.ip)||(mac==='wifi'&&addr===ip));
  const wireless={...target,ip};
  assert.ok(valid([target])&&valid([wireless]));
  for(const list of [[],[target,wireless],[{...wireless,ip:renewed}],[{...target,deviceId:'other'}],
    [{...wireless,firmware:'0'}],[{...wireless,product:'other'}],[{...wireless,hostname:'other'}]])
    assert.equal(valid(list),false);
  for(const bad of [{unique_id:null},{unique_id:'other'},{wifi_mac:'other'},{ethernet_mac:'other'}])
    assert.equal(valid([wireless],{...info,...bad}),false);
});

async function lan(d,video,ctrl=new AbortController()){
  const states=[],before=d.state();
  const result=await monitor({deviceId:'test-64',host:'c64-test',signal:ctrl.signal,
    emit:m=>states.push(m.state),open:async()=>d,wait:async()=>{},video:async(wire,stats)=>{
      await wire.verify();
      await video(wire,stats);
      stats.stopped=true;ctrl.abort();
    }});
  assert.deepEqual(d.keys,[]);assert.deepEqual(d.events,[]);assert.deepEqual(d.state(),before);
  assert.equal(result.restored,false);
  assert.equal(result.wifiBefore,undefined);
  assert.equal(result.address,undefined);
  return {states,result};
}
for(const wifi of [true,false])test('Live LAN · default start, stop and reopen without a menu, Wi-Fi '+wifi,async()=>{
  const d=fixture({opened:false,page:'files',wifi});
  let checks=0;
  d.verifyStream=async()=>{checks++;};
  for(let n=0;n<2;n++){
    const {states,result}=await lan(d,async wire=>{assert.equal(wire.target.ip,'192.168.44.66');});
    assert.deepEqual(states,['direct']);assert.ok(result.untouched&&result.stopped);
    assert.equal(result.wifiError,undefined);
  }
  assert.equal(checks,2);
});
test('Live LAN · connection, verification or video loss never falls back to Freeze',async()=>{
  for(const error of ['VIC_TIMEOUT','VIC_LAN','VIC_WIRE']){
    const d=fixture({opened:false});
    if(error==='VIC_WIRE')d.verifyStream=async()=>{throw Error(error);};
    const {result}=await lan(d,async()=>{throw Error(error==='VIC_WIRE'?'unexpected':error);});
    assert.equal(result.wifiError,error);assert.ok(result.untouched);
  }
  const d=fixture({opened:false,wire:false});
  assert.equal((await lan(d,async()=>{})).result.wifiError,'VIC_WIRE');
});
test('Live LAN · retry one explicit host resolution refusal after rechecking the device',async()=>{
  assert.throws(()=>parse({status:404,body:'Network Host Resolve Error'}),{code:'VIC_RESOLVE'});
  for(const mode of ['success','cancel','twice','auth','unknown','changed','stop']){
    const d=fixture({opened:false});
    const ctrl=new AbortController();
    let attempts=0,checks=0;
    d.verifyStream=async()=>{if(++checks===2&&mode==='changed')throw Error('VIC_WIRE');};
    d.stream=async()=>{
      if(++attempts>1&&mode==='success')return;
      if(mode==='cancel')ctrl.abort();
      throw Object.assign(Error('no stream'),{refused:mode!=='unknown',code:mode==='auth'?'VIC_AUTH':'VIC_RESOLVE'});
    };
    const {result}=await lan(d,async wire=>wire.stream(mode==='stop'?null:{port:11000}),ctrl);
    assert.equal(attempts,['success','twice'].includes(mode)?2:1,mode);
    assert.equal(checks,['success','twice','changed'].includes(mode)?2:1,mode);
    assert.equal(result.wifiError,mode==='changed'?'VIC_WIRE':['success','cancel'].includes(mode)?undefined:'VIC_LAN',mode);
  }
});
test('Live LAN · the renderer must request an explicit boolean Wi-Fi mode',async()=>{
  const ctrl=new AbortController(),owner={vicWifi:async options=>({pause:options.pauseWifi})};
  const run=pause=>vic.run(owner,ctrl.signal,'lan','http://c64-test','',{pause,deviceId:'test-64'});
  for(const pause of [true,false])assert.equal((await run(pause)).pause,pause);
  for(const bad of ['false',1,null,undefined])await assert.rejects(run(bad),/VIC_DEVICE/);
});
