'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createStudioLighting,studioLightDevice}=require('../src/device/studio-light-session.cjs');

const caseZone='LED Strip Settings',keyZone='Keyboard Lighting',mode='LedStrip Mode';
function setup(){
  let journal=null;
  const storage={read:async()=>structuredClone(journal),write:async data=>{journal=structuredClone(data);}};
  const values={[caseZone]:'Rainbow',[keyZone]:'Fixed Color'};
  const hw={origin:'http://ultimate.local',id:'bb101',product:'C64 Ultimate',version:'1.2.1',keyboard:true,logs:[],fault:false,
    async disarm(){hw.logs.push('disarm');},
    async request(route,options){
      if(route==='info')return {product:hw.product,firmware_version:hw.version,unique_id:hw.id};
      if(route==='configs'&&options?.method==='POST'){
        const settings=JSON.parse(options.body);hw.logs.push(settings);
        for(const [category,fields] of Object.entries(settings)){
          values[category]=fields[mode];
          if(hw.fault){hw.fault=false;throw Error('power interrupted');}
        }
        return {};
      }
      if(route==='configs')return {categories:[caseZone,keyZone]};
      const [,category,field]=decodeURIComponent(route).split('/');
      return {[category]:{[field]:field===mode?
        {current:values[category],values:['Off','Fixed Color','Rainbow',...(category===caseZone||hw.keyboard?['Programmatic']:[])]}:
        {current:category===caseZone?8:0}}};
    }};
  return {storage,hw,values,session:createStudioLighting(storage)};
}
test('only offered zones, original brightness including zero, idempotent acquisition and release by owner',async()=>{
  const {storage,hw,values,session}=setup(),owner={},other={};
  const started=await session.acquire(owner,hw,3);
  assert.equal(started.mask,3);assert.equal(started.caseIntensity,32);assert.equal(started.keyboardIntensity,0);
  assert.equal((await session.acquire(owner,hw,3)).sessionId,started.sessionId);
  assert.equal(hw.logs.length,1);
  await assert.rejects(session.acquire(other,hw,3));
  await session.release(other);await session.release(owner,'stale-id');assert.equal(hw.logs.length,1);
  values[keyZone]='Off';
  await session.release(owner,started.sessionId);
  assert.deepEqual(values,{[caseZone]:'Rainbow',[keyZone]:'Off'});
  assert.equal(hw.logs[1],'disarm');assert.equal(await storage.read(),null);
  hw.keyboard=false;
  assert.equal((await session.acquire(owner,hw,3)).mask,1);
  await session.shutdown();
});
test('unknown hardware or firmware and absent opt-in leave the hardware untouched',async()=>{
  const {hw,storage,session}=setup();
  hw.product='Ultimate 64-II';await assert.rejects(session.acquire({},hw,1),{code:'STUDIO_LIGHT_UNSUPPORTED'});
  hw.product='C64 Ultimate';hw.version='1.1.0';await assert.rejects(session.acquire({},hw,1),{code:'STUDIO_LIGHT_UNSUPPORTED'});
  hw.version='1.2.1';await assert.rejects(session.acquire({},hw,0));hw.keyboard=false;
  await assert.rejects(session.acquire({},hw,2),{code:'STUDIO_LIGHT_UNSUPPORTED'});
  assert.deepEqual(hw.logs,[]);assert.equal(await storage.read(),null);
});
test('a successful SID runner finishes an outstanding studio release without touching tune RAM',async()=>{
  const {storage,hw,session,values}=setup(),owner={};
  await session.acquire(owner,hw,3);
  await session.afterSidStart('http://other.local',()=>{});
  assert.equal(values[caseZone],'Programmatic');
  await session.afterSidStart(hw.origin,()=>{
    assert.deepEqual(values,{[caseZone]:'Rainbow',[keyZone]:'Fixed Color'});
  });
  assert.equal(hw.logs.includes('disarm'),false);
  assert.equal(await storage.read(),null);
  await session.release(owner);
});
test('partial configuration write rolls back only modes already acquired',async()=>{
  const {storage,hw,values,session}=setup();hw.fault=true;
  await assert.rejects(session.acquire({},hw,3),/power interrupted/);
  assert.deepEqual(values,{[caseZone]:'Rainbow',[keyZone]:'Fixed Color'});
  assert.equal(await storage.read(),null);
});
test('crash recovery checks identity, disarms the PRG and preserves outside changes',async()=>{
  const {storage,hw,values,session}=setup();
  await session.acquire({},hw,3);
  const reopened=createStudioLighting(storage);hw.id='another-device';
  await assert.rejects(reopened.recover(hw),{code:'STUDIO_LIGHT_DEVICE'});
  assert.equal(hw.logs.length,1);assert.ok(await storage.read());
  hw.origin='http://different.local';
  await reopened.recover(hw);assert.equal(hw.logs.length,1);
  hw.id='bb101';values[keyZone]='Off';await reopened.recover(hw);
  assert.deepEqual(values,{[caseZone]:'Rainbow',[keyZone]:'Off'});
  assert.equal(hw.logs[1],'disarm');assert.equal(await storage.read(),null);
});
test('disconnect on release retains journal and recovery releases an abandoned owner',async()=>{
  const {storage,hw,session,values}=setup(),owner={};
  await session.acquire(owner,hw,1);
  hw.disarm=async()=>{throw Error('connection lost');};
  await assert.rejects(session.release(owner),/connection lost/);assert.ok(await storage.read());
  hw.disarm=async()=>{};await session.recover(hw);
  assert.equal(await storage.read(),null);assert.equal(values[caseZone],'Rainbow');
  assert.equal((await session.acquire({},hw,2)).mask,2);
});
test('unsupported ROMs and zero masks get no hardware mailbox write',async()=>{
  const calls=[],mail=Buffer.alloc(17);
  const services={async handleRequest(req){
    calls.push(req.url);
    return {status:200,body:req.method==='GET'?mail:Buffer.from('{"errors":[]}')};
  }};
  const hw=studioLightDevice(services,'localhost','test-only');
  for(const [signature,version,mask] of [['GAME',4,3],['CMOS',3,3],['CMOS',4,0],['CMOS',4,3]]){
    mail.write(signature);mail[4]=version;mail[16]=mask;await hw.disarm();
  }
  assert.equal(calls.filter(s=>s.includes('writemem')).length,1);
  assert.ok(calls.at(-1).endsWith('address=C010&data=00'));
});
