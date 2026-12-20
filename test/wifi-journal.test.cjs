'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {wifiJournal,offerRecovery}=require('../src/live/wifi-journal.cjs');
const {monitor}=require('../src/live/wifi-session.cjs');
const {fixture}=require('./live/wifi-fixture.cjs');

function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'c64-wifi-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'live-wifi-test-64.json');
  const current=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  const journal=wifiJournal(dir,'TEST-64');
  const restarted=(id='test-64')=>wifiJournal(dir,id,{running:()=>false});
  return {journal,dir,file,current,restarted};
}
function run(d,journal,options={}){
  return monitor({host:'c64-test',deviceId:'test-64',signal:new AbortController().signal,
    open:async()=>d,restore:d.restored,preferLan:false,journal,emit(){},wait:async()=>{},
    video:async(wire,stats)=>{stats.stopped=true;},...options});
}
test('Start reserves before opening the menu and persists a verified pause before Disable',async t=>{
  const {journal,file,current}=setup(t);
  const d=fixture({opened:false,page:'home',cursor:13});
  const toggle=d.toggle,key=d.key;
  let reserved=false,armed=false;
  d.toggle=async()=>{
    if(!reserved){const a=current();assert.equal(a.step,'inspect');assert.equal(a.menuBefore,'geschlossen');
      assert.equal(a.deviceId,'test-64');assert.ok(Date.parse(a.time));reserved=true;}
    return toggle();
  };
  d.key=async k=>{
    const state=d.state();
    if(k==='ok'&&state.page==='wifi'&&state.row===4){
      const a=current();assert.equal(a.step,'pause');assert.equal(a.page,'home');assert.equal(a.cursor,13);
      assert.equal(a.wifiBefore,true);assert.doesNotMatch(JSON.stringify(a),/pass|ssid|host|path/i);
      if(process.platform!=='win32')assert.equal(fs.statSync(file).mode&0o077,0);
      armed=true;
    }
    await key(k);
  };
  const result=await run(d,journal);
  assert.ok(result.restored&&result.menuRestored&&reserved&&armed);
  assert.equal(fs.existsSync(file),false);
});
test('LAN never uses the menu or journal even with an open menu or a dialog',async t=>{
  const {journal,file}=setup(t);
  for(const dialog of [true,false]){
    const d=fixture({opened:true,dialog});
    d.read=async()=>assert.fail('The LAN path may not inspect the menu');
    const result=await run(d,journal,{preferLan:true});
    assert.ok(result.untouched&&result.stopped);assert.deepEqual(d.events,[]);assert.deepEqual(d.keys,[]);
    assert.equal(fs.existsSync(file),false);
  }
});
test('No write access, lost confirmation, inspection cancellation and already disabled Wi-Fi',async t=>{
  const {journal,file,dir,restarted}=setup(t);
  let d=fixture({opened:false});
  assert.equal((await run(d,wifiJournal(path.join(dir,'missing'),'test-64'))).wifiError,'VIC_JOURNAL');
  assert.deepEqual(d.events,[]);
  d=fixture({wifi:false});
  await run(d,journal);assert.equal(fs.existsSync(file),false);assert.equal(d.state().wifi,false);
  const ctrl=new AbortController();d=fixture();
  const key=d.key;d.key=async k=>{await key(k);ctrl.abort();};
  await run(d,restarted(),{signal:ctrl.signal});assert.deepEqual(d.events,[]);assert.equal(fs.existsSync(file),false);
  d=fixture();
  assert.equal((await run(d,restarted(),{restore:async()=>{}})).wifiError,'VIC_RESTORE');
  assert.ok((await restarted().pending()).session);
});
test('Crash, different device, active owner, Later and stale consent never initiate recovery',async t=>{
  const {journal,restarted}=setup(t);
  await journal.begin('geschlossen');
  assert.equal(await restarted().pending(),null);
  await journal.arm({kind:'files',current:4,path:'private'});
  const fail=()=>assert.fail('unexpected action');
  assert.deepEqual(await offerRecovery(journal,fail,fail),{busy:true});
  assert.equal(await offerRecovery(restarted('other-id'),fail,fail),null);
  const review=restarted();
  const old=await review.pending();
  assert.equal(await offerRecovery(review,async()=>false,fail),null);
  assert.deepEqual(await review.pending(),old);
  await assert.rejects(review.begin('offen'),/VIC_JOURNAL/);
  const replace=async()=>{await restarted().begin('offen',old.session);return true;};
  assert.equal(await offerRecovery(review,replace,fail),null);
});
for(const wifi of [false,true])test('Explicit recovery only enables if needed, never starts video, initial Wi-Fi '+wifi,async t=>{
  const {journal,restarted,file}=setup(t);
  await journal.begin('offen');await journal.arm({kind:'wifi',current:3});
  const d=fixture({wifi,opened:false,page:'home',cursor:13});
  const review=restarted();
  const result=await offerRecovery(review,async()=>true,recoverSession=>run(d,review,
    {recoverSession,video:async()=>assert.fail('Recovery must not start a stream')}));
  assert.ok(result.restored&&!result.wifiError);
  assert.deepEqual(d.events,wifi?[]:['open','enable','close']);
  assert.equal(d.state().row,13);assert.equal(fs.existsSync(file),false);
});
test('Wrong identity, unknown firmware or changed menu leaves pending record and never sends Enable',async t=>{
  const {journal,restarted,file}=setup(t);
  await journal.begin('geschlossen');await journal.arm({kind:'home',current:14});
  for(const change of ['identity','firmware','menu']){
    const d=fixture({wrong:change==='menu',wifi:false});
    if(change==='identity')d.target.deviceId='other';
    if(change==='firmware')d.target.firmware='1.2.2';
    const review=restarted();
    const result=await run(d,review,{recoverSession:(await review.pending()).session});
    assert.ok(result.wifiError);assert.deepEqual(d.keys,[]);assert.ok(fs.existsSync(file));
  }
});

