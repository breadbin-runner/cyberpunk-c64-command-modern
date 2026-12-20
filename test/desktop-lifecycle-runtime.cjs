'use strict';
// Electron regression test with a temporary profile and a simulated keyboard.
const {app,BrowserWindow,safeStorage}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {once}=require('node:events');
const {setImmediate:nextTurn}=require('node:timers/promises');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'c64-window-test-'));
app.setPath('userData',profile);
app.setPath('sessionData',profile);
safeStorage.isEncryptionAvailable=()=>false;
app.on('window-all-closed',()=>{});
const {createDesktopWindow}=require('../src/main.cjs');
const errors=[];
const record=error=>{errors.push(error.message);console.error(error);};
process.on('uncaughtException',record);
process.on('unhandledRejection',record);
const deadline=setTimeout(()=>{console.error('Timeout');app.exit(1);},20000);
const blocked=async()=>{throw Error('Network disabled for this test');};
const open=(handleRequest=blocked)=>createDesktopWindow({
  show:false,persistBounds:false,partition:'test-lifecycle',vicWifi:null,
  services:{handleRequest,uploadFile:blocked,downloadFile:blocked}
});

async function closeDuringRelease(mode){
  const releasing=Promise.withResolvers(),resume=Promise.withResolvers();
  let releases=0;
  const win=open(async request=>{
    if(!request.url.endsWith('/v1/machine:input'))return blocked();
    if(request.method==='POST'&&JSON.parse(request.body).events[0].transition==='release'){
      releases++;
      releasing.resolve();
      await resume.promise;
    }
    return {status:200,body:JSON.stringify({keyboard:{inputs:[]}})};
  });
  await once(win.webContents,'did-finish-load');
  await win.webContents.executeJavaScript(`(async()=>{
    const id=await window.c64Desktop.liveKeyboard('start',{host:'http://keyboard.invalid',password:''});
    await window.c64Desktop.liveKeyboard('input',{id,source:'KeyA',keys:['a']});
  })()`);
  const quit=mode==='quit'||mode==='cancel';
  const closed=once(win,'closed');
  const quitting=mode==='quit'&&new Promise(resolve=>app.once('will-quit',event=>{
    event.preventDefault(); // keep the test runner alive for the final assertions
    resolve();
  }));
  if(quit)app.quit();
  else win.close();
  await releasing.promise;
  assert.ok(!win.isDestroyed());
  if(mode==='force')win.destroy();
  else if(quit)app.quit();
  else win.close();
  await nextTurn();
  const closedEarly=win.isDestroyed();
  const cancelled=mode==='cancel'&&new Promise(resolve=>win.once('close',event=>{
    event.preventDefault();
    resolve();
  }));
  resume.resolve();
  if(cancelled){
    await cancelled;
    await nextTurn();
    assert.ok(!win.isDestroyed(),'quit must respect a cancelled close');
    win.close();
  }
  await closed;
  await nextTurn();
  assert.equal(closedEarly,mode==='force','a second close must wait for the pending key release');
  assert.equal(releases,1);
  if(quit)await quitting;
}

async function run(){
  await app.whenReady();
  open().destroy(); // before the initial loadURL microtask
  await nextTurn();
  await closeDuringRelease('force');
  await closeDuringRelease('repeat');
  await closeDuringRelease('cancel');
  await closeDuringRelease('quit');
  assert.deepEqual(errors,[]);
  assert.equal(BrowserWindow.getAllWindows().length,0);
  console.log('PASS immediate destruction, forced and repeated close, cancelled and full quit during keyboard release');
}
run().then(()=>{clearTimeout(deadline);app.exit(0);},err=>{console.error(err);app.exit(1);});
