'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');

/* Loads main.cjs the way about-panel.test.cjs does, with a fake 'electron'
 * and a real temp directory standing in for userData, so the counter's
 * once-per-install file actually gets read and written. The empty
 * INSTALL_COUNTER_URL placeholder is substituted for a test URL so the
 * counter logic is exercised without needing a real Worker - the source
 * substitution is the only difference from how the shipped file runs. */
function loadMain({url = 'https://counter.example/test', fetchImpl, consent=true, packaged=true, profileOverride='' } = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-counter-'));
  if(consent!==null)fs.writeFileSync(path.join(userDataDir,'install-counter-consent.json'),JSON.stringify({allowed:consent}));
  const calls = [];
  const app = {
    isPackaged:packaged,commandLine:{getSwitchValue:()=>profileOverride},
    getVersion: () => '4.0.0-beta.1',
    setAboutPanelOptions: () => {},
    getPath: name => name === 'userData' ? userDataDir : os.tmpdir(),
  };
  const entry = {exports: {}};
  const fakeRequire = name => name === 'electron' ? {app,BrowserWindow:{getAllWindows:()=>[]}, protocol: {registerSchemesAsPrivileged() {}}} :
    name.startsWith('./') || name.startsWith('../') ? {} : require(name);
  let source = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  // Substitute whatever URL is configured (empty in the repo default, a real
  // Worker URL once deployed) with the test's own - so these tests exercise
  // the counter logic regardless of what the shipped file happens to hold.
  const urlLine = /const INSTALL_COUNTER_URL = '[^']*';/;
  if (!urlLine.test(source)) throw new Error('INSTALL_COUNTER_URL declaration not found as expected');
  source = source.replace(urlLine, `const INSTALL_COUNTER_URL = ${JSON.stringify(url)};`);
  const fetchCalls = [];
  const sandboxFetch = async (requestUrl, options) => {
    fetchCalls.push({url: requestUrl, method: options?.method || 'GET'});
    return fetchImpl ? fetchImpl(requestUrl, options) : {ok: true, json: async () => ({count: 1})};
  };
  vm.runInNewContext(source, {require: fakeRequire, module: entry, __dirname: path.join(__dirname, '../src'), process, AbortSignal, fetch: sandboxFetch});
  return {...entry.exports, userDataDir, fetchCalls, calls};
}

function counterStatePath(userDataDir) { return path.join(userDataDir, 'install-counter.json'); }

test('an empty URL never calls fetch (how the project stands before a Worker is deployed)', async () => {
  const {pingInstallCounterOnce, fetchCalls} = loadMain({url: ''});
  await pingInstallCounterOnce();
  assert.equal(fetchCalls.length, 0);
});

test('a fresh install pings once and remembers that it did', async () => {
  const {pingInstallCounterOnce, fetchCalls, userDataDir} = loadMain();
  await pingInstallCounterOnce();
  assert.equal(fetchCalls.length, 1);
  assert.match(fetchCalls[0].url, /\/increment$/);
  assert.equal(fetchCalls[0].method, 'POST');
  const state = JSON.parse(fs.readFileSync(counterStatePath(userDataDir), 'utf8'));
  assert.equal(state.counted, true);
});

test('a second launch does not ping again', async () => {
  const {pingInstallCounterOnce, fetchCalls, userDataDir} = loadMain();
  fs.writeFileSync(counterStatePath(userDataDir), JSON.stringify({counted: true}));
  await pingInstallCounterOnce();
  assert.equal(fetchCalls.length, 0);
});

test('a failed request is not remembered as counted, so a later launch retries', async () => {
  const {pingInstallCounterOnce, fetchCalls, userDataDir} = loadMain({
    fetchImpl: async () => { throw new Error('offline'); },
  });
  await pingInstallCounterOnce();
  assert.equal(fetchCalls.length, 1);
  assert.equal(fs.existsSync(counterStatePath(userDataDir)), false);
});

test('a non-ok response is also not remembered as counted', async () => {
  const {pingInstallCounterOnce, userDataDir} = loadMain({
    fetchImpl: async () => ({ok: false, json: async () => ({})}),
  });
  await pingInstallCounterOnce();
  assert.equal(fs.existsSync(counterStatePath(userDataDir)), false);
});

