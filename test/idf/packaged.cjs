'use strict';
const {chromium}=require('playwright');
const {launchPackaged}=require('../browser/launch-packaged.cjs');
const {font}=require('./vision.cjs'),{screen}=require('./fixture.cjs');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
async function run(){
 const browser=await chromium.launch();
 let banks;
 try{banks=await font(browser);}finally{await browser.close();}
 const data=Array.from(screen(banks,['INSERT DISK 2','PRESS SPACE'],{inverse:true}));
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'idf-packaged-'));
 fs.writeFileSync(path.join(profile,'install-counter.json'),'{"counted":true}');
 const electron=await launchPackaged(process.env.MAC_PACKAGE_EXECUTABLE,profile);
 try{
  const page=await electron.firstWindow();
  await page.waitForFunction(()=>location.protocol==='app:'&&!!window.c64Desktop);
  const meta=await electron.evaluate(({app})=>({name:app.getName(),profile:app.getPath('userData'),arch:process.arch,packaged:app.isPackaged}));
  assert.equal(meta.name,'Cyberpunk C64 Command');assert.ok(meta.packaged);assert.equal(meta.arch,'arm64');assert.equal(meta.profile,profile);
  const detected=await page.evaluate(({data,banks})=>new Promise((resolve,reject)=>{
    const w=new Worker('idf-worker.js');
    w.onerror=e=>reject(Error(e.message));
    const timer=setTimeout(()=>reject(Error('worker timeout')),4000);
    w.onmessage=({data:reply})=>{
      if(reply.kind==='init')w.postMessage({kind:'scan',h:272,seq:7,bytes:new Uint8Array(data),patterns:[]});
      else{clearTimeout(timer);w.terminate();resolve(reply.prompt);}
    };
    w.postMessage({kind:'init',banks});
  }),{data,banks});
  assert.equal(detected.id,'disk-2');assert.equal(detected.key,'SPACE');
  console.log('PASS arm64 main application with isolated QA profile and worker under app://command CSP, inverted Disk 2 and SPACE');
 }finally{
  await electron.evaluate(({app})=>{setTimeout(()=>app.quit(),50);return true;}).catch(()=>{});
  await electron.close();fs.rmSync(profile,{recursive:true,force:true});
 }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
