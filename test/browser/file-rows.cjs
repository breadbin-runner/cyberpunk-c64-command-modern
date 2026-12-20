'use strict';
// Exercise the shared renderer against each desktop bridge, without a device.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {DESIGN_PRESETS}=require('../../src/design/design-tokens.cjs');
const dist=path.resolve(process.argv[2]||'dist');
const disk=fs.readFileSync(path.resolve(__dirname,'../fixtures/test-disk-40t.d64'));

async function review(browser,platform,theme) {
  const page=await browser.newPage({viewport:{width:1060,height:910},deviceScaleFactor:2,reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const capture=async (locator,name)=>{
    if(!process.env.FILE_ROW_SHOTS||platform!=='darwin')return;
    await locator.screenshot({path:path.join(process.env.FILE_ROW_SHOTS,name+'-'+theme+'.png')});
  };
  try {
    await page.route(/^https?:/,route=>route.abort());
    await page.addInitScript(({platform,theme,tokens})=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64tool-ultimate-enabled','true');
      localStorage.setItem('c64u-host','ultimate.test.invalid');
      localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:true,reducedMotion:true}));
      const entries=['Music','Cosmail [Side 1].d64','Cosmail [Side 2].d64','Info.txt']
        .map((name,i)=>({name,directory:i===0,size:i===3?166:174848}));
      const test=window.rowTest={pauses:[]};
      window.c64Desktop={platform,setLanguage(){},designProfile:{version:1,tokens,layout:{theme}},
        request:async(_id,r)=>{
          const url=new URL(r.url);let data={errors:[]};
          if(url.pathname==='/list')data={path:'/',entries};
          if(url.pathname==='/v1/info')data={firmware_version:'1.2.1'};
          if(url.pathname==='/v1/drives')data={drives:[{a:{enabled:true,type:'1541',bus_id:8}}]};
          return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
        },
        onTransferProgress:(_id,report)=>{test.report=report;return ()=>{};},
        saveRemoteFile:(id,r)=>new Promise(resolve=>{
          test.path=new URL(r.url).searchParams.get('path');
          test.cancel=()=>resolve({ok:true,cancelled:true});
          test.report(66);
        }),
        setTransferPaused:async(_id,paused)=>{test.pauses.push(paused);return true;},
        cancel:()=>test.cancel?.()
      };
    },{platform,theme,tokens:DESIGN_PRESETS.find(p=>p.id===theme).tokens});
    await page.goto(pathToFileURL(path.join(dist,'index.html')).href);
    const nav=async n=>{
      await page.locator('main').focus();
      await page.keyboard.press((platform==='darwin'?'Meta':'Control')+'+'+n);
    };
    await page.locator('.modern-navigation').waitFor();
    const files=page.locator('.modern-navigation button[data-page=files]').first();
    assert.equal(await files.getAttribute('aria-keyshortcuts'),platform==='darwin'?'Meta+2':'Control+2');
    await nav(2);
    const manager=page.locator('.dw-manager:visible');
    const list=manager.locator('.dw-remote-list'),rows=list.locator('.dw-file-row');
    const actions=rows.locator('.dw-row-actions'),buttons=actions.nth(1).locator('button');
    await rows.nth(3).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.deepEqual(await list.locator('.dw-remote-caption span').allInnerTexts(),['NAME','TYP','GRÖSSE','AKTIONEN']);
    assert.deepEqual(await actions.locator('button').allInnerTexts(),['Öffnen','Starten','Einlegen','Starten','Einlegen','Herunterladen']);
    assert.deepEqual(await rows.locator('.dw-file-type').allInnerTexts(),['ORDNER','D64','D64','TXT']);
    const colors=await rows.locator('.dw-file-type').evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).color));
    assert.equal(new Set(colors).size,3);
    const aligned=async()=>{
      for(const [selector,edge] of [['.dw-file-type','center'],['.dw-file-size','right'],['.dw-row-actions','left'],['.dw-row-actions','right']]){
        const values=await rows.locator(selector).evaluateAll((nodes,edge)=>nodes.map(el=>{
          const r=el.getBoundingClientRect();return edge==='center'?r.x+r.width/2:r[edge];
        }),edge);
        assert.equal(values.length,4);
        assert.ok(Math.max(...values)-Math.min(...values)<1,selector+' '+edge+' '+values);
      }
      assert.ok(await list.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    };
    await aligned();
    await list.evaluate(el=>el.scrollIntoView({block:'center'}));
    await buttons.first().hover();
    const fills=()=>buttons.evaluateAll(nodes=>nodes.map(el=>getComputedStyle(el).backgroundColor));
    const [active,idle]=await fills();
    assert.equal(active,'rgb(255, 218, 64)');
    assert.notEqual(active,idle);
    assert.equal(await rows.nth(1).locator('.dw-file-main').evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    await capture(list,'Dateimanager');
    await buttons.last().hover();
    assert.deepEqual(await fills(),[idle,active]);
    await page.mouse.move(0,0);
    await buttons.last().focus();
    await page.keyboard.press('Shift+Tab');
    assert.deepEqual(await fills(),[active,idle]);
    await page.setViewportSize({width:900,height:600});
    await aligned();
    await rows.nth(1).locator('.dw-file-main').click();
    await aligned();
    await rows.nth(2).getByRole('checkbox').check();
    assert.equal(await actions.count(),0);
    const all=list.locator('.dw-remote-caption input');
    await all.check();
    assert.equal(await list.locator('.dw-file-check input:checked').count(),4);
    await all.uncheck();
    await actions.last().locator('button').click();
    await nav(7);
    const jobs=manager.locator('.dw-transfer-list');
    const controls=jobs.locator('.wb-transfer-actions button');
    await controls.nth(1).waitFor();
    assert.equal(await page.evaluate(()=>rowTest.path),'/Info.txt');
    assert.equal(await jobs.locator('.dw-file-type').textContent(),'TXT');
    await controls.first().click();
    await jobs.getByRole('button',{name:'Übertragung fortsetzen'}).waitFor();
    await capture(jobs,'Transferzentrale');
    await controls.first().click();
    await page.waitForFunction(()=>rowTest.pauses.length===2);
    assert.deepEqual(await page.evaluate(()=>rowTest.pauses),[true,false]);
    await controls.last().click();
    await jobs.locator('[data-state=cancelled]').waitFor();
    await nav(2);
    await manager.locator('input[type=file][multiple]:not([webkitdirectory])').first().setInputFiles([
      {name:'Beispiel mit längerem Namen.d64',mimeType:'application/octet-stream',buffer:disk},
      {name:'Info.txt',mimeType:'text/plain',buffer:Buffer.from('QA')}
    ]);
    const local=manager.locator('.dw-manager-local');
    await local.locator('.dw-local-file').nth(1).waitFor();
    assert.deepEqual(await local.locator('.dw-file-type').allTextContents(),['D64','TXT']);
    await local.getByRole('checkbox').first().check();
    await capture(local,'Ablage');
    await nav(3);
    const flip=page.locator('.dw-flip:visible');
    await flip.locator('input[accept=".d64,.d71,.d81"]').setInputFiles({name:'Seite B.d64',mimeType:'application/octet-stream',buffer:disk});
    await flip.locator('.dw-set-select').click();
    assert.equal(await flip.locator('.dw-file-type').textContent(),'D64');
    assert.equal(await flip.locator('.dw-row-actions button').count(),3);
    await capture(flip.locator('.dw-set-list'),'Disk-Flip');
    await nav(6);
    await page.locator('.dw-workspace input[accept=".d64,.d71,.d81"]:not([multiple])').first().setInputFiles({name:'Testdisk.d64',mimeType:'application/octet-stream',buffer:disk});
    const directory=page.locator('.dw-disk-pane:visible');
    await directory.locator('.c64-file-main').first().click();
    assert.equal(await directory.locator('.dw-file-type').first().textContent(),'PRG');
    assert.match(await directory.locator('.dw-file-size').first().innerText(),/1 BLOCK/i);
    await page.mouse.move(0,0);
    await capture(directory.locator('.c64-panel-body').first(),'Werkstatt');
    assert.deepEqual(errors,[]);
    console.log('PASS',platform,theme,'columns, hover, keyboard focus, batch, transfer controls, local files, flip and workbench');
  } finally {await page.close();}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    for(const platform of ['darwin','win32','linux'])for(const theme of ['original','paper'])await review(browser,platform,theme);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
