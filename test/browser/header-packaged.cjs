'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {launchPackaged}=require('./launch-packaged.cjs');
const {NAVIGATION}=require('../../src/navigation.cjs');
(async()=>{
 const executable=process.env.MAC_PACKAGE_EXECUTABLE,profile=process.env.MAC_PACKAGE_QA_PROFILE;
 assert.ok(executable&&profile&&path.isAbsolute(profile),'Provide packaged executable and isolated profile');
 fs.mkdirSync(profile,{recursive:true});
 fs.writeFileSync(path.join(profile,'install-counter.json'),JSON.stringify({counted:true}));
 fs.writeFileSync(path.join(profile,'design-profile.json'),JSON.stringify({version:1,tokens:{},layout:{order:['media','files','disk','remote','light','hvsc','transfers','pcm','radio','flip']}}));
 let app;
 try{
  app=await launchPackaged(executable,profile);
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1280,800));
  const page=await app.firstWindow({timeout:25000});
  await page.evaluate(()=>{localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true}));});
  await page.reload({waitUntil:'domcontentloaded'});await page.locator('.studio-topbar').waitFor();
  const top=page.locator('.studio-topbar .modern-nav-group [data-page]');
  assert.deepEqual(await top.evaluateAll(nodes=>nodes.map(el=>el.dataset.page)),['home','files','disk','remote','light','hvsc']);
  const positions=await page.evaluate(()=>Object.fromEntries(['.modern-brand','.cc-header-device','.studio-topbar .modern-nav-group','.studio-tools-toggle','.studio-utility.modern-info'].map(selector=>{
   const r=document.querySelector(selector).getBoundingClientRect();return [selector,{left:r.left,right:r.right,top:r.top,bottom:r.bottom}];
  })));
  const overlap=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
  for(const name of ['.studio-topbar .modern-nav-group','.studio-tools-toggle','.studio-utility.modern-info']){
   assert.ok(!overlap(positions[name],positions['.modern-brand']),name+' overlaps logo');
   assert.ok(!overlap(positions[name],positions['.cc-header-device']),name+' overlaps status');
  }
  await page.locator('.studio-tools-toggle').click();
  const available=await page.locator('.studio-topbar .modern-nav-item[data-page]:visible').evaluateAll(nodes=>nodes.map(el=>el.dataset.page));
  for(const entry of NAVIGATION)assert.ok(available.includes(entry.id),entry.id+' is missing');
  console.log('PASS packaged macOS: custom workspace order, no header overlap, all workspaces reachable');
 }finally{if(app)await app.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
