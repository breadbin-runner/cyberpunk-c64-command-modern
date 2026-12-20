'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
  const font='/System/Library/Fonts/Supplemental/Arial.ttf';
  if(!fs.existsSync(font)){console.log('SKIP: system TrueType fixture unavailable');return;}
  const data='data:font/ttf;base64,'+fs.readFileSync(font).toString('base64');
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(data=>{
      localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true}));
      window.c64Desktop={platform:'darwin',setLanguage(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},customFont:async action=>({ok:true,font:action==='reset'?null:{url:data}})};
    },data);
    await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--custom-c64-font'));
    const metric=()=>page.evaluate(async()=>{await document.fonts.load('30px "C64 Pro Mono"','WWWiii');const c=document.createElement('canvas').getContext('2d');c.font='30px "C64 Pro Mono"';return c.measureText('WWWiii').width;});
    const customWidth=await metric();
    await page.locator('.modern-settings-link:visible').click();await page.getByRole('button',{name:'Appearance'}).click();
    assert.equal(await page.locator('.cx-settings select').last().inputValue(),'custom');
    await page.getByRole('button',{name:'Reset',exact:true}).click();
    assert.equal(await page.evaluate(()=>document.documentElement.style.getPropertyValue('--custom-c64-font')),'');
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('.cx-settings select')).at(-1)?.value==='bundled');
    assert.notEqual(await metric(),customWidth,'the C64 font alias also returns to its bundled face');
    assert.deepEqual(errors,[]);
    console.log('PASS custom TrueType is applied and Reset restores the bundled font');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
