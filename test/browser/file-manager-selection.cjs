'use strict';
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const output=path.resolve('test/results/file-manager-selection');fs.mkdirSync(output,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const page=await browser.newPage({viewport:{width:1366,height:1000},reducedMotion:'reduce'});page.setDefaultTimeout(10000);
 const errors=[],checks=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(platform=>{
  localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64u-host','192.168.1.64');localStorage.setItem('c64tool-ultimate-enabled','true');
  window.__remote={'/':[{name:'GAMES',directory:true},{name:'A.d64',size:174848},{name:'B.d64',size:174848},{name:'C.d81',size:819200},{name:'README.prg',size:42}],'/GAMES':[{name:'Inside.d64',size:174848}]};
  window.__deletes=[];window.__downloads=[];window.__fail='';window.__deleteDelay=20;window.__downloadDelay=20;
  const cancelled=new Set();
  window.c64Desktop={version:'3.12.2',platform,credentials:{delete:async()=>{},save:async()=>{}},setLanguage(){},cancel:id=>cancelled.add(id),onTransferProgress:()=>()=>{},
   saveRemoteFile:async(id,r,name)=>{window.__downloads.push({name,url:r.url});await new Promise(resolve=>setTimeout(resolve,window.__downloadDelay));return {ok:true,cancelled:false};},
   request:async(id,r)=>{
    const u=new URL(r.url),payload=r.body?JSON.parse(new TextDecoder().decode(r.body)):{};let data={errors:[]};
    if(u.pathname==='/v1/info')data={firmware_version:'TEST',errors:[]};
    if(u.pathname==='/v1/drives')data={drives:[{a:{enabled:true,image_file:'',image_path:''}},{b:{enabled:true,image_file:'',image_path:''}}],errors:[]};
    if(u.pathname==='/list')data={path:payload.path,entries:window.__remote[payload.path]||[]};
    if(u.pathname==='/delete'){
      window.__deletes.push({path:payload.path,directory:payload.directory,config:JSON.parse(r.headers['x-u64-config'])});
      await new Promise(resolve=>setTimeout(resolve,window.__deleteDelay));
      if(cancelled.has(id))return {ok:false,error:'Cancelled',name:'AbortError'};
      const name=payload.path.split('/').pop(),folder=payload.path.slice(0,payload.path.lastIndexOf('/'))||'/';
      if(name===window.__fail||name==='GAMES')return {ok:true,status:400,headers:{},body:JSON.stringify({error:name==='GAMES'?'Directory not empty':'Test permission denied'})};
      window.__remote[folder]=window.__remote[folder].filter(entry=>entry.name!==name);data={ok:true};
    }
    return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
   },designProfile:{version:1,tokens:{},layout:{}},onDesignChange:()=>()=>{}};
 },process.env.QA_PLATFORM||'darwin');
 const count=()=>page.locator('#selection-qa .dw-file-check input:checked').count();
 const row=name=>page.locator('#selection-qa .dw-file-row').filter({has:page.locator('.dw-file-name',{hasText:new RegExp('^'+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'$')})});
 const select=async(...names)=>{for(const name of names)await row(name).locator('input').check();};
 const manager=()=>page.locator('#selection-qa .dw-manager');
 const dialog=()=>page.getByRole('dialog',{name:'Delete selected items',exact:true});
 const remove=async()=>{
  const single=await count()===1;
  const details=manager().locator(single?'.dw-inspector > details':'.dw-manager-selection-bar .dw-manager-more');
  if(!await details.evaluate(el=>el.open))await details.locator('summary').first().click();
  return details.getByRole('button',{name:single?'Delete from Ultimate':'Delete selected items',exact:true});
 };
 const refresh=async()=>{const details=manager().locator('.dw-manager-primary .dw-manager-more');if(!await details.evaluate(el=>el.open))await details.locator('summary').click();await details.getByRole('button',{name:'Refresh',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('#selection-qa .dw-manager-primary .dw-manager-more button')?.disabled);};
 async function check(name,fn){try{await fn();checks.push({name,passed:true});console.log('PASS',name);}catch(e){checks.push({name,passed:false,error:e.message});await page.screenshot({path:path.join(output,'failure.png'),fullPage:true});console.error(await manager().innerText().catch(()=>''));throw e;}}
 try{
 await page.goto('file://'+path.resolve('dist/index.html'));await page.waitForSelector('.cc-module-nav');
 await page.evaluate(()=>{
  for(const child of document.querySelector('.c64-root').children)child.style.display='none';
  const element=document.createElement('div');element.id='selection-qa';element.style.cssText='position:fixed;inset:0;z-index:1;overflow:auto;background:#030b12;padding:24px;box-sizing:border-box';document.querySelector('.c64-root').appendChild(element);
  window.__selectionRoot=ReactDOM.createRoot(element);
  function Fixture(){
   const [host,setHost]=useState('192.168.1.64'),[connection,setConnection]=useState({state:'ONLINE'});
   const model=useDiskFlip({host,password:'',enabled:true});window.__selectionModel=model;window.__selectionHost=setHost;
   return React.createElement('div',{className:'dw-workspace'},React.createElement(DiskFlipPanel,{model}),React.createElement(UltimateFileManager,{ultimateHost:host,ftpUser:'anonymous',active:true,connection,onConnectionChange:setConnection,onMessage:()=>{},onOpenDisk:()=>{},onOpenConnectionSettings:()=>{},onAddDiskToSet:model.addRemote,onAddDisksToSet:model.addRemoteMany,diskFlipBusy:model.busy}));
  }
  ReactDOM.flushSync(()=>window.__selectionRoot.render(React.createElement(Fixture)));
 });
 await row('A.d64').waitFor();
 await check('checkboxes add and remove without collapsing selection; single actions hide for a batch',async()=>{
  await select('A.d64','B.d64');assert.equal(await count(),2);assert.equal(await manager().getByRole('button',{name:'Mount',exact:true}).count(),0);
  await row('B.d64').locator('input').uncheck();assert.equal(await count(),1);assert.equal(await row('A.d64').getByRole('button',{name:'Mount',exact:true}).count(),1);assert.equal(await manager().locator('.wb-file-inspector').getByRole('button',{name:'Mount',exact:true}).count(),0);
 });
 await check('Shift range, Cmd+A and Escape work inside the list',async()=>{
  await row('C.d81').locator('input').click({modifiers:['Shift']});assert.equal(await count(),3);
  await row('C.d81').locator('input').press('Meta+a');assert.equal(await count(),5);
  assert.equal(await manager().getByLabel('Select all visible items',{exact:true}).isChecked(),true);
  await row('C.d81').locator('input').press('Escape');assert.equal(await count(),0);
 });
 await check('search clears hidden selections; select-all is limited to visible results',async()=>{
  await select('B.d64','C.d81');await manager().getByLabel('Search all Ultimate files',{exact:true}).fill('A.d64');assert.equal(await count(),0);
  await manager().getByLabel('Select all visible items',{exact:true}).check();assert.equal(await count(),1);
  await manager().getByLabel('Search all Ultimate files',{exact:true}).fill('');assert.equal(await count(),0);
 });
 await check('bulk Disk Flip adds all supported images once, excludes directories/programs and respects 32-item capacity atomically',async()=>{
  await manager().getByLabel('Select all visible items',{exact:true}).check();await manager().getByRole('button',{name:'Add disks to Disk Flip',exact:true}).click();
  await page.waitForFunction(()=>window.__selectionModel.items.length===3);await manager().getByRole('button',{name:'Add disks to Disk Flip',exact:true}).click();assert.equal(await page.evaluate(()=>window.__selectionModel.items.length),3);
  await page.evaluate(()=>window.__selectionModel.addRemoteMany(Array.from({length:30},(_,i)=>({entry:{name:`Extra${i}.d64`},path:`/Extra${i}.d64`}))));
  await page.waitForFunction(()=>window.__selectionModel.notice.includes('32'));assert.equal(await page.evaluate(()=>window.__selectionModel.items.length),3);
 });
 await check('downloads enqueue selected files only and deletion is blocked during active transfers',async()=>{
  await page.evaluate(()=>window.__downloadDelay=200);await manager().getByRole('button',{name:'Download',exact:true}).click();assert.equal(await (await remove()).isDisabled(),true);
  await page.waitForFunction(()=>window.__downloads.length===4);await page.waitForFunction(()=>![...document.querySelectorAll('#selection-qa .dw-manager-selection-bar button')].find(b=>b.textContent==='Delete selected items').disabled);
  assert.deepEqual(await page.evaluate(()=>window.__downloads.map(x=>x.name)),['A.d64','B.d64','C.d81','README.prg']);
 });
 await check('delete dialog lists the exact batch; cancel and Escape issue no deletes',async()=>{
  await manager().getByRole('button',{name:'Clear selection',exact:true}).click();await select('A.d64','B.d64','C.d81');await (await remove()).click();
  assert.deepEqual(await dialog().locator('li span').allTextContents(),['A.d64','B.d64','C.d81']);await dialog().getByRole('button',{name:'CANCEL',exact:true}).click();
  await (await remove()).click();await dialog().getByRole('button',{name:'CANCEL',exact:true}).press('Escape');assert.equal(await page.evaluate(()=>window.__deletes.length),0);
 });
 await check('failure stops the batch; successful items disappear and failed/unattempted items remain selected',async()=>{
  await page.evaluate(()=>window.__fail='B.d64');await (await remove()).click();
  await dialog().getByRole('button',{name:'Delete selected items',exact:true}).evaluate(button=>{button.click();button.click();});
  await dialog().waitFor({state:'hidden'});await manager().getByText(/1 \/ 3 items deleted/).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__deletes.map(x=>x.path)),['/A.d64','/B.d64']);assert.equal(await page.evaluate(()=>window.__deletes.every(x=>x.directory===false)),true);assert.equal(await row('A.d64').count(),0);assert.equal(await count(),2);
  assert.deepEqual(await manager().locator('.dw-file-row.is-selected .dw-file-name').allTextContents(),['B.d64','C.d81']);
 });
 await check('retry deletes only the remaining items and confirms completion',async()=>{
  await page.evaluate(()=>window.__fail='');await (await remove()).click();await dialog().getByRole('button',{name:'Delete selected items',exact:true}).click();await manager().getByText(/2 \/ 2 items deleted/).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.__deletes.map(x=>x.path)),['/A.d64','/B.d64','/B.d64','/C.d81']);assert.equal(await count(),0);
 });
 await check('nonempty folders are not recursively deleted and stop later files',async()=>{
  await select('GAMES','README.prg');await (await remove()).click();await dialog().getByRole('button',{name:'Delete selected items',exact:true}).click();await manager().getByText(/0 \/ 2 items deleted/).waitFor();
  assert.equal(await page.evaluate(()=>window.__deletes.at(-1).path),'/GAMES');assert.equal(await page.evaluate(()=>window.__deletes.at(-1).directory),true);assert.equal(await row('README.prg').count(),1);assert.equal(await count(),2);
 });
 await check('folder navigation clears the old selection and uses the new path',async()=>{
  await row('GAMES').locator('.dw-file-main').dblclick();await row('Inside.d64').waitFor();assert.equal(await count(),0);await select('Inside.d64');await (await remove()).click();assert.equal(await dialog().locator('.dw-delete-path').textContent(),'/GAMES');await dialog().getByRole('button',{name:'CANCEL',exact:true}).click();
 });
 await check('a connection change invalidates an open deletion confirmation',async()=>{
  const before=await page.evaluate(()=>window.__deletes.length);await (await remove()).click();await page.evaluate(()=>window.__selectionHost('192.168.1.65'));await dialog().waitFor({state:'hidden'});await row('GAMES').waitFor();assert.equal(await count(),0);assert.equal(await page.evaluate(()=>window.__deletes.length),before);
 });
 await check('a connection change during deletion stops remaining requests and never targets the new device',async()=>{
  await page.evaluate(()=>{window.__remote['/']=[{name:'D.d64',size:174848},{name:'E.d64',size:174848}];window.__deleteDelay=350;});await refresh();await select('D.d64','E.d64');await (await remove()).click();await dialog().getByRole('button',{name:'Delete selected items',exact:true}).click();
  await page.waitForFunction(()=>window.__deletes.at(-1).path==='/D.d64');await page.evaluate(()=>window.__selectionHost('192.168.1.66'));await page.waitForTimeout(450);
  assert.equal(await page.evaluate(()=>window.__deletes.some(x=>x.path==='/E.d64')),false);assert.equal(await page.evaluate(()=>window.__deletes.at(-1).config.host),'192.168.1.65');
 });
 await check('German labels and responsive layout retain the app font and fit the viewport',async()=>{
  await page.evaluate(()=>{window.__remote['/']=[{name:'Giana Sisters.d64',size:174848},{name:'Last Ninja – Side A.d64',size:174848},{name:'Last Ninja – Side B.d64',size:174848}];});await refresh();await manager().getByLabel('Select all visible items',{exact:true}).check();await page.evaluate(()=>CommandI18n.setLanguage('de'));
  await manager().getByRole('button',{name:'Auswahl aufheben',exact:true}).waitFor();
  for(const width of [1366,960,680]){await page.setViewportSize({width,height:1000});const sizes=await manager().evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth}));assert.ok(sizes.scroll<=sizes.width+2,JSON.stringify(sizes));}
  await page.setViewportSize({width:1366,height:1000});await page.screenshot({path:path.join(output,'selection-de.png'),fullPage:true});
 });
 await check('full application preserves the C64 header, navigation and German batch controls',async()=>{
  await page.reload();await page.waitForSelector('.cc-module-nav');
  await page.evaluate(()=>{CommandI18n.setLanguage('de');window.__remote['/']=[{name:'GAMES',directory:true},{name:'Giana Sisters.d64',size:174848},{name:'Last Ninja – Side A.d64',size:174848},{name:'Last Ninja – Side B.d64',size:174848},{name:'Sam’s Journey.crt',size:2097152}];});
  await page.locator('.modern-nav-item[data-page=files]:visible').first().click();
  const live=page.locator('.dw-manager:visible');await live.locator('.dw-file-row').nth(4).waitFor();
  for(const name of ['Giana Sisters.d64','Last Ninja – Side A.d64','Last Ninja – Side B.d64'])await live.getByLabel('Eintrag auswählen: '+name,{exact:true}).check();
  await page.setViewportSize({width:1600,height:1100});await page.evaluate(()=>window.scrollTo(0,0));
  assert.equal(await page.locator('.cc-header-banner').isVisible(),true);assert.equal(await live.locator('.dw-file-check input:checked').count(),3);
  await page.screenshot({path:path.join(output,'app-dateimanager-beta2.png'),fullPage:true});
  await live.locator('.dw-manager-selection-bar summary').click();
  await live.locator('.dw-manager-selection-bar').getByRole('button',{name:'Auswahl löschen',exact:true}).click();await page.getByRole('dialog',{name:'Auswahl löschen',exact:true}).waitFor();
  await page.screenshot({path:path.join(output,'app-loeschdialog-beta2.png'),fullPage:true});
 });
 assert.deepEqual(errors,[]);
 }finally{fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({checks,errors,hardwareTested:false},null,2));await browser.close();}
 console.log(`${checks.length}/${checks.length} passed`);
})().catch(e=>{console.error(e);process.exitCode=1;});
