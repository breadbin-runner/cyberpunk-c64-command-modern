'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const index = pathToFileURL(path.resolve(process.argv[2] || 'dist', 'index.html')).href;
const labels = {
  de: {language: 'Deutsch', next: /^(Weiter|Fortfahren)$/i, preview: /Startanimation ansehen/i, skip: /Überspringen/i,
    off: /abschalten|ausschalten|ohne Animation|reduzier/i, offline: /ohne Gerät fortfahren/i,
    back: /^Zurück$/i, review: /zur Übersicht/i, launch: /^App öffnen$/i, editStart: 'Startansicht ändern'},
  en: {language: 'English', next: /^Continue$|^Next$/i, preview: /preview startup animation/i, skip: /Skip/i,
    off: /switch them off|turn off|disable|reduc|without animation/i, offline: /continue without (?:a )?device/i,
    back: /^Back$/i, review: /review|summary/i, launch: /^Open app$/i, editStart: /change start view|edit start view/i},
};

function controlledDesktop(language) {
  // A not-yet-completed setup may already have an address from an earlier installation.
  if (!localStorage.getItem('c64-command-setup-done') && !sessionStorage.getItem('qa-installed')) {
    localStorage.setItem('c64u-host','previous.local');
    localStorage.setItem('c64-command-language',language==='de'?'en':'de');
    sessionStorage.setItem('qa-installed','1');
  }
  window.setupCalls = {requests:[],confirmed:[],discovered:0,languages:[]};
  window.c64Desktop = {
    version:'QA',credentials:{initial:{available:false,rest:'',ftp:''}},
    setLanguage(value){window.setupCalls.languages.push(value);},
    async discoverUltimate(){window.setupCalls.discovered++;return [];},
    async confirmUltimateHost(host){window.setupCalls.confirmed.push(host);return {ok:true};},
    async request(_id,req){window.setupCalls.requests.push(req?.url || 'request');return {ok:false,status:0,headers:{},body:'',error:'offline in test'};},
    cancel(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile(){return ()=>{};},
  };
}

async function tabTo(page,control) {
  for (let i=0;i<32;i++) {
    if (await control.evaluate(el=>el===document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  assert.fail('Tab cannot reach '+await control.innerText());
}

async function keyboardActivate(page,control) {
  await tabTo(page,control);
  await page.keyboard.press('Enter');
}

async function checkReentry(page,language) {
  const de=language==='de';
  const settings=page.locator('.cx-settings'),shell=page.locator('.cx-fr-shell');
  const opened=shell.locator('.cx-firstrun-actions');
  const primary=opened.locator('button').last();
  const edit=settings.getByRole('button',{name:de?'Einrichtungsassistent öffnen':'Open setup assistant'});
  const hero=page.locator('.modern-media-hero');
  const current=page.locator('.modern-nav-item[aria-current="page"]');
  if(await current.getAttribute('data-page')!=='home')await page.keyboard.press('Meta+1');
  await hero.waitFor();
  const filename='Keep-me.d64';
  await page.locator('.dw-media-card input[accept*=".c64set"]').setInputFiles({
    name:filename,mimeType:'application/octet-stream',buffer:fs.readFileSync(path.resolve('test/fixtures/test-disk-40t.d64')),
  });
  // Offline profiles from earlier versions can retain the last known address.
  await page.evaluate(()=>localStorage.setItem('c64u-host','remembered.local'));
  const selected=hero.locator('.dw-media-selection strong').filter({hasText:filename});
  await selected.waitFor();
  await page.locator('.modern-settings-link').click();
  await settings.getByRole('button',{name:de?'Hilfe':'Help',exact:true}).click();
  await edit.click();await shell.waitFor();
  assert.equal(await page.locator('#root').evaluate(root=>root.inert),true);
  const stamp=await page.evaluate(()=>localStorage.getItem('c64-command-setup-done'));
  const reviewStep=key=>shell.locator('[data-review="'+key+'"] button');
  assert.equal(await shell.locator('[aria-current="step"]').innerText().then(t=>/Übersicht|Review/i.test(t)),true);
  await keyboardActivate(page,reviewStep('language'));
  await keyboardActivate(page,shell.getByRole('button',{name:de?'English':'Deutsch'}));
  await keyboardActivate(page,primary);
  await keyboardActivate(page,reviewStep('motion'));
  await keyboardActivate(page,shell.getByRole('button',{name:de?/Use animations/i:/Animationen verwenden/i}));
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.motion),'on');
  assert.equal(await page.evaluate(()=>localStorage.getItem('c64-command-motion')),'off');
  assert.equal(await page.evaluate(()=>localStorage.getItem('c64-command-language')),language);
  await page.keyboard.press('Escape');await shell.waitFor({state:'detached'});
  await page.waitForFunction(()=>document.activeElement?.matches('.cx-settings section button')&&document.activeElement.textContent.match(/assistent|assistant/i));
  assert.deepEqual(await page.evaluate(()=>({inert:document.getElementById('root').inert,lang:document.documentElement.lang,motion:document.documentElement.dataset.motion})),{inert:false,lang:language,motion:'off'});
  assert.equal(await page.evaluate(()=>localStorage.getItem('c64-command-setup-done')),stamp);

  await edit.click();await shell.waitFor();
  await keyboardActivate(page,reviewStep('motion'));
  await keyboardActivate(page,shell.getByRole('button',{name:de?/Animationen verwenden/i:/Use animations/i}));
  await keyboardActivate(page,primary);
  await keyboardActivate(page,reviewStep('device'));
  // A remembered device address must stay disabled when advancing through an unchanged offline profile.
  assert.equal(await shell.locator('.cx-firstrun-input').inputValue(),'remembered.local');
  assert.match(await primary.innerText(),/ohne Gerät fortfahren|continue without a device/i);
  await keyboardActivate(page,primary);
  await keyboardActivate(page,reviewStep('startPage'));
  const select=shell.locator('select');
  await select.selectOption('flip');
  await keyboardActivate(page,primary);
  assert.match(await shell.locator('[data-review="device"] dd').innerText(),/ohne gerät|no device/i);
  await keyboardActivate(page,opened.getByRole('button',{name:de?'Übernehmen':'Apply',exact:true}));
  await shell.waitFor({state:'detached'});
  assert.equal(await settings.isVisible(),true);
  await page.keyboard.press('Escape');await settings.waitFor({state:'detached'});
  await selected.waitFor();assert.equal(await hero.getAttribute('data-medium'),'disk');
  const state=await page.evaluate(()=>({
    motion:localStorage.getItem('c64-command-motion'),start:JSON.parse(localStorage.getItem('c64-command-preferences')).startPage,
    enabled:localStorage.getItem('c64tool-ultimate-enabled'),host:localStorage.getItem('c64u-host'),confirmations:window.setupCalls.confirmed,requests:window.setupCalls.requests,
  }));
  assert.deepEqual(state,{motion:'on',start:'flip',enabled:'false',host:'remembered.local',confirmations:[],requests:[]});
  await page.reload();
  await page.locator('#c64-start-fallback').waitFor({state:'detached'});
  await page.locator('.dw-flip-body').waitFor();
  assert.equal(await shell.count(),0);
  await page.locator('.modern-settings-link').click();
  await settings.getByRole('button',{name:de?'Hilfe':'Help',exact:true}).click();
  await edit.click();await keyboardActivate(page,reviewStep('device'));
  const connect=shell.getByRole('button',{name:de?'Gerät verbinden':'Connect device',exact:true});
  await keyboardActivate(page,connect);await reviewStep('device').waitFor();
  assert.deepEqual(await page.evaluate(()=>window.setupCalls.confirmed),['remembered.local']);
  await keyboardActivate(page,opened.getByRole('button',{name:de?'Abbrechen':'Cancel',exact:true}));
  await shell.waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>localStorage.getItem('c64tool-ultimate-enabled')),'false');
  assert.deepEqual(await page.evaluate(()=>window.setupCalls.requests),[]);
}

