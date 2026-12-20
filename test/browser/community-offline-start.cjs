'use strict';
const {chromium}=require('playwright');const path=require('node:path');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch();try{
 const page=await browser.newPage({reducedMotion:'reduce'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.c64Desktop={platform:'darwin',setLanguage(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},request:async()=>({ok:false,status:0,error:'offline'})};});
 await page.goto('file://'+path.resolve('dist/index.html'));await page.locator('.cx-firstrun').waitFor();
 await page.getByRole('button',{name:'Deutsch',exact:true}).click();await page.getByRole('button',{name:'Ohne Gerät direkt starten'}).click();await page.locator('.modern-navigation').waitFor();
 await page.reload();await page.locator('.modern-navigation').waitFor();
 assert.equal(await page.locator('.cx-settings:visible').count(),0);
 const status=page.locator('.cc-header-device');assert.match(await status.innerText(),/NICHT VERBUNDEN/i);await status.click();
 const settings=page.locator('.cx-settings');await settings.waitFor();assert.equal(await settings.getByRole('button',{name:'Verbindung',exact:true}).getAttribute('aria-pressed'),'true');
 assert.deepEqual(errors,[]);console.log('PASS offline second launch leaves settings closed; status opens Connection.');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
