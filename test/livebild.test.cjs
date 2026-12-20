'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {decoder}=require('../src/live/vic-stream.cjs');
const {device}=require('../src/live/vic-session.cjs');
const {scene,animate,idle,trajectory,track}=require('./live/scene.cjs');
const {screenRoute}=require('./live/text.cjs');

function fakeScreen(){
  const b=Buffer.alloc(1000,32);
  b.set([18,5,1,4,25,46],200);b[240]=160;
  return {b,writes:0,async read(route){
    assert.equal(route,screenRoute);return {status:200,body:Buffer.from(b)};
  },async writeScene(bytes){
    assert.equal(bytes.length,640);bytes.copy(b,280);this.writes++;
  }};
}
test('VIC · late frame after newer frame does not rewind the picture',()=>{
  const shown=[];
  const d=decoder(f=>shown.push(f.number));
  const packet=(n,i)=>{
    const b=Buffer.alloc(780);
    b.writeUInt16LE(n,2);b.writeUInt16LE(i===268?i|32768:i,4);b.writeUInt16LE(384,6);
    b[8]=b[9]=4;d.accept(b);
  };
  for(let i=0;i<268;i+=4)packet(23,i);
  for(let i=0;i<272;i+=4)packet(24,i);
  packet(23,268);
  assert.deepEqual(shown,[24]);assert.equal(d.stats.late,1);
});
test('VIC · remote, loopback and non-device URLs rejected before any request',async()=>{
  for(const url of ['http://127.0.0.1','http://0.0.0.0','http://8.8.8.8','http://192.168.1.1:8080','http://192.168.1.1/other','file:///foo'])
    await assert.rejects(device({},url,'',new AbortController().signal));
});
test('Motion · first and last cells outside the 640-byte area are preserved',async()=>{
  const d=fakeScreen(),copy=Buffer.from(d.b),out={};
  await animate(d,out,()=>false,{duration:90,period:20});
  assert.ok(d.writes>=2&&out.restored&&out.ready&&out.unchangedOutside);
  assert.deepEqual(d.b,copy);assert.equal(scene(4).length,640);
});
test('Motion · refuse a busy screen or typed input without writing',async()=>{
  for(const i of [211,240,279,280,919,980]){
    const d=fakeScreen();d.b[i]=7;
    await assert.rejects(animate(d,{},()=>false),/BASIC/);
    assert.equal(d.writes,0);
  }
});
test('Motion · on timeout after writing and on interrupt, restore the original',async()=>{
  for(const timeout of [false,true]){
    const d=fakeScreen(),write=d.writeScene,out={};
    d.writeScene=async bytes=>{
      await write.call(d,bytes);
      if(timeout&&d.writes===1)throw Error('timeout');
    };
    await assert.rejects(animate(d,out,()=>d.writes>0),timeout?/timeout/:/abgebrochen/);
    assert.ok(out.restored&&idle(d.b));
  }
});
test('Motion · refuse to overwrite outside changes in the animated rows',async()=>{
  const d=fakeScreen(),write=d.writeScene;
  d.writeScene=async bytes=>{await write.call(d,bytes);d.b[511]=11;};
  await assert.rejects(animate(d,{},()=>false),/Fremde Eingabe/);
  assert.equal(d.b[511],11);assert.equal(d.writes,1);
});
test('Motion · no success for a cursor, stationary picture or one-way flight',()=>{
  const frame=Buffer.alloc(384*272*4);
  frame.fill(255,83*384*4,89*384*4);
  assert.equal(track(frame,272),null);
  assert.equal(trajectory(Array(99).fill(42)).passed,false);
  const x=Array.from({length:64},(_,i)=>i*4+32);
  assert.equal(trajectory(x).passed,false);
  assert.ok(trajectory([...x,...x.reverse()]).passed);
});

test('VIC · stop on an ambiguous start timeout, leave a refused stream alone',async()=>{
  for(const refused of [true,false]){
    const calls=[],report={};
    const dev={target:{ip:'127.0.0.1'},verify:async()=>{},async stream(endpoint){
      calls.push(endpoint?'start':'stop');
      if(endpoint)throw Object.assign(Error('start failed'),{refused});
    }};
    await assert.rejects(require('../src/live/vic-stream.cjs').receive(dev,report,async()=>assert.fail()),/start failed/);
    assert.deepEqual(calls,refused?['start']:['start','stop']);
    assert.equal(report.stopped,refused?undefined:true);
  }
});
test('VIC · network adapter pins a local host and limits requests to video',async()=>{
  const requests=[];
  const services={handleRequest:async req=>{
    requests.push([req.method,req.url]);
    return {status:200,body:Buffer.from('{"product":"C64 Ultimate","firmware_version":"1.2.1","errors":[]}')};
  }};
  const dev=await device(services,'http://192.168.10.2','',new AbortController().signal);
  await dev.verify();
  await dev.stream({address:'192.168.10.9',port:11000});
  await dev.stream(null);
  assert.deepEqual(requests,[
    ['GET','http://192.168.10.2/v1/info'],
    ['PUT','http://192.168.10.2/v1/streams/video:start?ip=192.168.10.9:11000'],
    ['PUT','http://192.168.10.2/v1/streams/video:stop']
  ]);
});
