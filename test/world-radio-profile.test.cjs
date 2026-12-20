'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs/promises');
const {createRadioProfiles,profileDevice,radioProfileStorage}=require('../src/radio/world-radio-profile.cjs');
const machine='C64 and Cartridge Settings',network='Network Settings',mixer='Audio Mixer',sid='SID Addressing',led='LED Strip Settings';
function fixture(storage){
  const config={
    [machine]:{'RAM Expansion Unit':'Disabled','REU Size':'2 MB','Map Ultimate Audio $DF20-DFFF':'Enabled','Command Interface':'Enabled'},
    [network]:{'Ultimate DMA Service':'Enabled'},
    [mixer]:{'Vol Sampler L':'OFF','Vol Sampler R':' 0 dB','Vol Master':' 0 dB','Vol UltiSid 1':'-6 dB','Vol UltiSid 2':'-3 dB'},
    [sid]:{'UltiSID 1 Address':'$D400','UltiSID 2 Address':'$D420'},
    [led]:{'LedStrip Mode':'Fixed Color','LedStrip SID Select':'UltiSID1-A','LedStrip Auto SID Mode':'Enabled'}
  };
  const writes=[],device={origin:'http://studio.local',id:'U64ABC',async request(route,options={}){
    if(route==='info')return {product:'C64 Ultimate',unique_id:device.id};
    if(route==='configs'&&options.method==='POST'){
      assert.ok(await storage.read(),'The backup must exist before the first write');
      writes.push(JSON.parse(options.body));
      for(const [category,fields] of Object.entries(writes.at(-1))){
        Object.assign(config[category],fields);
        if(device.failWrites){throw Error('partial failure');}
      }
      return {};
    }
    if(route==='configs')return {categories:Object.keys(config)};
    const [,part,field]=route.split('/').map(decodeURIComponent);
    if(!field)return {[part]:{...config[part]}};
    return {[part]:{[field]:part===network?{current:config[network][field]}:{values:['UltiSID1-A','UltiSID2-A']}}};
  }};
  return {device,writes,config};
}
async function setup(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'c64-radio-profile-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const storage=radioProfileStorage(path.join(dir,'restore.json'));return {storage,profiles:createRadioProfiles(storage),...fixture(storage)};
}
test('preview alone never writes, and apply rechecks current values and explicit approval',async t=>{
 const {profiles,storage,config,device,writes}=await setup(t);
 const plan=await profiles.run('inspect',device,{light:false});
 assert.equal(writes.length,0);assert.equal(await storage.read(),null);assert.equal(plan.missing.length,0);
 assert(plan.changes.some(c=>c.key==='REU Size'&&c.before==='2 MB'&&c.after==='16 MB'));
 await assert.rejects(profiles.run('apply',device,{light:false,approval:'old'}),/erneut prüfen/);
 config[machine]['REU Size']='4 MB';
 await assert.rejects(profiles.run('apply',device,{light:false,approval:plan.approval}),/erneut prüfen/);
 assert.equal(writes.length,0);
});
test('optional second UltiSID and lights are explicitly proposed; restart and DHCP address change retain recovery for the same device',async t=>{
 const {profiles,storage,config,device,writes}=await setup(t);
 const options={light:true,source:'UltiSID2-A'};
 const plan=await profiles.run('inspect',device,options);assert.equal(plan.source,'UltiSID2-A');
 assert(plan.changes.some(c=>c.key==='UltiSID 2 Address'&&c.after==='$D400'));
 await profiles.run('apply',device,{...options,approval:plan.approval});
 assert.equal(config[machine]['REU Size'],'16 MB');assert.equal(config[sid]['UltiSID 2 Address'],'$D400');
 const restarted=createRadioProfiles(storage);assert.equal((await restarted.run('status')).pending,true);
 const wrong={...device,request:async()=>({product:'C64 Ultimate',unique_id:'DIFFERENT'})};
 await assert.rejects(restarted.run('restore',wrong),/anderen Gerät/);assert.equal(writes.length,1);assert.ok(await storage.read());
 device.origin='http://192.168.2.88';config[mixer]['Vol Sampler L']='-15 dB';
 const restored=await restarted.run('restore',device);assert.equal(restored.preserved,1);
 assert.equal(config[machine]['REU Size'],'2 MB');assert.equal(config[mixer]['Vol Sampler L'],'-15 dB');
 assert.equal(config[sid]['UltiSID 2 Address'],'$D420');assert.equal(await storage.read(),null);
});
test('partial writes and interrupted restore keep their backup until a verified restoration',async t=>{
 const {profiles,storage,device,config}=await setup(t);
 const plan=await profiles.run('inspect',device,{});device.failWrites=true;
 await assert.rejects(profiles.run('apply',device,{approval:plan.approval}),/Sicherung bleibt/);
 assert.ok(await storage.read());await assert.rejects(profiles.run('apply',device,{approval:plan.approval}),/zuerst/);
 device.failWrites=false;await profiles.run('restore',device);assert.equal(await storage.read(),null);
 assert.equal(config[machine]['RAM Expansion Unit'],'Disabled');assert.equal(config[mixer]['Vol Sampler L'],'OFF');
});
test('an unknown device identity leaves settings read-only and unsupported fields block apply',async t=>{
 const {profiles,device,writes,config}=await setup(t);device.id='';delete config[machine]['Command Interface'];
 const plan=await profiles.run('inspect',device,{});assert(plan.missing.some(x=>x.key==='unique_id'));assert(plan.missing.some(x=>x.key==='Command Interface'));
 await assert.rejects(profiles.run('apply',device,{approval:plan.approval}));assert.equal(writes.length,0);
});
test('the profile transport reuses the configured Ultimate REST origin and session password',async()=>{
 const calls=[];const device=profileDevice({handleRequest:async req=>{calls.push(req);return {status:200,body:Buffer.from('{"errors":[]}')};}},'https://studio.local:5000','test-password');
 await device.request('configs',{method:'POST',body:'{}'});assert.equal(calls[0].url,'https://studio.local:5000/v1/configs');assert.equal(calls[0].headers['x-password'],'test-password');assert.deepEqual(calls[0].body,Buffer.from('{}'));
 assert.throws(()=>profileDevice({},'http://user:pass@studio.local',''));
});

