'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {setTimeout:pause}=require('node:timers/promises');
const {audioDecoder,startSound}=require('../src/live/vic-audio.cjs');
const {bitmap,createCapture,pcmClock}=require('../src/live/vic-capture.cjs');
const session=require('../src/live/vic-session.cjs');

const frame=(height=272)=>({height,bytes:Buffer.alloc(192*height,0x21)});
function packet(n,level){
  const p=Buffer.alloc(770);p.writeUInt16LE(n&65535,0);
  for(let i=2;i<p.length;i+=4){p.writeInt16LE(level,i);p.writeInt16LE(-level,i+2);}
  return p;
}
test('VIC audio · reorder, wrap, duplicate, malformed and probe',()=>{
  const batches=[],d=audioDecoder(p=>batches.push(p));
  d.accept(Buffer.alloc(2));d.accept(Buffer.alloc(780));
  for(const n of [0,2,2,1,3,4,0])d.accept(packet(n+65534,n+10));
  assert.equal(batches.length,1);assert.equal(batches[0].length,3840);
  for(let i=0;i<5;i++){
    assert.equal(batches[0].readInt16LE(i*768),i+10);
    assert.equal(batches[0].readInt16LE(i*768+2),-10-i);
  }
  assert.equal(d.stats.late,2);assert.equal(d.stats.missing,0);
  assert.equal(d.stats.probes,1);assert.equal(d.stats.invalid,1);
});
test('VIC audio · bridge one lost packet and reset the queue on large jumps',()=>{
  const batches=[],d=audioDecoder(p=>batches.push(p));
  for(const n of [1,3,4,5,6,7,8,9,10,800,801,802,803,804])d.accept(packet(n,n));
  assert.equal(d.stats.missing,1);assert.equal(d.stats.resync,1);
  assert.equal(batches[0].readInt16LE(768),1);
  assert.equal(batches[0].readInt16LE(1536-4),3);
  assert.equal(batches.length,3);
  assert.equal(batches[1].readInt16LE(0),6);
  assert.equal(batches[2].readInt16LE(0),800);
});
test('VIC audio · rescue delayed originals across rollover without delaying normal batches',()=>{
  const out=[],d=audioDecoder(b=>out.push(b));
  const packets=Array.from({length:15},(_,i)=>packet(65529+i,1000+i));
  for(const p of packets.slice(0,5))d.accept(p);
  assert.equal(out.length,1);
  for(const i of [6,7,8,9,10,11,12,5,13,14])d.accept(packets[i]);
  assert.equal(d.stats.reordered,1);
  assert.equal(d.stats.missing,0);
  assert.deepEqual(Buffer.concat(out),Buffer.concat(packets.map(p=>p.subarray(2))));
});
test('VIC audio · joins stay sample-continuous, bounded and channel independent',()=>{
  for(const count of [1,2,3,7,8,34,50]){
    const out=[],d=audioDecoder(b=>out.push(b));
    const first=packet(65535,0),last=packet(count,0);
    for(let i=0;i<192;i++){
      first.writeInt16LE(-32768+i,2+i*4);
      last.writeInt16LE(32767-i,2+i*4);
    }
    d.accept(first);
    for(let i=count;i<59;i++){
      const p=Buffer.from(last);p.writeUInt16LE(i,0);d.accept(p);
    }
    d.accept(packet(0,22222));
    const b=Buffer.concat(out),end=(1+count)*768;
    assert.equal(b.length,60*768);assert.equal(d.stats.late,1);
    assert.equal(d.stats.missing,count);assert.equal(d.stats.maxBurst,count);
    assert.equal(d.stats.bridged,+(count===1));assert.equal(d.stats.faded,+(count>1));
    assert.deepEqual(b.subarray(0,768),first.subarray(2));
    assert.deepEqual(b.subarray(end,end+768),last.subarray(2));
    assert.equal(b.readInt16LE(768),first.readInt16LE(766));
    assert.equal(b.readInt16LE(end-4),last.readInt16LE(2));
    if(count>2)assert.ok(b.subarray(1536,end-768).every(v=>!v));
    for(let i=768;i<end;i+=4){
      assert.equal(b.readInt16LE(i+2),0);
      assert.ok(Math.abs(b.readInt16LE(i)-b.readInt16LE(i-4))<520);
    }
  }
});
test('VIC audio · independent gaps use the nearest real neighbour and never create sound from silence',()=>{
  const out=[],d=audioDecoder(b=>out.push(b));
  for(let n=0;n<20;n++)if(n!==2&&n!==4)d.accept(packet(n,n===3?777:0));
  const b=Buffer.concat(out);
  assert.equal(d.stats.bridged,2);assert.equal(d.stats.maxBurst,1);
  assert.equal(b.readInt16LE(3*768-4),777);assert.equal(b.readInt16LE(4*768),777);
  assert.ok(b.subarray(5*768).every(x=>!x));
  const quiet=audioDecoder(p=>assert.ok(p.every(v=>!v)));
  for(let i=0;i<20;i++)if(i!==3&&i!==5&&i!==6)quiet.accept(packet(i,0));
  assert.equal(quiet.stats.missing,3);
});
test('VIC audio · adjacent gaps do not discard a real packet or force a false resync',()=>{
  const out=[],d=audioDecoder((b,skip)=>{assert.equal(skip,0);out.push(b);});
  for(const n of [0,7,52,53,54])d.accept(packet(n,900+n));
  assert.equal(d.stats.missing,50);assert.equal(d.stats.maxBurst,44);
  assert.equal(d.stats.resync,0);assert.equal(out.length,11);
  assert.equal(Buffer.concat(out).readInt16LE(7*768),907);
});
test('VIC audio · keep a full recovered burst through the renderer bridge',async()=>{
  const owner={async vicWifi({update}){
    const d=audioDecoder(pcm=>update({pcm}));
    for(const n of [0,1,2,3,54])d.accept(packet(n,n+100));
    const got=session.next(owner,'loss',0).pcm;
    assert.equal(got.length,55*768);
    assert.equal(got.readInt16LE(0),100);assert.equal(got.readInt16LE(-4+got.length),154);
    for(let i=55;i<130;i++)d.accept(packet(i,1));
    assert.equal(session.next(owner,'loss',0).pcm.length,60*768);
  }};
  await session.run(owner,new AbortController().signal,'loss','http://localhost','',{pause:false,deviceId:'test'});
});
test('VIC audio · a refused audio start does not stop someone else’s stream',async()=>{
  for(const refused of [true,false]){
    let stops=0;
    const d={async audio(endpoint){if(endpoint)throw Object.assign(Error(),{refused});stops++;}};
    const report={};
    const stop=await startSound(d,'127.0.0.1',new Set(),report,null,()=>{});
    assert.equal(stop,null);assert.ok(report.audio.error);
    assert.equal(stops,refused?0:1);
  }
});
test('VIC capture · palette, size and low nibble first',()=>{
  for(const h of [272,240]){
    const bytes=bitmap(frame(h));
    assert.equal(bytes.length,h*384*4);
    assert.equal(bytes.readUInt32LE(0),0xffffffff);
    assert.equal(bytes.readUInt32LE(4),0xff883932);
  }
  assert.throws(()=>bitmap(frame(271)));assert.throws(()=>bitmap({height:272,bytes:Buffer.alloc(12)}));
});
test('VIC capture · PAL and NTSC clocks yield 48,000 stereo pairs per second without pitch drift',()=>{
  for(const [h,hz,fps] of [[272,47983,50],[240,47940,60]]){
    const c=pcmClock(h);let input=0,output=0;
    for(let i=0;i<fps;i++){
      const end=Math.ceil((i+1)*hz/fps);
      const pcm=Buffer.alloc((end-input)*4);
      for(let j=0;j<pcm.length;j+=4){pcm.writeInt16LE(120,j);pcm.writeInt16LE(-370,j+2);}
      c.add(pcm);input=end;
      const block=c.take(48000/fps);output+=block.length/4;
      assert.equal(block.readInt16LE(0),120);assert.equal(block.readInt16LE(block.length-2),-370);
    }
    assert.equal(output,48000);assert.ok(c.take(20).every(n=>!n));
  }
});
// Run the actual UDP decoder and recorder clock without a network or wall-time
// sleeps. Compare the output after recovery with the lossless reference. The
// pattern changes on every sample so even a one-sample timing slip is visible.
function streamWithGaps(height,gaps){
  const [hz,fps]=height===272?[47983,50]:[47940,60];
  const clock=pcmClock(height),blocks=[];
  const decoder=audioDecoder((bytes,skipped)=>clock.add(bytes,skipped));
  let seq=0;
  for(let i=1;i<=5*fps;i++){
    const now=i/fps+0.085;
    while((seq+1)*192<=now*hz){
      const n=seq++;
      if(gaps.some(([from,size])=>n>=from&&n<from+size))continue;
      const p=packet(n+65200,0);
      for(let j=0;j<192;j++){
        const value=(n*192+j)%30000+1;
        p.writeInt16LE(value,2+j*4);p.writeInt16LE(-value,4+j*4);
      }
      decoder.accept(p);
    }
    blocks.push(clock.take(48000/fps));
  }
  return {bytes:Buffer.concat(blocks),stats:decoder.stats};
}
test('VIC capture · packet loss across wrap, repeated underruns and large jumps stay on the video clock',()=>{
  for(const height of [272,240]){
    const clean=streamWithGaps(height,[]).bytes;
    for(const size of [5,40,47,50,51,95,284]){
      const {bytes,stats}=streamWithGaps(height,[[311,size],[811,40]]);
      assert.equal(bytes.length,clean.length);
      assert.equal(stats.resync,size>50?1:0);
      assert.ok(bytes.subarray(0,48000*4).equals(clean.subarray(0,48000*4)));
      assert.ok(bytes.subarray(60000*4,60400*4).every(n=>!n));
      for(const second of [2.7,4.0]){
        const p=Math.round(second*48000)*4;
        assert.ok(bytes.subarray(p,p+76000).equals(clean.subarray(p,p+76000)),
          'Lost sync at '+second+'s after '+size+' packets ('+height+' lines)');
      }
    }
  }
});
test('VIC capture · ten-minute recordings follow arrival phase and small hardware clock differences',()=>{
  for(const [height,hz,fps,first] of [[272,47981.8,50,16],[240,47941.6,60,7]]){
    const c=pcmClock(height),step=48000/fps,markers=[];
    let batch=0;
    for(let i=0;i<fps*601;i++){
      const deadline=(i+1)*1000/fps+85;
      while(true){
        const t=first+batch*960000/hz;
        const at=t+Math.sin(batch)*1.5+(batch%997===500?10:0);
        if(at>deadline)break;
        const b=Buffer.alloc(3840);
        if(batch%3000===0){
          b.writeInt16LE(16000,0);
          markers.push({expected:t});
        }
        c.add(b,0,at);batch++;
      }
      const bytes=c.take(step);
      if(markers.at(-1)?.actual===undefined){
        for(let j=0;j<step;j++)if(bytes.readInt16LE(j*4)>500){
          markers.at(-1).actual=(step*i+j)/48;break;
        }
      }
    }
    assert.equal(markers.length,11);
    for(const {expected,actual} of markers)assert.ok(Math.abs(expected-actual)<2,
      'Timing at '+expected+' ms was '+actual+' ms');
  }
});
test('VIC capture · renderer cannot supply a path or use another session',async()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vic-'));
  try{
    const c=createCapture({folder:()=>tmp,encodePNG:bytes=>bytes});
    await assert.rejects(c.command('record'));await assert.rejects(c.command('open','/tmp'));
    const saved=await c.command('png',{...frame(),path:'../unexpected'});
    assert.match(saved.name,/^C64-[0-9T-]+-[a-f0-9]+\.png$/);
    assert.deepEqual(fs.readdirSync(tmp),[saved.name]);
    assert.deepEqual(await session.capture({},'unknown','info'),{ok:false});
    await c.finish();await assert.rejects(c.command('png',frame()));
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
test('VIC capture · record NTSC without audio, finish once despite concurrent close',{skip:process.platform!=='darwin'},async()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vic-'));
  try{
    const c=createCapture({folder:()=>tmp});
    c.frame(frame(240));
    assert.deepEqual(await c.command('record'),{stereo:false});
    await assert.rejects(c.command('pick'));
    await pause(300);
    const [a,b]=await Promise.all([c.command('stop'),c.finish()]);
    assert.deepEqual(a,b);assert.equal(a.fps,60);assert.ok(a.count>=15);
    const data=fs.readFileSync(path.join(tmp,a.name));
    assert.ok(data.includes('avc1')&&data.includes('moov')&&!data.includes('mp4a'));
    assert.equal(fs.readdirSync(tmp).length,1);
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
