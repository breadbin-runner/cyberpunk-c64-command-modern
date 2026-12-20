'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const app = pathToFileURL(path.resolve(process.argv[2] || 'dist','index.html')).href;
const text = {
  de: {language:'Deutsch', appearance:'Darstellung', modules:'Module', cancel:'Abbrechen',
    reset:'C64 zurücksetzen', reboot:'Ultimate neu starten', load:'Gespeicherte Werte laden', off:'Ultimate ausschalten',
    files:'Dateien', sid:'SID-Musik', radio:'Weltradio', home:'Startdeck', remote:'Gerät steuern',
    moduleInfo:/Gesperrte Bereiche \(3\)/, radioInfo:/auf dem Mac oder dem Ultimate/},
  en: {language:'English', appearance:'Appearance', modules:'Modules', cancel:'Cancel',
    reset:'Reset C64', reboot:'Restart Ultimate', load:'Load saved values', off:'Power off Ultimate',
    files:'Files', sid:'SID Music', radio:'World radio', home:'Launch deck', remote:'Device control',
    moduleInfo:/Unavailable workspaces \(3\)/, radioInfo:/on your Mac or Ultimate/},
};

async function newPage(browser, language, connected) {
  const page = await browser.newPage({viewport:{width:1280,height:800}, reducedMotion:'reduce'});
  await page.route(/^https?:/, route => route.abort());
  await page.addInitScript(({language, connected}) => {
    localStorage.setItem('c64-command-language',language);
    if (connected) {
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64tool-ultimate-enabled','true');
      localStorage.setItem('c64u-host','192.0.2.64');
    }
    window.deviceCommands = [];
    window.c64Desktop = {
      platform:'darwin', setLanguage(){}, cancel(){}, designProfile:{version:1,tokens:{},layout:{}}, onDesignProfile:()=>()=>{},
      request:async (_id, request) => {
        const route = new URL(request.url).pathname;
        if (request.method === 'PUT') window.deviceCommands.push(route);
        const data = {errors:[]};
        if (route === '/v1/info') data.info = {product:'C64 Ultimate',firmware_version:'TEST'};
        if (route === '/v1/drives') data.drives = [{a:{enabled:true,bus_id:8}},{b:{enabled:false}}];
        return {ok:connected, status:connected?200:0, headers:{'content-type':'application/json'}, body:JSON.stringify(data)};
      }
    };
  }, {language,connected});
  await page.goto(app);
  return page;
}

async function offlineWorkspaces(browser, language) {
  const labels = text[language], page = await newPage(browser, language, false);
  try {
    await page.locator('.cx-firstrun').waitFor();
    assert.equal(await page.locator('.modern-skip-workspace').count(),0,'first-run setup owns its navigation');
    await page.getByRole('button',{name:labels.language,exact:true}).click();
    const next = page.locator('.cx-fr-primary');
    await next.click();
    await next.click();
    await next.click();
    const options = select => select.locator('option:enabled').evaluateAll(nodes => nodes.map(n=>n.textContent.trim()));
    const setupPages = await options(page.locator('.cx-firstrun select'));
    assert.equal(setupPages.length,new Set(setupPages).size);
    assert.equal(setupPages.length,8);
    await next.click();
    await next.click();
    await page.locator('.modern-settings-link').click();
    const settings = page.locator('.cx-settings');
    await settings.getByRole('button',{name:labels.appearance,exact:true}).click();
    assert.deepEqual(await options(settings.locator('select').first()),setupPages);
    assert.equal(await settings.locator('select').first().locator('option:disabled').count(),3);
    await settings.getByRole('button',{name:labels.modules,exact:true}).click();
    const names = await settings.getByRole('switch').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label')));
    for (const name of [labels.files,labels.sid,labels.radio,labels.home,labels.remote]) assert.ok(names.includes(name),name);
    const status = settings.locator('.cx-status-line');
    assert.match(await status.innerText(),labels.moduleInfo);
    assert.match(await settings.getByRole('switch',{name:labels.radio,exact:true}).locator('..').innerText(),labels.radioInfo);
    await settings.getByRole('switch',{name:labels.remote,exact:true}).click();
    assert.match(await status.innerText(),/\(2\)/);
    assert.ok(!(await status.innerText()).includes(labels.remote));
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.modern-navigation [data-page=remote]').count(),0);
    // Older profiles allowed the tools gallery as the start page even with every tool hidden.
    await page.evaluate(() => {
      const prefs = JSON.parse(localStorage.getItem('c64-command-preferences'));
      prefs.startPage = 'tools';
      for (const id of ['flip','hvsc','disk','transfers','pcm','radio','light']) prefs.modules[id] = false;
      localStorage.setItem('c64-command-preferences',JSON.stringify(prefs));
    });
    await page.reload();
    await page.locator('.modern-deck-top').waitFor();
    await page.locator('.modern-settings-link').click();
    await settings.getByRole('button',{name:labels.appearance,exact:true}).click();
    assert.equal(await settings.locator('select').first().inputValue(),'home');
    assert.equal(await settings.locator('select').first().locator('option[value=tools]').count(),0);
  } finally { await page.close(); }
}

