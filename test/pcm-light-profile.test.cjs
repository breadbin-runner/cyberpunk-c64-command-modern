'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createPcmLightProfiles}=require('../src/pcm/pcm-light-profile.cjs');

const tag='0123456789abcdef',lamp='LED Strip Settings',keyboard='Keyboard Lighting',mixer='Audio Mixer',sid='SID Addressing';
function fixture(t,options={}){
  const config={
    [lamp]:{'LedStrip Mode':'Rainbow','LedStrip SID Select':'UltiSID1-A','LedStrip Auto SID Mode':'Disabled'},
    [keyboard]:{'LedStrip Mode':'Rainbow Sparkle','LedStrip SID Select':'UltiSID1-A','LedStrip Auto SID Mode':'Disabled'},
    [mixer]:{'Vol UltiSid 1':' 0 dB','Vol UltiSid 2':' 0 dB','Vol Socket 1':' 0 dB','Vol Socket 2':' 0 dB','Vol Sampler L':'-3 dB'},
    [sid]:{'UltiSID 1 Address':'$D400','UltiSID 2 Address':'$D400','SID Socket 1 Address':'$D400','SID Socket 2 Address':'$D400'},
  };
  const baseline=structuredClone(config);
  let record=null;
  const storage={async read(){return structuredClone(record);},async write(value){record=structuredClone(value);}};
  const writes=[],reads=[],errors=[];
  let beat=0;
  const device={origin:'http://ultimate.local',id:'actual-c64',phase:1,tag,advance:true,
    async readMemory(address,length){assert.equal(address,'0810');assert.equal(length,23);if(this.offline)throw Error('offline');
      const block=Buffer.alloc(23);block.write('PCML'+this.tag);block[20]=this.phase;if(this.advance)beat=(beat+1)&0xffff;block.writeUInt16LE(beat,21);return block;},
    async request(route,o={}){
      if(this.offline)throw Error('offline');
      if(route==='info')return {product:'C64 Ultimate',unique_id:this.id};
      if(route==='configs'&&o.method==='POST'){
        assert.ok(record,'journal precedes config writes');
        const updates=JSON.parse(o.body);writes.push(updates);
        for(const [category,fields] of Object.entries(updates)){
          Object.assign(config[category],fields);
          if(this.partial){this.partial=false;throw Error('partial write');}
        }
        return {};
      }
      if(route==='configs')return {categories:[...Object.keys(config),'Network Settings','C64 and Cartridge Settings']};
      const [,category,field]=route.split('/').map(decodeURIComponent);
      assert.ok(Object.hasOwn(config,category),'PCM must only read lighting/SID categories: '+route);
      reads.push(category);
      return field?{[category]:{[field]:{values:['UltiSID1-A','UltiSID2-A']}}}:{[category]:{...config[category]}};
    }
  };
  const profiles=createPcmLightProfiles(storage,{pollMs:4,staleMs:200,startupMs:70,launchTimeoutMs:5000,retryMs:12,onError:e=>errors.push(e),...options});
  t.after(()=>profiles.shutdown().catch(()=>{}));
  return {profiles,device,storage,config,baseline,writes,reads,errors};
}
async function waitFor(fn){
  const until=Date.now()+2500;
  while(!await fn()){if(Date.now()>until)assert.fail('condition timed out');await new Promise(r=>setTimeout(r,5));}
}
async function start(f,launch=true){
  const plan=await f.profiles.run('inspect-start',f.device);
  const {sessionId}=await f.profiles.run('begin',f.device,{approval:plan.approval,tag});
  if(launch){await f.profiles.run('launched',f.device,{sessionId});await waitFor(async()=>(await status(f)).phase==='playing');}
  return sessionId;
}
const status=f=>f.profiles.run('status',f.device);

