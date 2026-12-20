'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

// Run the actual main entry point with a controllable macOS launch sequence.
// No profile, device services or network requests are needed for this test.
test('macOS activation waits for startup and reopens only a missing window',async()=>{
  let markReady;
  const ready=new Promise(resolve=>{markReady=resolve;});
  const app=Object.assign(new EventEmitter(),{
    getPath:()=>'/test',setPath(){},setName(){},
    requestSingleInstanceLock:()=>true,whenReady:()=>ready
  });
  const windows=[];
  const electron={app,BrowserWindow:{getAllWindows:()=>windows},protocol:{registerSchemesAsPrivileged(){}}};
  const entry={exports:{}};
  const fakeRequire=name=>name==='electron'?electron:name==='node:fs'?{mkdirSync(){}}:
    name.startsWith('./')?{}:require(name);
  fakeRequire.main=entry;
  const file=require.resolve('../src/main.cjs');
  const main=vm.createContext({require:fakeRequire,module:entry,__dirname:path.dirname(file),process:{platform:'darwin'}});
  vm.runInContext(fs.readFileSync(file,'utf8'),main,{filename:file});
  Object.assign(main,{
    applyAboutPanel(){},setMenu(){},pingInstallCounterOnce(){},async startWorldRadio(){},
    createDesktopWindow(){windows.push({});}
  });

  app.emit('activate');
  app.emit('activate');
  assert.equal(windows.length,0,'no session or window before Electron is ready');
  markReady();
  await ready;
  assert.equal(windows.length,1,'startup creates exactly one window');
  app.emit('activate');
  assert.equal(windows.length,1);
  windows.pop();
  app.emit('window-all-closed');
  app.emit('activate');
  app.emit('activate');
  assert.equal(windows.length,1,'reopening from the Dock creates only one window');
  windows.pop();
  vm.runInContext('radioQuitting=true',main);
  app.emit('activate');
  assert.equal(windows.length,0,'activation during shutdown must not reopen the window');
  main.createDesktopWindow=()=>assert.fail('a late menu action must not recreate a closing window');
  main.showAboutFromMenu();
});

test('a stopped radio startup cannot publish a stale address or replace a new start',async()=>{
  const pending=[],published=[],dialogs=[];
  const radio={
    createWorldRadio:()=>({start:async()=>({addresses:[]}),stop:async()=>{}}),
    localAddressForDevice:()=>new Promise(resolve=>pending.push(resolve))
  };
  const file=require.resolve('../src/main.cjs');
  const main=vm.createContext({
    require:name=>name==='electron'?{protocol:{registerSchemesAsPrivileged(){}},dialog:{showMessageBox:win=>dialogs.push(win)}}:
      name==='./i18n/runtime.cjs'?{text:s=>s}:
      name==='./radio/world-radio.cjs'?radio:name==='./live/vic-session.cjs'?{liveHost:()=>''}:
      name.startsWith('./')?{}:require(name),
    module:{exports:{}},__dirname:path.dirname(file),process:{platform:'darwin'}
  });
  vm.runInContext(fs.readFileSync(file,'utf8'),main,{filename:file});
  main.writeRadioExport=address=>published.push(address);
  const old=main.startWorldRadio();
  await new Promise(setImmediate);
  assert.equal(pending.length,1);
  await main.stopWorldRadio();
  const fresh=main.startWorldRadio();
  let closed=false;
  const status=main.showRadioStatus({isDestroyed:()=>closed});
  await new Promise(setImmediate);
  pending[0]('192.0.2.1');
  await assert.rejects(old,{code:'RADIO_STOPPED'});
  assert.equal(pending.length,2);
  closed=true;
  pending[1]('192.0.2.2');
  assert.equal((await fresh).address,'192.0.2.2');
  await status;
  assert.deepEqual(dialogs,[],'no late status dialog on a closed window');
  assert.deepEqual(published,['192.0.2.2']);
});
