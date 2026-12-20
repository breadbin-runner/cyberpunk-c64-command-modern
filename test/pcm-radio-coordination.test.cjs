'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createAudioProfiles}=require('../src/audio-profile-sessions.cjs');

const tag='0123456789abcdef', machine='C64 and Cartridge Settings', network='Network Settings';
const strip='LED Strip Settings', source='UltiSID1-A';
function journal(){
  let record=null;
  return {async read(){return structuredClone(record);},async write(value){record=structuredClone(value);}};
}
function fixture(t){
  const radioStore=journal(),pcmStore=journal();
  const config={
    [machine]:{'RAM Expansion Unit':'Disabled','REU Size':'2 MB','Map Ultimate Audio $DF20-DFFF':'Enabled','Command Interface':'Enabled'},
    [network]:{'Ultimate DMA Service':'Enabled'},
    'Audio Mixer':{'Vol Sampler L':'OFF','Vol Sampler R':' 0 dB','Vol UltiSid 1':'-9 dB','Vol UltiSid 2':'-3 dB'},
    'SID Addressing':{'UltiSID 1 Address':'$D400','UltiSID 2 Address':'$D420'},
    [strip]:{'LedStrip Mode':'Rainbow','LedStrip SID Select':source,'LedStrip Auto SID Mode':'Disabled'},
  };
  const baseline=structuredClone(config),writes=[];
  let beat=0;
  const device={origin:'http://ultimate.test',phase:1,radioConnected:false,
    async readMemory(address,length){
      assert.equal(address,'0810');assert.equal(length,23);
      const block=Buffer.alloc(23);block.write('PCML'+tag);block[20]=this.phase;block.writeUInt16LE(++beat&65535,21);
      return block;
    },
    async request(route,options={}){
      if(route==='info')return {product:'C64 Ultimate',unique_id:'test-c64'};
      if(route==='configs'&&options.method==='POST'){
        const patch=JSON.parse(options.body);writes.push(patch);
        for(const [category,fields] of Object.entries(patch))Object.assign(config[category],fields);
        return {};
      }
      if(route==='configs')return {categories:Object.keys(config)};
      const [,category,field]=route.split('/').map(decodeURIComponent);
      if(!field)return {[category]:{...config[category]}};
      const entry=category===network?{current:config[category][field]}:{values:[source,'UltiSID2-A']};
      return {[category]:{[field]:entry}};
    },
  };
  const {radio,pcm}=createAudioProfiles(radioStore,pcmStore,{radioConnected:()=>device.radioConnected});
  t.after(async()=>{await pcm.shutdown();await radio.stop();});
  return {radio,pcm,radioStore,pcmStore,config,baseline,writes,device};
}
async function reviewed(controller,device,options={}){
  const plan=await controller.run('inspect-start',device,options);
  assert.deepEqual(plan.missing,[]);
  return {...options,approval:plan.approval};
}
async function waitForPhase(pcm,device,phase){
  const deadline=Date.now()+3000;
  while((await pcm.run('status',device)).phase!==phase){
    assert.ok(Date.now()<deadline,'Timed out waiting for '+phase);
    await new Promise(resolve=>setTimeout(resolve,15));
  }
}

for(const winner of ['pcm','radio']){
  test('simultaneous confirmed starts allow only the first complete transaction: '+winner,async t=>{
    const {pcm,radio,device,pcmStore,radioStore,config,baseline,writes}=fixture(t);
    const pcmPlan=await reviewed(pcm,device,{tag}),radioPlan=await reviewed(radio,device,{light:true});
    const starts={pcm:()=>pcm.run('begin',device,pcmPlan),radio:()=>radio.run('begin',device,radioPlan)};
    const loser=winner==='pcm'?'radio':'pcm';
    const [accepted,rejected]=await Promise.allSettled([starts[winner](),starts[loser]()]);
    assert.equal(accepted.status,'fulfilled');assert.equal(rejected.status,'rejected');
    if(loser==='pcm')assert.equal(rejected.reason.code,'PCM_LIGHT_BUSY');
    else assert.match(rejected.reason.message,/PCM\/REU/);
    assert.equal(writes.length,1);
    assert.equal(!!(await pcmStore.read()),winner==='pcm');
    assert.equal(!!(await radioStore.read()),winner==='radio');
    const owner=winner==='pcm'?pcm:radio;
    await owner.run('abort',device,{sessionId:accepted.value.sessionId});
    assert.equal(writes.length,2);assert.deepEqual(config,baseline);
    assert.equal(await pcmStore.read(),null);assert.equal(await radioStore.read(),null);
  });
}

test('PCM restores a manual radio baseline before that baseline can itself be restored',async t=>{
  const {radio,pcm,device,radioStore,config,baseline}=fixture(t);
  const manualOptions={light:true,source:'UltiSID2-A'};
  const manual=await radio.run('inspect',device,manualOptions);
  await radio.run('apply',device,{...manualOptions,approval:manual.approval});
  const manualConfig=structuredClone(config),manualJournal=await radioStore.read();
  assert.equal(config[strip]['LedStrip SID Select'],'UltiSID2-A');
  const {sessionId}=await pcm.run('begin',device,await reviewed(pcm,device,{tag,source}));
  assert.equal(config[strip]['LedStrip SID Select'],source);
  await assert.rejects(radio.run('restore',device),/PCM\/REU/);
  assert.deepEqual(await radioStore.read(),manualJournal);
  await pcm.run('stop',device,{sessionId});assert.deepEqual(config,manualConfig);
  await radio.run('restore',device);assert.deepEqual(config,baseline);assert.equal(await radioStore.read(),null);
});

test('a stopped radio grant may resume after PCM stop and blocks subsequent PCM replay',async t=>{
  const {radio,pcm,device,config,baseline,writes}=fixture(t);
  const first=await radio.run('begin',device,await reviewed(radio,device,{light:true}));
  const {ticket}=await radio.run('program',device,first);
  const initialClient=await radio.connected(device.origin,ticket,true);
  radio.disconnected(initialClient,'stop');await radio.run('status');assert.deepEqual(config,baseline);
  const session=await pcm.run('begin',device,await reviewed(pcm,device,{tag}));
  await pcm.run('launched',device,session);await waitForPhase(pcm,device,'playing');
  await assert.rejects(radio.connected(device.origin,ticket,true),/PCM\/REU/);
  await assert.rejects(radio.connected(device.origin,null,false),/PCM\/REU/);
  device.phase=0;await waitForPhase(pcm,device,'stopped');assert.deepEqual(config,baseline);
  const resumedClient=await radio.connected(device.origin,ticket,true);
  const radioConfig=structuredClone(config),radioWrites=writes.length;
  device.phase=1;await waitForPhase(pcm,device,'idle');
  assert.equal((await pcm.run('status',device)).error.code,'PCM_LIGHT_BUSY');
  assert.equal(writes.length,radioWrites);assert.deepEqual(config,radioConfig);
  radio.disconnected(resumedClient,'stop');await radio.run('status');assert.deepEqual(config,baseline);
  device.radioConnected=true;
  await assert.rejects(pcm.run('inspect-start',device),{code:'PCM_LIGHT_BUSY'});
  device.radioConnected=false;await reviewed(pcm,device);
});
