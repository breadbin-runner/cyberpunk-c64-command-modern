'use strict';
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const dist = resolve(process.argv[2] || 'dist');
const url = name => pathToFileURL(resolve(dist,name)).href;

async function fullyVisible(locator, description) {
  // Native layout, clipping, sticky footers and overlaps must all leave the control exposed.
  const visible = await locator.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && [[r.left+3,r.top+3],[r.right-3,r.bottom-3]].every(([x,y]) =>
      x >= 0 && x < innerWidth && y >= 0 && y < innerHeight && el.contains(document.elementFromPoint(x,y)));
  });
  assert.ok(visible,description);
}

async function inspect(browser, language, zoom) {
  const page = await browser.newPage({viewport:{width:900/zoom,height:600/zoom},deviceScaleFactor:zoom,reducedMotion:'reduce'});
  await page.route(/^https?:/,route=>route.abort());
  await page.addInitScript(language=>{
    localStorage.setItem('c64-command-language',language);
    window.c64Desktop={
      setLanguage(){}, designProfile:{version:1,tokens:{},layout:{}}, onDesignProfile:()=>()=>{},
      discoverUltimate:async()=>[], confirmUltimateHost:async(host)=>({ok:host==='ultimate.local'}),
      openManual:async(lang)=>{window.testManual=lang;return true;}, previewDesignProfile(){},
      request:async()=>({ok:false,status:0,headers:{},body:''})
    };
  },language);
  const de = language === 'de';
  try {
    await page.goto(url('index.html'));
    await page.locator('#c64-start-fallback').waitFor({state:'detached'});
    const next = page.locator('.cx-fr-primary');
    await next.click(); await next.click();
    const address = page.locator('.cx-firstrun-input');
    await page.locator('.cx-fr-finder [role=status]').getByText(de?/Keine Antwort/:/No response/).waitFor();
    assert.equal(await page.locator('.cx-fr-content').evaluate(n=>n.scrollTop),0);
    await fullyVisible(address,'address visible before scrolling');
    await fullyVisible(next,'offline action visible with an empty address');
    await address.fill('ultimate.local');
    assert.equal(await next.innerText(),de?'Weiter':'Continue');
    await fullyVisible(address,'address remains visible after entry');
    await fullyVisible(next,'continue visible after entry');
    if (zoom>1) await fullyVisible(page.locator('.cx-fr-address input[type=password]'),'optional password visible after entry');
    await next.click();
    await page.locator('.cx-firstrun select').waitFor();
    await next.click(); await next.click();
    const settings = page.locator('.cx-settings');
    // An unreachable address entered during first-run now opens settings automatically.
    await settings.waitFor();
    await settings.getByRole('button',{name:de?'Hilfe':'Help',exact:true}).click();
    assert.ok(await settings.evaluate(panel=>Math.abs(panel.getBoundingClientRect().bottom-
      panel.querySelector('footer').getBoundingClientRect().bottom)<=3),'footer stays on the lower dialog edge');
    const shortcuts=settings.locator('.cx-shortcut-list');
    await shortcuts.waitFor();
    assert.doesNotMatch(await shortcuts.innerText(),/App neu laden|Reload app|⌘R\b|(?:Ctrl|Strg)\+R\b/i);
    const manuals = settings.locator('.cx-manual-row button');
    assert.equal(await manuals.count(),2);
    await fullyVisible(settings.getByRole('button',{name:de?'Einrichtungsassistent öffnen':'Open setup assistant'}),'setup assistant visible with PDF actions');
    for (const [i,lang] of ['de','en'].entries()) {
      await fullyVisible(manuals.nth(i),'manual visible before scrolling');
      await manuals.nth(i).click();
      assert.equal(await page.evaluate(()=>window.testManual),lang);
    }
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:1280,height:800});
    const nav = await page.locator('.modern-navigation button[data-page]').evaluateAll(nodes=>
      Object.fromEntries(nodes.map(b=>[b.dataset.page,b.querySelector('span')?.textContent.trim()])));
    await page.goto(url('editor.html'));
    await page.locator('#de-tab-layout').click();
    for (const row of await page.locator('.de-order-item').all()) {
      const id = await row.getAttribute('data-order'), label = nav[id==='media'?'home':id];
      assert.equal(await row.locator('.de-order-name').innerText(),label,'editor and navigation match for '+id);
      assert.ok((await row.locator('button').first().getAttribute('aria-label')).startsWith(label));
    }
    console.log('PASS '+language+' '+(zoom*100)+'%: manual address and Continue, both PDF buttons and current editor labels.');
  } finally { await page.close(); }
}

