'use strict';
// Run with Electron after "npm run build". No Ultimate or stored profile needed.
const {app,BrowserWindow,session,safeStorage}=require('electron');
const {once}=require('node:events');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {setTimeout:wait}=require('node:timers/promises');
const output=fs.mkdtempSync(path.join(os.tmpdir(),'c64-mini-'));
const profile=path.join(output,'profile');
fs.mkdirSync(profile);
app.setPath('userData',profile);
app.setPath('sessionData',profile);
app.setName('C64 Transfer QA');
safeStorage.isEncryptionAvailable=()=>false;
const {createDesktopWindow}=require('../src/main.cjs');
const deadline=setTimeout(()=>{console.error('Timeout');app.exit(1);},35000);
const evaluate=(win,code)=>win.webContents.executeJavaScript(code);
async function until(fn){
  for(let i=0;i<80;i++){if(await fn())return;await wait(60);}
  throw Error('Condition failed: '+fn.toString());
}
async function run(){
  await app.whenReady();
  console.log(output);
  const partition='test-mini';
  const services={handleRequest:async()=>{throw Error('Network disabled');},
    uploadFile:async()=>{throw Error('Network disabled');},downloadFile:async()=>{throw Error('Network disabled');}};
  session.fromPartition(partition).webRequest.onBeforeRequest((d,cb)=>cb({cancel:!['app:','data:','blob:'].includes(new URL(d.url).protocol)}));
  const owner=createDesktopWindow({services,persistBounds:false,partition,width:960,height:680});
  await once(owner.webContents,'did-finish-load');
  const js=code=>evaluate(owner,code);
  await js(`localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');
    localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,startPage:'transfers'}));`);
  const loaded=once(owner.webContents,'did-finish-load');
  owner.webContents.reload();await loaded;
  await until(()=>js("!!document.querySelector('.dw-transfer-setup')"));
  const button=".dw-transfer-setup > button";
  const getMini=()=>BrowserWindow.getAllWindows().find(w=>w!==owner);
  const open=async()=>{
    await until(()=>js(`!!document.querySelector('${button}:enabled')`));
    await js(`document.querySelector('${button}').click()`);
    await until(()=>getMini()?.isVisible() && owner.isMinimized());
    const window=getMini();
    await until(()=>evaluate(window,"document.querySelector('#upload .label')?.textContent==='Uploads'"));
    return window;
  };
  const capture=async (win,name)=>{
    await wait(140);
    const image=await win.webContents.capturePage();
    assert(!image.isEmpty());
    fs.writeFileSync(path.join(output,name+'.png'),image.toPNG());
  };
  const send=items=>js(`window.c64Desktop.updateTransferMini(transferMiniSnapshot(${JSON.stringify(items)}))`);
  const returned=async()=>until(()=>!getMini() && !owner.isMinimized() && owner.isVisible());
  await capture(owner,'center');
  const mini=await open();
  assert(mini.isAlwaysOnTop());
  assert.deepEqual(mini.getSize(),[448,82]);
  assert.equal(await evaluate(mini,'typeof window.c64Desktop'),'undefined');
  assert.equal(await evaluate(mini,'document.querySelectorAll(".row").length'),2);
  assert.equal(await evaluate(mini,'document.body.scrollHeight<=innerHeight && document.body.scrollWidth<=innerWidth'),true);
  const times=()=>evaluate(mini,`Array.from(document.querySelectorAll('.eta'),node=>node.hidden?'':node.textContent.trim())`);
  assert.deepEqual(await times(),['','']);
  assert.deepEqual(await js('[-1,0,0.2,59.2,3599,3600,3661,360000,null,NaN,Infinity].map(formatTransferEta)'),
    ['','','00:01','01:00','59:59','1:00:00','1:01:01','>99 h','','','']);
  await capture(mini,'idle');
  const jobs=[
    {direction:'upload',status:'done',targetName:'Tools.d64',size:256,bytes:256},
    {direction:'upload',controlId:crypto.randomUUID(),status:'uploading',targetName:'Neon City.d81',size:819200,bytes:507904,speed:122880,eta:311296/122880},
    {direction:'download',status:'waiting',targetName:'Archiv.d64',size:174848,bytes:0}];
  await send(jobs);
  await until(()=>evaluate(mini,"document.querySelector('#upload progress').value===62"));
  assert.equal(await evaluate(mini,"document.querySelector('#upload .count').textContent"),'1/2');
  assert.deepEqual(await times(),['00:03','']);
  assert.match(await evaluate(mini,"document.querySelector('#upload').title"),/Geschätzte Restzeit 00:03/);
  await capture(mini,'upload');
  await send([jobs[0],{...jobs[1],paused:true},jobs[2]]);
  await until(()=>evaluate(mini,"document.querySelector('#upload .rate').textContent==='Pausiert'"));
  assert.deepEqual(await times(),['','']);
  assert.equal(await evaluate(mini,"document.querySelector('#upload progress').value"),62);
  assert(await evaluate(mini,"document.querySelector('#download .actions').hidden"));
  await capture(mini,'paused');
  await send([jobs[0],{...jobs[1],resuming:true,speed:0,eta:null},jobs[2]]);
  await until(()=>evaluate(mini,"document.querySelector('#upload .rate').textContent==='Setze fort…'"));
  assert.deepEqual(await times(),['','']);
  assert(await evaluate(mini,"document.querySelector('#upload .toggle').getAttribute('aria-disabled')==='true' && !document.querySelector('#upload .cancel').disabled"));
  assert.deepEqual(mini.getSize(),[448,82]);
  await capture(mini,'resuming');
  jobs[1].status='done';
  jobs[2]={direction:'folder-download',status:'downloading',targetName:'Sammlung mit langem Namen <b>Test</b>',bytes:2457600,size:0,speed:98304};
  await send(jobs);
  await until(()=>evaluate(mini,"document.querySelector('#download .status').textContent==='2.3 MB'"));
  assert(await evaluate(mini,"document.querySelector('#download progress').hidden && !document.querySelector('.row b')"));
  assert.deepEqual(await times(),['','']);
  await capture(mini,'folder');
  const archive={direction:'download',controlId:crypto.randomUUID(),status:'downloading',targetName:'Archiv.dat',bytes:65536*32,size:174848*32,speed:49152,eta:(174848-65536)*32/49152};
  await send([jobs[1],archive]);
  await until(()=>evaluate(mini,"document.querySelector('#download progress').value===37"));
  assert.deepEqual(await times(),['','01:12']);
  await capture(mini,'download');
  await send([{...jobs[1],status:'failed',targetName:'Abbruch.d64'},archive]);
  await until(()=>evaluate(mini,"document.querySelector('#upload .status').textContent==='Fehlgeschlagen'"));
  assert.deepEqual(await times(),['','01:12']);
  await capture(mini,'error');
  // Stress both fixed-width rows with long filenames, large counters and hour estimates.
  const large=['upload','download'].map(direction=>({direction,status:direction+'ing',controlId:crypto.randomUUID(),
    targetName:'Sehr langer Testname mit Leerzeichen und Umlauten ÄÖÜ.dat',size:81920000000,bytes:40960000000,speed:10240000,eta:4000}));
  await send(large.flatMap(item=>[...Array(123).fill({...item,status:'done'}),item]));
  await until(()=>evaluate(mini,"document.querySelector('#download .time').textContent==='1:06:40'"));
  assert.deepEqual(await times(),['1:06:40','1:06:40']);
  assert.deepEqual(mini.getSize(),[448,82]);
  assert(await evaluate(mini,`document.body.scrollWidth<=innerWidth && document.body.scrollHeight<=innerHeight &&
    [...document.querySelectorAll('.eta,.rate,.status,.time,.count,.actions button')].every(node=>{
      const box=node.getBoundingClientRect();
      return box.width>0 && box.right<=innerWidth && box.bottom<=innerHeight && node.scrollWidth<=node.clientWidth;
    })`));
  await send(large.map(item=>({...item,bytes:item.size})));
  await until(()=>evaluate(mini,"document.querySelector('#upload .status').textContent==='100 %'"));
  assert.deepEqual(await times(),['','']);
  await js("CommandI18n.setLanguage('en',false);document.querySelector('.modern-shell').dataset.theme='paper'");
  await send([large[1]]);
  await until(()=>evaluate(mini,"document.querySelector('#download .eta').getAttribute('aria-label')==='Estimated time remaining 1:06:40'"));
  await capture(mini,'hours');
  await send([{direction:'download',status:'cancelled',targetName:'Test.d64'}]);
  await until(()=>evaluate(mini,"document.body.classList.contains('paper') && document.querySelector('#download .status').textContent==='Cancelled'"));
  assert.deepEqual(await times(),['','']);
  console.log('PASS 448 x 82 window, upload and download ETA, no stale times, long rows, DE and EN');
  await capture(mini,'paper');
  await js("CommandI18n.setLanguage('de',false)");
  await evaluate(mini,'document.querySelector("button").click();true').catch(()=>{});
  await returned();
  console.log('PASS two rows, isolated preload, live progress, unknown size, click restores owner');
  const next=await open();
  await send([{direction:'upload',status:'conflict',targetName:'Conflict.d64'}]);
  await returned();assert(next.isDestroyed());
  console.log('PASS conflicts restore the full window');
  const last=await open();
  owner.restore();
  await returned();assert(last.isDestroyed());
  console.log('PASS restoring from the Dock dismisses the mini window');
  const keyboard=await open();
  keyboard.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});
  await returned();
  console.log('PASS Escape returns to the queue');
  await open();
  owner.destroy();
  await until(()=>BrowserWindow.getAllWindows().length===0);
  console.log('PASS no orphan window');
}
run().then(()=>{clearTimeout(deadline);app.exit(0);},err=>{console.error(err);app.exit(1);});
