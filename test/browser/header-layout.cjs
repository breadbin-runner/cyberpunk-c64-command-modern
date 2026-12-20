'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
const {NAVIGATION}=require('../../src/navigation.cjs');
const customOrder=['media','files','disk','remote','light','hvsc','transfers','pcm','radio','flip'];
const stressOrder=['media','transfers','pcm','disk','remote','files','flip','hvsc','radio','light'];
async function review(browser,{width,language,order,font,platform="win32"}){
 const page=await browser.newPage({viewport:{width,height:800},reducedMotion:'reduce'});
 try{
  await page.addInitScript(({language,order,font,platform})=>{
   localStorage.setItem('c64-command-language',language);localStorage.setItem('c64-command-setup-done','1');
   localStorage.setItem('c64tool-ultimate-enabled','true');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true}));
   window.c64Desktop={platform,setLanguage(){},cancel(){},onDesignProfile:()=>()=>{},
    designProfile:{version:1,tokens:font?{'--font-main':font}:{},layout:order?{order}:{}},request:async()=>({ok:false,status:0,error:'offline'})};
  },{language,order,font,platform});
  await page.goto('file://'+path.resolve('dist/index.html'));await page.locator('.studio-topbar').waitFor();await page.evaluate(()=>document.fonts.ready);
  const boxes=await page.evaluate(()=>{
   const names=['.modern-brand','.cc-header-device','.studio-topbar .modern-nav-group','.studio-tools-toggle','.studio-utility.modern-settings-link','.studio-utility.modern-info'];
   return Object.fromEntries(names.map(name=>{const el=document.querySelector(name),r=el.getBoundingClientRect();return [name,{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}]}));
  });
  const nav=boxes['.studio-topbar .modern-nav-group'],logo=boxes['.modern-brand'],status=boxes['.cc-header-device'];
  assert.ok(nav.left>=logo.right-1,`navigation overlaps logo (${width}, ${language}): ${JSON.stringify(boxes)}`);
  assert.ok(nav.right<=status.left+1,`navigation overlaps connection status (${width}, ${language}): ${JSON.stringify(boxes)}`);
  for(const [name,box] of Object.entries(boxes))assert.ok(box.left>=-1&&box.right<=width+1&&box.width>0&&box.height>0,`${name} is clipped at ${width}: ${JSON.stringify(box)}`);
  const overlaps=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
  const controls=Object.entries(boxes).filter(([name])=>name!=='.modern-brand'&&name!=='.cc-header-device');
  for(const [name,box] of controls){assert.ok(!overlaps(box,logo),`${name} overlaps the logo: ${JSON.stringify(boxes)}`);assert.ok(!overlaps(box,status),`${name} overlaps connection status: ${JSON.stringify(boxes)}`);}
  for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++)assert.ok(!overlaps(controls[i][1],controls[j][1]),`${controls[i][0]} overlaps ${controls[j][0]}`);
  const top=await page.locator('.studio-topbar .modern-nav-group [data-page]').evaluateAll(nodes=>nodes.map(el=>el.dataset.page));
  assert.equal(top.length,6);
  if(order)assert.deepEqual(top,order.slice(0,6).map(id=>id==='media'?'home':id));
  else {
    assert.deepEqual(top,['home','files','flip','disk','hvsc','remote']);
    const items=await page.locator('.studio-topbar .modern-nav-group [data-page]').evaluateAll(nodes=>nodes.map(el=>{
      const r=el.getBoundingClientRect();
      return {id:el.dataset.page,left:r.left,right:r.right,y:r.top,clipped:el.scrollWidth>el.clientWidth+1};
    }));
    assert.ok(items.every((item,i)=>!item.clipped && item.y===items[0].y && (!i||item.left>=items[i-1].right)),
      'Expected one readable row at '+width+'px '+language+': '+JSON.stringify(items));
    assert.equal(await page.locator('#studio-tools-list [data-page=disk]').count(),0);
  }
  if(process.env.HEADER_SNAPSHOT_DIR&&language==='de'&&font&&[1001,1280,1920].includes(width))await page.screenshot({path:path.join(process.env.HEADER_SNAPSHOT_DIR,`header-${width}.png`)});
  await page.locator('.studio-tools-toggle').click();
  const available=await page.locator('.studio-topbar .modern-nav-item[data-page]').evaluateAll(nodes=>nodes.filter(el=>el.getClientRects().length).map(el=>el.dataset.page));
  for(const entry of NAVIGATION)assert.ok(available.includes(entry.id),`${entry.id} is missing from navigation`);
  await page.keyboard.press('Escape');assert.equal(await page.locator('.studio-tools-toggle').getAttribute('aria-expanded'),'false');
  if(!order&&width===1280){
    const row=page.locator('.studio-topbar .modern-nav-group');
    const disk=row.locator('[data-page=disk]');
    assert.equal(await disk.getAttribute('aria-keyshortcuts'),'Control+6');
    await row.locator('[data-page=flip]').click();
    await page.locator('main[data-workspace=flip]').waitFor();
    await disk.click();
    await page.locator('main[data-workspace=disk]').waitFor();
    await page.locator('#wb-tab-designer').click();
    await page.locator('.dw-workspace input[accept=".d64,.d71,.d81"]').first().setInputFiles(path.resolve('NIGHT-SHIFT.d64'));
    await page.locator('.wb-image-name h2').getByText('NIGHT-SHIFT.d64',{exact:true}).waitFor();
    await page.locator('main').focus();
    await page.keyboard.press('Control+3');
    await page.locator('main[data-workspace=flip]').waitFor();
    await page.locator('main').focus();
    await page.keyboard.press('Control+6');
    await page.locator('main[data-workspace=disk]').waitFor();
    await page.locator('.wb-image-name h2').getByText('NIGHT-SHIFT.d64',{exact:true}).waitFor();
  }
  console.log(`PASS ${platform} ${width}px ${language} ${order?'custom':'default'}${font?' monospace':''}`);
 }finally{await page.close();}
}
(async()=>{const browser=await chromium.launch();try{
 for(const width of [1001,1100,1280,1440,1920])for(const language of ['de','en']){
  await review(browser,{width,language});
  await review(browser,{width,language,order:customOrder});
  await review(browser,{width,language,platform:'darwin',order:customOrder});
  for(const platform of ['darwin','win32'])await review(browser,{width,language,platform,order:stressOrder,font:'ui-monospace, SFMono-Regular, Menlo, monospace'});
 }
 await review(browser,{width:1001,language:'de',platform:'darwin'});
 for(const width of [1024,1200,1270,1271,1366,1536])await review(browser,{width,language:'de'});
}finally{await browser.close();}})().catch(error=>{console.error(error);process.exitCode=1;});