async function startLocallyAndConnect(browser,height) {
  const page=await browser.newPage({viewport:{width:720,height},deviceScaleFactor:1.25,reducedMotion:'reduce'});
  try {
    await page.route(/^https?:/,route=>route.abort());
    await page.addInitScript(()=>{
      localStorage.setItem('c64-command-language','de');
      window.testDeviceCalls=[];
      window.c64Desktop={
        setLanguage(){},cancel(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},
        credentials:{delete:async()=>{}},discoverUltimate:async()=>[{host:'ultimate.local',hostname:'Test Ultimate',ip:'192.0.2.64',deviceId:'test'}],confirmUltimateHost:async()=>({ok:true}),
        request:async(id,request)=>{
          const path=new URL(request.url).pathname;
          window.testDeviceCalls.push(path);
          const files=[{name:'Spiele',directory:true},{name:'Seite A.d64',size:196608},{name:'TEST.prg',size:128},
            ...Array.from({length:40},(_,i)=>({name:'Zusatz-'+i+'.prg',size:8}))];
          const data=path==='/v1/info'?{firmware_version:'QA'}:path==='/v1/drives'?{drives:[]}:path==='/list'?{path:'/',entries:files}:{};
          return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify({...data,errors:[]})};
        }
      };
    });
    await page.goto(url('index.html'));
    await page.locator('#c64-start-fallback').waitFor({state:'detached'});
    const launch=page.getByRole('button',{name:'Ohne Gerät direkt starten'});
    await fullyVisible(launch,'local launch available on first screen');
    await launch.click();
    await page.locator('.modern-deck-top').waitFor();
    assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('c64tool-ultimate-enabled'),window.testDeviceCalls]),['false',[]]);
    const navigate=async id=>{
      await page.locator('.modern-nav-toggle').click();
      await page.locator('.modern-navigation button[data-page="'+id+'"]').click();
    };
    const manager=page.locator('.dw-manager:visible');
    if(height===454){
      await navigate('files');
      const chooseLocal=page.waitForEvent('filechooser');
      await manager.getByRole('button',{name:'Lokale Dateien wählen'}).click();
      await (await chooseLocal).setFiles({name:'Behalten.prg',mimeType:'application/octet-stream',buffer:Buffer.from([1,8,0])});
      await manager.getByText('Behalten.prg',{exact:true}).waitFor();
      await navigate('home');
    }
    const pick=page.getByRole('button',{name:'Vom Computer …'});
    const opening=page.waitForEvent('filechooser');
    await pick.click();
    await (await opening).setFiles({name:'Hallo C64.prg',mimeType:'application/octet-stream',buffer:Buffer.from([1,8,0])});
    const deck=page.locator('.dw-media-card'), connect=deck.getByRole('button',{name:'Ultimate verbinden …'});
    await connect.waitFor();
    await fullyVisible(deck.getByText('Zum Starten dieser Datei ist ein verbundener Ultimate erforderlich.'),'explanation beside connection action');
    await fullyVisible(connect,'connection from selected offline program');
    await page.locator('.modern-settings-link').click();
    const settings=page.locator('.cx-settings'), body=settings.locator('.c64-dialog-body');
    const section=name=>settings.locator('.cx-settings-nav').getByRole('button',{name,exact:true});
    await section('Module').click();
    const firstSwitch=settings.getByRole('switch',{name:'Startdeck',exact:true});
    await fullyVisible(firstSwitch,'first module visible immediately');
    const switches=settings.locator('.cx-module-grid').getByRole('switch');
    assert.equal(await switches.count(),10);
    for (const control of await switches.all()) await fullyVisible(control,'Every module switch fits before scrolling');
    const light=settings.getByRole('switch',{name:'Lichtstudio',exact:true});
    await light.click();
    assert.equal(await light.getAttribute('aria-checked'),'false');
    await light.click();
    assert.equal(await body.evaluate(el=>el.scrollTop),0);
    // The local-only connection section fits without any device fields.
    await section('Verbindung').click();
    assert.equal(await settings.getByPlaceholder('IP-Adresse oder Hostname').count(),0);
    await section('Darstellung').click();
    await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});
    assert.ok(await body.evaluate(el=>el.scrollTop>0));
    await section('Verbindung').click();
    await fullyVisible(settings.getByRole('switch',{name:'Ultimate aktivieren'}),'connection switch at top after scrolled section');
    assert.equal(await body.evaluate(el=>el.scrollTop),0);
    await settings.getByRole('button',{name:'Schließen',exact:true}).click();
    await connect.click();
    const address=settings.getByPlaceholder('IP-Adresse oder Hostname');
    const save=settings.getByRole('button',{name:'Speichern & verbinden'});
    assert.equal(await body.evaluate(el=>el.scrollTop),0);
    await fullyVisible(address,'address at top in contextual connection form');
    const found=settings.getByRole('button',{name:/Test Ultimate/});
    await found.waitFor();
    await fullyVisible(found,'first discovered device is fully visible before scrolling');
    if(height===454) {
      await found.click();
      assert.equal(await address.inputValue(),'ultimate.local');
    } else {
      await address.fill('ultimate.local');
    }
    await fullyVisible(save,'save after typing without scrolling');
    await save.click();
    await settings.waitFor({state:'detached'});
    await fullyVisible(deck.getByRole('button',{name:'Starten',exact:true}),'connected program can start without scrolling or reselecting');
    assert.equal(await deck.getByRole('button',{name:'Starten',exact:true}).isEnabled(),true);
    assert.equal(await deck.locator('.dw-media-selection strong').innerText(),'Hallo C64.prg');
    assert.equal(await page.evaluate(()=>window.testDeviceCalls.includes('/v1/runners:run_prg')),false);
    await navigate('files');
    const row=name=>manager.locator('.dw-file-row').filter({has:page.getByText(name,{exact:true})});
    const openFolder=row('Spiele').getByRole('button',{name:'Ordner öffnen'});
    await openFolder.and(page.locator('button:enabled')).waitFor();
    await fullyVisible(openFolder,'first Ultimate folder opens before any scrolling');
    await fullyVisible(row('TEST.prg').getByRole('button',{name:'Starten'}),'third Ultimate entry acts directly in the first screen');
    const search=manager.getByRole('textbox',{name:'Alle Ultimate-Dateien durchsuchen'});
    await fullyVisible(search,'search is visible even for a long folder');
    await search.fill('Zusatz-39');
    await fullyVisible(row('Zusatz-39.prg').getByRole('button',{name:'Starten'}),'last file is directly accessible by name');
    await search.fill('');
    if(height===454){
      await manager.getByRole('button',{name:'Lokale Ablage anzeigen (1)'}).click();
      await fullyVisible(manager.getByText('Behalten.prg',{exact:true}),'previously staged local file is preserved after connection');
      await manager.getByRole('button',{name:'Zur Ultimate-Liste'}).click();
      await fullyVisible(openFolder,'switching back returns to the remote list');
    }
    assert.equal(await page.evaluate(()=>scrollY),0);
    await navigate('home');
    await deck.getByRole('button',{name:'Starten',exact:true}).click();
    await page.waitForFunction(()=>window.testDeviceCalls.includes('/v1/runners:run_prg'));
    console.log('PASS local one-click launch, offline program connection, visible address and save, switch-to-language scroll reset, selected program ready after automatic return at 125%, 720×'+height+' CSS pixels.');
  } finally {await page.close();}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    for(const height of [480,454]) await startLocallyAndConnect(browser,height);
    for(const language of ['de','en']) for(const zoom of [1,1.25,1.5]) await inspect(browser,language,zoom);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