async function deviceActions(browser, language) {
  const labels = text[language], page = await newPage(browser, language, true);
  try {
    await page.locator('#c64-start-fallback').waitFor({state:'detached'});
    const skip = page.getByRole('link',{name:language === 'de' ? 'Zum Arbeitsbereich springen' : 'Skip to workspace'});
    assert.ok(await skip.evaluate(el=>el.getBoundingClientRect().bottom<=0),'skip link is visually hidden until focused');
    await page.keyboard.press('Tab');
    assert.ok(await skip.evaluate(el=>el===document.activeElement && el.getBoundingClientRect().top>=0),'first Tab reveals the skip link');
    await page.keyboard.press('Enter');
    assert.ok(await page.locator('main').evaluate(el=>el===document.activeElement),'skip focuses current workspace');
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('.modern-media-hero').evaluate(el=>el.contains(document.activeElement)),'the next Tab reaches the launch action');
    await page.locator('.modern-navigation [data-page=remote]').click();
    const main = page.locator('main'), alert = page.getByRole('alertdialog');
    const button = (container,name) => container.getByRole('button',{name:new RegExp('^'+name+'$','i')});
    const focused = locator => locator.evaluate(el=>el===document.activeElement);
    const sent = () => page.evaluate(()=>window.deviceCommands);
    const reset = button(main, labels.reset);
    await reset.click();
    const cancel = button(alert,labels.cancel), confirm = button(alert,labels.reset);
    assert.equal(await page.locator('.modern-skip-workspace').isVisible(),false,'skip link stays outside modal navigation');
    assert.ok(await focused(cancel),'Cancel gets initial focus');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await focused(confirm),'reverse Tab stays inside');
    await page.keyboard.press('Tab');
    assert.ok(await focused(cancel),'forward Tab stays inside');
    await page.keyboard.press('Meta+1');
    assert.ok(await alert.isVisible(),'workspace shortcut is suspended');
    await page.keyboard.press('Escape');
    assert.equal(await alert.count(),0);
    assert.ok(await focused(reset),'Escape restores focus');
    await reset.click();
    await page.keyboard.press('Enter');
    assert.equal(await alert.count(),0);
    assert.ok(await focused(reset),'default Enter cancels and restores focus');
    await main.locator('.device-management>summary').click();
    for (const name of [labels.load,labels.reboot,labels.off]) {
      const trigger = button(main,name);
      await trigger.click();
      assert.ok(await button(alert,name).isVisible());
      await button(alert,labels.cancel).click();
      assert.ok(await focused(trigger),'Cancel restores focus to '+name);
    }
    assert.deepEqual(await sent(),[],'dismissals do not send a device command');
    await compactDeviceDialogs(page,language);
    await reset.click();
    await button(alert,labels.reset).click();
    await page.waitForFunction(()=>window.deviceCommands.includes('/v1/machine:reset'));
    assert.deepEqual(await sent(),['/v1/machine:reset']);
  } finally { await page.close(); }
}