test('the configured Worker URL is a real https address, not a leftover placeholder', () => {
  // Guards against the URL being half-filled or accidentally reverted: if a
  // counter is configured at all, it has to be a usable https address.
  const source = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  const match = /const INSTALL_COUNTER_URL = '([^']*)';/.exec(source);
  assert.ok(match, 'INSTALL_COUNTER_URL declaration not found');
  const url = match[1];
  if (url === '') return;  // no counter configured - a valid state
  assert.match(url, /^https:\/\/[^/]+$/, 'must be an https origin with no trailing path or slash');
});

test('GET and POST silently abort after five seconds, leaving no counted flag',async()=>{
  const started=Date.now();
  const {readInstallCount,pingInstallCounterOnce,userDataDir,fetchCalls}=loadMain({
    fetchImpl:(_url,{signal})=>new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
    })
  });
  let timer;
  try{
    const [count]=await Promise.race([Promise.all([readInstallCount(),pingInstallCounterOnce()]),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('missing timeout')),8500);})]);
    assert.equal(count,null);assert.ok(Date.now()-started>=4900);
    assert.deepEqual(fetchCalls.map(c=>c.method),['GET','POST']);
    assert.equal(fs.existsSync(counterStatePath(userDataDir)),false);
  }finally{clearTimeout(timer);}
});

test('read-only count accepts zero, rejects invalid values and blocks redirects',async()=>{
  for(const value of [0,45,-1,1.25,Number.MAX_SAFE_INTEGER+1,'9']){
    let options;
    const {readInstallCount,fetchCalls}=loadMain({fetchImpl:async(url,params)=>{
      options=params;return {ok:true,json:async()=>({count:value})};
    }});
    assert.equal(await readInstallCount(),[0,45].includes(value)?value:null);
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    assert.equal(fetchCalls.length,1);assert.equal(fetchCalls[0].method,'GET');
  }
});

test('absent, denied, malformed and stale profiles never contact the counter',async()=>{
  for(const consent of [null,false,'true',1]){
    const f=loadMain({consent});
    assert.equal(f.readCounterConsent(),false);
    assert.equal(await f.readInstallCount(),null);
    await f.pingInstallCounterOnce();
    fs.writeFileSync(counterStatePath(f.userDataDir),'{"counted":true}');
    fs.writeFileSync(path.join(f.userDataDir,'install-counter-consent.json'),'{bad');
    assert.equal(await f.readInstallCount(),null);
    assert.equal(f.saveCounterConsent('yes'),false);
    assert.deepEqual(f.fetchCalls,[]);
  }
});

test('one POST on explicit approval, no duplicate on concurrent launch or re-enabling, GET only while allowed',async()=>{
  const f=loadMain({consent:null});
  assert.equal(f.saveCounterConsent(true),true);
  await Promise.all([f.pingInstallCounterOnce(),f.pingInstallCounterOnce()]);
  assert.equal(await f.readInstallCount(),1);
  assert.equal(f.saveCounterConsent(false),true);
  assert.equal(await f.readInstallCount(),null);
  await f.pingInstallCounterOnce();
  assert.equal(f.saveCounterConsent(true),true);
  await f.pingInstallCounterOnce();
  assert.deepEqual(f.fetchCalls.map(c=>c.method),['POST','GET']);
  assert.ok(JSON.parse(fs.readFileSync(counterStatePath(f.userDataDir))).counted);
});

test('offline opt-in retries only while permitted, without payload or credentials',async()=>{
  let sends=0;
  const f=loadMain({consent:false,fetchImpl:async(_url,params)=>{
    sends++;assert.equal(params.body,undefined);assert.equal(params.credentials,'omit');
    assert.equal(params.redirect,'error');return {ok:sends===2};
  }});
  f.saveCounterConsent(true);await f.pingInstallCounterOnce();
  assert.equal(sends,1);f.saveCounterConsent(false);await f.pingInstallCounterOnce();
  assert.equal(sends,1);f.saveCounterConsent(true);await f.pingInstallCounterOnce();
  assert.equal(sends,2);assert.ok(fs.existsSync(counterStatePath(f.userDataDir)));
});

test('explicit profiles and development never post even after opt-in',async()=>{
  for(const options of [{packaged:false},{profileOverride:'qa'}]){
    const f=loadMain({...options,consent:null});f.saveCounterConsent(true);
    await f.pingInstallCounterOnce();assert.deepEqual(f.fetchCalls,[]);
  }
});
test('withdrawing consent discards any pending count response',async()=>{
  let release;
  const f=loadMain({fetchImpl:()=>new Promise(resolve=>{release=resolve;})});
  const pending=f.readInstallCount();f.saveCounterConsent(false);
  release({ok:true,json:async()=>({count:93})});assert.equal(await pending,null);
});
