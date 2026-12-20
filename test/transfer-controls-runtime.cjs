'use strict';
// Run with Electron after "npm run check". No device access or user credentials.
const {app,BrowserWindow,session,safeStorage}=require('electron');
const {once}=require('node:events');
const {Readable}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const {setTimeout:wait}=require('node:timers/promises');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'c64-controls-'));
app.setPath('userData',temp);
app.setPath('sessionData',temp);
app.setName('C64 Transfer Controls QA');
safeStorage.isEncryptionAvailable=()=>false;
const {createDesktopWindow}=require('../src/main.cjs');
const {createServices}=require('../src/services.cjs');
const destination=path.join(temp,'received.dat');
const block=Buffer.alloc(65536,72);
const blocks=64;
const original=Buffer.concat(Array(blocks).fill(block));
let moved=0,uploaded,connections=0;
function ftpFixture(){
  let progress;
  return {
    async access(){connections++;},close(){},
    async list(){return [{name:'Test.dat',size:original.length,isDirectory:false}];},
    trackProgress(fn){progress=fn;},
    async uploadFrom(input){
      const parts=[];
      moved=0;progress({bytes:0});
      for await(const part of input){
        await wait(35);
        parts.push(part);moved+=part.length;progress({bytes:moved});
      }
      uploaded=Buffer.concat(parts);
    },
    async downloadTo(output,name){
      if(name.endsWith('/TestUpload.dat')){
        assert(uploaded.length>0&&uploaded.length<original.length);
        await pipeline(Readable.from([uploaded]),output);
        return;
      }
      moved=0;progress({bytes:0});
      async function* data(){
        for(let i=0;i<blocks;i++){
          await wait(35);yield block;
          moved+=block.length;progress({bytes:moved});
        }
      }
      await pipeline(Readable.from(data()),output);
    }
  };
}
async function until(fn){
  for(let i=0;i<130;i++){if(await fn())return;await wait(45);}
  throw Error('Condition failed: '+fn.toString());
}
async function run(){
  await app.whenReady();
  const partition='test-mini-controls';
  session.fromPartition(partition).webRequest.onBeforeRequest((d,cb)=>cb({cancel:!['app:','data:','blob:'].includes(new URL(d.url).protocol)}));
  const services=createServices({ftpFactory:ftpFixture,pauseGraceMs:200,httpRequest:async()=>{throw Error('Network disabled');}});
  const owner=createDesktopWindow({services,partition,chooseSave:async()=>({filePath:destination,canceled:false}),
    persistBounds:false,vicWifi:null,width:960,height:680});
  const js=code=>owner.webContents.executeJavaScript(code);
  await once(owner.webContents,'did-finish-load');
  await js("localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false}));");
  const loaded=once(owner.webContents,'did-finish-load');owner.webContents.reload();await loaded;
  await until(()=>js("!!document.querySelector('.cc-module-nav')"));
  await js(`{
    const root=document.createElement('div');root.id='controls-test';document.querySelector('.c64-root').append(root);
    function Fixture(){
      const [connection,setConnection]=useState({state:'ONLINE'});
      const [transferView,setTransferView]=useState(false);
      window.setTestView=setTransferView;
      return React.createElement(UltimateFileManager,{ultimateHost:'127.0.0.1',active:true,connection,onConnectionChange:setConnection,transferView});
    }
    ReactDOM.createRoot(root).render(React.createElement(Fixture));true;
  }`);
  const mini=()=>BrowserWindow.getAllWindows().find(w=>w!==owner);
  const read=code=>mini().webContents.executeJavaScript(code);
  for(const direction of ['download','upload']){
    for(const mode of direction==='upload'?['resume','cancel','next']:['resume','cancel']){
      await js('window.setTestView('+(direction==='upload')+')');
      if(direction==='download'){
        await until(()=>js("!!document.querySelector('#controls-test .dw-file-row button:last-child:enabled')"));
        await js("document.querySelector('#controls-test .dw-file-row button:last-child').click();true");
      }else{
        await until(()=>js("!!document.querySelector('#controls-test .dw-transfer-intro input[type=file]')"));
        await js(`{
          const input=document.querySelector('#controls-test .dw-transfer-intro input[type=file]');
          const data=new DataTransfer();
          data.items.add(new File([new Uint8Array(${original.length}).fill(72)],'TestUpload.dat'));
          if(${mode==='next'})data.items.add(new File([new Uint8Array(${original.length}).fill(72)],'Following.dat'));
          input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));true;
        }`);
      }
      const open=direction==='download'?'.dw-queue-actions button:first-child':'.dw-transfer-setup > button';
      await until(()=>js("!!document.querySelector('#controls-test .dw-transfer-row[data-state="+direction+"ing]')"));
      await until(()=>moved>0&&moved<original.length);
      await js("document.querySelector('#controls-test "+open+"').click();true");
      await until(()=>mini()?.isVisible() && owner.isMinimized());
      const prop=(child,expression)=>read("document.querySelector('#"+direction+" ."+child+"')."+expression);
      await until(()=>prop('actions','hidden===false'));
      assert.deepEqual(mini().getSize(),[448,82]);
      const act=async button=>{await prop(button,'click();true');};
      if(mode==='next'){
        uploaded=undefined;
        const cancelled=()=>js("document.querySelectorAll('#controls-test .dw-transfer-row[data-state=cancelled]').length");
        const previous=await cancelled();
        // A pointer press on the old job must not cancel the next job if the
        // keyboard cancels the first one before the mouse is released.
        await prop('cancel',"dispatchEvent(new PointerEvent('pointerdown'))");
        await act('cancel');
        await until(()=>prop('cancel',"title.includes('Following.dat')"));
        await prop('cancel',"dispatchEvent(new MouseEvent('click',{detail:1}))");
        await until(()=>!!uploaded);
        assert.deepEqual(uploaded,original);
        assert.equal(await cancelled(),previous+1);
        assert(mini().isVisible()&&owner.isMinimized());
        console.log('PASS cancel current upload only, ignore stale click and finish next file');
        await read("document.querySelector('.expand').click();true").catch(()=>{});
        await until(()=>!mini()&&!owner.isMinimized());
        continue;
      }
      await act('toggle');
      await until(()=>prop('rate',"textContent==='Paused'"));
      await wait(130);
      const frozen=moved;
      const beforeResume=connections;
      await wait(240);
      assert.equal(moved,frozen,'bytes must stop while paused');
      assert(await prop('eta','hidden'));
      assert(await prop('toggle',"title.startsWith('Resume transfer')"));
      if(mode==='cancel'){
        await act('cancel');
        await until(()=>prop('status',"textContent==='Cancelled'"));
        assert.deepEqual(fs.readFileSync(destination),original);
        assert(!fs.readdirSync(temp).some(n=>n.startsWith('.c64-download-')));
      }else{
        await act('toggle');
        await until(()=>connections>beforeResume);
        await until(()=>moved>frozen);
        await until(()=>prop('status',"textContent==='"+(direction==='upload'?'Uploaded':'Downloaded')+"'"));
        assert.deepEqual(direction==='upload'?uploaded:fs.readFileSync(destination),original);
      }
      assert(mini().isVisible()&&owner.isMinimized());
      assert(await prop('actions','hidden'));
      console.log('PASS',direction,'pause and',mode==='cancel'?'cancel':'resume and verify bytes');
      await read("document.querySelector('.expand').click();true").catch(()=>{});
      await until(()=>!mini()&&!owner.isMinimized());
    }
  }
  owner.destroy();
}
const timer=setTimeout(()=>app.exit(1),45000);
run().then(()=>{clearTimeout(timer);app.exit(0);},err=>{console.error(err);app.exit(1);});