async function compactDeviceDialogs(page,language) {
  const labels=text[language];
  const main=page.locator('main'), dialog=page.getByRole('alertdialog');
  await page.setViewportSize({width:900,height:570});
  const output=path.resolve('test/results/device-confirmation');
  if(language==='de')await fs.mkdir(output,{recursive:true});
  const contrast=button=>button.evaluate(el=>{
    const luminance=color=>{
      const [r,g,b]=color.match(/[\d.]+/g).map(channel=>{
        const s=Number(channel)/255;
        return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4;
      });
      return 0.2126*r+0.7152*g+0.0722*b;
    };
    const s=getComputedStyle(el), ink=luminance(s.color), background=luminance(s.backgroundColor);
    return (Math.max(ink,background)+0.05)/(Math.min(ink,background)+0.05);
  });
  const focusVisible=button=>button.evaluate(el=>document.activeElement===el&&getComputedStyle(el).outlineStyle!=='none'&&parseFloat(getComputedStyle(el).outlineWidth)>=2);
  let reference;
  for(const [id,title,section] of [
    ['reset',labels.reset],
    ['command-os',language==='de'?'Command OS starten':'Start Command OS','.studio-os-details'],
    ['musikstudio',language==='de'?'Musikstudio auf dem C64 öffnen':'Open Music Studio on the C64','.studio-os-details'],
    ['werte-laden',labels.load,'.device-management'],
    ['neustart',labels.reboot,'.device-management'],
    ['ausschalten',labels.off,'.device-management']
  ]) {
    if(section){
      const details=main.locator(section);
      if(!await details.evaluate(el=>el.open))await details.locator('summary').first().click();
    }
    const opener=main.getByRole('button',{name:new RegExp('^'+title+'$','i')});
    await opener.click();
    await dialog.waitFor();
    await page.mouse.move(1,1);
    const cancel=dialog.getByRole('button',{name:new RegExp('^'+labels.cancel+'$','i')});
    const confirm=dialog.getByRole('button',{name:title,exact:true});
    const layout=await dialog.evaluate(el=>{
      const card=el.querySelector('.c64-dialog'), heading=el.querySelector('h2'), body=el.querySelector('.c64-dialog-body');
      const buttons=[...el.querySelectorAll('button')];
      const within=(r,b)=>r.width>0&&r.height>0&&r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1;
      const viewport={left:0,top:0,right:innerWidth,bottom:innerHeight};
      const bounds=card.getBoundingClientRect();
      const visible=[heading,body,...buttons].every(node=>{
        const box=node.getBoundingClientRect(), range=document.createRange();
        range.selectNodeContents(node);
        return within(box,bounds)&&node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1&&
          [...range.getClientRects()].filter(r=>r.width&&r.height).every(r=>
            within(r,box)&&node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)));
      });
      const style=node=>{
        const s=getComputedStyle(node);
        return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight,s.letterSpacing,s.color,s.backgroundColor,s.borderColor,s.borderRadius,s.padding];
      };
      return {visible:within(bounds,viewport)&&visible,styles:[heading,body,...buttons].map(style),
        distinct:getComputedStyle(buttons[0]).color!==getComputedStyle(buttons[1]).color};
    });
    assert.ok(layout.visible,title+' has fully visible text and controls at 900 × 570');
    assert.ok(layout.distinct,title+' has a distinct danger action');
    if(reference)assert.deepEqual(layout.styles,reference,title+' matches the reset dialog');
    else reference=layout.styles;
    assert.ok(await cancel.evaluate(el=>document.activeElement===el),title+' starts on Cancel');
    assert.ok(await contrast(cancel)>=4.5&&await contrast(confirm)>=4.5,title+' button labels are legible');
    await page.keyboard.press('Tab');
    assert.ok(await focusVisible(confirm)&&await contrast(confirm)>=4.5,title+' action has legible keyboard focus');
    await page.keyboard.press('Tab');
    assert.ok(await focusVisible(cancel)&&await contrast(cancel)>=4.5,title+' Tab returns visibly to Cancel');
    if(language==='de')await page.screenshot({path:path.join(output,id+'.png')});
    await cancel.click({trial:true});
    assert.ok(await contrast(cancel)>=4.5,title+' Cancel is legible under the pointer');
    await confirm.click({trial:true});
    assert.ok(await contrast(confirm)>=4.5,title+' action is legible under the pointer');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    assert.ok(await opener.evaluate(el=>document.activeElement===el),title+' restores focus to its visible opener');
  }
  console.log('PASS six device confirmations at 900 × 570: complete text, consistent styles, pointer and keyboard access ('+language+')');
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    for (const language of ['de','en']) {
      await offlineWorkspaces(browser,language);
      await deviceActions(browser,language);
    }
    console.log('PASS consistent start views, localized modules, offline availability and keyboard-safe device confirmations (DE/EN).');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
