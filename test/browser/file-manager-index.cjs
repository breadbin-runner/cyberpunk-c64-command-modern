'use strict';
const {chromium}=require('playwright'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const output=path.resolve('test/results/file-manager-index');fs.mkdirSync(output,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const page=await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(platform=>{
  localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','off');
  const root=[{name:'GAMES',directory:true,size:0,modifiedAt:null,datePrecision:'unknown'},{name:'older.d64',directory:false,size:100,modifiedAt:'2024-01-01T00:00:00.000Z',datePrecision:'exact'},{name:'newer.d64',directory:false,size:100,modifiedAt:'2026-01-01T00:00:00.000Z',datePrecision:'exact'},{name:'unknown.d64',directory:false,size:100,modifiedAt:null,datePrecision:'unknown'}];
  window.__remote={'/':root,'/GAMES':[{name:'inside.d64',directory:false,size:100,modifiedAt:'2025-01-01T00:00:00.000Z',datePrecision:'approximate'},{name:'Start & Go.prg',directory:false,size:30}]};
  window.__indexCalls=[];window.__requests=[];window.__mountResults=[];
  const driveImages={a:'',b:''};
  const results=window.__remote['/GAMES'].map(entry=>({...entry,path:'/GAMES/'+entry.name,parent:'/GAMES'}));
  const status={phase:'complete',foldersScanned:2,pendingFolders:0,entries:6,partial:false,lastError:''};
  window.c64Desktop={version:'3.12.2',platform,designProfile:{version:1,tokens:{},layout:{}},setLanguage(){},onDesignChange:()=>()=>{},onTransferProgress:()=>()=>{},cancel(){},credentials:{delete:async()=>{},save:async()=>{}},onFileIndexProgress:()=>()=>{},
   saveRemoteFile:async(_id,request)=>{window.__downloadPath=new URL(request.url).searchParams.get('path');return {ok:true,cancelled:false};},
   fileIndex:async(action,config,payload)=>{window.__indexCalls.push(action);return action==='search'?{ok:true,status,total:results.filter(entry=>entry.path.toLowerCase().includes(payload.query.toLowerCase())).length,results:results.filter(entry=>entry.path.toLowerCase().includes(payload.query.toLowerCase()))}:{ok:true,status};},
   request:async(_id,request)=>{
    const url=new URL(request.url),payload=request.body?JSON.parse(new TextDecoder().decode(request.body)):{};
    window.__requests.push({url:request.url,method:request.method});
    let data={errors:[]};
    if(url.pathname==='/v1/info')data={firmware_version:'1.2.1',errors:[]};
    const mount=url.pathname.match(/^\/v1\/drives\/([ab]):mount$/);
    if(request.method==='PUT'&&mount)driveImages[mount[1]]=window.__ignoreMount?'':url.searchParams.get('image');
    if(url.pathname==='/v1/drives')data={drives:Object.entries(driveImages).map(([drive,file])=>({[drive]:{enabled:true,image_file:file,image_path:''}})),errors:[]};
    if(url.pathname==='/list')data={path:payload.path,entries:window.__remote[payload.path]||[]};
    return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
   }
  };
 },process.env.QA_PLATFORM||'darwin');
 try{
  await page.goto('file://'+path.resolve('dist/index.html'));await page.waitForSelector('.cc-module-nav');
  await page.evaluate(()=>{
   for(const child of document.querySelector('.c64-root').children)child.style.display='none';
   const element=document.createElement('div');element.id='index-qa';element.style.cssText='position:fixed;inset:0;z-index:1;overflow:auto;background:#030b12;padding:24px;box-sizing:border-box';document.querySelector('.c64-root').appendChild(element);
   const root=ReactDOM.createRoot(element);
   function Fixture(){const [connection,setConnection]=useState({state:'ONLINE'}),[transferView,setTransferView]=useState(false);return React.createElement('div',{className:'dw-workspace'},React.createElement(UltimateFileManager,{ultimateHost:'192.168.1.64',ftpUser:'anonymous',active:true,indexReady:true,transferView,onOpenTransfers:()=>setTransferView(true),onBrowseFiles:()=>setTransferView(false),connection,onConnectionChange:setConnection,onMessage:()=>{},onOpenDisk:()=>{},onOpenConnectionSettings:()=>{},onSystemAnimation:()=>({finish:(_ok,detail)=>window.__mountResults.push(detail)})}));}
   ReactDOM.flushSync(()=>root.render(React.createElement(Fixture)));
  });
  const manager=page.locator('#index-qa .dw-manager');
  await manager.locator('.dw-file-name',{hasText:'newer.d64'}).waitFor();
  await page.waitForFunction(()=>window.__indexCalls.includes('start'));
  await manager.getByRole('button',{name:'☆ Add to favorites'}).click();
  assert.equal(await manager.getByLabel('Favorites').locator('option').count(),2);
  const filters=manager.locator('.dw-file-filters');
  assert.equal(await filters.evaluate(element=>element.open),false);
  await filters.locator('summary').click();
  await manager.getByRole('button',{name:'PRG',exact:true}).click();
  assert.equal(await manager.locator('.dw-file-name').count(),1);
  await manager.getByRole('button',{name:'All',exact:true}).click();
  await manager.getByLabel('Search scope').selectOption('folder');
  await manager.getByLabel('Search all Ultimate files').fill('newer');
  assert.equal(await manager.locator('.dw-file-name').count(),1);
  await manager.getByLabel('Search all Ultimate files').fill('');
  await manager.getByLabel('Search scope').selectOption('all');
  await manager.getByLabel('Sort files').selectOption('date');
  assert.deepEqual(await manager.locator('.dw-file-name').allTextContents(),['newer.d64','older.d64','GAMES','unknown.d64']);
  await page.screenshot({path:path.join(output,'Vorschau-Datumssortierung.png')});
  await filters.locator('summary').click();
  await manager.getByLabel('Search all Ultimate files').fill('inside');
  const result=manager.locator('.dw-index-result',{hasText:'inside.d64'});await result.waitFor();
  assert.match(await result.innerText(),/\/GAMES\/inside\.d64/);
  await page.screenshot({path:path.join(output,'Vorschau-Suche.png')});
  await result.locator('..').getByRole('button',{name:'Mount',exact:true}).click();
  const mountDialog=page.getByRole('dialog',{name:'Mount · no reset',exact:true});
  assert.match(await mountDialog.innerText(),/\/GAMES\/inside\.d64/);
  await mountDialog.getByLabel('TARGET DRIVE',{exact:true}).selectOption('b');
  assert.equal(await page.evaluate(()=>window.__requests.some(r=>r.url.includes(':mount'))),false);
  await mountDialog.getByRole('button',{name:'MOUNT',exact:true}).click();
  await manager.getByText('Image mounted read-only. No reset sent.',{exact:true}).waitFor();
  const mountRequests=await page.evaluate(()=>window.__requests.filter(r=>r.url.includes(':mount')));
  assert.equal(mountRequests.length,1);
  const mountUrl=new URL(mountRequests[0].url);
  assert.equal(mountUrl.pathname,'/v1/drives/b:mount');
  assert.equal(mountUrl.searchParams.get('image'),'/GAMES/inside.d64');
  assert.equal(mountUrl.searchParams.get('mode'),'readonly');
  assert.equal(await page.evaluate(()=>window.__mountResults.at(-1)),'IMAGE MOUNTED · NO RESET');
  await page.evaluate(()=>window.__ignoreMount=true);
  await result.locator('..').getByRole('button',{name:'Mount',exact:true}).click();
  await mountDialog.getByRole('button',{name:'MOUNT',exact:true}).click();
  const unverified='Mount accepted. The drive did not confirm the disk name.';
  await manager.getByText(unverified,{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.__mountResults.at(-1)),unverified);
  assert.equal(await page.evaluate(()=>window.__requests.filter(r=>r.url.includes(':mount')).length),2);
  assert.equal(await page.evaluate(()=>window.__requests.some(r=>r.url.includes(':reset'))),false);
  assert.equal(await manager.getByLabel('Search all Ultimate files').inputValue(),'inside');
  await manager.getByLabel('Search all Ultimate files').fill('Start & Go');
  assert.equal(await result.count(),0);
  const program=manager.locator('.dw-index-result-row').filter({hasText:'Start & Go.prg'});
  await program.getByRole('button',{name:'Start',exact:true}).click();
  const launchDialog=page.getByRole('dialog',{name:'Start program',exact:true});
  assert.match(await launchDialog.innerText(),/\/GAMES\/Start & Go\.prg/);
  await launchDialog.getByRole('button',{name:'CANCEL',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.__requests.some(r=>r.url.includes('run_prg'))),false);
  await program.getByRole('button',{name:'Start',exact:true}).click();
  await launchDialog.getByRole('button',{name:'Start',exact:true}).click();
  await manager.getByText('Sent to the Ultimate: Start & Go.prg',{exact:true}).waitFor();
  const launchRequests=await page.evaluate(()=>window.__requests.filter(r=>r.url.includes('run_prg')));
  assert.equal(launchRequests.length,1);
  assert.equal(new URL(launchRequests[0].url).searchParams.get('file'),'/GAMES/Start & Go.prg');
  await manager.getByLabel('Search all Ultimate files').fill('inside');
  await result.click();
  await manager.locator('.dw-file-name',{hasText:'inside.d64'}).waitFor();
  assert.equal(await manager.getByLabel('Search all Ultimate files').inputValue(),'');
  assert.equal(await manager.getByLabel('Select item: inside.d64').isChecked(),true);
  await manager.locator('.dw-breadcrumbs').getByRole('button',{name:'Ultimate',exact:true}).click();
  await manager.getByRole('button',{name:'Transfer Center',exact:true}).click();
  await manager.getByRole('button',{name:'Choose downloads on Ultimate',exact:true}).click();
  await manager.getByLabel('Search all Ultimate files').fill('inside');
  await result.locator('..').getByRole('button',{name:'Download',exact:true}).click();
  await page.waitForFunction(()=>window.__downloadPath==='/GAMES/inside.d64');
  assert.deepEqual(errors,[]);
  console.log('PASS search paths, date sorting, direct PRG start, and read-only mount without reset');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
