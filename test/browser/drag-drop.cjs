'use strict';
const {chromium,_electron}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dist=path.resolve(process.argv[2]||'dist');
const output=path.resolve('test/results/drag-drop');fs.mkdirSync(output,{recursive:true});
const checks=[],errors=[];
(async()=>{
 const electron=process.env.DRAG_DROP_ELECTRON==='1';
 const browser=electron?await _electron.launch({executablePath:process.env.ELECTRON_PATH||path.resolve('node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),args:[path.resolve('test/browser/drag-drop-electron-host.cjs')]}):await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 const page=electron?await browser.firstWindow():await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 await page.setViewportSize({width:1440,height:1000});
 page.setDefaultTimeout(10000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','off');
  localStorage.setItem('c64-command-preferences',JSON.stringify({reducedMotion:true}));
  localStorage.setItem('c64u-host','192.168.1.64');localStorage.setItem('c64tool-ultimate-enabled','true');
  window.__dropTrace=[];for(const type of ['drop','dragend'])window.addEventListener(type,e=>window.__dropTrace.push({type,target:e.target.className,text:e.target.textContent.slice(0,70),types:Array.from(e.dataTransfer?.types||[]),dropTarget:e.target.closest?.('.dw-drop-target')?.className,token:e.dataTransfer?.getData?.('application/x-c64-files')}),true);window.__qaRequests=[];window.__qaRemote={};window.__qaOwn=[];window.__qaFailUpload=false;
  window.c64Desktop={
   request:async(_id,r)=>{
    window.__qaRequests.push({url:r.url,method:r.method,headers:r.headers,body:r.body?Array.from(r.body):[]});
    const u=new URL(r.url);let data={errors:[]};
    if(u.pathname==='/list'){
     const folder=JSON.parse(new TextDecoder().decode(r.body)).path;
     data={path:folder,entries:folder==='/'?[{name:'SD',directory:true,size:0},...Object.keys(window.__qaRemote).map(name=>({name,directory:false,size:window.__qaRemote[name].length}))]:folder==='/SD'?[{name:'GAMES',directory:true,size:0}]:[]};
    }
    if(u.pathname==='/upload'){
     if(window.__qaFailUpload)return {ok:true,status:503,headers:{},body:JSON.stringify({error:'Intentional upload failure'})};
     window.__qaRemote[r.headers['x-u64-name']]=Array.from(r.body);data={ok:true};
    }
    if(u.pathname==='/download')return {ok:true,status:200,headers:{'content-type':'application/octet-stream'},body:new Uint8Array(window.__qaRemote[u.searchParams.get('path').split('/').pop()]||[])};
    if(u.pathname==='/v1/info')data={firmware_version:'QA',errors:[]};
    if(u.pathname==='/v1/drives')data={drives:[{a:{enabled:true,type:'1541',image_file:''}},{b:{enabled:false}}],errors:[]};
    return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
   },uploadFile:()=>null,saveRemoteFile:async()=>({ok:true,cancelled:true}),cancel:()=>{},setLanguage:()=>{},
   designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},getInstallCount:async()=>12,
   hvsc:{loadIndex:async()=>null,listOwn:async()=>[...window.__qaOwn],importFiles:async files=>{
    let added=0;for(const f of files)if(/\.sid$/i.test(f.name)){window.__qaOwn.push({path:'/qa/own-sids/'+f.name,title:f.name,author:'QA',size:f.size});added++;}
    return {added,rejected:files.length-added};
   },read:async()=>new Uint8Array(124),exportScenes:async()=>true},
   sceneArt:{list:async()=>({}),preset:async(scene,index)=>({[scene]:{kind:'preset',index}}),restore:async()=>({}),custom:async(scene,file)=>{window.__sceneFile={scene,name:file.name,size:file.size};return {};}},version:'QA'
  };
 });
 async function check(name,fn){try{await fn();checks.push({name,passed:true});console.log('PASS '+name);}catch(e){checks.push({name,passed:false,error:e.message});console.log('FAIL '+name+': '+e.message.split('\n')[0]);console.log('DROP STATE',JSON.stringify(await page.evaluate(()=>({status:Array.from(document.querySelectorAll('.dw-notice,.c64-statusbar')).map(e=>e.textContent),active:document.querySelector('.c64-bottombar-btn.is-active')?.textContent,trace:window.__dropTrace.slice(-5)}))));await page.mouse.up();await page.screenshot({path:path.join(output,'failure-'+checks.length+'.png')});}}
 async function nav(key){await page.keyboard.press('Escape');const ids={F1:'home',F2:'disk',F3:'files',F7:'hvsc',F8:'transfers',F12:'flip'};let item=page.locator('.modern-nav-item[data-page='+ids[key]+']:visible');if(!await item.count())await page.locator('.studio-tools-toggle').click();item=page.locator('.modern-nav-item[data-page='+ids[key]+']:visible');await item.first().click();await page.waitForTimeout(120);}
 async function drop(selector,files){
  const dt=await page.evaluateHandle(files=>{const dt=new DataTransfer();for(const f of files)dt.items.add(new File([new Uint8Array(f.bytes)],f.name,{type:'application/octet-stream'}));return dt;},files);
  await page.locator(selector).filter({visible:true}).first().dispatchEvent('dragenter',{dataTransfer:dt});
  await page.locator(selector).filter({visible:true}).first().dispatchEvent('dragover',{dataTransfer:dt});
  await page.locator(selector).filter({visible:true}).first().dispatchEvent('drop',{dataTransfer:dt});await dt.dispose();await page.waitForTimeout(80);
 }
 async function dragToGuide(source,label){
  await source.evaluate(el=>el.scrollIntoView({block:'center'}));
  const a=await source.boundingBox();
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);
  await page.mouse.down();
  await page.mouse.move(a.x+a.width/2+24,a.y+a.height/2+12,{steps:8});
  const target=page.locator('.dw-drop-target').filter({hasText:label});
  await target.waitFor({state:'visible'});
  const b=await target.boundingBox();
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2,{steps:12});
  await page.mouse.up();
 }
 const prg={name:'QA-HELLO.prg',bytes:[1,8,12,8,10,0,153,34,79,75,34,0,0,0]},seq={name:'QA-TEXT.seq',bytes:[72,69,76,76,79,13]};
 const disk={name:'QA-DISK.d64',bytes:Array.from(fs.readFileSync('test/fixtures/test-disk-40t.d64'))};
 await page.goto('file://'+dist+'/index.html');await page.waitForSelector('.cc-module-nav',{timeout:20000});
 await nav('F2');
 await page.locator('.dw-workbench-empty-local > summary').click();
 await check('Workbench drop targets match the files and the current disk',async()=>{
   const pane=page.locator('.dw-workspace:visible'), targets=pane.locator('.dw-drop-target');
   for(const [names,disabled] of [[['demo.d64'],[false,true,true]],[['game.prg'],[true,false,true]],[['demo.d64','game.prg'],[true,true,true]],[['music.sid'],[true,false,true]],[['game.prg','theme.SID'],[true,false,true]]]){
     await pane.evaluate((el,names)=>{
       const transfer=new DataTransfer();
       for(const name of names)transfer.items.add(new File(['fixture'],name));
       el.dispatchEvent(new DragEvent('dragenter',{dataTransfer:transfer,bubbles:true,cancelable:true}));
     },names);
     await targets.first().waitFor();
     assert.deepEqual(await targets.evaluateAll(items=>items.map(item=>item.classList.contains('is-disabled'))),disabled);
     await page.keyboard.press('Escape');
     await targets.first().waitFor({state:'hidden'});
   }
 });
 await check('Local file area is usable before opening any disk',async()=>{await drop('.dw-local-pane',[prg,seq]);assert.equal(await page.locator('.dw-local-pane .dw-local-file:visible').count(),2);});
 await check('Dropping a disk image opens its directory',async()=>{await drop('.dw-workspace',[disk]);await page.waitForSelector('.dw-disk-pane .c64-file-card');assert.match(await page.locator('.dw-disk-pane').innerText(),/FORTY TRACK/);});
 await page.locator('.dw-workbench-panes > .dw-workbench-secondary > summary').click();
 await check('Real mouse drag copies a PRG directly from local list to disk',async()=>{
  await dragToGuide(page.locator('.dw-local-file').filter({hasText:'QA-HELLO.prg'}).first(),'Copy to D64');
  await page.waitForFunction(()=>document.querySelector('.dw-disk-pane')?.textContent.includes('QA-HELLO'));
  assert.equal(await page.locator('.dw-disk-pane .c64-file-card').filter({hasText:'QA-HELLO'}).count(),1);
 });
 await check('Real mouse drag extracts a disk entry back into the local list',async()=>{
  const before=await page.locator('.dw-local-pane .dw-local-file').count();
  await dragToGuide(page.locator('.dw-disk-pane .c64-file-card').filter({hasText:'FORTY TRACK'}),'Prepare local files');
  await page.waitForFunction(n=>document.querySelectorAll('.dw-local-pane .dw-local-file').length===n+1,before);
 });
 await check('Multiple selected local files copy together',async()=>{
  await drop('.dw-local-pane',[{...prg,name:'MULTI-A.prg'},{...seq,name:'MULTI-B.seq'}]);
  const a=page.locator('.dw-local-file').filter({hasText:'MULTI-A.prg'}),b=page.locator('.dw-local-file').filter({hasText:'MULTI-B.seq'});
  await a.locator('input').check();await b.locator('input').check();await dragToGuide(a,'Copy to D64');
  await page.waitForFunction(()=>document.querySelector('.dw-disk-pane')?.textContent.includes('MULTI-B'));
  assert.match(await page.locator('.dw-disk-pane').innerText(),/MULTI-A/);
 });
 await check('An invalid file is rejected without changing disk entries',async()=>{
  const before=await page.locator('.dw-disk-pane .c64-file-card').count();await drop('.dw-disk-pane',[{name:'wrong.txt',bytes:[1,2]}]);
  assert.equal(await page.locator('.dw-disk-pane .c64-file-card').count(),before);assert.match(await page.locator('.dw-workspace .c64-statusbar').first().innerText(),/PRG, SEQ, USR or SID/);
 });
 await check('Disk Flip accepts multiple disk drops without mounting',async()=>{
  const before=await page.evaluate(()=>window.__qaRequests.filter(r=>r.url.includes(':mount')).length);
  await nav('F12');await drop('.dw-flip',[disk,{...disk,name:'SIDE-B.d64'}]);await page.waitForFunction(()=>document.querySelector('.dw-flip')?.textContent.includes('2 DISKS'));
  assert.equal(await page.locator('.dw-flip .dw-set-list li').count(),2);assert.equal(await page.evaluate(()=>window.__qaRequests.filter(r=>r.url.includes(':mount')).length),before);
 });
 await nav('F3');await page.locator('.dw-manager:visible').waitFor();
 await check('Opening SD keeps the folder list in the same place',async()=>{
  await page.setViewportSize({width:500,height:900});
  // Measure only after the remote folder has loaded and the narrow layout has painted.
  await page.locator('.dw-manager .dw-file-row').filter({hasText:'SD'}).waitFor();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  // Compare document layout, not viewport coordinates changed by click's auto-scroll.
  const layoutY=()=>page.locator('.dw-manager .dw-file-list[aria-label="Ultimate files"]').evaluate(e=>{let y=e.getBoundingClientRect().top;for(let p=e.parentElement;p;p=p.parentElement)y+=p.scrollTop;return y;});
  const before=await layoutY();
  await page.locator('.dw-manager .dw-file-row').filter({hasText:'SD'}).click();
  const selected=await layoutY();
  assert.ok(Math.abs(selected-before)<2,`First click moved folder list ${selected-before}px`);
  await page.locator('.dw-manager .dw-file-row').filter({hasText:'SD'}).dblclick();
  await page.locator('.dw-manager .dw-breadcrumbs [aria-current="location"]').filter({hasText:'SD'}).waitFor();
  const after=await layoutY();
  assert.ok(Math.abs(after-before)<2,`Folder list moved ${after-before}px`);
  await page.locator('.dw-manager .dw-breadcrumbs button').first().click();
  await page.locator('.dw-manager .dw-file-row').filter({hasText:'SD'}).waitFor();
  await page.setViewportSize({width:1440,height:1000});
 });
 await page.setViewportSize({width:1440,height:1000});
 await page.getByRole('button',{name:/^Show local queue \(\d+\)$/}).click();
 await check('Finder/Explorer style drop on FILES uploads multiple files immediately',async()=>{
  await drop('.dw-manager',[{...prg,name:'DIRECT-A.prg'},{...seq,name:'DIRECT-B.seq'}]);
  await page.waitForFunction(()=>!!window.__qaRemote['DIRECT-B.seq']);
  await page.locator('.dw-manager .dw-file-row').filter({hasText:'DIRECT-B.seq'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__qaRemote['DIRECT-A.prg']),prg.bytes);
  assert.deepEqual(await page.evaluate(()=>window.__qaRemote['DIRECT-B.seq']),seq.bytes);
  const uploads=await page.evaluate(()=>window.__qaRequests.filter(r=>new URL(r.url).pathname==='/upload').slice(-2));
  assert.deepEqual(uploads.map(r=>r.headers['x-u64-name']),['DIRECT-A.prg','DIRECT-B.seq']);
  assert.deepEqual(uploads.map(r=>r.headers['x-u64-path']),['/','/']);
 });
 await check('Finder/Explorer style drop on Mac files area also uploads immediately',async()=>{
  await drop('.dw-manager-local',[{...prg,name:'DIRECT-C.prg'},{...seq,name:'DIRECT-D.seq'}]);
  await page.waitForFunction(()=>!!window.__qaRemote['DIRECT-D.seq']);
  await page.locator('.dw-manager .dw-file-row').filter({hasText:'DIRECT-D.seq'}).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__qaRemote['DIRECT-C.prg']),prg.bytes);
  assert.deepEqual(await page.evaluate(()=>window.__qaRemote['DIRECT-D.seq']),seq.bytes);
 });
 await check('An archive drop without readable files reports why nothing uploaded',async()=>{
  const before=await page.evaluate(()=>window.__qaRequests.filter(r=>new URL(r.url).pathname==='/upload').length);
  await page.locator('.dw-manager [aria-label="Ultimate files"]').evaluate(el=>{
   const transfer=new DataTransfer();transfer.setData('application/x-7zip-virtual-file','archive entry');
   el.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:transfer}));
   el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
  });
  await page.waitForFunction(()=>document.querySelector('.dw-manager [role="alert"]')?.textContent.includes('No readable file'));
  assert.match(await page.locator('.dw-manager [role="alert"]').innerText(),/Drag types: application\/x-7zip-virtual-file/);
  assert.equal(await page.evaluate(()=>window.__qaRequests.filter(r=>new URL(r.url).pathname==='/upload').length),before);
 });
 await check('An archive drag without advertised types is accepted and reports missing bytes',async()=>{
  const result=await page.locator('.dw-manager [aria-label="Ultimate files"]').evaluate(el=>{
   const transfer=new DataTransfer();
   const over=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:transfer});
   el.dispatchEvent(over);
   el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
   return {accepted:over.defaultPrevented,effect:transfer.dropEffect};
  });
  assert.equal(result.accepted,true);
  await page.waitForFunction(()=>document.querySelector('.dw-manager [role="alert"]')?.textContent.includes('No readable file'));
  assert.match(await page.locator('.dw-manager [role="alert"]').innerText(),/Drag types: none; items: none/);
 });
 const chooseFiles=async files=>{
  const chooser=page.waitForEvent('filechooser');
  await page.locator('.dw-manager-primary').getByRole('button',{name:'Choose local files',exact:true}).click();
  await (await chooser).setFiles(files);
 };
 await check('Choosing Mac files stages them without uploading',async()=>{
  const before=await page.evaluate(()=>window.__qaRequests.filter(r=>new URL(r.url).pathname==='/upload').length);
  await chooseFiles([
   {name:prg.name,mimeType:'application/octet-stream',buffer:Buffer.from(prg.bytes)},
   {name:seq.name,mimeType:'application/octet-stream',buffer:Buffer.from(seq.bytes)},
  ]);
  assert.equal(await page.locator('.dw-manager-local .dw-local-file').count(),2);
  assert.equal(await page.evaluate(()=>window.__qaRequests.filter(r=>new URL(r.url).pathname==='/upload').length),before);
 });
 await check('File manager real mouse drag uploads selected files byte-exactly',async()=>{
  const rows=page.locator('.dw-manager-local .dw-local-file');await rows.nth(0).locator('input').check();await rows.nth(1).locator('input').check();
  await page.waitForFunction(()=>{const button=Array.from(document.querySelectorAll('.dw-manager-primary button')).find(item=>item.textContent.includes('Upload selected'));return button&&!button.disabled;});
  await dragToGuide(rows.nth(0),'Upload to Ultimate');
  await page.waitForFunction(()=>!!window.__qaRemote['QA-HELLO.prg']&&!!window.__qaRemote['QA-TEXT.seq']);
  assert.deepEqual(await page.evaluate(()=>window.__qaRemote['QA-HELLO.prg']),prg.bytes);assert.deepEqual(await page.evaluate(()=>window.__qaRemote['QA-TEXT.seq']),seq.bytes);
 });
 await check('Dragging a remote file back downloads it into the local list',async()=>{
  const before=await page.locator('.dw-manager-local .dw-local-file').count();
  await page.locator('.dw-file-row').filter({hasText:'QA-HELLO.prg'}).dragTo(page.locator('.dw-manager-local'));
  await page.waitForFunction(n=>document.querySelectorAll('.dw-manager-local .dw-local-file').length===n+1,before);
 });
 await check('Failed upload shows an error and allows a retry',async()=>{
  await page.evaluate(()=>window.__qaFailUpload=true);await drop('[aria-label="Ultimate files"]',[{...prg,name:'RETRY.prg'}]);
  await page.waitForFunction(()=>document.querySelector('.dw-manager [role="alert"]')?.textContent.includes('Intentional upload failure'));
  await page.evaluate(()=>window.__qaFailUpload=false);await drop('[aria-label="Ultimate files"]',[{...prg,name:'RETRY.prg'}]);await page.waitForFunction(()=>!!window.__qaRemote['RETRY.prg']);
 });
 await nav('F1');
 await check('Media drop prepares a file and does not start the C64 automatically',async()=>{await drop('.dw-media-drop',[prg]);assert.match(await page.locator('.dw-media-selection').innerText(),/QA-HELLO.prg/);assert.equal(await page.evaluate(()=>window.__qaRequests.filter(r=>r.url.includes('run_prg')).length),0);});
 await check('Explicit media Start sends the prepared PRG byte-exactly',async()=>{await page.locator('.dw-media-actions').getByRole('button',{name:'Start',exact:true}).click();await page.waitForFunction(()=>window.__qaRequests.some(r=>r.url.includes('run_prg')));assert.deepEqual(await page.evaluate(()=>window.__qaRequests.find(r=>r.url.includes('run_prg')).body),prg.bytes);});
 await check('Disk sets remain shared across Workbench and Media Launcher',async()=>{await page.locator('.modern-flip-summary').click();assert.equal(await page.locator('.dw-flip .dw-set-list li').count(),2);await nav('F1');});
 await check('Instant start is opt-in and sends one external drop exactly once',async()=>{
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('button',{name:'Appearance',exact:true}).click();
  const mode=page.getByLabel('Drop a file on the launch deck');
  assert.equal(await mode.inputValue(),'confirm');
  await mode.selectOption('instant');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('c64-command-preferences')).dropMode),'instant');
  await page.getByRole('button',{name:'Close',exact:true}).click();
  const before=await page.evaluate(()=>window.__qaRequests.filter(r=>r.url.includes('run_prg')).length);
  const bytes=[1,8,5,8,0,0,0];
  await drop('.dw-media-drop',[{name:'Instant.prg',bytes}]);
  await page.waitForFunction(n=>window.__qaRequests.filter(r=>r.url.includes('run_prg')).length>n,before);
  const calls=await page.evaluate(()=>window.__qaRequests.filter(r=>r.url.includes('run_prg')));
  assert.equal(calls.length,before+1);assert.deepEqual(calls.at(-1).body,bytes);
 });
 await check('Instant mode keeps picker selections and multi-disk drops staged',async()=>{
  const actions=()=>page.evaluate(()=>window.__qaRequests.filter(r=>/run_prg|:mount|:reset|writemem/.test(r.url)).length);
  const before=await actions();
  await page.locator('.dw-media-drop input[type=file]').setInputFiles({name:'Picker.prg',mimeType:'application/octet-stream',buffer:Buffer.from(prg.bytes)});
  await page.locator('.dw-media-selection').getByText('Picker.prg',{exact:true}).waitFor();
  await drop('.dw-media-drop',[{...disk,name:'Instant-A.d64'},{...disk,name:'Instant-B.d64'}]);
  await page.locator('.modern-flip-summary').click();
  await page.locator('.dw-set-list').getByText('Instant-A.d64',{exact:true}).waitFor();
  await page.locator('.dw-set-list').getByText('Instant-B.d64',{exact:true}).waitFor();
  assert.equal(await actions(),before);
  await nav('F1');
 });
 await check('Invalid media drops give a useful message',async()=>{await drop('.dw-media-drop',[{name:'wrong.txt',bytes:[1]}]);assert.match(await page.locator('.dw-media-drop .dw-notice').first().innerText(),/one PRG, CRT, SID, MOD or disk image/);});
 await nav('F7');
 await check('SID native drop imports into own files',async()=>{const sid=new Array(124).fill(0);sid.splice(0,4,80,83,73,68);await drop('.hvsc-layout',[{name:'QA.sid',bytes:sid}]);await page.waitForFunction(()=>window.__qaOwn.length===1);});
 await check('SID scene dialog does not import a dropped image as music',async()=>{await page.getByRole('button',{name:'SCENE IMAGES',exact:true}).click();const before=await page.evaluate(()=>window.__qaOwn.length);await drop('.hvsc-art-dialog',[{name:'invalid.txt',bytes:[1]}]);assert.equal(await page.evaluate(()=>window.__qaOwn.length),before);assert.match(await page.locator('.hvsc-art-dialog').innerText(),/PNG, JPG or WEBP/);await page.keyboard.press('Escape');});
 await check('A PNG drop reaches the scene editor as the original File',async()=>{
   await page.getByRole('button',{name:'SCENE IMAGES',exact:true}).click();
   const png=fs.readFileSync('assets/icon-128.png'),before=await page.evaluate(()=>window.__qaOwn.length);
   await drop('.hvsc-art-dialog',[{name:'cover.png',bytes:Array.from(png)}]);
   await page.locator('.hvsc-art-dialog').getByRole('button',{name:/^apply$/i}).click();
   await page.waitForFunction(()=>window.__sceneFile?.name==='cover.png');
   assert.equal(await page.evaluate(()=>window.__sceneFile.size),png.length);
   assert.equal(await page.evaluate(()=>window.__qaOwn.length),before);
 });
 await nav('F2');
 await check('Drag-hover switches modules while preserving the file payload',async()=>{
  const source=page.locator('.dw-workspace .dw-local-file').filter({hasText:'QA-TEXT.seq'}).first();await source.scrollIntoViewIfNeeded();
  const a=await source.boundingBox(),target=await page.locator('[data-page="files"]').boundingBox();
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(a.x+a.width/2+15,a.y+a.height/2,{steps:5});
  await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:15});await page.waitForTimeout(600);
  await page.locator('.dw-manager:visible').waitFor({timeout:3000});
  await page.mouse.move(target.x+target.width/2+2,target.y+target.height/2);await page.locator('.dw-manager .dw-drop-target').filter({hasText:'Prepare local files'}).waitFor();const pane=await page.locator('.dw-manager .dw-drop-target').filter({hasText:'Prepare local files'}).boundingBox();const before=await page.locator('.dw-manager-local .dw-local-file').count();
  await page.mouse.move(pane.x+20,pane.y+30,{steps:10});await page.mouse.up();await page.waitForFunction(n=>document.querySelectorAll('.dw-manager-local .dw-local-file').length===n+1,before);
 });
 await check('Remote file dragged across modules downloads into the Workbench',async()=>{
  await nav('F3');await page.locator('.dw-manager:visible').waitFor();
  const source=page.locator('.dw-file-row').filter({hasText:'QA-HELLO.prg'});await source.evaluate(el=>el.scrollIntoView({block:'center'}));
  const a=await source.boundingBox(),tool=page.locator('.modern-nav-item[data-page=disk]:visible').first();
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(a.x+a.width/2+15,a.y+a.height/2,{steps:5});
  if(!await tool.isVisible()){const menu=await page.locator('.studio-tools-toggle').boundingBox();await page.mouse.move(menu.x+menu.width/2,menu.y+menu.height/2,{steps:10});await tool.waitFor();}
  const target=await tool.boundingBox();
  await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:15});await page.waitForTimeout(600);
  await page.locator('.dw-workspace:visible').waitFor({timeout:3000});
  const before=await page.locator('.dw-workspace .dw-local-file').count();await page.mouse.move(target.x+target.width/2+2,target.y+target.height/2);const pane=await page.locator('.dw-workspace .dw-drop-target').filter({hasText:'Prepare local files'}).boundingBox();
  await page.mouse.move(pane.x+20,pane.y+30,{steps:10});await page.mouse.up();
  await page.waitForFunction(n=>document.querySelectorAll('.dw-workspace .dw-local-file').length===n+1,before);
 });
 await nav('F2');
 await check('A folder drop gives feedback instead of adding an empty file',async()=>{
  const before=await page.locator('.dw-workspace .dw-local-file').count();
  await page.locator('.dw-workspace .dw-local-pane').evaluate(el=>{
    const transfer=new DataTransfer();transfer.items.add(new File([''],'Folder'));
    const previous=DataTransferItem.prototype.webkitGetAsEntry;DataTransferItem.prototype.webkitGetAsEntry=()=>({isDirectory:true});
    try{el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));}finally{DataTransferItem.prototype.webkitGetAsEntry=previous;}
  });
  await page.waitForFunction(()=>document.querySelector('.dw-workspace .c64-statusbar')?.textContent.includes('individual files'));
  assert.equal(await page.locator('.dw-workspace .dw-local-file').count(),before);
 });
 await nav('F3');
 await check('A generated SID can be dragged from File Manager into own SID files',async()=>{
  const bytes=new Array(128).fill(0);bytes.splice(0,8,80,83,73,68,0,2,0,124);bytes[15]=1;bytes[17]=1;
  await chooseFiles({name:'INTERNAL.sid',mimeType:'application/octet-stream',buffer:Buffer.from(bytes)});
  const source=page.locator('.dw-manager-local .dw-local-file').filter({hasText:'INTERNAL.sid'});await source.scrollIntoViewIfNeeded();
  const a=await source.boundingBox(),target=await page.locator('.modern-nav-item[data-page=hvsc]:visible').first().boundingBox();
  await page.mouse.move(a.x+a.width/2,a.y+a.height/2);await page.mouse.down();await page.mouse.move(a.x+a.width/2+15,a.y+a.height/2,{steps:5});
  await page.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:15});await page.waitForTimeout(600);
  await page.locator('.hvsc-layout:visible').waitFor({timeout:3000});
  const pane=await page.locator('.hvsc-layout:visible').boundingBox();await page.mouse.move(pane.x+20,pane.y+30,{steps:10});await page.mouse.up();
  await page.waitForFunction(()=>window.__qaOwn.some(f=>f.path.endsWith('INTERNAL.sid')));
 });
 await nav('F2');
 await check('A second and third D64 drop over the open directory replace the current disk',async()=>{
  for(const label of ['SECOND DISK','THIRD DISK']){
    const bytes=[...disk.bytes];bytes.fill(160,91392+144,91392+160);bytes.splice(91392+144,label.length,...Array.from(Buffer.from(label)));
    await drop('.dw-disk-pane',[{name:label+'.d64',bytes}]);
    if(label==='SECOND DISK'){
      const confirm=page.locator('.c64-dialog-footer');
      await confirm.waitFor();await confirm.locator('button').last().click();
    }
    await page.waitForFunction(label=>document.querySelector('.dw-workspace')?.textContent.includes(label),label);
    assert.match(await page.locator('.dw-workspace').innerText(),new RegExp(label));
  }
 });
 await check('Repeated multi-D64 drops over the directory append all images to Disk Flip',async()=>{
  await nav('F12');const before=Number((await page.locator('.dw-flip-heading .dw-badge').innerText()).match(/\d+/)[0]);
  const mounts=await page.evaluate(()=>window.__qaRequests.filter(r=>r.url.includes(':mount')).length);
  await nav('F2');await drop('.dw-disk-pane',[{...disk,name:'PART-C.d64'},{...disk,name:'PART-D.d64'}]);
  await nav('F12');await page.waitForFunction(n=>document.querySelector('.dw-flip-heading .dw-badge')?.textContent.includes((n+2)+' DISKS'),before);
  await nav('F2');await drop('.dw-disk-pane',[{...disk,name:'PART-E.d64'},{...disk,name:'PART-F.d64'}]);
  await nav('F12');await page.waitForFunction(n=>document.querySelector('.dw-flip-heading .dw-badge')?.textContent.includes((n+4)+' DISKS'),before);
  assert.equal(await page.evaluate(()=>window.__qaRequests.filter(r=>r.url.includes(':mount')).length),mounts);
 });
 await check('No uncaught renderer errors across all drag routes',async()=>assert.deepEqual(errors,[]));
 await page.screenshot({path:path.join(output,'final.png'),fullPage:true});
 await browser.close();fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({checks,errors},null,2));
 console.log(checks.filter(x=>x.passed).length+'/'+checks.length+' passed');process.exitCode=checks.some(x=>!x.passed)?1:0;
})().catch(e=>{console.error(e);process.exit(2);});
