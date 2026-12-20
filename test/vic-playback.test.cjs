'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');

const worklet=fs.readFileSync('src/live/vic-stereo.js','utf8');
const monitor=fs.readFileSync('src/live/vic-monitor.jsx','utf8');
const presentation=vm.runInNewContext(monitor.slice(monitor.indexOf('function vicPresentation('),monitor.indexOf('function vicTime('))+'\nvicPresentation;');
function processor(sampleRate=48000){
  let Class;
  const register=(name,c)=>{assert.equal(name,'vic-stereo');Class=c;};
  const clocks=[];
  class AudioWorkletProcessor{constructor(){this.port={postMessage:m=>clocks.push(m)};}}
  new Function('AudioWorkletProcessor','sampleRate','registerProcessor','currentTime',worklet)(AudioWorkletProcessor,sampleRate,register,10);
  const instance=new Class();
  const left=new Float32Array(128),right=new Float32Array(128);
  const output=[[left,right]];
  return {instance,left,right,clocks,
    push(pcm,height=272,pcmAt){instance.port.onmessage({data:{pcm,height,pcmAt}});},
    render(){left.fill(0);right.fill(0);assert(instance.process([],output));}
  };
}
function signal(n){
  const v=new Int16Array(n*2);
  for(let i=0;i<n;i++){v[2*i]=32767;v[2*i+1]=-32768;}
  return v;
}

test('VIC stereo · bridge a measured 101 ms delivery interval without gaps or summed block edges',()=>{
  const rig=processor(),one=signal(960);
  // One render quantum is 128 frames. The first eight packets of 960 pairs
  // prime the queue, then a late delivery covers four blocks in one batch.
  for(let i=0;i<8;i++)rig.push(one);
  for(let q=0;q<38;q++){
    rig.render();
    if(q>1){
      assert(rig.left.every(v=>v===32767/32768));
      assert(rig.right.every(v=>v===-1));
    }
  }
  rig.push(signal(3840));
  for(let i=0;i<200;i++){
    if(i%15===0)rig.push(signal(1920));
    rig.render();
    assert(rig.left.every(v=>v===32767/32768));
    assert(rig.right.every(v=>v===-1));
  }
  assert.equal(one[0],32767);assert.equal(one[1],-32768);
});

test('VIC stereo · the 145 ms queue covers the 149.33 ms Concert delivery stall',()=>{
  const rig=processor(),one=signal(960);
  // Reproduce the delay after steady playback, not just at initial fill.
  let q=0;
  for(let i=0;i<2000;i++){
    rig.push(one);
    for(;q*128<(i+1)*960*48000/47983;q++)rig.render();
  }
  rig.push(one);
  for(let i=0;i<56+30;i++){
    if(i===56)rig.push(signal(6720));
    rig.render();
    assert(rig.left.every(x=>x===32767/32768));
    assert(rig.right.every(x=>x===-1));
  }
});

test('VIC stereo · publish a playing clock after the exact PAL and NTSC threshold',()=>{
  for(const [h,hz] of [[272,47983],[240,47940]]){
    const p=processor(),pairs=Math.ceil(hz*.145);
    p.push(signal(pairs-1),h,2000);p.render();
    assert.equal(p.clocks.length,0);assert(!p.instance.running);
    p.push(signal(1),h,2020);p.render();p.render();
    assert.equal(p.clocks.length,1);assert.equal(p.clocks[0].time,10);
    assert(Math.abs(p.clocks[0].at-(2020-1000*pairs/hz))<1e-6);
  }
});

test('VIC preview · play queued frames on time, discard stale frames and bypass a silent device',()=>{
  const show=presentation(),frame=(videoAt,height=272)=>({height,videoAt});
  assert.equal(show(frame(0),undefined).videoAt,0);
  assert(!show(frame(20),-10));assert(!show(frame(40),-1));
  assert.equal(show(null,0).videoAt,20);
  assert.equal(show(frame(60),41).videoAt,60);
  assert(!show(null,45));
  assert(!show(frame(80),50));assert(!show(frame(100,240),65));
  assert.equal(show(null,84).videoAt,100);
  assert(!show(frame(120),85));assert.equal(show(null,undefined).videoAt,120);
  assert(!show(null,undefined));
  for(let i=0;i<80;i++)show(frame(200+i*20),0);
  assert(!show(null,500));
  assert.equal(show(frame(1800),undefined).videoAt,1800);
  assert(!show(null,2500));
});

