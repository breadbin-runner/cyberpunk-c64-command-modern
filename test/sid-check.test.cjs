'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
test('SID Check is reproducible and both diagnostic modes render locally',async()=>{
  const bytes=fs.readFileSync(path.resolve(__dirname,'../assets/examples/SID-Check.sid'));
  assert.deepEqual(bytes,require('../scripts/build-sid-check.cjs')());
  assert.equal(bytes.readUInt16BE(14),2);
  assert.deepEqual(bytes,fs.readFileSync(path.resolve(__dirname,'../dist/assets/SID-Check.sid')));
  const {SidAudioEngine}=await import('../vendor/libsidplayfp-wasm/dist/index.js');
  const powers=[];
  for(const song of [0,1]){
    const engine=new SidAudioEngine({engine:'residfp',sampleRate:44100,stereo:true});
    try{
      await engine.loadSidBuffer(new Uint8Array(bytes),song);
      // Wait until the emulated analogue filter has settled.
      for(let i=0;i<8;i++)await engine.renderFrames(4096);
      const pcm=await engine.renderFrames(4096);
      assert.equal(engine.getChannels(),2);
      assert.equal(pcm.length,8192);
      powers.push(pcm.reduce((sum,v)=>sum+v*v,0)/pcm.length);
    }finally{await engine.dispose?.();}
  }
  assert.ok(powers[0]>0 && powers[1]>powers[0]*2);
});
