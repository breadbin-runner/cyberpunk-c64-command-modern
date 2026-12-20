'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

function simulatedDevice({bytes,language='de'}) {
  localStorage.setItem('c64-command-language',language);
  localStorage.setItem('c64-command-setup-done','1');
  localStorage.setItem('c64-command-motion','off');
  localStorage.setItem('c64u-host','modal-test.invalid');
  localStorage.setItem('c64tool-ultimate-enabled','true');
  localStorage.setItem('c64-command-preferences',JSON.stringify({startPage:'remote',autoConnect:true,reducedMotion:true}));
  window.c64Desktop={platform:'darwin',version:'QA',setLanguage(){},cancel(){},onDesignProfile:()=>()=>{},
    designProfile:{version:1,tokens:{},layout:{}},
    request:async(_id,req)=>{
      const route=new URL(req.url).pathname;
      const data=route==='/v1/info'?{product:'C64 Ultimate',firmware_version:'QA'}:route==='/v1/drives'?{drives:[]}:{};
      return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify({...data,errors:[]})};
    },
    liveKeyboard:async(action)=>action==='start'?'test-session':undefined,
    hvsc:{loadIndex:async()=>null,listOwn:async()=>[{path:'/test/SID Check.sid',title:'SID Check',size:bytes.length}],read:async()=>bytes},
    sceneArt:{list:async()=>({}),preset:async(scene,index)=>({[scene]:{kind:'preset',index}}),restore:async()=>({})}
  };
}

const output=path.resolve('test/results/large-dialogs');

async function visible(locator) {
  assert.ok(await locator.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return r.width>0 && r.height>0 && [[r.left+4,r.top+4],[r.right-4,r.bottom-4]].every(([x,y])=>
      x>=0 && y>=0 && x<innerWidth && y<innerHeight && el.contains(document.elementFromPoint(x,y)));
  }),await locator.textContent()+' is exposed inside the viewport');
}

async function checkFrame(dialog) {
  await visible(dialog.getByRole('heading',{level:2}));
  await visible(dialog.locator('.large-dialog-close'));
  for(const button of await dialog.locator('.c64-dialog-footer button:visible').all())await visible(button);
  return dialog.evaluate(el=>{
    const rect=node=>node.getBoundingClientRect().toJSON();
    return [rect(el.querySelector('header')),rect(el.querySelector('footer,.c64-dialog-footer'))];
  });
}

async function tabThrough(page,dialog) {
  const close=dialog.locator('.large-dialog-close');
  await close.focus();
  const candidates=dialog.locator('button:enabled:visible,input:enabled:visible,select:enabled:visible,summary:visible,[tabindex="0"]:visible');
  const controls=await candidates.all();
  const frame=await checkFrame(dialog);
  for(const next of controls.slice(1).concat(close)){
    await page.keyboard.press('Tab');
    assert.ok(await next.evaluate(el=>el===document.activeElement),'Tab reaches '+await next.textContent());
    await visible(next);
  }
  await page.keyboard.press('Shift+Tab');
  assert.ok(await controls.at(-1).evaluate(el=>el===document.activeElement));
  assert.deepEqual(await checkFrame(dialog),frame);
}

