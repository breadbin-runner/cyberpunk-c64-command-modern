'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {compareVersions, releaseCandidate, checkForUpdates, createUpdateAction, RELEASES_URL} = require('../src/updates.cjs');
function release(version, extra = {}) {
  const tag = `v${version}`, name = `Cyberpunk-C64-Command-${version}-Windows-x64-Setup.exe`;
  return {tag_name:tag, draft:false, prerelease:version.includes('-'), published_at:'2026-10-25T12:00:00Z', body:'Changes',
    assets:[{name, state:'uploaded', size:100, browser_download_url:`${RELEASES_URL}/download/${tag}/${name}`}], ...extra};
}
const fetchList = list => async () => new Response(JSON.stringify(list));
test('3.12.2 stable installer upgrades the working beta and the previous stable version',async()=>{
  const version='3.12.2';
  for(const installed of ['3.12.1','3.12.2-beta.5']){
    const result=await checkForUpdates(installed,{fetch:fetchList([release(version)])});
    assert.equal(result.status,'available');assert.equal(result.latest.version,version);
    assert.ok(result.latest.downloadURL.endsWith(`/Cyberpunk-C64-Command-${version}-Windows-x64-Setup.exe`));
  }
  assert.equal((await checkForUpdates(version,{fetch:fetchList([release(version)])})).status,'current');
});
test('numeric versions and stable/beta precedence', () => {
  for (const [higher, lower] of [['3.12.10','3.12.9'],['3.12.2','3.12.2-beta.10'],['3.12.2-beta.10','3.12.2-beta.2'],['3.13.0-beta.1','3.12.2']]) {
    assert.equal(compareVersions(higher, lower),1); assert.equal(compareVersions(lower,higher),-1);
  }
  assert.equal(compareVersions('v3.12.2','3.12.2'),0);
  for (const bad of ['3.12','3.12.2-rc.1','3.012.2','3.12.2-beta.01','9999999999999999999.0.0']) assert.throws(()=>compareVersions(bad,'3.12.1'));
});
test('stable channel ignores beta, drafts and missing Windows artifacts; sorts by version', async () => {
  const result=await checkForUpdates('3.12.1',{fetch:fetchList([release('3.12.20-beta.1'),release('3.12.3',{draft:true}),release('3.12.10'),release('3.12.11',{assets:[]}),release('3.12.2')])});
  assert.equal(result.latest.version,'3.12.10'); assert.equal(result.status,'available');
});
test('beta channel can advance to a stable release and will not downgrade', async () => {
  assert.equal((await checkForUpdates('3.12.2-beta.2',{fetch:fetchList([release('3.12.2')])})).status,'available');
  assert.equal((await checkForUpdates('3.12.3-beta.1',{fetch:fetchList([release('3.12.2')])})).status,'current');
});
test('untrusted download targets and inconsistent prerelease flags are rejected', () => {
  const item=release('3.12.2'); item.assets[0].browser_download_url='https://evil.test/Setup.exe';
  assert.equal(releaseCandidate(item,false),null);
  assert.equal(releaseCandidate(release('3.12.2',{prerelease:true}),true),null);
  assert.equal(releaseCandidate(release('3.12.2-beta.1',{prerelease:false}),true),null);
  assert.equal(releaseCandidate(release('3.12.2',{published_at:null}),true),null);
});
test('pagination follows pages rather than assuming chronological version order', async () => {
  let calls=0;
  const result=await checkForUpdates('3.12.1',{fetch:async(url, options)=>{
    assert.equal(options.redirect,'error'); assert.ok(options.signal); calls++;
    assert.match(url,new RegExp(`page=${calls}$`));
    return new Response(JSON.stringify(calls===1 ? Array.from({length:100},()=>release('3.12.1')) : [release('3.12.2')]));
  }});
  assert.equal(calls,2); assert.equal(result.latest.version,'3.12.2');
});
test('empty, incomplete and failed responses cannot masquerade as current', async () => {
  assert.equal((await checkForUpdates('3.12.1',{fetch:fetchList([])})).status,'no-release');
  for (const response of [new Response('[]',{status:403}),new Response('{}'),new Response('broken'),new Response('x'.repeat(4*1024*1024+1))]) {
    await assert.rejects(checkForUpdates('3.12.1',{fetch:async()=>response}));
  }
  await assert.rejects(checkForUpdates('3.12.1',{fetch:fetchList(Array.from({length:100},()=>release('3.12.1')))}),/too-long/);
});
test('user choices open only the selected download or notes; cancelling opens nothing', async () => {
  for (const response of [0,1,2]) {
    const opened=[], boxes=[];
    const latest=releaseCandidate(release('3.12.2'),false);
    const show=createUpdateAction({app:{getVersion:()=> '3.12.1'}, language:()=> 'de',
      dialog:{showMessageBox:async options=>{boxes.push(options);return {response};}},shell:{openExternal:async url=>opened.push(url)},
      check:async()=>({status:'available',latest,currentVersion:'3.12.1',betaChannel:false})});
    assert.deepEqual(opened,[]); await show();
    assert.equal(boxes[0].cancelId,2); assert.match(boxes[0].detail,/Übertragungen/);
    assert.deepEqual(opened,response===2?[]:[response===0?latest.downloadURL:latest.releaseURL]);
  }
});
test('repeated clicks share a single check and errors are recoverable', async () => {
  let calls=0; const boxes=[],busy=[];
  let finish; const wait=new Promise(resolve=>{finish=resolve;});
  const show=createUpdateAction({app:{getVersion:()=> '3.12.1'},language:()=> 'en',onBusy:b=>busy.push(b),
    dialog:{showMessageBox:async o=>{boxes.push(o);return {response:0};}},shell:{openExternal:async()=>{throw Error('must not open');}},
    check:async()=>{calls++;await wait;throw Error('offline');}});
  const first=show(),second=show(); assert.equal(first,second); finish(); await first;
  assert.equal(calls,1); assert.equal(boxes[0].type,'warning'); assert.deepEqual(busy,[true,false]);
  await show(); assert.equal(calls,2);
});
