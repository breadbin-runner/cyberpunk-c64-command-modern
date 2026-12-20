'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {setup}=require('../fixtures/control.cjs');
const {DESIGN_PRESETS}=require('../../src/design/design-tokens.cjs');
async function checkCapturePath(live){
  const line=live.locator('.vic-file span[data-literal]');
  async function measure(){
    return line.evaluate(el=>{
      const text=el.querySelector('bdi')?.firstChild||el.firstChild;
      const rect=el.getBoundingClientRect(),style=getComputedStyle(el);
      const glyph=i=>{
        const range=document.createRange();
        range.setStart(text,i);range.setEnd(text,i+1);
        return range.getBoundingClientRect().left-rect.left;
      };
      return {value:el.textContent,first:glyph(0),second:glyph(1),last:glyph(text.length-1),
        width:el.clientWidth,overflow:el.scrollWidth>el.clientWidth,
        clipping:style.overflowX,ellipsis:style.textOverflow,dir:style.direction};
    });
  }
  await line.waitFor();
  const short=await measure();
  assert.equal(short.value,'/Users/Test/Movies/Cyberpunk C64');
  // The text content was already correct before the fix. Check glyph order too.
  assert.ok(!short.overflow&&short.first>=-1&&short.first<short.second&&short.second<short.last,JSON.stringify(short));
  await live.locator('.vic-folder').click();
  const long=await measure();
  assert.ok(long.value.startsWith('/Users/')&&long.value.endsWith('/Cyberpunk C64'));
  assert.ok(long.overflow&&long.dir==='rtl'&&long.ellipsis==='ellipsis'&&long.clipping==='hidden');
  assert.ok(long.first<0&&long.last>0&&long.last<long.width,JSON.stringify(long));
}
async function check(browser,theme,language){
  const x=setup(),baseline=x.current(),errors=[];
  const page=await browser.newPage({viewport:{width:1280,height:850},reducedMotion:'reduce'});
  page.setDefaultTimeout(5800);
  page.on('pageerror',e=>errors.push(e.message));
  await page.exposeFunction('hardware',async(action,options)=>{
    try{return {ok:true,...await x.controller.run(action,x.device,options)};}
    catch(e){return {ok:false,code:e.code};}
  });
  const tokens=DESIGN_PRESETS.find(p=>p.id===theme)?.tokens||{};
  await page.addInitScript(({theme,language,tokens})=>{
    localStorage.setItem('c64-command-language',language);
    localStorage.setItem('c64u-host','192.0.2.64');
    localStorage.setItem('c64tool-ultimate-enabled','true');
    localStorage.setItem('c64-command-setup-done','1');
    window.c64Desktop={platform:'darwin',setLanguage(){},designProfile:{version:1,tokens,layout:{theme}},
      onDesignProfile:()=>()=>{},ultimateControl:(...args)=>window.hardware(...args),
      request:async(id,r)=>{
        const data=r.url.endsWith('/info')?{product:'C64 Ultimate',firmware_version:'1.2.1',unique_id:'unit-64'}:{drives:[]};
        return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
      },startVic:id=>new Promise(stop=>{window.video={id,stop};}),
      nextVic:async(id,count)=>({count:count+1,height:272,bytes:new Uint8Array(384*272/2),incomplete:0,late:0}),
      captureVic:async(_id,action)=>({ok:true,folder:action==='pick'
        ?'/Users/Test/'+('Very long folder name/'.repeat(18))+'Cyberpunk C64'
        :'/Users/Test/Movies/Cyberpunk C64'}),cancel(id){if(id===window.video?.id)window.video.stop({ok:true});}
    };
  },{theme,language,tokens});
  try{
    await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    await page.locator('.modern-navigation [data-page="remote"]').click();
    await page.locator('.vic-launch:enabled').waitFor();
    const panel=page.locator('.uc-panel'),modal=page.locator('dialog.uc-dialog[open]'),live=page.locator('dialog.vic-monitor[open]');
    await panel.locator('summary').click();
    await panel.locator('.uc-freq button').first().waitFor();
    const press=async(label)=>panel.getByRole('button',{name:label,exact:true}).click();
    const approve=async()=>{await modal.locator('.uc-apply').click();await modal.waitFor({state:'hidden'});};
    const shot=async(name,el)=>{if(process.env.UC_SHOTS)await el.screenshot({path:path.resolve(process.env.UC_SHOTS,theme+'-'+name+'.png')});};
    assert.equal(await page.locator('.modern-shell').first().getAttribute('data-theme'),theme);
    await shot('desk',panel);
    for(const width of [900,600,390,1280]){
      await page.setViewportSize({width,height:800});
      assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1),theme+' '+width);
      if(width===390)await shot('compact',panel);
    }
    await press('2 MHz');await page.keyboard.press('Escape');
    assert.equal(x.log.length,0);
    await press('Turbo');await approve();assert.equal(x.current().speed,' 4');
    await panel.locator('.uc-save').click();
    await panel.locator('.uc-size').click();
    await panel.locator('select[data-field=size]').selectOption('8 MB');
    assert.ok(await modal.locator('.uc-warning').isVisible());await approve();
    assert.equal(x.current().size,'8 MB');
    await panel.locator('.uc-restore').click();await approve();assert.deepEqual(x.current(),baseline);
    await press(language==='de'?'Mein Profil':'My profile');await approve();assert.equal(x.current().speed,' 4');
    for(const p of ['Classic','Demo','GEOS',language==='de'?'Musikstudio':'Music Studio']){
      await press(p);await approve();
    }
    await panel.locator('.uc-sid').click();await panel.locator('[data-field=ulti2]').selectOption('OFF');await approve();
    await press('Hardware');await panel.locator('[role=switch]').first().click();await approve();
    await panel.locator('.uc-restore').click();await approve();assert.deepEqual(x.current(),baseline);
    await page.locator('.vic-launch').click();
    await live.locator('.uc-bar [data-field=speed]').waitFor();
    await checkCapturePath(live);
    for(const [width,height] of [[1200,850],[900,600],[720,480],[600,400]]){
      await page.setViewportSize({width,height});
      const overflow=await live.evaluate(d=>[d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight]);
      if(width===900||width===600)await shot('video'+width,live);
      assert.ok(overflow.every(n=>n<2),theme+' '+width+' live overflow '+overflow);
    }
    await page.setViewportSize({width:1200,height:850});
    await live.locator('[data-field=speed]').selectOption(' 2');await approve();
    await live.locator('[data-field=size]').selectOption('8 MB');await approve();
    assert.equal(x.current().size,'8 MB');assert.equal(x.current().speed,' 2');
    await live.locator('.uc-sid').click();assert.ok(await modal.locator('.uc-mix').isVisible());
    const mode=(i,v)=>modal.locator('button[data-field=arm'+i+'][value="'+v+'"]');
    await mode(1,'6581').click();await page.keyboard.press('Escape');
    assert.equal(x.current().arm1,'8580');
    for(const i of [1,2]){
      await mode(i,'6581').click();
      assert.equal(await modal.locator('.uc-review dt').textContent(),'ARMSID '+i);
      await modal.locator('.uc-apply').click();
      await modal.locator('.uc-mix').waitFor();
      assert.equal(await mode(i,'6581').getAttribute('aria-pressed'),'true');
      assert.equal(await live.locator('.uc-live-modes').textContent(),i===1?'6581 / 8580':'6581');
      assert.equal(x.current()['arm'+i],'6581');
    }
    for(const width of [1200,750,390,1200]){
      await page.setViewportSize({width,height:850});
      assert.ok(await modal.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
      if(width!==750)await shot('sid'+width,modal);
    }
    await modal.locator('.uc-restore').click();await modal.locator('.uc-apply').click();
    await modal.locator('.uc-mix').waitFor();await page.keyboard.press('Escape');
    assert.ok(await live.isVisible());assert.deepEqual(x.current(),baseline);
    await live.locator('.vic-close').click();await live.waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log('PASS',theme,language,'profiles, selectors, SID, restore, live video and compact layout');
  }catch(e){if(errors.length)console.log(errors.slice(0,3));throw e;}
  finally{await page.close();}
}
(async()=>{const browser=await chromium.launch();try{
  for(const [theme,language] of [['studio','de'],['paper','de'],['night','en']])await check(browser,theme,language);
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
