'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {chromium}=require('playwright');

const dist=path.resolve(process.argv[2]||'dist');
const disk=fs.readFileSync(path.resolve(__dirname,'../fixtures/test-disk-40t.d64'));
const site='http://localhost:38765';
const layouts=[[900,600,1],[900,600,1.25],[900,600,1.5],[1024,768,1],[1440,900,1]];

async function exposed(locator) {
  return locator.evaluate(el=>{
    const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    return r.width>0&&r.top>=0&&r.bottom<=innerHeight+1&&el.contains(document.elementFromPoint(x,y));
  });
}

async function review(browser,[width,height,zoom]){
  const context=await browser.newContext({viewport:{width:width/zoom,height:height/zoom},deviceScaleFactor:zoom,reducedMotion:'reduce'});
  try{
    const page=await context.newPage();page.setDefaultTimeout(6000);
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      const local=path.resolve(dist,'.'+decodeURIComponent(url.pathname));
      if(url.origin!==site||!local.startsWith(dist+path.sep)||!fs.existsSync(local))return route.abort();
      return route.fulfill({path:local});
    });
    await page.addInitScript(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64tool-ultimate-enabled','true');
      localStorage.setItem('c64u-host','ultimate.test.invalid');
      localStorage.setItem('c64-command-preferences',JSON.stringify({startPage:'files',autoConnect:true,reducedMotion:true}));
      const entries=['A.d64','B.prg','Readme.txt'].map(name=>({name,directory:false,size:174848}));
      window.c64Desktop={platform:'darwin',setLanguage(){},cancel(){},onTransferProgress:()=>()=>{},designProfile:{version:1,tokens:{},layout:{}},
        request:async(_id,r)=>{
          const url=new URL(r.url);let data={errors:[]};
          if(url.pathname==='/list')data={path:'/',entries};
          if(url.pathname==='/v1/info')data={firmware_version:'1.2.1'};
          if(url.pathname==='/v1/drives')data={drives:[{a:{enabled:true,type:'1541',bus_id:8}}]};
          return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
        },
        saveRemoteFile:async(_id,r)=>{window.lastDownload=new URL(r.url).searchParams.get('path');return {ok:true,cancelled:false};}
      };
    });
    await page.goto(site+'/index.html');
    await page.locator('.modern-navigation').waitFor();
    const nav=async key=>{
      await page.locator('main').focus();await page.keyboard.press(key);
    };
    await nav('Meta+2');
    const manager=page.locator('.dw-manager:visible');
    const row=name=>manager.locator('.dw-file-row').filter({has:page.getByText(name,{exact:true})});
    const a=row('A.d64'),b=row('B.prg');
    await a.waitFor();
    const tools=manager.getByRole('region',{name:'Diskoperationen'});
    const reset=tools.getByRole('button',{name:'Einlegen & Reset',exact:true});
    const viewDisk=tools.getByRole('button',{name:'Disk-Verzeichnis ansehen'});
    assert.ok(await reset.isDisabled()&&await viewDisk.isDisabled());
    for(const control of [tools.getByRole('combobox'),reset,viewDisk,tools.getByRole('button',{name:'Zu Disk Flip'}),tools.getByRole('button',{name:'Laufwerk A auswerfen'})]){
      assert.ok(await exposed(control),'Disk controls must be visible before selection: '+control);
    }
    await a.locator('.dw-file-main').click();
    assert.ok(await reset.isEnabled()&&await viewDisk.isEnabled());
    assert.ok(await exposed(reset)&&await exposed(viewDisk));
    assert.equal(await a.getByRole('button',{name:'Einlegen',exact:true}).isVisible(),true);
    assert.equal(await a.getByRole('button',{name:'Starten …',exact:true}).isVisible(),true);
    await b.getByRole('checkbox').check();
    assert.ok(await reset.isDisabled()&&await viewDisk.isDisabled(),'Multiple selections must not keep single-image actions active');
    assert.equal(await a.getByRole('button',{name:'Einlegen',exact:true}).count(),0);
    assert.equal(await manager.locator('.dw-manager-selection-bar').getByRole('button',{name:'Herunterladen',exact:true}).isVisible(),true);
    await nav('Meta+7');
    const empty=manager.locator('.dw-empty-transfer-heading');
    await empty.waitFor();
    // Navigation restores the scroll position on the next animation frame.
    await page.waitForFunction(()=>window.scrollY===0);
    assert.ok(await exposed(empty),'Empty transfer state must be visible at entry');
    assert.ok(await exposed(manager.getByRole('button',{name:'Uploads hinzufügen',exact:true})));
    assert.equal(await manager.locator('.dw-transfer-summary').count(),0);
    assert.ok(await exposed(manager.getByRole('combobox',{name:/Upload-Ziel am Ultimate/})));
    await manager.getByRole('button',{name:'Downloads am Ultimate auswählen'}).click();
    assert.equal(await tools.count(),0);
    if(width===900&&zoom===1.25){
      const third=row('Readme.txt').getByRole('button',{name:'Herunterladen',exact:true});
      // Opening the picker refreshes the remote folder. Wait for that result
      // without clicking or scrolling the disabled row from the previous list.
      await third.and(manager.locator('button:enabled')).waitFor();
      assert.ok(await exposed(third),'Third download should be reachable before any row click or scrolling');
    }
    await b.locator('.dw-file-main').click();
    await page.keyboard.press('Delete');
    assert.equal(await page.getByRole('dialog').count(),0,'Delete must not open a file deletion dialog in the download picker');
    const download=b.getByRole('button',{name:'Herunterladen',exact:true});
    assert.equal(await b.getByRole('button',{name:'Starten',exact:true}).count(),0);
    assert.ok(await exposed(download),'Selected file should retain its visible download action');
    await download.click();await page.waitForFunction(()=>window.lastDownload==='/B.prg');
    await manager.locator('.dw-download-mode').getByRole('button',{name:'Transferzentrale'}).click();
    await manager.locator('.dw-transfer-row[data-state="done"]').waitFor();
    const filter=manager.getByRole('combobox',{name:'Übertragungen anzeigen'});
    await filter.selectOption('failed');
    await manager.getByText('Keine Übertragungen für diesen Filter.').waitFor();
    await manager.getByRole('button',{name:'Alle anzeigen',exact:true}).click();
    assert.equal(await filter.inputValue(),'all');
    await nav('Meta+3');
    const flip=page.locator('.dw-flip:visible'),add=flip.getByRole('button',{name:'Disks hinzufügen'});
    assert.ok(await add.evaluate(el=>!el.disabled&&el.classList.contains('is-primary')));
    assert.equal(await flip.getByRole('button',{name:'Erste Disk einlegen'}).count(),0);
    await flip.locator('input[accept=".d64,.d71,.d81"]').setInputFiles({name:'Seite B.d64',mimeType:'application/octet-stream',buffer:disk});
    await flip.locator('.dw-set-select').click();
    assert.ok(await flip.getByRole('button',{name:/Auswahl einlegen Seite B/}).evaluate(el=>el.classList.contains('is-primary')));
    const label=flip.locator('.dw-flip-open-actions>span');
    assert.match(await label.innerText(),/AUSGEWÄHLTE/);
    await page.evaluate(()=>document.fonts.ready);
    const cdp=await context.newCDPSession(page);await cdp.send('DOM.enable');await cdp.send('CSS.enable');
    const doc=await cdp.send('DOM.getDocument'),node=await cdp.send('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'.dw-flip-open-actions>span'});
    const fonts=await cdp.send('CSS.getPlatformFontsForNode',{nodeId:node.nodeId});
    assert.ok(fonts.fonts.some(font=>font.isCustomFont&&/German/.test(font.familyName)&&font.glyphCount>0),'The actual umlaut glyph should use the German font');
    if(width===900&&zoom===1.25){
      await flip.locator('input[accept=".d64,.d71,.d81"]').setInputFiles({name:'Seite C.d64',mimeType:'application/octet-stream',buffer:disk});
      const second=flip.locator('.dw-set-list li').filter({hasText:'Seite C.d64'});
      const up=second.locator('.dw-mini-actions button').first();
      const exportSet=flip.getByRole('button',{name:'Set exportieren',exact:true});
      // Both the content-sized window and a 600 px frame including the macOS title bar.
      for(const height of [480,454]){
        await page.setViewportSize({width:720,height});
        for(const control of [second,up,exportSet]){
          assert.ok(await exposed(control),'Two-sided set must be editable before scrolling at height '+height);
        }
      }
      await up.click();
      const downloadPromise=page.waitForEvent('download');
      await exportSet.click();
      const setFile=await downloadPromise;
      const exported=JSON.parse(fs.readFileSync(await setFile.path(),'utf8'));
      assert.deepEqual(exported.disks.map(item=>item.name),['Seite C.d64','Seite B.d64']);
      assert.equal(await page.evaluate(()=>scrollY),0,'Reordering and export preserve the viewport');
      await page.setViewportSize({width:720,height:480});
    }
    await nav('Meta+6');
    await page.locator('.dw-workspace input[accept=".d64,.d71,.d81"]').first().setInputFiles({name:'Testdisk.d64',mimeType:'application/octet-stream',buffer:disk});
    const directory=page.locator('.dw-disk-pane:visible'),selected=directory.locator('.c64-file-card button').first();
    await selected.click();
    const preview=page.locator('.dw-selected-preview:visible');
    const listBox=await directory.boundingBox(),previewBox=await preview.boundingBox();
    assert.ok(previewBox.x>=listBox.x+listBox.width-1&&listBox.width>=200,'Preview and directory need usable, separate columns');
    assert.match(await preview.innerText(),/FORTY TRACK/);
    assert.match(await selected.innerText(),/1 BLOCK(?!S|Ö)/);
    if(width===900){
      assert.ok(await exposed(preview.locator('.c64-utility-row button').first()),'Primary action must be exposed after selection');
      const basic=await preview.locator('.c64-crt-inner').boundingBox();
      assert.ok(basic.y+20<=height/zoom&&basic.y+basic.height>0,'First BASIC line should be visible');
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    console.log('PASS',width+'×'+height,zoom*100+'%','disk operations, batch, download mode, queue filters, Disk Flip glyph, selected workbench file');
  }finally{await context.close();}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{for(const layout of layouts)await review(browser,layout);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