test('only the six reviewed light/SID changes are applied; input volume, DMA and radio-only Command Interface are irrelevant',async t=>{
  const f=fixture(t);
  const preview=await f.profiles.run('inspect-start',f.device);assert.equal(preview.missing.length,0);assert.equal(preview.changes.length,6);assert.deepEqual(f.config,f.baseline);
  f.config[lamp]['LedStrip Mode']='Fixed Color';
  await assert.rejects(f.profiles.run('begin',f.device,{approval:preview.approval,tag}),{code:'PCM_LIGHT_APPROVAL'});assert.equal(f.writes.length,0);
  f.config[lamp]['LedStrip Mode']='Rainbow';
  const id=await start(f);assert.equal(f.config[keyboard]['LedStrip Mode'],'SID Music');assert.equal(f.config[mixer]['Vol Sampler L'],'-3 dB');
  await f.profiles.run('stop',f.device,{sessionId:'old'});assert.equal((await status(f)).autoActive,true);
  await f.profiles.run('stop',f.device,{sessionId:id});assert.deepEqual(f.config,f.baseline);assert.equal(await f.storage.read(),null);
});
test('pause retains light, S and natural finish restore, replay gets verified consent, Q and marker replacement terminate monitoring',async t=>{
  const f=fixture(t);await start(f);
  for(const [phase,name,on] of [[2,'paused',true],[0,'stopped',false],[1,'playing',true],[3,'finished',false],[1,'playing',true]]){
    f.device.phase=phase;await waitFor(async()=>(await status(f)).phase===name);assert.equal(f.config[lamp]['LedStrip Mode'],on?'SID Music':'Rainbow');
  }
  f.device.phase=4;await waitFor(async()=>!(await status(f)).monitoring);assert.deepEqual(f.config,f.baseline);
  f.device.phase=1;await start(f);f.device.tag='d00dd00dd00dd00d';await waitFor(async()=>!(await status(f)).monitoring);assert.deepEqual(f.config,f.baseline);
});
test('native replay preserves changed user values and respects another active profile',async t=>{
  let available=true;
  const f=fixture(t,{canApply:()=>available});await start(f);
  f.config[mixer]['Vol Socket 1']='-9 dB';f.device.phase=0;
  await waitFor(async()=>(await status(f)).phase==='stopped');assert.equal(f.config[mixer]['Vol Socket 1'],'-9 dB');
  f.device.phase=1;await waitFor(async()=>!(await status(f)).monitoring);
  assert.equal((await status(f)).error.code,'PCM_LIGHT_APPROVAL');assert.equal(f.config[lamp]['LedStrip Mode'],'Rainbow');
  await start(f);f.device.phase=0;await waitFor(async()=>(await status(f)).phase==='stopped');
  available=false;f.device.phase=1;await waitFor(async()=>!(await status(f)).monitoring);
  assert.equal((await status(f)).error.code,'PCM_LIGHT_BUSY');assert.equal(f.config[lamp]['LedStrip Mode'],'Rainbow');
});
test('launch rejection, missing marker, stalled player, orphaned upload, application shutdown and partial apply all unwind',async t=>{
  const f=fixture(t,{launchTimeoutMs:60,staleMs:30,startupMs:30});
  const first=await start(f,false);await f.profiles.run('abort',f.device,{sessionId:first});assert.deepEqual(f.config,f.baseline);
  await start(f,false);await waitFor(async()=>!(await status(f)).monitoring);
  const id=await start(f,false);f.device.tag='aaaaaaaaaaaaaaaa';await f.profiles.run('launched',f.device,{sessionId:id});await waitFor(async()=>!(await status(f)).monitoring);
  f.device.tag=tag;await start(f);f.device.advance=false;await waitFor(async()=>!(await status(f)).monitoring);
  f.device.partial=true;await assert.rejects(start(f,false),/partial write/);assert.deepEqual(f.config,f.baseline);assert.equal(await f.storage.read(),null);
  await start(f,false);await f.profiles.shutdown();assert.deepEqual(f.config,f.baseline);
});
test('persistent backup survives loss of connection, refuses another Ultimate and restores after reconnect',async t=>{
  const f=fixture(t,{staleMs:15});await start(f);f.device.offline=true;
  await waitFor(async()=>(await status(f)).autoPending);
  assert.ok(await f.storage.read());assert.equal(f.config[lamp]['LedStrip Mode'],'SID Music');
  await assert.rejects(f.profiles.shutdown(),/offline/);
  const restarted=createPcmLightProfiles(f.storage);
  f.device.offline=false;f.device.id='wrong';await restarted.run('recover',f.device);assert.ok(await f.storage.read());
  await assert.rejects(restarted.run('restore',f.device),{code:'PCM_LIGHT_DEVICE'});f.device.id='actual-c64';
  f.device.origin='http://192.168.100.12';await restarted.run('recover',f.device);assert.equal(await f.storage.read(),null);assert.deepEqual(f.config,f.baseline);
});

test('replay abandoned during device preview causes zero new writes; a copied inert header cannot impersonate the player',async t=>{
  const f=fixture(t,{staleMs:30});
  await start(f);f.device.phase=0;await waitFor(async()=>(await status(f)).phase==='stopped');
  const savedWrites=f.writes.length,request=f.device.request;
  f.device.request=async function(route,options){
    if(route==='configs'&&options?.method!=='POST')this.phase=4;
    return request.call(this,route,options);
  };
  f.device.phase=1;
  await waitFor(async()=>!(await status(f)).monitoring);assert.equal(f.writes.length,savedWrites);
  f.device.request=request;f.device.phase=5;f.device.advance=false;
  const id=await start(f,false);await f.profiles.run('launched',f.device,{sessionId:id});
  await waitFor(async()=>!(await status(f)).monitoring);
  assert.equal((await status(f)).error.code,'PCM_LIGHT_PLAYER');assert.deepEqual(f.config,f.baseline);
});