async function beginRadio(profiles,device,options={light:true,source:'UltiSID1-A'}){
  const plan=await profiles.run('inspect-start',device,options);
  const {sessionId}=await profiles.run('begin',device,{...options,approval:plan.approval});
  const {ticket}=await profiles.run('program',device,{sessionId});
  await profiles.run('launched',device,{sessionId});
  return {plan,sessionId,ticket};
}
test('automatic start applies only the reviewed delta and a failed launch restores it',async t=>{
  const {profiles,device,storage,config,writes}=await setup(t);
  const original=structuredClone(config);
  const preview=await profiles.run('inspect-start',device,{light:true});
  assert.equal(writes.length,0);
  config[machine]['REU Size']='4 MB';
  await assert.rejects(profiles.run('begin',device,{light:true,approval:preview.approval}),/erneut prüfen/);
  assert.equal(await storage.read(),null);
  config[machine]['REU Size']=original[machine]['REU Size'];
  const {sessionId,ticket}=await beginRadio(profiles,device);
  assert.match(ticket,/^1[0-9a-f]{15}$/);
  assert.equal(config[led]['LedStrip Mode'],'SID Music');
  await profiles.run('abort',null,{sessionId});
  assert.deepEqual(config,original);
  assert.equal(await storage.read(),null);
  await assert.rejects(profiles.connected(device.origin,ticket,true));
});
test('An old receiver cannot add SID lighting after Stop and can resume with the original approval',async t=>{
  const {profiles,device,storage,config,writes}=await setup(t);
  const original=structuredClone(config);
  const {ticket}=await beginRadio(profiles,device,{light:false});
  const first=await profiles.connected(device.origin,ticket,false);
  profiles.disconnected(first,'stop');
  assert.equal((await profiles.run('status')).autoActive,false);
  const count=writes.length;
  await assert.rejects(profiles.connected(device.origin,ticket,true),{code:'RADIO_LIGHT'});
  assert.equal((await profiles.run('status')).lastStartError.kind,'light');
  assert.equal(writes.length,count);
  assert.deepEqual(config,original);
  assert.equal(await storage.read(),null);
  const second=await profiles.connected(device.origin,ticket,false);
  assert.equal((await profiles.run('status')).lastStartError,null);
  assert.deepEqual(config[led],original[led]);
  profiles.disconnected(second,'stop');
  assert.equal((await profiles.run('status')).autoActive,false);
  assert.deepEqual(config,original);
});
test('station changes keep their settings, later C64 RETURN requires the same approved device and values',async t=>{
  const {profiles,device,config,storage,writes}=await setup(t);
  const original=structuredClone(config);
  const {ticket,sessionId}=await beginRadio(profiles,device);
  await assert.rejects(profiles.connected('http://other.local',ticket,true));
  await assert.rejects(profiles.connected(device.origin,'1abcdef012345678',true));
  const first=await profiles.connected(device.origin,ticket,true);
  profiles.disconnected(first,'next');
  assert.equal((await profiles.run('status')).sessionId,sessionId);
  const second=await profiles.connected(device.origin,ticket,true);
  profiles.disconnected(first,'stop');
  assert.equal(writes.length,1);
  profiles.disconnected(second,'stop');
  assert.equal((await profiles.run('status')).autoActive,false);
  assert.deepEqual(config,original);
  assert.equal(await profiles.connected(device.origin,undefined,true),null);
  const resumed=await profiles.connected(device.origin,ticket,true);
  assert.notEqual(resumed.sessionId,sessionId);
  assert.equal(config[led]['LedStrip Mode'],'SID Music');
  profiles.disconnected(resumed,'stop');await profiles.run('status');
  device.id='other machine';
  await assert.rejects(profiles.connected(device.origin,ticket,true),/erneut/);
  assert.deepEqual(config,original);
  device.id='U64ABC';config[machine]['REU Size']='4 MB';
  await assert.rejects(profiles.connected(device.origin,ticket,true),/erneut/);
  assert.equal(config[machine]['REU Size'],'4 MB');
  assert.equal(await storage.read(),null);
});
test('automatic sessions preserve a pre-existing manual profile and later user changes, including crash recovery',async t=>{
  const {profiles,device,config,storage}=await setup(t);
  const manualPlan=await profiles.run('inspect',device,{});
  await profiles.run('apply',device,{approval:manualPlan.approval});
  const manual=await storage.read();
  const {plan}=await beginRadio(profiles,device);
  assert.equal(plan.reuseManual,true);
  assert.deepEqual(plan.manualChanges,manual.changes);
  config[mixer]['Vol UltiSid 1']='-9 dB';
  const afterCrash=createRadioProfiles(storage);
  assert.equal((await afterCrash.run('status')).autoPending,true);
  device.id='different machine';
  await assert.rejects(afterCrash.run('recover',device),/anderen Gerät/);
  assert.ok((await storage.read()).sessionId);
  device.id='U64ABC';
  assert.equal((await afterCrash.run('recover',device)).preserved,1);
  assert.deepEqual(await storage.read(),manual);
  assert.equal(config[mixer]['Vol UltiSid 1'],'-9 dB');
  assert.equal(config[led]['LedStrip Mode'],'Fixed Color');
  assert.equal(config[machine]['REU Size'],'16 MB');
  await afterCrash.run('recover',device);
  assert.deepEqual(await storage.read(),manual);
  await afterCrash.run('restore',device);
  assert.equal(config[machine]['REU Size'],'2 MB');
});
test('lost connections and launches without a client release the temporary profile',async t=>{
  const {storage,device,config}=await setup(t);
  // Keep the 15 ms deadline independent of Windows filesystem latency.
  t.mock.timers.enable({apis:['setTimeout']});
  const profiles=createRadioProfiles(storage,{launchTimeoutMs:15,reconnectMs:15});
  await beginRadio(profiles,device);
  t.mock.timers.tick(40);
  assert.equal((await profiles.run('status')).pending,false);
  assert.equal(config[led]['LedStrip Mode'],'Fixed Color');
  const {ticket}=await beginRadio(profiles,device);
  const client=await profiles.connected(device.origin,ticket,true);
  profiles.disconnected(client,'disconnected');
  const next=await profiles.connected(device.origin,ticket,true);
  t.mock.timers.tick(40);
  assert.equal((await profiles.run('status')).autoActive,true);
  profiles.disconnected(next,'next');
  t.mock.timers.tick(40);
  assert.equal((await profiles.run('status')).pending,false);
  assert.equal(config[led]['LedStrip Mode'],'Fixed Color');
});
test('queued reconnects invalidate expired timers and a confirmed stop cancels already queued admissions',async t=>{
  const {storage,device}=await setup(t);
  const profiles=createRadioProfiles(storage,{reconnectMs:12});
  const {ticket}=await beginRadio(profiles,device);
  const first=await profiles.connected(device.origin,ticket,true);
  await assert.rejects(profiles.connected(device.origin,ticket,true),/bereits/);
  profiles.disconnected(first,'next');
  const normalRead=storage.read;
  let resume;
  storage.read=()=>new Promise(resolve=>{resume=async()=>{storage.read=normalRead;resolve(await normalRead());};});
  const held=profiles.run('status');
  await new Promise(resolve=>setImmediate(resolve));
  const retune=profiles.connected(device.origin,ticket,true);
  await new Promise(resolve=>setTimeout(resolve,40));
  await resume();await held;
  const second=await retune;
  assert.equal((await profiles.run('status')).autoActive,true);
  let acknowledgeClose;
  const stopping=profiles.stop(second.sessionId,()=>new Promise(resolve=>{acknowledgeClose=resolve;}));
  const admission=assert.rejects(profiles.connected(device.origin,ticket,true),/beendet/);
  await new Promise(resolve=>setImmediate(resolve));
  await assert.rejects(profiles.connected(device.origin,ticket,true),/beendet/);
  acknowledgeClose();
  await Promise.all([stopping,admission]);
  assert.equal((await profiles.run('status')).autoActive,false);
  assert.equal(await storage.read(),null);
});