async function scrollToEnd(dialog,last) {
  const frame=await checkFrame(dialog);
  const body=dialog.locator('.c64-dialog-body');
  await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await visible(last);
  assert.deepEqual(await checkFrame(dialog),frame);
  assert.ok(await body.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Content fits horizontally');
}

async function review(browser,language) {
  const de=language==='de', page=await browser.newPage({viewport:{width:900,height:570},reducedMotion:'reduce'});
  page.setDefaultTimeout(7500);
  const errors=[];page.on('pageerror',err=>errors.push(err.message));
  const shot=name=>page.screenshot({path:path.join(output,name+'-'+language+'.png')});
  try {
    await page.route(/^https?:/,request=>request.abort());
    await page.addInitScript(simulatedDevice,{language,bytes:Array.from(await fs.readFile('dist/assets/SID-Check.sid'))});
    await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    const dialog=page.getByRole('dialog'),keyboard=page.getByRole('button',{name:de?'Live-Tastatur':'Live keyboard',exact:true});
    await keyboard.click();
    await dialog.getByText(de?'Eingabe aktiv':'Input active',{exact:true}).waitFor();
    assert.ok(await dialog.locator('.device-key-status').evaluate(el=>el===document.activeElement));
    await tabThrough(page,dialog);await shot('tastatur');
    await dialog.getByRole('button',{name:de?'Alle 66 Tasten':'All 66 keys'}).click();
    const caps=dialog.locator('[data-cap]');assert.equal(await caps.count(),66);
    assert.equal(await dialog.locator('[data-cap="space"]').innerText(),'SPACE');
    await tabThrough(page,dialog);
    await dialog.locator('.c64-dialog-body').evaluate(el=>{el.scrollTop=0;});
    for(const cap of await caps.all())await visible(cap);
    await shot('tastatur-voll');
    await page.keyboard.press('Escape');
    assert.ok(await keyboard.evaluate(el=>el===document.activeElement));

    await page.keyboard.press('Meta+4');await page.locator('.hvsc-scene-tools summary').click();
    const art=page.getByRole('button',{name:de?'SZENENBILDER':'SCENE IMAGES',exact:true});
    await art.click();
    assert.ok(await dialog.locator('.large-dialog-close').evaluate(el=>el===document.activeElement));
    await checkFrame(dialog);await shot('szenenbilder');
    assert.equal(await dialog.locator('.hvsc-motif-choice').count(),15);
    assert.ok(await dialog.locator('.hvsc-motif-name').evaluateAll(labels=>labels.every(label=>{
      const range=document.createRange();range.selectNodeContents(label);
      const tile=label.closest('button').getBoundingClientRect();
      return [...range.getClientRects()].every(r=>r.left>=tile.left && r.right<=tile.right);
    })),'Motif names fit their tiles');
    await tabThrough(page,dialog);
    await scrollToEnd(dialog,dialog.locator('.hvsc-art-format-note'));await shot('szenenbilder-ende');
    const motif=dialog.locator('.hvsc-motif-choice').last();await motif.click();
    assert.equal(await motif.getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Escape');assert.ok(await art.evaluate(el=>el===document.activeElement));
    await page.locator('.hvsc-browse-options summary').click();
    const add=page.locator('.hvsc-scene-add');await add.click();
    assert.ok(await dialog.locator('.hvsc-custom-name-input').evaluate(el=>el===document.activeElement));
    await page.keyboard.press('Escape');assert.ok(await add.evaluate(el=>el===document.activeElement));
    await add.click();
    await dialog.locator('.hvsc-custom-name-input').fill('Retro Arcade');
    await dialog.getByRole('button',{name:de?'Übernehmen':'Apply',exact:true}).click();
    await dialog.waitFor({state:'detached'});
    assert.ok(await page.locator('.hvsc-browse-options summary').evaluate(el=>el===document.activeElement));

    const settings=page.getByRole('button',{name:de?'Einstellungen':'Settings',exact:true});
    await settings.click();
    assert.ok(await dialog.locator('.large-dialog-close').evaluate(el=>el===document.activeElement));
    const sections=dialog.locator('.cx-settings-nav button'),body=dialog.locator('.c64-dialog-body');
    for(let i=0;i<4;i++){
      await sections.nth(i).click();
      assert.equal(await body.evaluate(el=>el.scrollTop),0,'Each category starts at the top');
      if(i===0)for(const summary of await body.locator('summary:visible').all())await summary.click();
      await checkFrame(dialog);await shot('einstellungen-'+['verbindung','darstellung','module','hilfe'][i]);
      await tabThrough(page,dialog);
      await scrollToEnd(dialog,i===3?body.locator('.cx-shortcut-list dd').last():body.locator('button:visible,select:visible,input:visible').last());
    }
    const wizard=dialog.getByRole('button',{name:de?'Einrichtungsassistent öffnen':'Open setup assistant'});
    await wizard.click();
    const assistant=page.locator('[data-setup-overlay]');await assistant.waitFor();
    await page.keyboard.press('Escape');await assistant.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.closest('.cx-settings-help'));
    await page.keyboard.press('Escape');assert.ok(await settings.evaluate(el=>el===document.activeElement));
    assert.deepEqual(errors,[]);
    console.log('PASS '+language+': both keyboards, 15 motifs, custom scene and four settings categories at 900 × 570');
  } finally {await page.close();}
}

(async()=>{
  await fs.mkdir(output,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {for(const language of ['de','en'])await review(browser,language);}
  finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
