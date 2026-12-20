// Control when the real application bundle arrives, so the splash can be
// observed before and after readiness without requiring a fixed duration.
'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const http=require('node:http');
const fs=require('node:fs/promises');
const dist=path.resolve(process.argv[2]||'dist');

(async()=>{
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
  const server=http.createServer(async(req,res)=>{
    try{
      const requested=new URL(req.url,'http://localhost').pathname;
      const file=path.resolve(dist,'.'+(requested==='/'?'/index.html':requested));
      if(!file.startsWith(dist+path.sep))throw Error('Invalid test path');
      const data=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(data);
    }catch{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
    const errors=[];
    async function fresh(motion){
      const context=await browser.newContext({reducedMotion:motion});
      const page=await context.newPage();page.setDefaultTimeout(8000);
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>{
        localStorage.setItem('c64-command-language','de');
        window.c64Desktop={setLanguage(){},request:async()=>({ok:false,status:0,headers:{},body:''}),designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{}};
        window.__launchStates=[];
        const observer=new MutationObserver(records=>{
          for(const r of records){
            if(r.type==='attributes'&&r.target.id==='c64-start-fallback')window.__launchStates.push(r.target.dataset.state);
          }
        });
        observer.observe(document,{subtree:true,attributes:true,attributeFilter:['data-state']});
      });
      let release;const gate=new Promise(resolve=>{release=resolve;});
      await page.route('**/app.js',async route=>{await gate;await route.continue();});
      await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'commit'});
      await page.waitForFunction(()=>!!window.CommandStartup&&document.querySelector('.launch-scene')?.dataset.state==='loading');
      return {context,page,release};
    }
    const pending=await fresh('no-preference');
    try{
      const splash=pending.page.locator('.launch-scene');
      assert.equal(await splash.getByRole('heading',{name:'Cyberpunk C64 Command Modern'}).count(),1);
      const detail=await splash.evaluate(async el=>{
        const strips=[...el.querySelectorAll('.launch-band')],logo=el.querySelector('.launch-brand img');
        await logo.decode();
        return {locked:document.querySelector('#root').inert,logo:logo.naturalWidth,count:strips.length,
          masks:new Set(strips.map(s=>getComputedStyle(s).clipPath)).size,
          photo:strips.every(s=>getComputedStyle(s).backgroundImage.includes('assets/originals/c64-keyboard.webp')),
          animated:strips.every(s=>s.getAnimations().length>0)};
      });
      assert.deepEqual(detail,{locked:true,logo:301,count:16,masks:16,photo:true,animated:true});
      await splash.getByRole('button',{name:'Überspringen'}).click();
      assert.equal(await splash.getAttribute('data-state'),'loading');
      assert.equal(await pending.page.locator('#root').evaluate(el=>el.inert),true);
      pending.release();await splash.waitFor({state:'detached'});
      await pending.page.locator('.cx-firstrun').waitFor();
      assert.equal(await pending.page.locator('#root').evaluate(el=>el.inert),false);
      console.log('PASS delayed first run displays 16 photographic exposures; skip waits for readiness and unlocks setup');
    }finally{pending.release();await pending.context.close();}

    for(const motion of ['no-preference','reduce']){
      const startup=await fresh(motion);
      try{
        const splash=startup.page.locator('.launch-scene');
        if(motion==='reduce'){
          assert.equal(await splash.getAttribute('data-motion'),'off');
          assert.equal(await splash.evaluate(el=>el.getAnimations({subtree:true}).length),0);
        }
        startup.release();
        await splash.waitFor({state:'detached'});
        await startup.page.locator('.cx-firstrun').waitFor();
        assert.equal(await startup.page.evaluate(()=>window.__launchStates.includes('ready')&&!document.querySelector('#root').inert),true);
      }finally{startup.release();await startup.context.close();}
    }
    assert.deepEqual(errors,[]);
    console.log('PASS normal and reduced-motion starts release the interface on their own without input');
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
