'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const output=path.resolve('test/results/beta4');fs.mkdirSync(output,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const page=await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce'});
 page.setDefaultTimeout(12000);const errors=[],checks=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',message=>{if(message.type()==='error')console.log('BROWSER',message.text());});
 await page.addInitScript(()=>{
  localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','off');
  localStorage.setItem('c64u-host','192.168.1.64');localStorage.setItem('c64tool-ultimate-enabled','true');
  window.__remote={};window.__requests=[];window.__fail=[];window.__slow=false;window.__offline=false;window.__late='';
  window.__drives={a:{enabled:true,image_file:'',image_path:''},b:{enabled:true,image_file:'',image_path:''}};
  const listeners=new Map(),cancelled=new Set();
  window.c64Desktop={version:'QA',credentials:{delete:async()=>{},save:async()=>{}},setLanguage:()=>{},uploadFile:()=>null,saveRemoteFile:async(_id,request)=>{window.__lastDownload=request.url;return {ok:true,cancelled:true};},
   cancel:id=>cancelled.add(id),onTransferProgress:(id,callback)=>{listeners.set(id,callback);return()=>listeners.delete(id);},
   request:async(id,r)=>{
    const url=new URL(r.url);window.__requests.push({url:r.url,method:r.method,headers:r.headers});let data={errors:[]};
    if(url.pathname==='/v1/info')data={firmware_version:'QA',errors:[]};
    if(url.pathname==='/v1/drives'){if(window.__offline)throw Error('Device offline');data={drives:[{a:window.__drives.a},{b:window.__drives.b}],errors:[]};}
    if(url.pathname==='/list')data={path:JSON.parse(new TextDecoder().decode(r.body)).path,entries:Object.entries(window.__remote).map(([name,entry])=>({name,directory:!!entry.directory,size:entry.bytes?.length||0}))};
    if(url.pathname==='/upload'){
     const name=r.headers['x-u64-name'];
     if(window.__late===name){window.__late='';window.__remote[name]={bytes:[7]};return {ok:true,status:409,headers:{},body:JSON.stringify({error:'Conflict'})};}
     if(window.__fail.includes(name)){window.__fail=window.__fail.filter(n=>n!==name);return {ok:true,status:503,headers:{},body:JSON.stringify({error:'Test connection lost'})};}
     for(let i=1;i<=4;i++){
      await new Promise(resolve=>setTimeout(resolve,window.__slow==='hold'?1200:window.__slow?180:8));
      if(cancelled.has(id)){const error=Error('Cancelled');error.name='AbortError';throw error;}
      listeners.get(id)?.(Math.floor(r.body.length*i/4));
     }
     window.__remote[name]={bytes:Array.from(r.body)};data={ok:true};
    }
    const mount=/\/v1\/drives\/([ab]):mount/.exec(url.pathname);
    if(mount){const remote=url.searchParams.get('image');const filename=remote?remote.split('/').pop():r.headers['content-disposition'].match(/filename="([^"]+)"/)[1];window.__drives[mount[1]]={enabled:true,image_file:filename,image_path:remote?remote.slice(0,remote.lastIndexOf('/')):'/Temp'};}
    return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
   },designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},getInstallCount:async()=>0,
   hvsc:{loadIndex:async()=>null,listOwn:async()=>[]},sceneArt:{list:async()=>({})}
  };
 });
 const nav=async key=>{const ids={F3:'files',F12:'flip'};let item=page.locator('.modern-nav-item[data-page='+ids[key]+']:visible');if(!await item.count())await page.locator('.studio-tools-toggle').click();item=page.locator('.modern-nav-item[data-page='+ids[key]+']:visible');await item.first().click();await page.waitForTimeout(150);};
 async function drop(files,selector='.dw-manager'){
  if(selector==='.dw-manager')await page.waitForFunction(()=>{const button=Array.from(document.querySelectorAll('.dw-manager-more button')).find(b=>b.textContent==='Refresh');return button&&!button.disabled&&!document.querySelector('.dw-manager .dw-connection-line');});
  const transferCount=await page.locator('.dw-transfer-row').count();
  const dt=await page.evaluateHandle(files=>{const dt=new DataTransfer();for(const f of files)dt.items.add(new File([new Uint8Array(f.bytes)],f.name));return dt;},files);
  await page.locator(selector).filter({visible:true}).first().dispatchEvent('drop',{dataTransfer:dt});await dt.dispose();
  if(['.dw-manager','.is-transfer-center'].includes(selector))await page.waitForFunction(n=>document.querySelectorAll('.dw-transfer-row').length>=n,transferCount+files.length);
 }
 const uploads=()=>page.evaluate(()=>window.__requests.filter(r=>new URL(r.url).pathname==='/upload'));
 const idle=()=>page.waitForFunction(()=>!!document.querySelector('.dw-transfers')&&!Array.from(document.querySelectorAll('.dw-transfers button')).some(b=>b.textContent.includes('Cancel all transfers')));
 const dialog=()=>page.getByRole('dialog',{name:'File already exists',exact:true});
 async function check(name,fn){try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(error){checks.push({name,passed:false,error:error.stack});console.log('STATE',JSON.stringify(await page.evaluate(()=>({text:document.body.innerText.slice(-7000),dialogs:[...document.querySelectorAll('[role=dialog]')].map(e=>({label:e.getAttribute('aria-label'),rect:e.getBoundingClientRect().toJSON(),style:getComputedStyle(e).visibility})),requests:window.__requests.slice(-8)}))));await page.screenshot({path:path.join(output,'failure-'+checks.length+'.png')});throw error;}}
 try{
  await require('../live/serve.cjs').serveLabApp(page);
  await page.goto('https://cyberpunk.test/index.html');
  await page.waitForSelector('.cc-module-nav');
  assert.ok(await page.evaluate(async()=> (await document.fonts.load('16px "C64 Pro Mono"')).length>0),'C64 Pro Mono failed to load');
  await nav('F3');await page.waitForFunction(()=>document.querySelector('.dw-manager input[aria-label="Search all Ultimate files"]'));
  await check('existing files require a choice; skip preserves original bytes',async()=>{
   await page.evaluate(()=>window.__remote['SAVE.prg']={bytes:[9,9]});await drop([{name:'SAVE.prg',bytes:[1,2]}]);await dialog().waitFor();assert.equal((await uploads()).length,0);
   await dialog().getByRole('button',{name:'Skip file',exact:true}).click();await idle();assert.deepEqual(await page.evaluate(()=>window.__remote['SAVE.prg'].bytes),[9,9]);
  });
  await check('rename uses a collision-free name and replacement requires its explicit button',async()=>{
   await drop([{name:'SAVE.prg',bytes:[1,2]}]);await dialog().waitFor();await dialog().getByRole('button',{name:'Upload with new name'}).click();await idle();
   assert.deepEqual(await page.evaluate(()=>window.__remote['SAVE (2).prg'].bytes),[1,2]);assert.deepEqual(await page.evaluate(()=>window.__remote['SAVE.prg'].bytes),[9,9]);
   await drop([{name:'SAVE.prg',bytes:[3,4]}]);await dialog().waitFor();await dialog().getByRole('button',{name:'Replace file',exact:true}).click();await idle();
   assert.deepEqual(await page.evaluate(()=>window.__remote['SAVE.prg'].bytes),[3,4]);assert.equal((await uploads()).at(-1).headers['x-u64-overwrite'],'replace');
  });
  await check('directory collision disables Replace and duplicate names inside one batch are checked',async()=>{
   await page.evaluate(()=>window.__remote['Folder.prg']={directory:true});await drop([{name:'Folder.prg',bytes:[1]}]);await dialog().waitFor();assert.equal(await dialog().getByRole('button',{name:'Replace file',exact:true}).isDisabled(),true);await dialog().getByRole('button',{name:'Skip file',exact:true}).click();await idle();
   await drop([{name:'TWICE.prg',bytes:[1]},{name:'TWICE.prg',bytes:[2]}]);await dialog().waitFor();assert.deepEqual(await page.evaluate(()=>window.__remote['TWICE.prg'].bytes),[1]);await dialog().getByRole('button',{name:'Skip file',exact:true}).click();await idle();
  });
  await check('a late backend conflict returns to the choice dialog without silently replacing',async()=>{
   await page.evaluate(()=>window.__late='LATE.prg');await drop([{name:'LATE.prg',bytes:[4]}]);await dialog().waitFor();assert.deepEqual(await page.evaluate(()=>window.__remote['LATE.prg'].bytes),[7]);await dialog().getByRole('button',{name:'Cancel uploads',exact:true}).click();await idle();
  });
  await check('progress updates during transfer; cancellation stops following files',async()=>{
   await page.evaluate(()=>window.__slow=true);await drop([{name:'SLOW.prg',bytes:new Array(100).fill(1)},{name:'NOT-SENT.prg',bytes:[2]}]);
   await page.waitForFunction(()=>{return [...document.querySelectorAll('.dw-transfers progress')].some(p=>p.value>0&&p.value<p.max);});
   await page.screenshot({path:path.join(output,'upload-progress.png')});await page.getByRole('button',{name:'Cancel all transfers',exact:true}).click();await idle();
   assert.equal(await page.evaluate(()=>!!window.__remote['NOT-SENT.prg']),false);assert.equal((await uploads()).some(r=>r.headers['x-u64-name']==='NOT-SENT.prg'),false);await page.evaluate(()=>window.__slow=false);
  });
  await check('only failed file retries; completed files are not sent again',async()=>{
   await page.evaluate(()=>window.__fail=['FAIL.prg']);await drop([{name:'GOOD.prg',bytes:[1]},{name:'FAIL.prg',bytes:[2]},{name:'GOOD2.prg',bytes:[3]}]);await idle();
   const before=(await uploads()).length;await page.locator('.dw-transfer-row').filter({has:page.locator('strong',{hasText:/^FAIL.prg$/})}).getByRole('button',{name:'Retry this file',exact:true}).click();await idle();const after=await uploads();assert.equal(after.length,before+1);assert.equal(after.at(-1).headers['x-u64-name'],'FAIL.prg');
  });
  await check('changing the Ultimate during an upload cancels the old queue and connects the new device',async()=>{
   await page.evaluate(()=>window.__slow='hold');await drop([{name:'OLD-DEVICE.prg',bytes:[1,2,3]},{name:'OLD-QUEUED.prg',bytes:[4]}]);
   await page.waitForFunction(()=>document.querySelector('.dw-transfers')?.textContent.includes('Uploading…'));
   await page.getByRole('button',{name:'Settings',exact:true}).click();const settings=page.getByRole('dialog',{name:'Settings',exact:true});await settings.getByLabel('Ultimate address',{exact:true}).fill('192.168.1.65');
   await settings.getByRole('button',{name:'Save & connect',exact:true}).click();
   await page.waitForFunction(()=>localStorage.getItem('c64u-host')==='192.168.1.65');
   if(await settings.isVisible())await settings.getByRole('button',{name:'Close settings',exact:true}).click();
   await nav('F3');await idle();assert.equal(await page.evaluate(()=>!!window.__remote['OLD-DEVICE.prg']||!!window.__remote['OLD-QUEUED.prg']),false);
   await page.evaluate(()=>window.__slow=false);await drop([{name:'NEW-DEVICE.prg',bytes:[5]}]);await idle();
   assert.equal(JSON.parse((await uploads()).at(-1).headers['x-u64-config']).host,'192.168.1.65');assert.deepEqual(await page.evaluate(()=>window.__remote['NEW-DEVICE.prg'].bytes),[5]);
  });
  await check('Transfer Center offers download as the main single-file action',async()=>{
   if(!await page.locator('[data-page="tools"]').isVisible())await page.locator('.studio-tools-toggle').click();
      await page.locator('[data-page="tools"]').click();
   await page.locator('[data-tool="transfers"]').click();
   await page.getByRole('button',{name:'Choose downloads on Ultimate',exact:true}).click();
   const manager=page.locator('.dw-manager:visible');
   await manager.locator('.dw-download-mode').waitFor();
   const row=manager.locator('.dw-file-row').filter({hasText:'NEW-DEVICE.prg'});
   const inspector=manager.locator('.wb-file-inspector');
   assert.equal(await row.locator('button.is-primary').innerText(),'Download');
   assert.equal(await row.getByRole('button',{name:'Start',exact:true}).count(),0);
   await row.getByRole('button',{name:'Download',exact:true}).click();
   await page.waitForFunction(()=>window.__lastDownload);
   assert.equal(new URL(await page.evaluate(()=>window.__lastDownload)).searchParams.get('path'),'/NEW-DEVICE.prg');
   await page.locator('[data-page="home"]').click();await nav('F3');
   assert.equal(await manager.locator('.dw-download-mode').count(),0);
   assert.ok(await row.getByRole('button',{name:'Start',exact:true}).isVisible());
   await row.locator('.dw-file-main').click();
   assert.equal(await inspector.getByRole('button',{name:'Start',exact:true}).count(),0);
   assert.ok(await inspector.getByRole('button',{name:'Save to computer',exact:true}).isVisible());
   assert.equal(await manager.getByRole('button',{name:'Transfer Center',exact:true}).count(),1);
  });
  await check('German conflict and transfer controls are translated',async()=>{
   await page.evaluate(()=>CommandI18n.setLanguage('de'));await drop([{name:'SAVE.prg',bytes:[5]}]);await page.getByRole('dialog',{name:'Datei bereits vorhanden',exact:true}).waitFor();
   await page.screenshot({path:path.join(output,'conflict-de.png')});await page.getByRole('button',{name:'Datei überspringen',exact:true}).click();
   await page.waitForFunction(()=>!document.querySelector('.dw-upload-conflict'));await page.evaluate(()=>CommandI18n.setLanguage('en'));
  });
  const disk=Array.from(fs.readFileSync('test/fixtures/test-disk-40t.d64'));
  await check('autosave restores bytes, reordered disks, set name and drive after reload without mounting',async()=>{
   await nav('F12');await drop([{name:'SIDE-A.d64',bytes:disk},{name:'SIDE-B.d64',bytes:disk}],'.dw-flip');
   const flip=page.locator('.dw-flip');await flip.getByLabel('SET NAME',{exact:false}).fill('Saved adventure');
   await flip.getByRole('button',{name:'Move SIDE-B.d64 up',exact:true}).click();await flip.getByLabel('TARGET DRIVE',{exact:false}).selectOption('b');
   await page.waitForFunction(()=>document.querySelector('.dw-flip .dw-session-status')?.textContent.includes('saved automatically'));
   const stored=await page.evaluate(()=>readDiskSession());assert.equal(stored.document.disks[0].name,'SIDE-B.d64');assert.deepEqual(Array.from(Buffer.from(stored.document.disks[0].data,'base64')),disk);
   await page.reload();await page.waitForSelector('.cc-module-nav');await nav('F12');await page.waitForFunction(()=>document.querySelector('.dw-flip')?.textContent.includes('2 DISKS'));
   assert.equal(await flip.getByLabel('SET NAME',{exact:false}).inputValue(),'Saved adventure');assert.equal(await flip.getByLabel('TARGET DRIVE',{exact:false}).inputValue(),'b');assert.equal(await flip.locator('.dw-set-list li strong').first().innerText(),'SIDE-B.d64');assert.equal(await page.evaluate(()=>window.__requests.some(r=>r.url.includes(':mount'))),false);
  });
  await check('live status follows mount, external disk change, empty drive and connection failure',async()=>{
   const flip=page.locator('.dw-flip');await flip.locator('.dw-flip-controls').getByRole('button',{name:'Insert first disk SIDE-B.d64',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('.dw-flip-current')?.textContent.includes('SIDE-B.d64'));
   await page.evaluate(()=>window.__drives.b={enabled:true,image_file:'EXTERNAL.d64',image_path:'/Other'});await page.waitForFunction(()=>document.querySelector('.dw-flip-current')?.textContent.includes('EXTERNAL.d64'));
   assert.equal(await flip.locator('.dw-set-list .dw-badge').count(),0);
   await page.screenshot({path:path.join(output,'live-disk-set.png')});
   await page.evaluate(()=>window.__drives.b.image_file='');await page.waitForFunction(()=>document.querySelector('.dw-flip-current')?.textContent.includes('empty'));
   await page.evaluate(()=>window.__offline=true);await page.waitForFunction(()=>document.querySelector('.dw-flip-current')?.textContent.includes('Status unknown'));
   await page.evaluate(()=>{window.__offline=false;window.__drives.b.enabled=false;});await page.waitForFunction(()=>document.querySelector('.dw-flip-current')?.textContent.includes('disabled'));
  });
  await check('removing all disks persists the empty set and does not restore deleted entries',async()=>{
   const flip=page.locator('.dw-flip');await flip.getByRole('button',{name:'Remove SIDE-A.d64 from set',exact:true}).click();await flip.getByRole('button',{name:'Remove SIDE-B.d64 from set',exact:true}).click();
   await page.waitForFunction(async()=> (await readDiskSession())?.document?.disks.length===0);await page.reload();await page.waitForSelector('.cc-module-nav');await nav('F12');await page.waitForFunction(()=>document.querySelector('.dw-flip')?.textContent.includes('0 DISKS'));assert.match(await flip.innerText(),/0 DISKS/);
  });
  assert.deepEqual(errors,[]);
 }finally{
  fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({checks,errors},null,2));await browser.close();
 }
 console.log(`${checks.length}/${checks.length} passed`);
})().catch(error=>{console.error(error);process.exitCode=1;});