test('automatic recovery after an address change verifies identity and leaves unrelated machines alone',async t=>{
  const {storage,device,writes}=await setup(t);
  const profiles=createRadioProfiles(storage);
  await beginRadio(profiles,device);
  const restarted=createRadioProfiles(storage);
  device.origin='http://returned.local';device.id='wrong';
  await restarted.run('recover',device);
  assert.equal(writes.length,1);assert.ok(await storage.read());
  device.id='U64ABC';
  await restarted.run('recover',device);
  assert.equal(writes.length,2);assert.equal(await storage.read(),null);
});

test('Command OS reviews the live radio settings, keeps them across STOP and NEXT and restores only its own changes',async t=>{
  const {profiles,device,writes,config,storage}=await setup(t);
  Object.assign(config[machine],{'RAM Expansion Unit':'Enabled','Command Interface':'Disabled',
    'Map Ultimate Audio $DF20-DFFF':'Disabled','REU Size':'512 KB'});
  const before=structuredClone(config);
  const plan=await profiles.run('inspect-studio',device);
  assert.equal(writes.length,0);
  assert.ok(plan.changes.some(c=>c.key==='Command Interface'&&c.before==='Disabled'));
  await assert.rejects(profiles.run('begin',device,{approval:plan.approval}));
  await assert.rejects(profiles.run('begin-studio',device,{approval:plan.approval,light:true}));
  assert.equal(writes.length,0);
  const {sessionId}=await profiles.run('begin-studio',device,{approval:plan.approval});
  assert.equal(config[machine]['REU Size'],'16 MB');
  assert.equal(config[machine]['Command Interface'],'Enabled');
  assert.equal(config[machine]['Map Ultimate Audio $DF20-DFFF'],'Enabled');
  assert.deepEqual(config[led],before[led]);
  assert.equal((await profiles.run('verify-studio',device,{sessionId})).ready,true);
  config[machine]['Command Interface']='Disabled';
  assert.equal((await profiles.run('verify-studio',device,{sessionId})).ready,false);
  config[machine]['Command Interface']='Enabled';
  await assert.rejects(profiles.run('program',device,{sessionId}));
  await assert.rejects(profiles.connected('http://other.local',undefined,false));
  for(const reason of ['next','stop','disconnected']){
    const client=await profiles.connected(device.origin,undefined,false);
    assert.equal(client.sessionId,sessionId);
    await assert.rejects(profiles.connected(device.origin,undefined,false));
    profiles.disconnected(client,reason);
    assert.equal((await profiles.run('status')).studioActive,true);
    assert.equal(writes.length,1);
  }
  await profiles.stop(sessionId,async()=>{});
  assert.deepEqual(config,before);
  assert.equal(await storage.read(),null);
  assert.equal((await profiles.run('status')).studioActive,false);
});

test('Command OS rejects changed settings and recovers after a restart',async t=>{
  const {profiles,device,writes,config,storage}=await setup(t);
  const stale=await profiles.run('inspect-studio',device);
  config[machine]['Command Interface']='Disabled';
  await assert.rejects(profiles.run('begin-studio',device,{approval:stale.approval}),/erneut prüfen/);
  assert.equal(writes.length,0);
  const plan=await profiles.run('inspect-studio',device);
  await profiles.run('begin-studio',device,{approval:plan.approval});
  const reopened=createRadioProfiles(storage);
  await reopened.run('recover',device);
  assert.equal(await storage.read(),null);
  assert.equal(config[machine]['Command Interface'],'Disabled');
});