async function run(browser,language,zoom) {
  const text=labels[language];
  // Chromium lays out a 900 × 600 physical window with 720 × 480 CSS pixels at 125%.
  const context=await browser.newContext({viewport:{width:900/zoom,height:600/zoom},deviceScaleFactor:zoom});
  try {
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    const errors=[],hardwareFetches=[];
    page.on('pageerror',error=>errors.push(error.message));
    await context.route(/^https?:/,route=>{
      if (/\/v1\//.test(route.request().url())) hardwareFetches.push(route.request().url());
      return route.abort();
    });
    await page.addInitScript(controlledDesktop,language);
    await page.goto(index);
    const shell=page.locator('.cx-fr-shell'), content=shell.locator('.cx-fr-content');
    const rail=shell.locator('.cx-fr-steps > li[data-state]');
    const footer=shell.locator('.cx-firstrun-actions');
    const review=shell.locator('dl.cx-fr-review');
    const button=name=>shell.getByRole('button',{name});
    const next=()=>keyboardActivate(page,footer.getByRole('button',{name:text.next}));

    async function step(index) {
      await rail.nth(index).locator('[aria-current="step"]').waitFor({state:'attached'});
      assert.equal(await shell.locator('[aria-current="step"]').count(),1);
      const paint=await shell.evaluate(root=>{
        const heading=root.querySelector('.cx-fr-content h2');
        const area=root.querySelector('.cx-fr-content');
        const action=root.querySelector('.cx-firstrun-actions button:last-of-type');
        const horizontal=[document.documentElement,root,area].map(el=>el.scrollWidth-el.clientWidth);
        const rect=action.getBoundingClientRect();
        const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
        return {headingVisible:heading.getBoundingClientRect().width>0, horizontal,
          actionWidth:rect.width,actionHeight:rect.height,actionReachable:hit===action||action.contains(hit),focused:area.contains(document.activeElement)};
      });
      assert.ok(paint.headingVisible,'the current step has a visible heading');
      assert.ok(paint.horizontal.every(value=>value<=1),'horizontal overflow on step '+(index+1)+': '+paint.horizontal);
      assert.ok(paint.actionWidth>=24&&paint.actionHeight>=24,'the primary action must have a usable target');
      assert.ok(paint.actionReachable,'primary action must be reachable without horizontal scrolling');
      assert.ok(paint.focused,'keyboard focus must follow the step to its content: '+(index+1));
    }

    await shell.waitFor();
    await page.locator('#c64-start-fallback').waitFor({state:'detached'});
    assert.equal(await rail.count(),5);
    assert.equal(await rail.locator(':scope > button').count(),5);
    await step(0);
    const art=await shell.evaluate(async root=>{
      const brand=root.querySelector('.cx-fr-brand'),picture=root.querySelector('.cx-fr-visual img');
      await Promise.all([brand.decode(),picture.decode()]);
      return {width:brand.getBoundingClientRect().width,original:picture.currentSrc.endsWith('/assets/originals/c64-keyboard.webp'),
        imageWidth:picture.naturalWidth,visible:!!picture.getClientRects().length};
    });
    assert.ok(art.width>0&&art.original&&art.imageWidth>300,'logo and real C64 photograph decode');
    if(zoom===1)assert.equal(art.visible,true,'the desktop setup shows the keyboard photograph');
    await keyboardActivate(page,button(text.language));
    assert.equal(await page.evaluate(()=>window.setupCalls.languages.at(-1)),language);
    await next();await step(1);

    if(language==='de'){
      await page.setViewportSize({width:429,height:580});
      const wordWraps=await shell.evaluate(root=>{
        // A word broken between letters produces multiple line boxes for its range.
        const bad=[];
        for(const label of root.querySelectorAll('.cx-fr-steps button,.cx-choice')){
          const text=document.createTreeWalker(label,NodeFilter.SHOW_TEXT);
          while(text.nextNode())for(const word of text.currentNode.textContent.matchAll(/\p{L}+/gu)){
            const range=document.createRange();range.setStart(text.currentNode,word.index);range.setEnd(text.currentNode,word.index+word[0].length);
            if(range.getClientRects().length>1)bad.push(word[0]);
          }
        }
        return bad;
      });
      assert.deepEqual(wordWraps,[],'German labels fit without splitting words at 429 × 580');
      const cards=await shell.locator('.cx-choice').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().toJSON()));
      assert.ok(cards.length===2&&cards[1].top>=cards[0].bottom&&cards[0].width>300,'each choice uses the full column');
      await page.setViewportSize({width:900,height:600});
    }
    const preview=button(text.preview);
    await keyboardActivate(page,preview);
    const scene=page.locator('.launch-scene');
    await scene.getByRole('button',{name:text.skip}).waitFor();
    const photo=await scene.evaluate(async node=>{
      await node.querySelector('.launch-brand img').decode();
      const band=node.querySelector('.launch-band'),style=getComputedStyle(band);
      const image=new Image();
      image.src=style.backgroundImage.match(/url\(["']?(.*?)["']?\)/)[1];
      await image.decode();
      return [node.querySelectorAll('.launch-band').length,image.naturalWidth,image.naturalHeight];
    });
    assert.ok(photo[0]===16&&photo[1]>300&&photo[2]>150,'preview loads the real C64 reference photo');
    await page.keyboard.press('Escape');await scene.waitFor({state:'detached'});
    assert.equal(await preview.evaluate(el=>el===document.activeElement),true,'Escape restores the preview trigger');
    await keyboardActivate(page,button(text.off));
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.motion),'off');
    await next();await step(2);

    const address=content.locator('input.cx-firstrun-input');
    await address.fill('discarded.local');
    await keyboardActivate(page,button(text.offline));await step(3);
    const start=content.locator('select');
    await start.selectOption('disk');
    await keyboardActivate(page,footer.getByRole('button',{name:text.back}));await step(2);
    await keyboardActivate(page,button(text.offline));await step(3);
    const scansAfterOffline=await page.evaluate(()=>window.setupCalls.discovered);
    assert.equal(await start.inputValue(),'disk','returning preserves the start view');
    await keyboardActivate(page,footer.getByRole('button').last());await step(4);

    assert.equal(await review.locator('div[data-review]').count(),4);
    for(const key of ['language','motion','device','startPage']){
      const row=review.locator('div[data-review="'+key+'"]');
      assert.ok((await row.locator('dt').innerText()).trim());
      assert.ok((await row.locator('dd').innerText()).trim());
      assert.ok(await row.getByRole('button').getAttribute('aria-label'));
    }
    assert.match(await review.locator('[data-review="language"] dd').innerText(),new RegExp(text.language,'i'));
    assert.match(await review.locator('[data-review="startPage"] dd').innerText(),/disk/i);
    assert.doesNotMatch(await review.innerText(),/discarded\.local|previous\.local/i);
    assert.equal(await page.evaluate(()=>!!localStorage.getItem('c64-command-setup-done')),false);
    const editStart=review.locator('[data-review="startPage"]').getByRole('button',{name:text.editStart});
    await keyboardActivate(page,editStart);await step(3);
    assert.equal(await start.inputValue(),'disk');
    const finalPage=language==='en'?'tools':'home';
    await start.selectOption(finalPage);
    await keyboardActivate(page,footer.getByRole('button',{name:text.review}));await step(4);
    assert.doesNotMatch(await review.locator('[data-review="startPage"] dd').innerText(),/disk/i);
    await keyboardActivate(page,footer.getByRole('button',{name:text.launch}));
    await page.locator(finalPage==='tools'?'.modern-tools-grid':'.modern-media-hero').waitFor();
    await shell.waitFor({state:'detached'});
    const stored=await page.evaluate(()=>({
      done:!!localStorage.getItem('c64-command-setup-done'),language:localStorage.getItem('c64-command-language'),
      motion:localStorage.getItem('c64-command-motion'),enabled:localStorage.getItem('c64tool-ultimate-enabled'),
      start:JSON.parse(localStorage.getItem('c64-command-preferences')).startPage,calls:window.setupCalls,
    }));
    assert.equal(stored.done,true);assert.equal(stored.language,language);assert.equal(stored.motion,'off');
    assert.equal(stored.enabled,'false');assert.equal(stored.start,finalPage);
    assert.deepEqual(stored.calls.confirmed,[]);assert.deepEqual(stored.calls.requests,[]);
    // Revisiting the device screen can search again; finishing offline must not start a connection.
    assert.equal(stored.calls.discovered,scansAfterOffline);
    await checkReentry(page,language);
    assert.deepEqual(hardwareFetches,[]);assert.deepEqual(errors,[]);
    console.log('PASS '+language+', '+zoom*100+'%: keyboard, focus, real preview, offline, review, reopening, cancel/apply, loaded disk survives and no setup on relaunch.');
  }finally {await context.close();}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {await run(browser,'de',1);await run(browser,'en',1.25);}
  finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