test('VIC stereo · startup, wrap, starvation and recovery are bounded',()=>{
  const p=processor();
  p.push(signal(960));p.render();assert(p.left.every(v=>v===0));
  p.push(signal(5760));p.render();assert(!p.instance.running);
  p.push(signal(960));p.render();
  assert(p.left[0]>0&&p.left[0]<0.01);
  let min=1;
  for(let i=0;i<64;i++){
    p.render();
    if(i===58)min=p.left[126];
  }
  assert(min<0.03);assert(!p.instance.running);
  assert(p.left.every(v=>v===0));
  p.push(signal(7680));p.render();
  assert(p.left[0]>0&&p.left[0]<0.01);
  // A stale burst after sleep must not bring back old loud samples.
  p.push(new Int16Array(36000));p.render();
  assert(p.left.every(v=>v===0));assert(p.right.every(v=>v===0));
  assert(p.instance.running);
  assert(p.instance.write-p.instance.read<6960);
});

test('VIC stereo · ten minutes of drift and PAL/NTSC on different output clocks',()=>{
  for(const [hz,h,seconds] of [[48000,272,600],[44100,240,40],[96000,272,40]]){
    const p=processor(hz),block=signal(960);
    let next=0;
    for(let i=0;i<hz*seconds;i+=128){
      if(i>=next){p.push(block,h);next+=hz/50;}
      p.render();
      if(i>hz*.25){
        assert(p.instance.running);
        assert.equal(p.left[100],32767/32768);
        assert.equal(p.right[100],-1);
        assert(p.instance.write-p.instance.read<9000);
      }
    }
  }
});

test('VIC stereo · separate volume, stop and input ownership for live playback',async()=>{
  const player=monitor.slice(monitor.indexOf('function vicSpeakers('),monitor.indexOf('function vicTime('));
  let node,closed=0;
  const gainChanges=[],blocks=[];
  class AudioContext{
    constructor(){this.state='running';this.currentTime=1;this.audioWorklet={addModule:async name=>assert.equal(name,'vic-stereo.js')};}
    getOutputTimestamp(){return {performanceTime:1000,contextTime:.98};}
    createGain(){return {connect(){},gain:{cancelScheduledValues(){},setTargetAtTime(v){gainChanges.push(v);}}};}
    resume(){return Promise.resolve();}
    close(){this.state='closed';closed++;return Promise.resolve();}
  }
  class AudioWorkletNode{
    constructor(ctx,name,options){
      node=this;assert.equal(name,'vic-stereo');assert.equal(options.outputChannelCount[0],2);
      this.port={postMessage:(v,transfer)=>blocks.push(structuredClone(v,{transfer})),close(){}};
    }
    connect(){}
  }
  const speakers=vm.runInNewContext(player+'\nvicSpeakers(0.65);',{AudioContext,AudioWorkletNode,Int16Array,setTimeout:fn=>fn()});
  const chunk=signal(964).subarray(4,1924);
  speakers.play(chunk,240);
  await new Promise(resolve=>setImmediate(resolve));
  assert(speakers.play(chunk,272));assert.equal(chunk.byteLength,3840);
  assert.deepEqual(blocks.map(b=>b.height),[240,272]);assert.deepEqual(blocks[0].pcm,chunk);
  assert.equal(speakers.position(1010),undefined);
  node.port.onmessage({data:{time:1,at:400}});
  assert.equal(speakers.position(1010),390);
  node.port.onmessage({data:{time:.5,at:400}});
  assert.equal(speakers.position(1010),undefined);
  speakers.volume(.2);node.onprocessorerror();assert.equal(speakers.play(chunk,240),false);
  speakers.close();speakers.close();
  assert.equal(closed,1);assert.deepEqual(gainChanges,[.2,0]);
});
test('VIC stereo · a ramp crosses packet and ring boundaries without an extra sample',()=>{
  const rig=processor(),p=rig.instance,mask=16383;
  // A non-periodic pair of bounded test signals, including a sign change.
  const value=(i,ch)=>((i*(ch?1517:7919)+ch*23)&65535)-32768;
  function send(){
    const a=new Int16Array(1920);
    for(let i=0;i<960;i++){
      a[i*2]=value(p.write+i,0);
      a[i*2+1]=value(p.write+i,1);
    }
    rig.push(a);
  }
  for(let i=0;i<8;i++)send();
  for(let i=0;i<360;i++){
    if(p.write-p.read<6520)send();
    const begin=p.read;
    rig.render();
    const step=(p.read-begin)/128;
    assert(step>.99&&step<1.01);
    if(i<2)continue;
    for(let j=0;j<128;j++){
      const cursor=begin+step*j,k=Math.floor(cursor),f=cursor-k;
      for(const ch of [0,1]){
        const v=(value(k,ch)*(1-f)+value(k+1,ch)*f)/32768;
        assert(Math.abs((ch?rig.right:rig.left)[j]-v)<1e-6);
      }
    }
  }
  assert(p.read>mask*2);
});
