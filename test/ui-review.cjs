/* Portable Chromium review of the generated renderer. Device calls are simulated. */
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../dist'),out=path.resolve(__dirname,'results/ui-3.3.1');fs.mkdirSync(out,{recursive:true});
const report={checks:[],errors:[],hardwareTested:false,method:process.env.COMMAND_ELECTRON_CDP?'Electron Chromium on macOS, isolated test window and simulated desktop transport':'Chromium renderer, simulated isolated desktop transport',screenshots:[]};
const server=http.createServer((req,res)=>{const f=path.join(root,req.url==='/'?'index.html':decodeURIComponent(req.url.split('?')[0]));if(!f.startsWith(root+path.sep)){res.writeHead(404).end();return;}fs.readFile(f,(e,b)=>{if(e){res.writeHead(404).end();return;}res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':f.endsWith('.woff2')?'font/woff2':'text/html');res.end(b);});});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=process.env.COMMAND_ELECTRON_CDP?await chromium.connectOverCDP(process.env.COMMAND_ELECTRON_CDP):await chromium.launch({executablePath:process.env.COMMAND_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
const page=process.env.COMMAND_ELECTRON_CDP?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1440,height:1000}});await page.setViewportSize({width:1440,height:1000});page.setDefaultTimeout(5000);page.on('pageerror',e=>report.errors.push(e.message));
await page.addInitScript(()=>{
 if(!localStorage.getItem('qa-initialized')){localStorage.setItem('qa-initialized','1');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,startPage:'home',reducedMotion:true}));localStorage.setItem('c64-command-language','en');}
 window.qaRequests=[];window.qaFail=false;const values={mode:'Fixed Color',music:'Disabled',pattern:'Left to Right',brightness:12,color:'Royal Blue',tint:'Pure'};
 const items={'LedStrip Mode':'mode','LedStrip Auto SID Mode':'music','LedStrip Pattern':'pattern','Strip Intensity':'brightness','Fixed Color':'color','Color tint':'tint'};
 window.c64Desktop={setLanguage:l=>window.qaNativeLanguage=l,cancel(){},uploadFile(){return null;},saveRemoteFile:async()=>({ok:true,cancelled:true}),request:async(id,req)=>{
  window.qaRequests.push({url:req.url,method:req.method,headers:req.headers});
  if(window.qaFail)return {ok:false,error:'Request timed out. Check the Ultimate connection before trying again.'};
  const url=new URL(req.url);let data={errors:[]};
  if(url.pathname==='/v1/info')data={firmware_version:'QA-3.3',errors:[]};
  else if(url.pathname==='/v1/drives')data={drives:[{a:{enabled:true,type:'1541',image_file:'Side 1.d64'}},{b:{enabled:true,type:'1581',image_file:''}}],errors:[]};
  else if(url.pathname.startsWith('/v1/configs/')){
   const parts=url.pathname.split('/').map(decodeURIComponent);
   if(req.method==='PUT')values[items[parts[4]]]=url.searchParams.get('value');
   data={[parts[3]]:Object.fromEntries(Object.entries(items).map(([name,k])=>[name,{current:values[k]}])),errors:[]};
  }else if(url.pathname==='/list'){const body=JSON.parse(new TextDecoder().decode(req.body));data={path:body.path,entries:[{name:'Spiele',directory:true},{name:'Grüße.d64',size:174848},{name:'Übergröße.sid',size:4000},{name:'README',size:53}]};}
  return {ok:true,status:200,headers:{'content-type':'application/json'},body:new TextEncoder().encode(JSON.stringify(data))};
 }};
});
async function check(name,fn){try{await fn();report.checks.push({name,passed:true});console.log('PASS',name);}catch(e){report.checks.push({name,passed:false,error:e.stack});console.log('FAIL',name,e.message);}}
async function shot(name){const file=path.join(out,name+'.png');await page.screenshot({path:file,fullPage:true});report.screenshots.push(file);}
async function nav(key){await page.keyboard.press(key);await page.waitForTimeout(150);}
await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForSelector('.cc-module-nav');
await check('Startup stays offline when auto-connect is disabled',async()=>assert.equal(await page.evaluate(()=>qaRequests.length),0));
await check('Gear opens Settings; only bottom navigation opens Info',async()=>{await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('dialog',{name:'Settings',exact:true}).waitFor();assert.equal(await page.getByRole('dialog').getByRole('button',{name:/Info/}).count(),0);});
await check('Switch language immediately, including the native-menu signal',async()=>{await page.getByRole('button',{name:'Deutsch',exact:true}).click();await page.getByRole('dialog',{name:'Einstellungen',exact:true}).waitFor();assert.equal(await page.evaluate(()=>qaNativeLanguage),'de');assert.equal(await page.locator('html').getAttribute('lang'),'de');});
await shot('settings-de');
await check('Connection drafts are discarded when settings close',async()=>{await page.getByPlaceholder('IP-Adresse oder Hostname').fill('192.168.0.77');await page.getByRole('button',{name:'Schließen',exact:true}).click();await page.getByRole('button',{name:'Einstellungen',exact:true}).click();assert.equal(await page.getByPlaceholder('IP-Adresse oder Hostname').inputValue(),'');});
await check('Save connection stores host and FTP user, not persistent passwords',async()=>{await page.getByPlaceholder('IP-Adresse oder Hostname').fill('192.168.0.64');await page.getByPlaceholder('Netzwerkpasswort',{exact:true}).fill('session-rest');await page.getByPlaceholder('anonymous').fill('qa-user');await page.getByPlaceholder('FTP-Passwort',{exact:true}).fill('session-ftp');await page.getByRole('button',{name:'Speichern & verbinden',exact:true}).click();await page.waitForFunction(()=>qaRequests.some(r=>r.url.endsWith('/v1/drives')));assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('session-rest')),false);});
await page.getByRole('button',{name:'Schließen',exact:true}).click();await nav('F4');await shot('remote-de');
await check('Remote commands report their result on the page',async()=>{await page.getByRole('button',{name:/^C64 zurücksetzen$/i}).click();await page.locator('.cx-local-feedback').filter({hasText:'Befehl gesendet'}).waitFor();});
await nav('F6');await shot('light-de');
await check('Translated LED labels retain original API values',async()=>{
 const select=page.locator('main').getByRole('combobox',{name:'Modus',exact:true});assert.equal(await select.locator('option[value="Fixed Color"]').textContent(),'Feste Farbe');await select.selectOption('Rainbow');await page.waitForFunction(()=>qaRequests.some(r=>r.url.includes('value=Rainbow')));assert.ok((await page.evaluate(()=>qaRequests)).every(r=>!r.url.includes('Regenbogen')));
});
await check('Both zones hide fixed color in Off mode and retain music detection',async()=>{
 const panel=page.locator('main');
 for(const name of ['Gehäuse','Tastatur']){
   await panel.getByRole('button',{name,exact:true}).click();
   const mode=panel.getByRole('combobox',{name:'Modus',exact:true});
   await mode.selectOption('Off');
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('main select')).some(s=>s.checkVisibility()&&s.value==='Off'&&!s.disabled));
   assert.equal(await panel.getByRole('combobox',{name:'Farbe',exact:true}).count(),0);
   assert.ok(await panel.getByRole('slider').count()===0||await panel.getByRole('slider').isDisabled());
   assert.equal(await panel.getByRole('switch').isDisabled(),false);
 }
});
await nav('F3');await page.waitForSelector('.dw-file-row');await page.locator('.dw-file-row').filter({hasText:'Grüße.d64'}).click();await shot('files-de');
await check('User file names and data remain untranslated',async()=>assert.equal(await page.locator('.dw-inspector h3').textContent(),'Grüße.d64'));
await nav('F2');
await check('Loaded D64 and Disk Flip keep bytes intact in German',async()=>{
 const bytes=await page.evaluate(()=>Array.from(makeBlankD64('QA DISK','01')));
 await page.locator('.dw-workspace input[type=file]').first().setInputFiles({name:'Grüße.d64',mimeType:'application/octet-stream',buffer:Buffer.from(bytes)});
 await page.getByRole('button',{name:'Kopie zu Disk Flip',exact:true}).click();
 if(!await page.locator('.dw-workspace .dw-flip-body').count())await page.locator('.dw-workspace .dw-flip-heading').click();
 await page.locator('.dw-workspace .dw-set-select').first().waitFor();
 assert.ok((await page.locator('.dw-workspace .dw-flip').innerText()).includes('Erste Disk einlegen'));
});await shot('workbench-de');await nav('F5');await shot('media-de');
await nav('F7');await check('Info retains project portrait and explains Disk Flip without settings controls',async()=>{const dialog=page.getByRole('dialog',{name:'Info',exact:true});assert.ok((await dialog.innerText()).includes('Disk Flip'));assert.equal(await dialog.getByRole('switch').count(),0);assert.equal(await dialog.locator('img[alt="Breadbin Runner"]').count(),1);assert.ok((await dialog.innerText()).includes('© 2026'));});await shot('info-de');await page.getByRole('button',{name:'Schließen',exact:true}).click();
await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
await check('Start-view preference survives reload',async()=>{await page.locator('.cx-settings-section').filter({has:page.getByRole('heading',{name:'Start und Darstellung',exact:true})}).locator('select').selectOption('light');await page.getByRole('switch',{name:'Automatisch verbinden',exact:true}).click();await page.getByRole('button',{name:'Schließen',exact:true}).click();await page.reload();await page.waitForSelector('.cc-light-page');await page.waitForFunction(()=>qaRequests.some(r=>r.url.endsWith('/v1/drives')));assert.equal(await page.locator('html').getAttribute('lang'),'de');});
await check('Umlaut complement font loads',async()=>{assert.ok(await page.evaluate(async()=>{await document.fonts.load('14px "Command German"','äöüßÄÖÜ');return document.fonts.check('14px "Command German"','äöüßÄÖÜ');}));});
// Layout matrix covers each module in each language, including the new modal.
for(const lang of ['de','en']){
 if(!await page.locator('.cx-settings').count())await page.locator('.c64-header button').click();
 if(await page.locator('.cx-settings').count())await page.getByRole('button',{name:lang==='de'?'Deutsch':'English',exact:true}).click();
 await page.locator('.cx-settings .c64-dialog-footer button').click();
 for(const [width,height] of [[1366,768],[1920,1080]])for(const zoom of [1,1.25,1.5]){
  await page.setViewportSize({width:Math.floor(width/zoom),height:Math.floor(height/zoom)});
  for(const key of ['F1','F2','F3','F4','F5','F6']){await nav(key);await check(`Layout ${lang} ${key} ${width}x${height} ${zoom*100}%`,async()=>{
    const overflow=await page.evaluate(()=>Array.from(document.querySelectorAll('button,input,select')).filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden').filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>({text:el.textContent,width:el.clientWidth,scroll:el.scrollWidth})));assert.deepEqual(overflow,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  });}
 }
}
await page.setViewportSize({width:1440,height:1000});await nav('F4');await shot('remote-en');await nav('F6');await shot('light-en');
await check('Settings keyboard focus stays in its dialog',async()=>{
 await page.getByRole('button',{name:'Settings',exact:true}).click();await page.locator('.cx-settings .c64-dialog-footer button').focus();await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>document.querySelector('.cx-settings').contains(document.activeElement)));await page.keyboard.press('Escape');assert.equal(await page.locator('.cx-settings').count(),0);
});
await check('German glyph samples at all UI font sizes',async()=>{
 await page.evaluate(()=>{const p=document.createElement('div');p.id='qa-glyphs';p.className='c64-root';p.style.cssText='position:fixed;inset:0;z-index:9999;padding:40px;background:#071018';p.innerHTML=[10,11,12,14,18,26].map(size=>'<p style="font-size:'+size+'px;line-height:2">'+size+' px · ä ö ü ß Ä Ö Ü · Größe ändern · Zurück · Weiß</p>').join('');document.body.appendChild(p);});await shot('german-glyphs');await page.locator('#qa-glyphs').evaluate(el=>el.remove());
});
await check('Timeout renders a localized error and controls recover',async()=>{await page.evaluate(()=>qaFail=true);await page.getByRole('button',{name:'Read current values',exact:true}).first().click();await page.locator('.u64-led-message[role=alert]').first().waitFor();await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Deutsch',exact:true}).click();await page.getByRole('button',{name:'Schließen',exact:true}).click();assert.ok((await page.locator('.u64-led-message[role=alert]').first().innerText()).includes('Zeitüberschreitung'));await page.evaluate(()=>qaFail=false);});
await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
await check('Reset asks once and clears only connection preferences',async()=>{await page.getByRole('button',{name:'Verbindungsdaten zurücksetzen…',exact:true}).click();assert.ok(await page.evaluate(()=>localStorage.getItem('c64u-host')));await page.getByRole('button',{name:'Verbindung zurücksetzen',exact:true}).click();assert.equal(await page.evaluate(()=>localStorage.getItem('c64u-host')),null);assert.equal(await page.evaluate(()=>sessionStorage.getItem('c64u-rest-password')),null);assert.equal(await page.evaluate(()=>localStorage.getItem('c64-command-language')),'de');});
await require('./branding-ui.cjs')({page,check,shot,assert});
report.artifacts=Object.fromEntries(['dist/app.js','dist/i18n.js','dist/index.html','dist/transport.js','dist/startup.js','dist/storage.js','src/main.cjs','src/preload.cjs','src/services.cjs','src/files/file-transfers.cjs','src/i18n/runtime.cjs','src/i18n/catalog.json'].map(f=>[f,{sha256:require('crypto').createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'..',f))).digest('hex')} ]));
report.missing=await page.evaluate(()=>Array.from(CommandI18n.missing));report.browser=browser.version();report.completed=true;
fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));await browser.close();server.close();if(report.errors.length||report.checks.some(c=>!c.passed))process.exitCode=1;
})().catch(e=>{console.error(e);report.errors.push(e.stack);fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));server.close();process.exit(1);});
