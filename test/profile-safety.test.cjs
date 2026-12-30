'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {EventEmitter}=require('node:events');
const filename=require.resolve('../src/main.cjs');
const source=fs.readFileSync(filename,'utf8');

function isolated(t,{packaged=false,custom='',consent=false,available=true,denyDelete=false}={}){
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'c64-test-profile-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const app=Object.assign(new EventEmitter(),{
    commandLine:{getSwitchValue:()=>custom?folder:''},getPath:()=>folder,
    setPath(){},setName(){},requestSingleInstanceLock:()=>true,isPackaged:packaged,
    whenReady:()=>Promise.resolve(),
  });
  if(consent)fs.writeFileSync(path.join(folder,'install-counter-consent.json'),'{"allowed":true}');
  const safeStorage={isEncryptionAvailable:()=>available,encryptString:v=>Buffer.from(v.split('').reverse().join('')),
    decryptString:b=>b.toString().split('').reverse().join('')};
  const fakeFs=denyDelete?{...fs,unlinkSync(){throw Object.assign(Error('test'),{code:'EACCES'});}}:fs;
  const entry={exports:{}};
  const shim=name=>name==='electron'?{app,safeStorage,protocol:{registerSchemesAsPrivileged(){}}}:
    name==='node:fs'?fakeFs:name==='./update/loader.cjs'?{finishUpdate(){}}:name.startsWith('./')?{}:require(name);
  shim.main=entry;
  const context=vm.createContext({process:{platform:'win32'},require:shim,module:entry,__dirname:path.dirname(filename),Buffer});
  // Only the isolated profile is writable. Suppress the native drop module in this fixture.
  vm.runInContext(source.replace('    initializeArchiveDrop();',''),context,{filename});
  const events=[];
  Object.assign(context,{applyAboutPanel(){},setMenu(){},createDesktopWindow(){},async startWorldRadio(){},
    pingInstallCounterOnce(){events.push('first-start');}});
  return {events,context,folder};
}
test('first-start events are suppressed for development and explicit QA profiles',async t=>{
  for(const [packaged,custom,consent,count] of [[false,false,true,0],[true,true,true,0],[true,false,false,0],[true,false,true,1]]){
    const fixture=isolated(t,{packaged,custom,consent});
    await new Promise(setImmediate);
    assert.equal(fixture.events.length,count);
  }
});
test('password handling refuses a plaintext fallback, preserves the other key and reports removal failure',t=>{
  const no=isolated(t,{available:false});
  assert.throws(()=>no.context.updateCredential('rest','sample'),/unavailable/);
  assert.ok(!fs.existsSync(path.join(no.folder,'credentials.enc.json')));
  const {context,folder}=isolated(t);
  context.updateCredential('rest','mock-secret');
  context.updateCredential('ftp','mock-ftp');
  const file=path.join(folder,'credentials.enc.json');
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/mock-secret|mock-ftp/);
  context.updateCredential('rest','');
  assert.equal(context.readCredentials().ftp,'mock-ftp');
  context.updateCredential('ftp','');
  assert.ok(!fs.existsSync(file));
  const blocked=isolated(t,{denyDelete:true});
  blocked.context.updateCredential('rest','mock');
  assert.throws(()=>blocked.context.updateCredential('rest',''),/could not be removed/);
});
