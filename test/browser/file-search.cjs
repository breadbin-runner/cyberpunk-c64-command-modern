'use strict';

const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {createFileIndex}=require('../../src/files/file-index.cjs');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:900,height:570},reducedMotion:'reduce'});
    page.setDefaultTimeout(7500);
    const errors=[],queries=[];
    page.on('pageerror',error=>errors.push(error.message));
    const folders={'/':[{name:'GAMES',isDirectory:true}],'/GAMES':[{name:'Elite.d64',size:128},{name:'Elite.sid',size:16}]};
    let hold=null,searchFailure='',scanFailure=false,scanWait=null;
    const index=createFileIndex({
      delayMs:0,
      ftpFactory:()=>({
        async access(){if(scanFailure)throw Error('FTP offline');},
        async list(folder){if(folder==='/GAMES')await scanWait;return folders[folder];},
        close(){}
      }),
      onProgress:status=>{void page.evaluate(status=>window.indexProgress?.(status),status).catch(()=>{});}
    });
    function holdNextSearch(){
      let enter,release;
      const entered=new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Expected a file-index search request')),7500);
        enter=()=>{clearTimeout(timer);resolve();};
      });
      const wait=new Promise(resolve=>{release=resolve;});
      hold={enter,wait};
      return {entered,release};
    }
    await page.exposeFunction('previewFileIndex',async(action,config,payload={})=>{
      if(action==='search'){
        queries.push({...payload});
        const held=hold;
        hold=null;
        if(held){held.enter();await held.wait;}
        if(searchFailure==='reject')throw Error('Indexdienst nicht erreichbar');
        try{return {ok:true,...index.search(payload.query,payload.sort,payload.offset,payload.type)};}
        catch(error){return {ok:false,error:error.message};}
      }
      if(action==='start'||action==='refresh')return {ok:true,status:index.start(config,{force:action==='refresh'})};
      if(action==='cancel')return {ok:true,status:index.cancel()};
      if(action==='pause')return {ok:true,status:index.setPaused(payload.paused)};
      return {ok:true,status:index.status()};
    });
    await page.addInitScript(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64u-host','192.168.1.64');
      localStorage.setItem('c64tool-ultimate-enabled','true');
      localStorage.setItem('c64-command-preferences',JSON.stringify({startPage:'files',autoConnect:true,reducedMotion:true}));
      window.c64Desktop={platform:'darwin',cancel(){},fileIndex:async(action,config,payload)=>{
        const reply=await window.previewFileIndex(action,config,payload);
        if(action==='search')window.lastAnsweredQuery=payload.query;
        return reply;
      },
        onFileIndexProgress:listener=>{window.indexProgress=listener;return ()=>{delete window.indexProgress;};},
        request:async(_id,r)=>{
          const route=new URL(r.url).pathname;
          let body={errors:[]};
          if(route==='/v1/info')body={firmware_version:'Preview',product:'C64 Ultimate',errors:[]};
          if(route==='/list')body={path:'/',entries:[{name:'GAMES',directory:true}]};
          return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(body)};
        }};
    });
    await page.goto('file://'+path.resolve(__dirname,'../../dist/index.html'));
    const manager=page.locator('.dw-manager:visible');
    const input=manager.getByRole('textbox',{name:'Alle Ultimate-Dateien durchsuchen'});
    const results=manager.getByLabel('Ultimate-Suchergebnisse');
    const caption=manager.locator('.dw-list-caption').filter({hasText:'ALLE ULTIMATE-DATEIEN'});
    const pending=results.getByText('Dateiindex wird durchsucht …',{exact:true});
    const empty=results.getByText('Keine passenden Dateien',{exact:true});
    const retry=results.getByRole('button',{name:'Suche wiederholen',exact:true});
    const elite=results.locator('.dw-index-result').filter({hasText:'Elite.d64'});

    await input.waitFor();
    await manager.locator('.dw-file-name').filter({hasText:'GAMES'}).waitFor();
    const filters=manager.locator('.dw-file-filters');
    await filters.locator('summary').click();
    await filters.getByRole('button',{name:'Disketten',exact:true}).click();
    await filters.getByLabel('Dateien sortieren').selectOption('date');
    await filters.locator('summary').click();

    const delayed=holdNextSearch();
    await input.fill('Elite');
    await pending.waitFor();
    await delayed.entered;
    assert.equal(await empty.count(),0);
    assert.equal(await caption.locator('span').count(),1);
    delayed.release();
    await elite.waitFor();
    assert.match(await elite.innerText(),/\/GAMES\/Elite\.d64/);
    assert.equal(await results.locator('.dw-index-result').count(),1);
    console.log('PASS pending search becomes a filtered hit and shows the path');

    await input.fill('Missing');
    await empty.waitFor();
    assert.match(await caption.innerText(),/0 Ergebnisse/i);
    assert.equal(await retry.count(),0);
    console.log('PASS confirmed empty result shows zero matches');

    await input.fill('x'.repeat(257));
    await results.getByRole('alert').getByText(/höchstens 256 Zeichen/).waitFor();
    assert.equal(await empty.count(),0);
    assert.equal(await caption.locator('span').count(),1);
    const bad=queries.length;
    await retry.click();
    await results.getByRole('alert').getByText(/höchstens 256 Zeichen/).waitFor();
    assert.equal(queries.length,bad+1);
    assert.deepEqual(queries.at(-1),queries.at(-2));
    console.log('PASS rejected search text shows the index error and retries the same request');

    searchFailure='reject';
    await input.fill('Elite');
    await results.getByRole('alert').getByText(/Indexdienst nicht erreichbar/).waitFor();
    assert.equal(await empty.count(),0);
    assert.equal(await elite.count(),0);
    const original=queries.at(-1);
    searchFailure='';
    const recovery=holdNextSearch();
    await retry.press('Enter');
    await pending.waitFor();
    await recovery.entered;
    assert.equal(await retry.count(),0);
    assert.ok(await input.evaluate(el=>document.activeElement===el));
    recovery.release();
    await elite.waitFor();
    assert.deepEqual(queries.at(-1),original);
    assert.equal(await input.inputValue(),'Elite');
    console.log('PASS IPC failure recovers on keyboard retry with the same query, sort and filter');

    const obsolete=holdNextSearch();
    await input.fill('Earlier');
    await pending.waitFor();
    await obsolete.entered;
    await input.fill('Elite');
    await elite.waitFor();
    obsolete.release();
    await page.waitForFunction(()=>window.lastAnsweredQuery==='Earlier');
    assert.equal(await elite.count(),1);
    assert.equal(await empty.count(),0);
    console.log('PASS late empty response cannot replace newer hits');

    scanFailure=true;
    await filters.locator('summary').click();
    await filters.getByRole('button',{name:'Index aktualisieren',exact:true}).click();
    await filters.locator('summary').click();
    await results.getByRole('alert').getByText('FTP offline',{exact:true}).waitFor();
    assert.equal(await empty.count(),0);
    scanFailure=false;
    let finishScan;
    scanWait=new Promise(resolve=>{finishScan=resolve;});
    await results.getByRole('button',{name:'Index aktualisieren',exact:true}).click();
    await results.getByText('Suche während der Indizierung…',{exact:true}).waitFor();
    assert.equal(await empty.count(),0);
    assert.equal(await caption.locator('span').count(),1);
    finishScan();
    await elite.waitFor();
    await results.getByRole('alert').waitFor({state:'detached'});
    assert.deepEqual(errors,[]);
    console.log('PASS failed index scan shows its cause and a rebuild restores the search');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