test('An interrupted worker leaves a private record readable by the next process',async t=>{
  const {spawnSync}=require('node:child_process');
  const {dir,journal}=setup(t);
  const child=spawnSync(process.execPath,['-e',[
    "const j=require('./src/live/wifi-journal.cjs').wifiJournal(process.argv[1],'test-64');",
    "(async()=>{await j.begin('geschlossen');await j.arm({kind:'home',current:13});process.exit(77);})();"
  ].join('\n'),dir],{cwd:path.resolve(__dirname,'..'),timeout:6000});
  assert.equal(child.status,77,String(child.stderr));
  assert.ok((await journal.pending()).session);
});

test('Reused PID after reboot offers recovery and transfers ownership to this boot',async t=>{
  const {dir,current,file}=setup(t);
  const at=bootTime=>wifiJournal(dir,'test-64',{bootTime,running:pid=>pid===process.pid});
  const first=at(1700000000);
  await first.begin('geschlossen');
  await first.arm({kind:'home',current:4});
  const row=current();
  assert.equal(row.version,2);assert.equal(row.bootTime,1700000000);
  const fail=()=>assert.fail('Busy worker must not be interrupted');
  for(const time of [row.bootTime-3,row.bootTime,row.bootTime+3]){
    assert.deepEqual(await offerRecovery(at(time),fail,fail),{busy:true});
    await assert.rejects(at(time).begin('geschlossen',row.session),/VIC_JOURNAL/);
  }
  const reboot=at(row.bootTime+120);
  assert.deepEqual(await reboot.pending(),{session:row.session});
  await assert.rejects(reboot.begin('geschlossen'),/VIC_JOURNAL/);
  assert.equal(await offerRecovery(reboot,async()=>false,fail),null);
  assert.deepEqual(current(),row);
  await offerRecovery(reboot,async()=>true,async session=>{
    assert.equal(session,row.session);
    await reboot.begin('geschlossen',session);
  });
  assert.notEqual(current().session,row.session);
  assert.equal(current().bootTime,row.bootTime+120);
  assert.deepEqual(await at(row.bootTime+120).pending(),{busy:true});
  await reboot.finish(true);assert.equal(fs.existsSync(file),false);
});
test('Stale inspection with a reused PID does not prevent a new inspection',async t=>{
  const {dir,current}=setup(t);
  await wifiJournal(dir,'test-64',{bootTime:1000}).begin('offen');
  const next=wifiJournal(dir,'test-64',{bootTime:2000});
  assert.equal(await next.pending(),null);
  await next.begin('geschlossen');
  assert.equal(current().bootTime,2000);assert.equal(current().step,'inspect');
  await next.finish(false);
});
test('Legacy journals protect a live PID and migrate on confirmed takeover only',async t=>{
  const {dir,current,file,restarted}=setup(t);
  const legacy={deviceId:'test-64',version:1,step:'pause',wifiBefore:true,pid:process.pid,session:'old'};
  fs.writeFileSync(file,JSON.stringify(legacy),{mode:0o600});
  const live=wifiJournal(dir,'test-64');
  assert.deepEqual(await live.pending(),{busy:true});
  await assert.rejects(live.begin('offen','old'),/VIC_JOURNAL/);
  const review=restarted();
  assert.deepEqual(await review.pending(),{session:'old'});
  await review.begin('offen','old');
  assert.equal(current().version,2);assert.ok(Number.isSafeInteger(current().bootTime));
  assert.deepEqual(await live.pending(),{busy:true});
  await review.finish(true);
});
test('Malformed version 2 boot timestamps do not permit takeover',async t=>{
  const {file,restarted}=setup(t);
  for(const bootTime of [undefined,null,0,-1,'bad',1.25]){
    const row={deviceId:'test-64',version:2,bootTime,step:'pause',wifiBefore:true,pid:11,session:'old'};
    fs.writeFileSync(file,JSON.stringify(row),{mode:0o600});
    await assert.rejects(restarted().pending(),/VIC_JOURNAL/);
    await assert.rejects(restarted().begin('offen','old'),/VIC_JOURNAL/);
    assert.equal(fs.readFileSync(file,'utf8'),JSON.stringify(row));
  }
});
