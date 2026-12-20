'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createCommandOsLink} = require('../src/device/command-os-link.js');

function fixture(t, overrides={}) {
  t.mock.timers.enable({apis:['setTimeout','Date'],now:1000});
  const mail=Uint8Array.of(67,77,79,83,1,0,0,0,0,0,0,0,0,0);
  const calls={opened:[],states:[],replies:[],runs:0};
  const link=createCommandOsLink({
    interval:10,timeout:50,
    run:async()=>{calls.runs++;}, read:async()=>mail.slice(),
    open:id=>{calls.opened.push(id);return 0;},
    reply:async(seq,result)=>{calls.replies.push(seq);mail[result===0?7:9]=seq;},
    status:s=>calls.states.push(s),...overrides,
  });
  async function tick(advance=true) {
    if(advance) mail[8]++;
    t.mock.timers.tick(10);
    await new Promise(resolve=>setImmediate(resolve));
  }
  t.after(()=>link.stop());
  return {mail,calls,link,tick};
}

test('an inactive mailbox with a matching signature cannot trigger a tool',async t=>{
  const {mail,calls,link,tick}=fixture(t);
  mail[5]=1; mail[6]=42;
  await link.start();
  for(let i=0;i<6;i++) await tick(false);
  assert.equal(calls.runs,0);
  assert.deepEqual(calls.opened,[]);
  assert.deepEqual(calls.states,['waiting','lost']);
});

test('an unacknowledged selection navigates once even after a lost response',async t=>{
  let attempts=0;
  const {mail,calls,link,tick}=fixture(t,{reply:async(seq)=>{
    if(++attempts===1) throw Error('Connection interrupted');
    mail[7]=seq;
  }});
  await link.start(Uint8Array.of(1,8));
  mail[5]=2; mail[6]=1;
  await tick(); await tick(); await tick();
  assert.equal(calls.runs,1);
  assert.deepEqual(calls.opened,[2]);
  assert.equal(attempts,2);
  mail[0]=0;
  await tick();
  assert.equal(calls.states.at(-1),'lost');
});

test('stop invalidates an outstanding read before it can navigate or write',async t=>{
  let release,signal;
  const {calls,link,tick}=fixture(t,{read:s=>{
    signal=s;return new Promise(resolve=>{release=resolve;});
  }});
  await link.start();link.stop();
  assert.ok(signal.aborted);
  release(Uint8Array.of(67,77,79,83,1,1,2,0,5,0));
  await tick();
  assert.deepEqual(calls.opened,[]);
  assert.deepEqual(calls.replies,[]);
  assert.equal(calls.states.at(-1),'stopped');
});

test('leaving PCM cancels a pending transfer and suppresses its late receipt',async t=>{
  let finish,transferSignal;
  const {mail,link,tick,calls}=fixture(t,{open:(_id,signal)=>{
    transferSignal=signal;
    return new Promise(resolve=>{finish=resolve;});
  }});
  mail[4]=2;mail[5]=7;mail[6]=1;mail[11]=4;
  await link.start();await tick();
  assert.equal(transferSignal.aborted,false);
  mail[5]=0;mail[11]=1;
  await tick();assert.equal(transferSignal.aborted,true);
  finish({address:'c040',data:new Uint8Array(94)});
  await tick();
  assert.deepEqual(calls.replies,[]);
});

test('direct entry accepts only a live v2 OS at its home screen',async t=>{
  const {mail,link,tick}=fixture(t);
  let entries=0;
  const enter=()=>link.enterMusic(async()=>{entries++;});
  await link.start();
  assert.equal(await enter(),false);
  await tick();assert.equal(await enter(),false);
  mail[4]=2;mail[11]=5;assert.equal(await enter(),false);
  mail[11]=0;assert.equal(await enter(),true);
  assert.equal(entries,1);
});

test('PCM waits through delayed preparation and a second file selection after cancellation',async t=>{
  const {createStudioSampleSource}=require('../src/device/command-os-link.js');
  const source=createStudioSampleSource();
  const receipts=[],pings=[];
  const {mail,link,tick}=fixture(t,{
    open:(id,signal)=>{assert.equal(id,6);return source.wait(signal);},
    reply:async(seq,sample)=>{receipts.push([seq,sample]);mail[7]=seq;},
    keepAlive:async ping=>pings.push(ping)
  });
  mail[4]=2;mail[11]=4;mail[5]=6;mail[6]=1;
  await link.start();
  for(let i=0;i<450;i++)await tick();
  assert.ok(pings.length>=2);assert.deepEqual(receipts,[]);
  mail[5]=0;mail[11]=1;await tick();
  source.publish({name:'First.wav'});await tick();assert.deepEqual(receipts,[]);
  source.publish(null);mail[11]=4;mail[5]=6;mail[6]=2;await tick();
  const sample={name:'Second.wav'};source.publish(sample);
  await tick();await tick();assert.deepEqual(receipts,[[2,sample]]);
});

