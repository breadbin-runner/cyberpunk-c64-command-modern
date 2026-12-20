'use strict';
module.exports=async function({page,check,shot,assert}){
 await page.locator('.cx-settings .c64-dialog-footer button').click();
 await page.keyboard.press('F1');
 for(const lang of ['en','de']){
  await page.locator('.c64-header button').click();
  await page.getByRole('button',{name:lang==='en'?'English':'Deutsch',exact:true}).click();
  await page.locator('.cx-settings .c64-dialog-footer button').click();
  for(const [width,height] of [[1366,900],[1920,1080],[320,740],[375,812],[390,844],[430,932]]){
   await page.setViewportSize({width,height});
   await check(`Branding ${lang}: full proportional banner at ${width}x${height}`,async()=>{
    const d=await page.locator('.cc-header-banner').evaluate(async el=>{
     await el.decode();const r=el.getBoundingClientRect(),s=getComputedStyle(el);
     return {title:document.title,alt:el.alt,nw:el.naturalWidth,nh:el.naturalHeight,x:r.x,right:r.right,width:r.width,height:r.height,fit:s.objectFit,viewport:innerWidth,overflow:document.documentElement.scrollWidth};
    });
    assert.equal(d.title,'Cyberpunk C64 Command');assert.equal(d.alt,d.title);
    assert.equal(d.nw,2172);assert.equal(d.nh,216);assert.equal(d.fit,'contain');
    assert.ok(d.x>=0&&d.right<=d.viewport+1);assert.ok(Math.abs(d.width/d.height-2172/216)<0.05);
    assert.ok(d.overflow<=d.viewport+2);
   });
   if([1366,390].includes(width))await shot(`branding-${lang}-${width}x${height}`);
  }
 }
 await check('Branding icons decode at their declared sizes',async()=>{
  const dims=await page.evaluate(()=>Promise.all(['icon','apple-touch-icon'].map(async rel=>{const im=new Image();im.src=document.querySelector(`link[rel="${rel}"]`).href;await im.decode();return [im.naturalWidth,im.naturalHeight]})));
  assert.deepEqual(dims,[[32,32],[180,180]]);
 });
 await page.setViewportSize({width:1366,height:900});
};
