'use strict';
const {_electron}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await _electron.launch({executablePath:process.env.ELECTRON_PATH||path.resolve('node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),args:[path.resolve('scripts/pcm-local.cjs')],env:{...process.env,PCM_LOCAL_HEADLESS:'1'}});
 browser.process().stdout.on('data',data=>process.stdout.write(data));
 browser.process().stderr.on('data',data=>process.stderr.write(data));
 try{
  let page;
  for(let i=0;i<100&&!page;i++){
   for(const candidate of browser.windows()){
    if(!candidate.isClosed()&&await candidate.locator('.pcm-studio').count().catch(()=>0)){page=candidate;break;}
   }
   if(!page)await new Promise(resolve=>setTimeout(resolve,100));
  }
  if(!page)console.log(await browser.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().map(w=>({url:w.webContents.getURL(),loading:w.webContents.isLoading(),title:w.getTitle()}))));
  assert.ok(page,'The real desktop renderer should load');
  await page.locator('.pcm-studio').waitFor({state:'visible'});
  assert.equal(await page.locator('.pcm-studio').getByRole('button',{name:'Gerät prüfen',exact:true}).isDisabled(),true);
  const settings=await page.evaluate(()=>({language:localStorage.getItem('c64-command-language'),enabled:localStorage.getItem('c64tool-ultimate-enabled'),prefs:JSON.parse(localStorage.getItem('c64-command-preferences')),bridge:typeof window.c64Desktop?.request,require:typeof window.require}));
  assert.equal(settings.language,'de');assert.equal(settings.enabled,'false');assert.equal(settings.prefs.autoConnect,false);assert.equal(settings.prefs.startPage,'pcm');assert.equal(settings.bridge,'function');assert.equal(settings.require,'undefined');
  const actual=await browser.evaluate(({app,BrowserWindow})=>({profile:app.getPath('userData'),security:BrowserWindow.getAllWindows().map(w=>w.webContents.getLastWebPreferences())}));
  assert.equal(path.dirname(actual.profile),path.resolve('test/results'));assert.ok(path.basename(actual.profile).startsWith('pcm-local-qa-'));
  assert.equal(await page.locator('.pcm-studio').getByRole('button',{name:'Audio-Projekt öffnen',exact:true}).isEnabled(),true);
  assert.equal(await page.locator('.pcm-studio').getByRole('button',{name:'Audio-Projekt speichern',exact:true}).isDisabled(),true);
  for(const prefs of actual.security){assert.equal(prefs.sandbox,true);assert.equal(prefs.contextIsolation,true);assert.equal(prefs.nodeIntegration,false);}
  await page.screenshot({path:path.resolve('test/results/pcm-player/local-app.png')});
  console.log('PASS actual desktop app: isolated profile, German audio start page, device disabled, production preload and sandbox');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
