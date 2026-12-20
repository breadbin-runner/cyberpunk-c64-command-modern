'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const output=path.resolve('test/results/beta5');fs.mkdirSync(output,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const page=await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce'});
 page.setDefaultTimeout(12000);const errors=[],checks=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',message=>{if(message.type()==='error')console.log('BROWSER',message.text());});
 await page.addInitScript(()=>{
  localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','off');
  localStorage.setItem('c64u-host','192.168.1.64');localStorage.setItem('c64tool-ultimate-enabled','true');
  window.__downloads=[];window.__downloadFail=[];window.__saveCancel=false;window.__remote={};window.__requests=[];window.__fail=[];window.__slow=false;window.__offline=false;window.__late='';
  window.__drives={a:{enabled:true,image_file:'',image_path:''},b:{enabled:true,image_file:'',image_path:''}};
  const listeners=new Map(),cancelled=new Set();
  window.c64Desktop={version:'QA',credentials:{delete:async()=>{},save:async()=>{}},setLanguage:()=>{},uploadFile:()=>null,saveRemoteFile:async(id,r,name)=>{
      window.__downloads.push({name,url:r.url,config:r.headers['x-u64-config']});
      if(window.__saveCancel){window.__saveCancel=false;return {ok:true,cancelled:true};}
      if(window.__downloadFail.includes(name)){window.__downloadFail=window.__downloadFail.filter(n=>n!==name);return {ok:false,error:'Download interrupted'};}
      for(let i=1;i<=4;i++){await new Promise(resolve=>setTimeout(resolve,window.__slow?250:10));if(cancelled.has(id))return {ok:false,name:'AbortError',error:'Cancelled'};listeners.get(id)?.(i);}
      return {ok:true,cancelled:false};
    },
   cancel:id=>cancelled.add(id),onTransferProgress:(id,callback)=>{listeners.set(id,callback);return()=>listeners.delete(id);},
   request:async(id,r)=>{
    const url=new URL(r.url);window.__requests.push({url:r.url,method:r.method,headers:r.headers,body:url.pathname.includes('writemem')?Array.from(r.body):null});let data={errors:[]};
    if(url.pathname==='/v1/machine:readmem'){const bytes=new Uint8Array(url.searchParams.get('address')==='0400'?1000:1);if(bytes.length>1)bytes.set([18,5,1,4,25,46]);return {ok:true,status:200,headers:{},body:bytes};}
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
 const nav=async key=>{const ids={F1:'home',F2:'disk',F3:'files',F7:'hvsc',F8:'transfers',F12:'flip'};let item=page.locator('.modern-nav-item[data-page='+ids[key]+']:visible');if(!await item.count())await page.locator('.studio-tools-toggle').click();item=page.locator('.modern-nav-item[data-page='+ids[key]+']:visible');await item.first().click();await page.waitForTimeout(150);};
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

  await check('Transfer Center is its own module and starts with an empty shared queue',async()=>{
   await nav('F8');
   await page.getByRole('heading',{level:1,name:'Transfers',exact:true}).waitFor();
   assert.equal(await page.getByRole('heading',{level:1}).count(),1,'one visible workspace heading');
   await page.getByText('Your transfer queue is empty',{exact:true}).waitFor();
   assert.equal(await page.locator('.dw-manager-primary:visible').count(),0);
  });
  await check('uploads can be appended during a transfer and continue across module changes',async()=>{
   await page.waitForFunction(()=>!document.querySelector('.is-transfer-center button')?.disabled);
   await page.evaluate(()=>window.__slow=true);await drop([{name:'FIRST.prg',bytes:[1,2,3,4]},{name:'SECOND.prg',bytes:[5]}],'.is-transfer-center');
   await page.waitForFunction(()=>document.querySelector('.dw-transfers')?.textContent.includes('Uploading…'));
   const meter=page.locator('.dw-transfer-row[data-state=uploading] .wb-meter-track > span').first();
   await meter.waitFor();
   assert.equal(await meter.evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
   await page.emulateMedia({reducedMotion:'no-preference'});await page.evaluate(()=>{document.documentElement.dataset.reducedMotion='false';document.documentElement.dataset.motion='on';});
   assert.ok(await meter.evaluate(el=>parseFloat(getComputedStyle(el).transitionDuration)>0));
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('.dw-transfer-row[data-state=uploading] .wb-transfer-meter')).some(el=>{
     const native=el.querySelector('progress');return native.value>0&&native.value<native.max&&parseFloat(el.querySelector('.wb-meter-track span').style.width)===Math.floor(native.value*100/native.max);
   }));
   await page.screenshot({path:path.join(output,'transfer-animation-upload.png')});
   await page.evaluate(()=>{document.documentElement.dataset.reducedMotion='true';document.documentElement.dataset.motion='off';});
   await drop([{name:'THIRD.prg',bytes:[6]}],'.is-transfer-center');
   await nav('F2');await nav('F8');await idle();
   assert.deepEqual((await uploads()).map(r=>r.headers['x-u64-name']),['FIRST.prg','SECOND.prg','THIRD.prg']);
   assert.equal(await page.locator('.dw-transfer-row').count(),3);
  });
  await check('cancel one waiting file preserves the rest of the queue',async()=>{
   await drop([{name:'KEEP.prg',bytes:[1,2]},{name:'CANCEL.prg',bytes:[3]}],'.is-transfer-center');
   await page.locator('.dw-transfer-row').filter({has:page.locator('strong',{hasText:/^CANCEL.prg$/})}).getByRole('button',{name:'Cancel this file',exact:true}).click();await idle();
   assert.equal((await uploads()).some(r=>r.headers['x-u64-name']==='CANCEL.prg'),false);assert.deepEqual(await page.evaluate(()=>window.__remote['KEEP.prg'].bytes),[1,2]);
  });
  await check('a queued upload conflict remains visible after switching to another module',async()=>{
   await drop([{name:'BEFORE-CONFLICT.prg',bytes:[1,2,3]},{name:'FIRST.prg',bytes:[9]}],'.is-transfer-center');
   await nav('F2');await dialog().waitFor();assert.equal(await dialog().isVisible(),true);
   await dialog().getByRole('button',{name:'Skip file',exact:true}).click();await idle();
   assert.deepEqual(await page.evaluate(()=>window.__remote['FIRST.prg'].bytes),[1,2,3,4]);await nav('F8');
  });
  const downloadFile=async (name,action='Download')=>{
   const row=page.locator('.dw-file-row').filter({has:page.getByText(name,{exact:true})});
   if(action==='Download'){
    assert.equal(await row.locator('button.is-primary').innerText(),action);
    await row.getByRole('button',{name:action,exact:true}).click();
   }else{
    await row.locator('.dw-file-main').click();
    await page.locator('.wb-file-inspector .wb-file-actions').getByRole('button',{name:action,exact:true}).click();
   }
  };
  await check('downloads share the queue, show progress and retry only the failed file',async()=>{
   await page.evaluate(()=>{window.__remote['GET.prg']={bytes:[1,2,3,4]};window.__remote['RETRY.prg']={bytes:[5,6,7,8]};window.__downloadFail=['RETRY.prg'];});
   await page.getByRole('button',{name:'Choose downloads on Ultimate',exact:true}).click();await page.waitForTimeout(200);
   await page.waitForFunction(()=>[...document.querySelectorAll('.dw-file-name')].some(e=>e.textContent==='GET.prg'));
   await page.evaluate(()=>{window.__remote['NEW-IN-FOLDER.prg']={bytes:[9]};});
   await page.locator('.dw-manager:visible').getByRole('button',{name:'Refresh',exact:true}).click();
   await page.waitForFunction(()=>[...document.querySelectorAll('.dw-file-name')].some(e=>e.textContent==='NEW-IN-FOLDER.prg'));
   await downloadFile('GET.prg');await downloadFile('RETRY.prg');await nav('F8');
   await page.waitForFunction(()=>[...document.querySelectorAll('.dw-transfer-row')].some(e=>e.textContent.includes('GET.prg')&&e.querySelector('progress').value>0&&e.querySelector('progress').value<4));
   assert.equal(await page.locator('.dw-transfer-row[data-state=downloading][data-direction=download]').count(),1);
   await page.screenshot({path:path.join(output,'transfer-progress-en.png')});await idle();
   const row=page.locator('.dw-transfer-row').filter({has:page.locator('strong',{hasText:/^RETRY.prg$/})});assert.match(await row.innerText(),/Failed/);
   await row.getByRole('button',{name:'Retry this file',exact:true}).click();await idle();
   assert.deepEqual(await page.evaluate(()=>window.__downloads.map(d=>d.name)),['GET.prg','RETRY.prg','RETRY.prg']);
   await page.getByLabel('Show transfers',{exact:true}).selectOption('download');assert.equal(await page.locator('.dw-transfer-row').count(),2);await page.getByLabel('Show transfers',{exact:true}).selectOption('all');
  });
  await check('cancelling an active download is reported as cancelled, not completed',async()=>{
   await nav('F3');await downloadFile('GET.prg','Save to computer');await nav('F8');
   const row=page.locator('.dw-transfer-row').filter({has:page.locator('strong',{hasText:/^GET.prg$/})}).last();await row.getByRole('button',{name:'Cancel this file',exact:true}).click();await idle();assert.match(await row.innerText(),/Cancelled/);
  });
  await check('German Transfer Center labels are translated and the finished list can be cleared',async()=>{
   await page.evaluate(()=>CommandI18n.setLanguage('de'));await page.getByRole('heading',{level:1,name:'Transferzentrale',exact:true}).waitFor();await page.locator('.dw-transfer-intro').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'transfer-center-de.png')});
   await page.getByRole('button',{name:'Abgeschlossene Einträge entfernen',exact:true}).click();assert.equal(await page.locator('.dw-transfer-row').count(),0);await page.evaluate(()=>CommandI18n.setLanguage('en'));
  });
  await check('the supplied zero-block D64 offers alternatives before any device write',async()=>{
   await nav('F1');
   await page.locator('.dw-media-drop input[type=file]').setInputFiles('test/fixtures/sid-chip-club.d64');
   const before=await page.evaluate(()=>window.__requests.filter(r=>r.method==='PUT'||r.url.includes(':mount')).length);
   await page.getByRole('button',{name:'Mount and start',exact:true}).click();await page.getByRole('group',{name:'Alternative disk start',exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.__requests.filter(r=>r.method==='PUT'||r.url.includes(':mount')).length),before);
   await page.screenshot({path:path.join(output,'disk-start-alternative.png')});
  });
  await check('explicit fallback mounts the supplied image and sends LOAD wildcard with RUN',async()=>{
   await page.getByRole('button',{name:'Start through LOAD',exact:true}).click();
   await page.getByText('The LOAD command was sent. Check the C64 screen.',{exact:true}).first().waitFor({timeout:30000});
   const requests=await page.evaluate(()=>window.__requests);
   const typed=requests.filter(r=>r.url.includes('writemem?address=0277')).flatMap(r=>r.body);assert.equal(String.fromCharCode(...typed),'LOAD"*",8,1\rRUN\r');
   const mount=requests.findIndex(r=>r.url.includes(':mount'));const reset=requests.findIndex(r=>r.url.includes('machine:reset'));assert.ok(mount>=0&&reset>mount);
  });
  assert.deepEqual(errors,[]);
 }finally{fs.writeFileSync(path.join(output,'report.json'),JSON.stringify({checks,errors},null,2));await browser.close();}
 console.log(`${checks.length}/${checks.length} passed`);
})().catch(error=>{console.error(error);process.exitCode=1;});
