'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),page=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64-command-preferences',JSON.stringify({reducedMotion:true,autoConnect:true}));localStorage.setItem('c64tool-ultimate-enabled','true');localStorage.setItem('c64u-host','192.168.1.64');
  window.__calls=[];window.c64Desktop={request:async(_id,r)=>{const u=new URL(r.url);window.__calls.push({url:r.url,method:r.method,bytes:r.body?.length||0});let data={errors:[]};if(u.pathname==='/v1/info')data={firmware_version:'QA',errors:[]};else if(u.pathname==='/v1/drives')data={drives:[{a:{enabled:true,type:'1541',image_file:''}},{b:{enabled:false}}],errors:[]};else if(u.pathname==='/list')data={path:'/',entries:[{name:'SIDE-A.d64',directory:false,size:174848},{name:'SIDE-B.d64',directory:false,size:174848}]};return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};},uploadFile:()=>null,saveRemoteFile:async()=>({ok:true,cancelled:true}),cancel:()=>{},setLanguage:()=>{},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},getInstallCount:async()=>12,version:'QA'};
 });
 const out=path.resolve('test/results/compact-layout');fs.mkdirSync(out,{recursive:true});
 const nav=async id=>{
  const target=page.locator('.modern-navigation button[data-page="'+id+'"]');
  if(!await target.isVisible())await page.locator('.modern-nav-toggle:visible,.studio-tools-toggle:visible').click();
  await target.click();
  await page.locator('main[data-workspace="'+id+'"]').waitFor();
 };
 const checkMenu=async selector=>{
  const menu=page.locator(selector),trigger=menu.locator(':scope > summary');
  await trigger.focus();await page.keyboard.press('Enter');await page.keyboard.press('Tab');
  assert.ok(await menu.locator('button:enabled').first().evaluate(el=>el===document.activeElement),selector+' first action');
  await page.keyboard.press('Escape');
  assert.ok(await trigger.evaluate(el=>!el.parentElement.open&&el===document.activeElement),selector+' restores focus');
 };
 const flip=()=>page.locator('.dw-flip:visible');
 async function checkDropBorders(name,enabled){
  const pane=page.locator('.dw-workspace:visible'),targets=pane.locator('.dw-drop-target');
  const dataTransfer=await page.evaluateHandle(name=>{
   const data=new DataTransfer();
   data.items.add(new File(['fixture'],name));
   return data;
  },name);
  const drag=(locator,type)=>locator.dispatchEvent(type,{dataTransfer,clientX:40,clientY:40});
  const styles=()=>targets.evaluateAll(nodes=>nodes.map(el=>{
   const s=getComputedStyle(el);
   return {border:s.borderColor,background:s.backgroundColor,text:s.color,width:el.offsetWidth,height:el.offsetHeight};
  }));
  await drag(pane,'dragenter');
  await targets.first().waitFor();
  const idle=await styles();
  assert.equal(idle.length,3);
  for(const index of [0,1,2,1]){
   const target=targets.nth(index);
   await drag(target,'dragenter');
   await drag(target,'dragover');
   const current=await styles();
   if(enabled.includes(index)){
    assert.notEqual(current[index].border,idle[index].border,name+' target '+index);
    current[index].border=idle[index].border;
   }
   assert.deepEqual(current,idle,'Only the active border may change');
   await drag(target,'dragleave');
   assert.deepEqual(await styles(),idle,'No highlight after leaving a target');
  }
  await page.keyboard.press('Escape');
  await targets.first().waitFor({state:'hidden'});
  await dataTransfer.dispose();
 }
 try{
  await page.goto('file://'+path.resolve('dist/index.html'));await page.waitForSelector('.cc-module-nav');
  await nav('home');
  assert.equal(await page.locator('.cc-media-page .cx-connection-summary:visible').count(),0);
  const disk=fs.readFileSync('test/fixtures/test-disk-40t.d64');
  await page.locator('.dw-media-drop input[type=file]').setInputFiles({name:'QA-DISK.d64',mimeType:'application/octet-stream',buffer:disk});
  await page.waitForFunction(()=>document.querySelector('.dw-media-selection')?.textContent.includes('QA-DISK.d64'));
  assert.ok(await page.getByRole('button',{name:'Einlegen & starten',exact:true}).isEnabled());
  assert.ok(await page.locator('.modern-flip-summary').isVisible());
  await page.screenshot({path:path.join(out,'media.png')});
  await page.getByRole('button',{name:'Einlegen & starten',exact:true}).click();
  await page.waitForFunction(()=>window.__calls.some(x=>x.url.includes('run_prg')),{timeout:15000});
  const calls=await page.evaluate(()=>window.__calls);assert.ok(calls.findIndex(x=>x.url.includes(':mount'))<calls.findIndex(x=>x.url.includes('run_prg')));
  await page.locator('.dw-media-drop input[type=file]').setInputFiles([{name:'SIDE-A.d64',mimeType:'application/octet-stream',buffer:disk},{name:'SIDE-B.d64',mimeType:'application/octet-stream',buffer:disk}]);
  await page.locator('.modern-flip-summary').click();await flip().locator('.dw-set-list li').nth(1).waitFor();assert.equal(await flip().locator('.dw-set-list li').count(),2);
  await nav('files');assert.equal(await flip().count(),0,'file manager uses the central Disk Flip route');await page.getByRole('button',{name:/Lokale Ablage anzeigen/}).click();assert.equal(await page.locator('.dw-browser-grid.has-local .dw-browser-list').count(),2);
  await checkMenu('.dw-manager-primary .dw-manager-more');
  await page.locator('.dw-remote-caption input[type=checkbox]').check();
  await checkMenu('.dw-manager-selection-bar .dw-manager-more');
  await page.locator('.dw-remote-caption input[type=checkbox]').uncheck();
  await page.locator('.dw-file-row',{hasText:'SIDE-A.d64'}).locator('.dw-file-main').click({timeout:5000});
  assert.ok(await page.locator('.dw-inspector').isVisible());
  const tools=page.getByRole('region',{name:'Diskoperationen'});
  const reset=tools.getByRole('button',{name:'Einlegen & Reset',exact:true});
  await tools.getByRole('combobox',{name:'Ziellaufwerk'}).selectOption('b');
  const writes=()=>page.evaluate(()=>window.__calls.filter(x=>x.method==='PUT').length);
  const before=await writes();
  await reset.click();
  const confirmation=page.getByRole('dialog',{name:'Einlegen & Reset'});
  assert.equal(await confirmation.locator('select').inputValue(),'b');
  assert.match(await confirmation.innerText(),/SIDE-A\.d64/);
  await page.keyboard.press('Escape');
  assert.equal(await writes(),before,'Opening and cancelling the reset must not write to the device');
  assert.ok(await reset.evaluate(el=>el===document.activeElement));
  await page.locator('.wb-file-inspector > details > summary').click();
  await page.locator('.wb-file-inspector > details .dw-details summary').focus();
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('.wb-file-inspector > details > summary').evaluate(el=>el===document.activeElement&&!el.parentElement.open));
  await page.screenshot({path:path.join(out,'files.png')});
  await nav('disk');assert.equal(await flip().count(),0);
  await checkDropBorders('demo.d64',[0]);
  await checkDropBorders('test.prg',[1]);
  await page.locator('.dw-workspace input[accept=".d64,.d71,.d81"]:not([multiple])').setInputFiles({name:'QA-DISK.d64',mimeType:'application/octet-stream',buffer:disk});
  await page.waitForSelector('.dw-disk-pane .c64-file-card');
  await checkDropBorders('test.prg',[1,2]);
  console.log('PASS workbench borders for disk images, local files and D64, including disabled targets and cancellation');
  await checkMenu('.dw-workbench-more');
  await page.locator('.dw-workspace input[accept=".d64,.d71,.d81"]:not([multiple])').setInputFiles({name:'SECOND-DISK.d64',mimeType:'application/octet-stream',buffer:disk});
  await page.waitForFunction(()=>document.querySelector('.wb-image-name')?.textContent.includes('TESTDISK'));
  const mountsBefore=await page.evaluate(()=>window.__calls.filter(x=>x.url.includes(':mount')).length);
  await page.locator('.dw-disk-pane').evaluate((el,bytes)=>{const transfer=new DataTransfer();for(const name of ['SIDE-C.d64','SIDE-D.d64'])transfer.items.add(new File([new Uint8Array(bytes)],name));for(const type of ['dragover','drop'])el.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer}));},Array.from(disk));
  await nav('flip');await flip().locator('.dw-set-list li').nth(3).waitFor();assert.equal(await flip().locator('.dw-set-list li').count(),4);await nav('disk');
  assert.equal(await page.evaluate(()=>window.__calls.filter(x=>x.url.includes(':mount')).length),mountsBefore);
  const panes=await page.evaluate(()=>{const a=document.querySelector('.dw-disk-pane').getBoundingClientRect(),b=document.querySelector('.dw-selected-preview,.dw-preview-empty').getBoundingClientRect();return {a:{x:a.x,y:a.y},b:{x:b.x,y:b.y}}});assert.ok(panes.a.x<panes.b.x&&Math.abs(panes.a.y-panes.b.y)<80,JSON.stringify(panes));
  await page.screenshot({path:path.join(out,'disk.png'),fullPage:true});
  assert.deepEqual(errors,[]);console.log('PASS compact media start, disk set, visible disk actions, reset cancellation, disk preview, Disk Flip');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
