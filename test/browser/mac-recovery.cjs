'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {launchPackaged}=require('./launch-packaged.cjs');
const {buildHvscIndex}=require('../../src/sid/hvsc.js');
const version=require('../../package.json').version;
assert.ok(path.isAbsolute(process.env.MAC_PACKAGE_EXECUTABLE||''),'Use the executable of an extracted Mac package');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'c64-review-')),profile=path.join(root,'profile'),dir=path.join(root,'music');
fs.mkdirSync(profile);fs.mkdirSync(dir);
fs.writeFileSync(path.join(profile,'install-counter.json'),'{"counted":true}');
const file=path.join(dir,'sample.sid'),other=path.join(root,'other.sid');
fs.writeFileSync(file,Buffer.alloc(124));fs.writeFileSync(other,Buffer.alloc(129));
const journal=path.join(profile,'live-wifi-test-64.json');
fs.writeFileSync(journal,JSON.stringify({deviceId:'test-64',version:1,step:'pause',wifiBefore:true,pid:999999,session:'aborted-local-test'}));
async function stage(first){
 const electron=await launchPackaged(process.env.MAC_PACKAGE_EXECUTABLE,profile);
 try{
  const page=await electron.firstWindow();
  await page.waitForFunction(()=>location.protocol==='app:'&&!!window.c64Desktop);
  await page.evaluate(()=>{localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64tool-ultimate-enabled','false');});
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('.cc-module-nav').waitFor();
  await electron.evaluate(({app,dialog},dir)=>{
    if(!app.isPackaged)throw Error('not packaged');
    globalThis.qa={folders:[],answers:[]};
    dialog.showOpenDialog=async(w,o)=>{
     globalThis.qa.folders.push(o.title);
     return o.properties.includes('createDirectory')?{canceled:true,filePaths:[]}:{canceled:false,filePaths:[dir]};
    };
    dialog.showMessageBox=async(w,o)=>{globalThis.qa.answers.push({buttons:o.buttons,cancel:o.cancelId,defaultId:o.defaultId});return {response:1};};
  },dir);
  if(first){
    const scan=await page.evaluate(async()=>{const h=window.c64Desktop.hvsc;const {root}=await h.choose();return h.scan(root);});
    assert.equal(scan.root,dir);assert.equal(scan.files.length,1);
    const index=buildHvscIndex(scan.files,{root:scan.root});
    assert.equal(await page.evaluate(data=>window.c64Desktop.hvsc.saveIndex(data),index),true);
    for(const action of ['scan','saveIndex'])await assert.rejects(page.evaluate(({data,action})=>
        window.c64Desktop.hvsc[action](action==='scan'?data.root:data),{data:{...index,root},action}),/HVSC/);
    const report=await page.evaluate(async()=>{
      const bridge=window.c64Desktop;
      for(const lang of ['en','de']){
       bridge.setLanguage(lang);
       const selected=await bridge.downloadFolder(crypto.randomUUID(),{},'/SD','SD');
       if(!selected.cancelled)throw Error('Expected cancel');
       for(const id of ['other','test-64']){
         const r=await bridge.checkWifiRecovery(crypto.randomUUID(),'http://ultimate-qa.local','',id,'1.2.1');
         if(!r.ok||r.restored)throw Error('Unexpected action');
       }
      }
      return bridge.version;
    });
    assert.equal(report,version);
    const qa=await electron.evaluate(()=>globalThis.qa);
    assert.deepEqual(qa.folders.slice(-2),['Choose destination folder','Zielordner wählen']);
    assert.deepEqual(qa.answers.map(o=>o.buttons),[['Yes','Later'],['Ja','Später']]);
    assert.ok(qa.answers.every(o=>o.cancel===1&&o.defaultId===1));assert.ok(fs.existsSync(journal));
    await page.evaluate(()=>{const input=document.createElement('input');input.type='file';input.id='qa-art';document.body.appendChild(input);});
    const cdp=await page.context().newCDPSession(page);
    const {root:documentRoot}=await cdp.send('DOM.getDocument');
    const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:documentRoot.nodeId,selector:'#qa-art'});
    // In-memory files have no path. Attach a real file for webUtils.getPathForFile.
    await cdp.send('DOM.setFileInputFiles',{nodeId,files:[path.resolve(__dirname,'../../assets/icon-128.png')]});
    await cdp.detach();
    assert.equal(await page.locator('#qa-art').evaluate(i=>i.files[0]?.name),'icon-128.png');
    const art=await page.evaluate(async()=>{const c=window.c64Desktop.sceneArt;await c.custom('arcade',document.querySelector('#qa-art').files[0]);return (await c.list()).arcade?.kind;});
    assert.equal(art,'custom');
    console.log('PASS packaged IPC, native folder selection, scan, save, denied foreign paths, PNG via sandbox preload, translated destination dialog, recovery ID and Later in DE/EN');
  }else{
    const result=await page.evaluate(async()=>{
      const h=window.c64Desktop.hvsc,list=await h.loadIndex();
      return {root:list.root,size:(await h.read(list.items[0].p)).byteLength};
    });
    assert.deepEqual(result,{root:dir,size:124});
    await assert.rejects(page.evaluate(file=>window.c64Desktop.hvsc.read(file),other));
    console.log('PASS packaged HVSC after complete process restart and foreign file rejection');
  }
 }finally{
  await electron.evaluate(({app})=>{setTimeout(()=>app.quit(),50);return true;}).catch(()=>{});
  await electron.close();
 }
}
(async()=>{try{await stage(true);await stage(false);}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(error=>{console.error(error);process.exitCode=1;});

