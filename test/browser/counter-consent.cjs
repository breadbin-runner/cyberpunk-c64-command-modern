'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const out=path.resolve('test/results/counter-consent');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  for(const [language,width,height] of [['de',1280,800],['en',960,650]]){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
   page.setDefaultTimeout(7500);
   const failures=[];
   page.on('pageerror',error=>failures.push(error.message));
   await page.route(/^https?:/,route=>{failures.push(new URL(route.request().url()).hostname);return route.abort();});
   await page.addInitScript(lang=>{
    localStorage.setItem('c64-command-language',lang);
    localStorage.setItem('c64tool-ultimate-enabled','false');
    localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true}));
    window.countReads=0;window.writes=[];window.rejectChange=false;
    const observers=new Set();
    window.c64Desktop={
      platform:'win32',request:async()=>({ok:false,status:0,headers:{},body:''}),setLanguage(){},cancel(){},
      designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},
      getInstallCount:async()=>{window.countReads++;return 107;},
      getCounterConsent:()=>localStorage.getItem('mock-consent')==='yes',
      setCounterConsent:allowed=>{
       if(window.rejectChange)return false;
       window.writes.push(allowed);localStorage.setItem('mock-consent',allowed?'yes':'no');
       observers.forEach(callback=>callback(allowed));return true;
      },
      onCounterConsent:callback=>{observers.add(callback);return ()=>observers.delete(callback);},
      openManual:async()=>true,version:'4.0.0-beta.2'
    };
   },language);
   await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
   const advance=page.locator('.cx-fr-primary');
   await advance.waitFor();
   for(let i=1;i<=3;i++){
     await advance.click();
     await page.locator('.cx-fr-steps li').nth(i).locator('[aria-current=step]').waitFor();
   }
   const choice=page.locator('.cx-counter-choice:visible [role=switch]');
   await choice.waitFor();
   assert.equal(await choice.getAttribute('aria-checked'),'false');
   assert.match(await choice.getAttribute('aria-label'),language==='de'?/mitzählen/:/Count my installation/);
   await page.screenshot({path:path.join(out,'Setup-'+language+'.png')});
   await advance.click();
   await page.locator('.cx-fr-review').waitFor();
   await advance.click();
   await page.locator('.modern-shell').waitFor();
   await page.keyboard.press('Escape');
   assert.deepEqual(await page.evaluate(()=>window.writes),[]);
   const info=async active=>{
     if(!await page.locator('.modern-info').isVisible())await page.locator('[aria-controls=modern-route-list]').click();
     await page.locator('.modern-info').click();
     await page.locator('#cx-about-title').waitFor();
     assert.equal(await page.locator('.cx-app-version').innerText(),'Version 4.0 Beta 2');
     const line=page.locator('.cx-install-count');
     if(active){await line.waitFor();assert.match(await line.innerText(),/107/);}
     else assert.equal(await line.count(),0);
     await page.keyboard.press('Escape');
     await page.locator('#cx-about-title').waitFor({state:'hidden'});
   };
   await info(false);
   assert.equal(await page.evaluate(()=>window.countReads),0);
   for(const expected of [true,false]){
     await page.getByRole('button',{name:language==='de'?'Einstellungen':'Settings',exact:true}).click();
     await choice.waitFor();
     assert.equal(await choice.getAttribute('aria-checked'),String(!expected));
     if(expected){
       await page.evaluate(()=>{window.rejectChange=true;});
       await choice.click();
       await page.locator('.cx-counter-choice + [role=alert]').waitFor();
       assert.equal(await choice.getAttribute('aria-checked'),'false');
       await page.evaluate(()=>{window.rejectChange=false;});
     }
     await choice.press('Space');
     assert.equal(await choice.getAttribute('aria-checked'),String(expected));
     if(expected)await page.screenshot({path:path.join(out,'Settings-'+language+'.png')});
     await page.keyboard.press('Escape');
     await page.locator('#cx-settings-title').waitFor({state:'hidden'});
     await info(expected);
   }
   assert.deepEqual(await page.evaluate(()=>window.writes),[true,false]);
   assert.equal(await page.evaluate(()=>window.countReads),1);
   assert.deepEqual(failures,[]);
   console.log('PASS',language,width,height,'off, write error, grant, display, revoke, no external traffic');
   await page.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
