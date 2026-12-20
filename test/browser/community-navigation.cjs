'use strict';
const {chromium}=require('playwright');
const {NAVIGATION}=require('../../src/navigation.cjs');
const path=require('node:path');
const assert=require('node:assert/strict');
async function checkToolRows(page, gallery, hidden) {
  const available=NAVIGATION.filter(tool=>tool.tool&&!hidden.includes(tool.id)).map(tool=>tool.id);
  for(const width of [1440,900,520]){
    await page.setViewportSize({width,height:900});
    const layout=await gallery.evaluate(grid=>{
      const columns=getComputedStyle(grid).gridTemplateColumns.split(' ').map(parseFloat);
      const cards=Array.from(grid.querySelectorAll('[data-tool]'),button=>{
        const {left,top,width}=button.getBoundingClientRect();
        return {id:button.dataset.tool,left,top,width};
      });
      return {columns,cards};
    });
    assert.deepEqual(layout.cards.map(card=>card.id),available);
    assert.ok(layout.columns.length===1||layout.columns.length===2);
    for(const [index,card] of layout.cards.entries()){
      const column=index%layout.columns.length;
      assert.ok(Math.abs(card.width-layout.columns[column])<1,'Each tool occupies one column');
      assert.equal(card.left,layout.cards[column].left);
      assert.equal(card.top,layout.cards[index-column].top,'Tools fill each row before starting another');
      if(!column&&index)assert.ok(card.top>layout.cards[index-1].top);
    }
  }
  await page.setViewportSize({width:1440,height:900});
}
(async()=>{
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
   localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');
   localStorage.setItem('c64tool-ultimate-enabled','true');localStorage.setItem('c64u-host','192.0.2.64');
   if(!localStorage.getItem('c64-command-preferences'))localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true}));
   window.c64Desktop={platform:'darwin',setLanguage(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},request:async()=>({ok:false,status:0,body:'',error:'offline'}),cancel(){}};
  });
  await page.goto('file://'+path.resolve('dist/index.html'));await page.locator('.modern-navigation').waitFor();
  for(const entry of NAVIGATION.filter(p=>p.shortcut)){
   await page.locator('main').focus();await page.keyboard.press('Meta+'+entry.shortcut);
   await page.locator('main[data-workspace="'+entry.id+'"]').waitFor();
  }
  await page.keyboard.press('Meta+1');await page.getByRole('button',{name:'Alle Werkzeuge ›'}).click();
  const gallery=page.locator('.modern-tools-grid');
  await checkToolRows(page,gallery,[]);
  assert.deepEqual(await gallery.locator('[data-tool]').evaluateAll(nodes=>nodes.map(n=>n.dataset.tool)),NAVIGATION.filter(p=>p.tool).map(p=>p.id));
  await page.locator('.studio-tools-toggle').click();
  for(const entry of NAVIGATION){
   // A tool already placed in the top row must not appear twice in the same navigation.
   const item=page.locator('.modern-navigation [data-page="'+entry.id+'"]:visible');assert.equal(await item.count(),1,entry.id);
   assert.equal(await item.evaluate(button=>!!button.closest('#studio-tools-list')),!entry.primary,entry.id);
   const key=item.locator('kbd');assert.equal(await key.count(),entry.shortcut?1:0);
   if(entry.shortcut)assert.equal(await key.textContent(),'⌘'+entry.shortcut);
  }
  await page.keyboard.press('Meta+,');const settings=page.locator('.cx-settings');await settings.waitFor();
  await settings.getByRole('button',{name:'Hilfe',exact:true}).click();
  for(const entry of NAVIGATION.filter(p=>p.shortcut)){
   const value=await settings.locator('dt').filter({hasText:new RegExp('^'+entry.de+'$')}).evaluate(el=>el.nextElementSibling.textContent);
   assert.equal(value,'⌘'+entry.shortcut,entry.id);
  }
  await page.keyboard.press('Escape');await settings.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Über die App',exact:true}).click();await page.locator('.cx-about-dialog').waitFor();await page.keyboard.press('Escape');await page.locator('.cx-about-dialog').waitFor({state:'hidden'});
  await page.evaluate(()=>localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true,modules:{radio:false}})));
  await page.reload();await page.locator('.modern-navigation').waitFor();await page.keyboard.press('Meta+1');await page.getByRole('button',{name:'Alle Werkzeuge ›'}).click();
  assert.equal(await gallery.locator('[data-tool=radio]').count(),0);await page.locator('.studio-tools-toggle').click();assert.equal(await page.locator('#studio-tools-list [data-page=radio]').count(),0);
  for(const hidden of [['flip'],['disk','transfers']]){
   const modules=Object.fromEntries(hidden.map(id=>[id,false]));
   await page.evaluate(modules=>localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true,modules})),modules);
   await page.reload();await page.getByRole('button',{name:'Alle Werkzeuge ›'}).click();
   await checkToolRows(page,gallery,hidden);
  }
  console.log('PASS tool grid: seven, six and five tools, order and row positions at three viewport widths');
  assert.deepEqual(errors,[]);console.log('PASS community navigation: nine stable shortcuts, menu, help, gallery, hidden modules and Escape.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
