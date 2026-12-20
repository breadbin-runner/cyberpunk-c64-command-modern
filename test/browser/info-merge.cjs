// End-to-end: About is separate from Settings; INFO opens About.
// The gear opens Settings. Text selection remains available in inputs.
const {chromium} = require('playwright');
const path = require('path');
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {fileURLToPath} = require('node:url');

const dist = path.resolve(process.argv[2] || 'dist');
const results = [];
const check = (name, ok, detail = '') => results.push({name, ok: Boolean(ok), detail});

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('c64-command-language', 'de');
    // Past the first-run wizard: these tests are about the app itself.
    localStorage.setItem('c64-command-setup-done', '1');
    localStorage.setItem('c64-command-preferences', JSON.stringify({autoConnect:false,reducedMotion:true}));
    window.c64Desktop = {
      request: async () => ({ok: false, status: 0, headers: {}, body: ''}),
      uploadFile: async () => ({ok: false}), saveRemoteFile: async () => ({ok: false}),
      cancel: () => {}, setLanguage: () => {},
      designProfile: {version: 1, tokens: {}, layout: {}}, onDesignProfile: () => () => {},
      openManual: async lang => {window.__manualLanguage=lang;return !window.__manualFails;}, getCounterConsent: () => true, getInstallCount: async () => 4821, version: '3.15.99',
      openFeedbackEmail: async () => {window.__feedback=(window.__feedback||0)+1;},
      openIssues: async () => {window.__issues=(window.__issues||0)+1;},
      openLibrary: async id => {window.__library=id;},
    };
  });

  try {
    await page.goto(`file://${dist}/index.html`);
    await page.waitForSelector('.c64-root', {timeout: 15000});
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    const trigger=page.locator('.modern-info');
    const dialog=page.getByRole('dialog').filter({has:page.locator('#cx-about-title')});
    await trigger.click();
    await dialog.waitFor();
    check('Info öffnet Über die App', await dialog.getByRole('heading',{name:'Über die App',exact:true}).isVisible());
    const afterF11 = await dialog.innerText();
    check('Über diese App ist ein eigener Dialog', await page.locator('.cx-about-dialog').isVisible() && await page.locator('.cx-settings').count() === 0);
    check('Künstlername Breadbin Runner', /Breadbin Runner/i.test(afterF11));
    check('laufende Programmversion im Dialog',afterF11.includes('3.15.99'));
    const portrait=dialog.getByRole('img',{name:'Breadbin Runner',exact:true});
    const {url,width,height}=await portrait.evaluate(async img=>{
      await img.decode();return {url:img.currentSrc,width:img.naturalWidth,height:img.naturalHeight};
    });
    const photoHash=createHash('sha256').update(fs.readFileSync(fileURLToPath(url))).digest('hex');
    check('ursprüngliches Profilbild in voller Auflösung',width===240&&height===240&&photoHash==='706134ebd2bd542b476870a1f938379168fc8a20c5ff6b12467ffb8b829bc042');
    check('Installationszahl wird angezeigt, wenn verfügbar',
      /4\.821 Installationen bisher|4,821 installations so far/.test(afterF11), afterF11.slice(0,0));
    const credits=dialog.getByText('Dank & Projektinformationen',{exact:true});
    const manual=dialog.getByRole('button',{name:'Handbuch öffnen',exact:true});
    check('Danksagung ist anfangs eingeklappt',await manual.count()===0);
    await credits.click();
    check('Dank und Projektinformationen lassen sich einblenden', /High Voltage SID Collection/.test(await dialog.innerText())&&await manual.isVisible());
    check('Bibliotheken und freie Lizenz werden genannt',/FFmpeg/.test(await dialog.innerText())&&/libsidplayfp/.test(await dialog.innerText())&&/GPL-2.0-or-later/.test(await dialog.innerText()));
    await dialog.getByRole('button',{name:'FFmpeg',exact:true}).click();check('Bibliothekslink nutzt die freigegebene Desktop-Aktion',await page.evaluate(()=>window.__library==='ffmpeg'));
    await manual.click();check('Handbuch öffnet in der Dialogsprache',await page.evaluate(()=>window.__manualLanguage==='de'));
    await page.evaluate(()=>window.__manualFails=true);await manual.click();
    await dialog.getByRole('alert').filter({hasText:'PDF-Handbuch (Deutsch)'}).waitFor();
    await page.evaluate(()=>window.__manualFails=false);await manual.click();
    check('Nach erneutem Öffnen verschwindet der PDF-Fehler',await dialog.getByRole('alert').count()===0);
    await credits.click();
    check('Email-Feedback ist vorhanden', await page.getByRole('button',{name:'Feedback per E-Mail',exact:true}).count() === 1);
    const feedback=dialog.getByRole('button',{name:'Feedback per E-Mail',exact:true});
    await feedback.click();await dialog.getByRole('button',{name:'Problem melden',exact:true}).click();
    check('Feedback und Probleme nutzen die Desktop-Aktionen',await page.evaluate(()=>window.__feedback===1&&window.__issues===1));
    for(const key of ['Tab','Shift+Tab']){
      const first=dialog.locator('button:visible, a[href]:visible, summary:visible').first();
      const last=dialog.locator('button:visible, a[href]:visible, summary:visible').last();
      await (key==='Tab'?last:first).focus();await page.keyboard.press(key);
      check('Tastaturfokus bleibt im Dialog ('+key+')',await (key==='Tab'?first:last).evaluate(el=>document.activeElement===el));
    }
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    check('Escape gibt den Fokus an den Auslöser zurück',await trigger.evaluate(el=>document.activeElement===el));

    // The bottom-bar INFO button opens the same dialog.
    await trigger.click();await dialog.waitFor();
    check('INFO-Knopf öffnet Über diese App', await page.locator('#cx-about-title').isVisible());
    await page.setViewportSize({width:429,height:580});
    check('Bei 429 × 580 stehen Bild und Künstlername vollständig unter der Beschreibung',await dialog.evaluate(root=>{
      const scroll=root.querySelector('.cx-about-scroll');
      const brand=root.querySelector('.cx-about-brand').getBoundingClientRect();
      const bounds=scroll.getBoundingClientRect();
      return scroll.scrollWidth<=scroll.clientWidth+1&&['.cx-about-portrait','.cx-about-author strong'].every(selector=>{
        const el=root.querySelector(selector),r=el.getBoundingClientRect();
        return r.top>=brand.bottom-1&&r.left>=bounds.left&&r.right<=bounds.left+scroll.clientWidth+1&&
          [r.left+2,r.right-2].every(x=>el.contains(document.elementFromPoint(x,r.top+r.height/2)));
      });
    }));
    await page.setViewportSize({width:1440,height:1000});
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // The gear opens the separate Settings dialog.
    await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
    await page.waitForTimeout(500);
    check('Zahnrad öffnet die separaten Einstellungen', await page.locator('#cx-settings-title').count() > 0);

    // Manual buttons still present, next to the new About section.
    check('Anleitung-Knöpfe stehen weiterhin bereit',
      await page.locator('.cx-manual-row button').count() === 2);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // Selection is locked app-wide, but not inside inputs.
    const rootSelect = await page.evaluate(() => getComputedStyle(document.querySelector('.c64-root')).userSelect);
    check('Markieren ist auf der Wurzel gesperrt', rootSelect === 'none', rootSelect);
    await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
    await page.waitForTimeout(100);
    const input = page.locator('input').first();
    const inputSelect = await input.evaluate(node => getComputedStyle(node).userSelect).catch(() => null);
    check('Eingabefelder bleiben markierbar', inputSelect === 'text', String(inputSelect));

    // Images cannot be dragged out.
    const imgDrag = await page.evaluate(() => {
      const img = document.querySelector('img');
      return img ? getComputedStyle(img).webkitUserDrag : 'kein img gefunden';
    });
    check('Bilder sind vor dem Herausziehen geschützt', imgDrag === 'none', imgDrag);

    const settings=page.locator('.cx-settings');
    await settings.getByRole('button',{name:'Darstellung',exact:true}).click();
    await settings.locator('.cx-language button').last().click();
    await page.keyboard.press('Escape');await settings.waitFor({state:'hidden'});
    await trigger.click();await dialog.waitFor();
    check('About-Ansicht auf Englisch',await dialog.getByRole('heading',{name:'About this app',exact:true}).isVisible());
    check('englische Aktionen und Versionsnummer',await dialog.locator('.cx-about-actions button').count()===2&&
      await dialog.getByRole('button',{name:'Email feedback',exact:true}).count()===1&&await dialog.getByRole('button',{name:'Report an issue',exact:true}).count()===1&&(await dialog.innerText()).includes('3.15.99'));
    check('Porträt und Künstlername auch auf Englisch',await portrait.evaluate(async (img,url)=>{await img.decode();return img.currentSrc===url;},url)&&
      /Breadbin Runner/i.test(await dialog.innerText()));
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    check('keine Laufzeitfehler', errors.length === 0, errors.slice(0, 2).join(' | '));
  } catch (error) { check('Ablauf', false, error.message.split('\n')[0]); }

  await browser.close();
  for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'}  ${result.name}${result.ok || !result.detail ? '' : '  — ' + result.detail}`);
  const failed = results.filter(result => !result.ok).length;
  console.log(`\n${results.length - failed} von ${results.length} bestanden`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
