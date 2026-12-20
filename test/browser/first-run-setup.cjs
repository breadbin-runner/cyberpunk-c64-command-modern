// The four setup choices and the final review persist the settings that
// the main app restores on its next launch.
const {chromium} = require('playwright');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const results = [];
const check = (name, ok, detail = '') => results.push({name, ok: Boolean(ok), detail});

const bridge = () => {
  window.__language = null;
  window.c64Desktop = {
    request: async () => ({ok: false, status: 0, headers: {}, body: ''}),
    confirmUltimateHost: async host => { window.__confirmedHost=host;return {ok:true}; },
    uploadFile: async () => ({ok: false}), saveRemoteFile: async () => ({ok: false}),
    cancel: () => {}, setLanguage: value => { window.__language = value; },
    designProfile: {version: 1, tokens: {}, layout: {}}, onDesignProfile: () => () => {},
    openManual: async () => true, getInstallCount: async () => null,
    getCounterConsent:()=>window.__consent===true,
    setCounterConsent:v=>{window.__consent=v;return true;}, version: 'test',
  };
};

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(bridge);

  const heading = () => page.locator('.cx-fr-content h2').innerText();
  const next = async label => {
    await page.locator('.cx-firstrun-actions button', {hasText: label}).last().click();
    await page.waitForTimeout(250);
  };

  try {
    await page.goto(`file://${dist}/index.html`);
    await page.waitForSelector('.cx-firstrun', {timeout: 20000});

    check('der Assistent erscheint beim Erststart', (await page.locator('.cx-firstrun').count()) === 1);

    /* Sichtbar heißt: tatsächlich lesbar. Die Stylesheets der App stecken in
       C64DiskTool, das hier noch gar nicht läuft - fehlen sie, steht dunkler
       Text auf dunklem Grund und der Bildschirm wirkt schwarz. Ein reiner
       Elementzähler merkt davon nichts, deshalb wird hier gemessen. */
    const paint = await page.evaluate(() => {
      const panel = document.querySelector('.cx-firstrun');
      const heading = document.querySelector('.cx-fr-content h2');
      const parse = value => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
      const luminance = rgb => (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
      return {
        styleTags: document.querySelectorAll('style').length,
        panelBg: getComputedStyle(panel).backgroundColor,
        headingColor: getComputedStyle(heading).color,
        contrast: Math.abs(luminance(parse(getComputedStyle(heading).color))
          - luminance(parse(getComputedStyle(panel).backgroundColor))),
        boxWidth: panel.getBoundingClientRect().width,
      };
    });
    check('die Stylesheets sind geladen', paint.styleTags > 0, `${paint.styleTags} style-Elemente`);
    check('der Assistent hat einen eigenen Hintergrund',
      paint.panelBg !== 'rgba(0, 0, 0, 0)', paint.panelBg);
    check('die Überschrift hebt sich vom Hintergrund ab',
      paint.contrast > 0.2, `Kontrast ${paint.contrast.toFixed(2)} (${paint.headingColor} auf ${paint.panelBg})`);
    check('der Kasten hat eine sinnvolle Breite', paint.boxWidth > 300, `${Math.round(paint.boxWidth)} px`);
    check('vier Auswahlseiten und die Abschlussübersicht werden angezeigt', (await page.locator('.cx-fr-steps > li[data-state] > button').count()) === 5);
    check('der direkte lokale Start steht neben der geführten Einrichtung',
      (await page.getByRole('button', {name: /Ohne Gerät direkt starten|Start now without a device/i}).count()) === 1);

    /* 1 - Sprache. Sie muss sofort greifen, der Rest des Assistenten ist ja
       in dieser Sprache geschrieben. */
    check('Schritt 1 fragt die Sprache', /Language|Sprache/.test(await heading()));
    await page.locator('.cx-firstrun button', {hasText: 'Deutsch'}).first().click();
    await page.waitForTimeout(250);
    check('Sprachwahl wirkt sofort im Assistenten',
      (await page.locator('.cx-firstrun-actions button').last().innerText()).trim() === 'Weiter');
    check('und wird dem Hauptprozess gemeldet', (await page.evaluate(() => window.__language)) === 'de');
    await next('Weiter');

    /* 2 - Animationen, samt Testmöglichkeit. */
    check('Schritt 2 fragt die Animationen', /Animationen/.test(await heading()));
    const preview=page.getByRole('button',{name:'Startanimation ansehen'});
    check('der Assistent bietet die echte Startanimation an',await preview.count()===1);
    await preview.click();
    await page.locator('.launch-scene .launch-skip').waitFor();
    check('die Vorschau belichtet die Originalvorlage in sechzehn Streifen',await page.locator('.launch-scene .launch-photo .launch-band').count()===16);
    await page.keyboard.press('Escape');
    await page.locator('.launch-scene').waitFor({state:'detached'});
    check('Escape kehrt zum Testknopf im Assistenten zurück',await preview.evaluate(el=>el===document.activeElement));
    await page.locator('.cx-firstrun button', {hasText: 'Bewegung reduzieren'}).click();
    await page.waitForTimeout(200);
    check('Abschalten wirkt sofort auf das ganze Fenster',
      (await page.evaluate(() => document.documentElement.dataset.motion)) === 'off');
    await next('Weiter');

    /* 3 - Ultimate. Darf leer bleiben, muss aber angeboten werden. */
    check('Schritt 3 fragt den Ultimate', /Ultimate/.test(await heading()));
    check('ein Adressfeld steht bereit', (await page.locator('.cx-firstrun-input').count()) === 1);
    await page.fill('.cx-firstrun-input', '192.168.1.64');
    await next('Weiter');

    /* 4 - Startansicht. */
    check('Schritt 4 fragt die Startansicht', /Startansicht|Start view/.test(await heading()));
    const options = await page.$$eval('.cx-firstrun select option', nodes => nodes.map(node => node.value));
    check('die Modulauswahl ist gefüllt', options.length > 1, options.join(','));
    const optIn=page.locator('.cx-firstrun .cx-counter-choice [role="switch"]');
    check('Zähler ist standardmäßig aus',await optIn.getAttribute('aria-checked')==='false');
    check('Zähler erklärt den IP-Kontakt',/Cloudflare.*IP-Adresse/.test(await page.locator('.cx-counter-choice .dw-hint').first().innerText()));
    await optIn.press('Space');
    check('vor dem Abschluss bleibt die Wahl lokal im Entwurf',await optIn.getAttribute('aria-checked')==='true'&&await page.evaluate(()=>window.__consent===undefined));
    await page.selectOption('.cx-firstrun select', 'disk');
    await page.locator('.cx-firstrun-actions button').last().click();
    await page.locator('dl.cx-fr-review').waitFor();
    check('die Übersicht zeigt das gewählte Gerät', (await page.locator('[data-review="device"] dd').innerText()).includes('192.168.1.64'));
    check('das gewählte Gerät wurde bestätigt',await page.evaluate(()=>window.__confirmedHost)==='192.168.1.64');
    check('der Erststart bleibt bis zur Bestätigung offen',await page.evaluate(()=>!localStorage.getItem('c64-command-setup-done')));
    await next('App öffnen');
    check('beim Abschluss wird die Zustimmung gespeichert',await page.evaluate(()=>window.__consent===true));

    /* Danach: die App, und alles dort, wo sie es sucht. */
    await page.waitForSelector('.modern-shell', {timeout: 10000});
    check('nach dem Abschluss erscheint die App', (await page.locator('.c64-root').count()) === 1);
    check('und der Assistent ist weg', (await page.locator('.cx-firstrun').count()) === 0);

    const stored = await page.evaluate(() => ({
      language: localStorage.getItem('c64-command-language'),
      motion: localStorage.getItem('c64-command-motion'),
      host: localStorage.getItem('c64u-host'),
      enabled: localStorage.getItem('c64tool-ultimate-enabled'),
      prefs: JSON.parse(localStorage.getItem('c64-command-preferences') || '{}'),
      done: Boolean(localStorage.getItem('c64-command-setup-done')),
    }));
    check('Sprache gespeichert', stored.language === 'de', String(stored.language));
    check('Animationseinstellung gespeichert', stored.motion === 'off', String(stored.motion));
    check('Ultimate-Adresse gespeichert und eingeschaltet',
      stored.host === '192.168.1.64' && stored.enabled === 'true', `${stored.host} / ${stored.enabled}`);
    check('Startansicht gespeichert', stored.prefs.startPage === 'disk', JSON.stringify(stored.prefs));
    check('Erststart als erledigt vermerkt', stored.done);

    /* Ein zweiter Start zeigt ihn nicht noch einmal. */
    await page.goto(`file://${dist}/index.html`);
    await page.waitForSelector('.modern-shell', {timeout: 20000});
    check('beim nächsten Start kommt der Assistent nicht wieder',
      (await page.locator('.cx-firstrun').count()) === 0);
    check('die Animationseinstellung überlebt den Neustart',
      (await page.evaluate(() => document.documentElement.dataset.motion)) === 'off');

    check('keine Laufzeitfehler', errors.length === 0, errors.slice(0, 2).join(' | '));
  } catch (error) { check('Ablauf', false, error.message.split('\n')[0]); }

  await browser.close();
  for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'}  ${result.name}${result.ok || !result.detail ? '' : '  — ' + result.detail}`);
  const failed = results.filter(result => !result.ok).length;
  console.log(`\n${results.length - failed} von ${results.length} bestanden`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