test('the standalone action reattaches to a running music OS before starting a PRG',async t=>{
  const {mail,link,tick,calls}=fixture(t);
  const signal=new AbortController().signal;
  assert.equal(await link.attachMusicIfRunning(signal),false);
  mail[4]=2;mail[11]=4;
  const attaching=link.attachMusicIfRunning(signal);
  await new Promise(resolve=>setImmediate(resolve));
  mail[8]++;t.mock.timers.tick(150);
  assert.equal(await attaching,true);await tick();
  assert.equal(calls.runs,0);assert.equal(calls.states.at(-1),'linked');
  let loads=0;const viaMac=()=>link.loadMusic(async()=>{loads++;});
  assert.equal(await viaMac(),false);
  mail[12]=64;assert.equal(await viaMac(),true);
  mail[5]=7;assert.equal(await viaMac(),false);
  mail[5]=0;mail[11]=1;assert.equal(await viaMac(),false);
  assert.equal(loads,1);
});

test('studio releases an obsolete light request and arms only the current v4 program',async()=>{
  const {createStudioLightLink}=require('../src/device/command-os-link.js');
  const log=[],mail=Uint8Array.of(67,77,79,83,4,0,0,0,4,0,0,1,0,0);
  let unblock;
  const lights=createStudioLightLink({
    acquire:zones=>new Promise(resolve=>{unblock=()=>resolve({ok:true,sessionId:'lamp',mask:zones,caseIntensity:20,keyboardIntensity:40});}),
    release:async id=>{log.push(id);return {ok:true};},
    read:async()=>mail,write:async(address,data)=>log.push([address,...data]),notify:()=>{},
  });
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  lights.setZones(3);await flush();
  const exit=lights.setZones(0);unblock();await exit;
  assert.deepEqual(log,['lamp']);
  lights.setZones(3);await flush();unblock();await lights.setZones(3);
  assert.deepEqual(log.slice(1),[['c013',20,40],['c010',3]]);
  await lights.setZones(0);
  mail[4]=3;
  lights.setZones(1);await flush();unblock();await lights.setZones(1);
  assert.deepEqual(log.slice(3),['lamp','lamp']);
});

test('PCM upload progress uses byte counts and reserves completion for the C64',async t=>{
  const shown=[];
  let report,finish;
  const {mail,link,tick}=fixture(t,{
    open:(_id,_signal,_parameter,callback)=>{
      report=callback;
      return new Promise(resolve=>{finish=resolve;});
    },
    writeProgress:async percent=>shown.push(percent)
  });
  mail[4]=4;mail[5]=8;mail[6]=1;mail[12]=67;
  await link.start();await tick();
  report(165,300);await tick();await tick();
  report(300,300);await tick();
  finish(0);await tick();
  assert.deepEqual(shown,[0,55,99]);
  assert.equal(mail[7],1);
});

test('direct PCM start waits for the new load receipt before opening the player',async t=>{
  const {mail,link,tick,calls}=fixture(t,{timeout:1000});
  mail[4]=4;mail[11]=0;
  await link.start();await tick();
  const keys=[],commands=[];
  const job=link.startPcm({
    program:()=>assert.fail('resident OS must be reused'),confirmed:false,signal:new AbortController().signal,errors:{},
    press:async key=>{
      keys.push(key);
      if(key==='2'){mail[11]=4;mail[12]=66;mail[6]=mail[7]=3;}
      if(key===' ')mail[11]=6;
    },
    load:async code=>{commands.push(code);if(code===1)mail[11]=1;},
  });
  for(let i=0;i<20;i++)await tick();
  assert.deepEqual(commands,[1,65]);assert.deepEqual(keys,['2']);
  mail[6]=mail[7]=4;
  for(let i=0;i<20;i++)await tick();
  assert.equal(await job,'playing');assert.deepEqual(keys,['2',' ']);assert.equal(calls.runs,0);
});
