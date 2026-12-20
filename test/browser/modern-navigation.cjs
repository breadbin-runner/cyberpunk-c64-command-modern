'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
    page.setDefaultTimeout(5000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64tool-ultimate-enabled','false');
      localStorage.setItem('c64-command-preferences',JSON.stringify({startPage:'media',autoConnect:false,reducedMotion:true}));
    });
    await page.goto('file://'+path.resolve('dist/index.html'));
    const active=()=>page.locator('.modern-nav-item[aria-current="page"]').first().getAttribute('data-page');
    await page.locator('.modern-deck-top').waitFor();
    assert.equal(await active(),'home','previously saved media start page opens the launch deck');
    const primary=page.locator('.dw-media-card button.is-primary');
    assert.match(await primary.innerText(),/Vom Computer/);
    assert.equal(await page.locator('.dw-media-actions button:disabled.is-primary').count(),0);
    const disks=fs.readFileSync('test/fixtures/test-disk-40t.d64');
    await page.locator('.dw-media-drop input[type=file]').setInputFiles({name:'Orbit.d64',mimeType:'application/octet-stream',buffer:disks});
    await page.locator('.modern-media-body').getByText('Orbit.d64',{exact:true}).waitFor();
    assert.equal(await primary.innerText(),'Verzeichnis ansehen');
    const actionColors=await page.locator('.dw-media-actions').evaluate(row=>[
      getComputedStyle(row.querySelector('button.is-primary')).backgroundColor,
      getComputedStyle(row.querySelector('button:disabled')).backgroundColor
    ]);
    assert.notEqual(...actionColors,'offline directory action stands apart from the disabled device action');
    await page.getByRole('button',{name:'Verzeichnis ansehen',exact:true}).click();
    await page.locator('.dw-workspace:visible .c64-file-card').first().waitFor();
    assert.equal(await active(),'disk');
    await page.keyboard.press('Meta+1');
    await page.locator('.modern-media-body').getByText('Orbit.d64',{exact:true}).waitFor();assert.equal(await active(),'home');
    assert.equal(await page.locator('.dw-media-drop:visible').count(),1);
    await page.locator('.modern-flip-summary').click();await page.locator('.dw-flip-body').waitFor();
    assert.equal(await page.locator('.dw-flip').count(),1);
    const localPages={files:'.dw-manager-local',hvsc:'.hvsc-layout',pcm:'.pcm-studio',radio:'.wr-panel'};
    for(const [id,selector] of Object.entries(localPages)){
      const item=page.locator('.modern-nav-item[data-page="'+id+'"]:visible').first();if(!await item.count())await page.locator('.studio-tools-toggle').click();assert.ok(await item.isEnabled(),id);
      if(!await item.isVisible())await page.locator('.studio-tools-toggle').click();
      await item.click();assert.equal(await active(),id);if(id==='files')await page.locator(selector+':visible').waitFor();
    }
    assert.equal(await page.locator('.modern-nav-item[data-page="remote"]').isDisabled(),true);
    await page.locator('.studio-tools-toggle').click();
    await page.locator('.modern-tools-link').click();
    const gallery=page.locator('.modern-tools-grid');
    assert.equal(await active(),'tools');
    assert.equal(await gallery.locator('button[data-tool]').count(),7);
    assert.equal(await gallery.locator('button[data-tool]:disabled').count(),2,'offline disables the two Ultimate-only tools');
    await gallery.locator('img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
    // A second keyboard action can move focus before the workspace's next animation frame.
    await gallery.locator('[data-tool="radio"]').evaluate(button=>{
      button.click();
      document.querySelector('button.cc-header-device').focus();
      return new Promise(resolve=>requestAnimationFrame(resolve));
    });
    assert.equal(await active(),'radio');
    const connection=page.getByRole('button',{name:/NICHT VERBUNDEN/i});
    assert.equal(await connection.evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('Enter');
    const connectionTab=page.locator('.cx-settings').getByRole('button',{name:'Verbindung',exact:true});
    assert.equal(await connectionTab.getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Escape');
    assert.equal(await connection.evaluate(el=>el===document.activeElement),true);
    await page.locator('.studio-tools-toggle').click();
    for(const label of await page.locator('.modern-tool-shortcuts button > span').all()){
      assert.ok(await label.evaluate(el=>el.offsetWidth>15&&getComputedStyle(el).clipPath==='none'),'Desktop tool names are legible');
    }
    await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
    const settings=page.locator('.cx-settings');
    await settings.getByRole('switch').first().click();
    const host=settings.locator('input[placeholder="IP-Adresse oder Hostname"],input[placeholder="IP address or host name"]').first();
    await host.focus();await host.pressSequentially('my-ultimate.local',{delay:30});
    assert.equal(await host.inputValue(),'my-ultimate.local','editing the address keeps keyboard focus between changes');
    await page.keyboard.press('Escape');
    for(const width of [900,500,360]){
      await page.setViewportSize({width,height:800});
      const menu=page.locator('.modern-nav-toggle');
      await menu.getByText('Bereich wählen',{exact:true}).waitFor();
      assert.ok(!((await menu.innerText()).includes(await page.locator('.c64-subtitle').innerText())));
      await menu.focus();await page.keyboard.press('Enter');await page.keyboard.press('Tab');await page.keyboard.press('Escape');
      assert.ok(await menu.evaluate(b=>document.activeElement===b&&b.getAttribute('aria-expanded')==='false'));
      await menu.click();await page.locator('[data-page="home"]').click();assert.equal(await active(),'home');
      assert.ok(await page.locator('.modern-media-hero').isVisible());
      assert.equal(await menu.getAttribute('aria-expanded'),'false');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width);
      await menu.click();await page.locator('.modern-tools-link').click();
      assert.ok(await gallery.isVisible());assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'tool cards overflow at '+width);
      assert.ok(await page.getByRole('button',{name:'Einstellungen',exact:true}).isVisible());
    }
    for(const height of [454,480]){
      await page.setViewportSize({width:720,height});
      await page.locator('.modern-nav-toggle').click();
      const exposed=el=>{
        const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
        return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(x,y));
      };
      for(const link of await page.locator('.modern-tool-shortcuts [data-page]').all())assert.ok(await link.evaluate(exposed),'direct tool visible before scrolling');
      await page.locator('.modern-tools-link').click();
      for(const card of await gallery.locator('[data-tool]').all()){await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));assert.ok(await card.evaluate(exposed),'whole tool card is reachable');}
      await gallery.locator('[data-tool=pcm]').click();
      assert.equal(await active(),'pcm');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS Modern: old start preference, offline D64 directory, selection across ⌘1, unique Disk Flip, local workspaces, 900/500/360px and keyboard navigation.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
