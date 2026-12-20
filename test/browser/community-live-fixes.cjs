'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

async function review(browser){
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:/,request=>request.abort());
  await page.addInitScript(()=>{
    localStorage.setItem('c64-command-language','de');
    localStorage.setItem('c64-command-motion','off');
    localStorage.setItem('c64u-host','ultimate.test.invalid');
    localStorage.setItem('c64tool-ultimate-enabled','true');
    localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:true,reducedMotion:true}));
    window.qaDrive={path:'',stops:0,mounts:0};
    window.c64Desktop={platform:'darwin',setLanguage(){},cancel(){},designProfile:{version:1,tokens:{},layout:{}},
      onDesignProfile:()=>()=>{},
      liveKeyboard:async action=>{if(action==='stop')window.qaDrive.stops++;return 'session';},
      request:async(_id,request)=>{
        const route=new URL(request.url).pathname;
        if(route.endsWith('/a:mount')){
          window.qaDrive.mounts++;
          window.qaDrive.path=window.qaDrive.mounts<=2?'/Temp/cache/upload/temp073F':'/Temp/cache/upload/temp0740';
        }
        let data={errors:[]};
        if(route==='/v1/info')data={product:'C64 Ultimate',firmware_version:'1.2.1',errors:[]};
        if(route==='/v1/drives')data={drives:[{a:{enabled:true,type:'1541',bus_id:8,image_file:window.qaDrive.path}}]};
        return {ok:true,status:200,body:JSON.stringify(data),headers:{'content-type':'application/json'}};
      }};
    document.addEventListener('keydown',event=>{if(event.key==='Escape')window.qaEscape=event.isTrusted;},true);
  });
  const clickHeadingAndEscape=async(layer,heading)=>{
    await layer.locator(heading).click();
    await page.keyboard.press('Escape');
    await layer.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>window.qaEscape),true);
  };
  await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
  await clickHeadingAndEscape(page.locator('.cx-firstrun'),'.cx-fr-rail-title');
  await page.locator('.studio-topbar').waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('c64-command-setup-done')),null);
  const settings=page.locator('.cx-settings');
  await page.locator('.modern-settings-link').click();
  await settings.getByRole('button',{name:'Hilfe',exact:true}).click();
  await settings.getByRole('button',{name:/Einrichtungsassistent öffnen/i}).click();
  await clickHeadingAndEscape(page.locator('.cx-firstrun'),'.cx-fr-rail-title');
  assert.equal(await settings.isVisible(),true);
  await clickHeadingAndEscape(settings,'.large-dialog-header h2');
  await page.locator('.modern-info').click();
  await clickHeadingAndEscape(page.locator('.cx-about-dialog'),'.cx-about-bar h2');
  const menu=page.locator('#studio-tools-list'),toggle=page.locator('.studio-tools-toggle');
  await toggle.click();
  await menu.click({position:{x:1,y:1}});
  assert.equal(await menu.isVisible(),true);
  await page.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  assert.equal(await toggle.evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press('Meta+5');
  const live=page.getByRole('button',{name:'Live-Tastatur',exact:true});
  await live.click();
  const keyboard=page.getByRole('dialog');
  await keyboard.getByText('Eingabe aktiv',{exact:true}).waitFor();
  await clickHeadingAndEscape(keyboard,'.large-dialog-header h2');
  assert.equal(await page.evaluate(()=>window.qaDrive.stops),1);
  assert.equal(await live.evaluate(el=>el===document.activeElement),true);
  assert.equal(await page.locator('main[data-workspace="remote"]').isVisible(),true);
  await page.keyboard.press('Meta+1');
  const file='Barry Boomer Trapped Again.d64',deck=page.locator('.dw-media-drop:visible');
  await deck.locator('input[type=file]').setInputFiles({name:file,mimeType:'application/octet-stream',
    buffer:fs.readFileSync('test/fixtures/test-disk-40t.d64')});
  await deck.locator('.dw-media-actions button.is-primary').click();
  await deck.getByText(/von Laufwerk A gestartet \(hochgeladene Kopie\)/).first().waitFor();
  const strip=page.locator('.modern-flip-summary');
  await strip.getByText(file,{exact:true}).waitFor();
  assert.doesNotMatch(await strip.innerText(),/temp|cache\/upload/i);
  await deck.locator('.dw-media-actions button.is-primary').click();
  await deck.getByText(/Einlegen bestätigt\. Das Laufwerk hat den Diskettennamen nicht bestätigt\./).first().waitFor();
  assert.doesNotMatch(await deck.locator('.dw-notice:visible').allTextContents().then(x=>x.join(' ')),/started|drive|mount accepted|could not/i);
  await strip.getByText('Laufwerk A belegt',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.qaDrive.mounts),2);
  await page.keyboard.press('Meta+3');
  const flip=page.locator('.dw-flip:visible');
  await flip.locator('input[accept=".d64,.d71,.d81"]').setInputFiles(['Side A.d64','Side B.d64'].map(name=>({
    name,mimeType:'application/octet-stream',buffer:fs.readFileSync('test/fixtures/test-disk-40t.d64')
  })));
  await flip.locator('.dw-field input[maxlength="80"]').fill('Barry Boomer Set');
  await flip.locator('.dw-flip-controls button.is-primary').click();
  await flip.locator('.dw-set-list .dw-badge').first().waitFor();
  await page.keyboard.press('Meta+1');
  await strip.getByText('Barry Boomer Set',{exact:true}).waitFor();
  assert.doesNotMatch(await strip.innerText(),/temp|cache\/upload/i);
  assert.deepEqual(errors,[]);
  console.log('PASS Escape: first-run, reopened setup, settings, About, tools focus, live keyboard. PASS German local autostart, cache path and neutral fallback.');
}
(async()=>{const browser=await chromium.launch();try{await review(browser);}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
