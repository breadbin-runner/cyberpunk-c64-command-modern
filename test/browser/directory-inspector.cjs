// End-to-end: pattern C in the workbench directory.
//
// Rows only select; the actions for the selection live once in the inspector,
// as in the file manager. Double-click or Enter runs the entry, arrow keys walk
// the list, and the 0-block decoration lines of a demo disk neither preview the
// BAM as a file nor offer a start.
const {chromium} = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const image = fs.readFileSync(path.resolve(process.argv[3] || 'test/fixtures/test-disk-40t.d64'));
const results = [];
const check = (name, ok, detail = '') => results.push({name, ok: Boolean(ok), detail});

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.exposeFunction('__respond', ({url}) => {
    const target = new URL(url);
    const json = value => ({ok: true, status: 200, headers: {'content-type': 'application/json'}, body: JSON.stringify(value)});
    if (target.pathname === '/v1/drives') {
      return json({drives: [{a: {enabled: true, bus_id: 8, type: '1541'}}, {b: {enabled: false, bus_id: 9, type: '1541'}}], errors: []});
    }
    if (target.pathname === '/v1/info') return json({product: 'C64 Ultimate', firmware_version: '1.1.0s2', errors: []});
    return json({errors: []});
  });
  await page.addInitScript(() => {
    localStorage.setItem('c64-command-language', 'de');
    localStorage.setItem('c64u-host', '192.168.1.64');
    localStorage.setItem('c64tool-ultimate-enabled', 'true');
    window.__requests = [];
    // Past the first-run wizard: these tests are about the app itself.
    localStorage.setItem('c64-command-setup-done', '1');
    window.c64Desktop = {
      request: async (_id, request) => { window.__requests.push(`${request.method} ${request.url}`); return window.__respond(request); },
      uploadFile: async () => ({ok: false}), saveRemoteFile: async () => ({ok: false}),
      cancel: () => {}, setLanguage: () => {},
      designProfile: {version: 1, tokens: {}, layout: {}}, onDesignProfile: () => () => {},
      openDesignEditor: async () => true, previewDesignProfile: () => {},
      saveDesignProfile: async p => p, resetDesignProfile: async () => ({}),
      exportDesignProfile: async () => true, importDesignProfile: async () => null, version: 'test',
    };
  });
  try {
    await page.goto(`file://${dist}/index.html`);
    await page.waitForSelector('.c64-root', {timeout: 15000});
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.keyboard.press('Meta+6');
    const file = path.join(os.tmpdir(), 'test-disk-40t.d64');
    fs.writeFileSync(file, image);
    await page.locator('.dw-workspace input[type=file]').first().setInputFiles(file);
    await page.locator('.c64-file-card').first().waitFor({timeout: 10000});

    const card = name => page.locator('.c64-file-card').filter({has: page.locator('.c64-file-name', {hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`)})});

    /* Rows carry no buttons of their own. */
    check('keine Knopfleiste mehr in den Zeilen', (await page.locator('.c64-file-card .c64-file-actions').count()) === 0);
    const buttonsPerRow = await page.$$eval('.c64-file-card', cards => cards.map(c => c.querySelectorAll('button').length));
    check('jede Zeile ist genau ein Knopf', buttonsPerRow.every(n => n === 1), buttonsPerRow.join(','));

    /* Decoration entries step back and do not read the BAM as a file. */
    const placeholder = card('ALGORITHM 2014');
    check('Verzierungszeile ist gedimmt', await placeholder.evaluate(el => el.classList.contains('is-placeholder')));
    await placeholder.locator('.c64-file-main').click();
    await page.waitForTimeout(200);
    let text = await page.evaluate(() => document.body.innerText);
    check('Verzierung: Hinweis statt Vorschau', /Leerer Verzeichniseintrag/.test(text));
    check('Verzierung: kein Start angeboten', !/EINLEGEN & STARTEN/.test(text));
    check('Verzierung: umbenennen und löschen bleiben', /UMBENENNEN/.test(text) && /LÖSCHEN/.test(text));
    check('Verzierung: 0 Bytes statt BAM-Inhalt', /\b0 BYTES/.test(text), (text.match(/\d+ BYTES/) || [''])[0]);

    /* Selecting a program shows its actions, primary first, delete last. */
    await card('FORTY TRACK').locator('.c64-file-main').click();
    await page.waitForTimeout(200);
    const order = await page.$$eval('.c64-utility-row button', buttons => buttons.map(b => b.textContent.trim()));
    check('Hauptaktion steht zuerst', /EINLEGEN & STARTEN/.test(order[0] || ''), order.join(' | '));
    check('Löschen steht zuletzt', /LÖSCHEN/.test(order.at(-1) || ''), order.join(' | '));
    check('Auswahl ist markiert', await card('FORTY TRACK').evaluate(el => el.classList.contains('is-selected')));
    check('Auswahl ist für Vorlesehilfen erkennbar',
      await card('FORTY TRACK').locator('.c64-file-main').getAttribute('aria-pressed') === 'true');

    /* Arrow keys walk the list and select as they go. */
    await card('FORTY TRACK').locator('.c64-file-main').focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(150);
    const focused = await page.evaluate(() => document.activeElement?.querySelector('.c64-file-name')?.textContent.trim());
    check('Pfeil nach unten geht zur nächsten Zeile', focused === 'ALGORITHM 2014', String(focused));
    check('und wählt sie aus', await card('ALGORITHM 2014').evaluate(el => el.classList.contains('is-selected')));

    /* Double-click runs a program; Enter does too. */
    await page.evaluate(() => { window.__requests.length = 0; });
    await card('FILLER 1').locator('.c64-file-main').dblclick();
    await page.waitForTimeout(1200);
    let requests = await page.evaluate(() => window.__requests);
    check('Doppelklick startet das Programm', requests.some(r => /runners:run_prg/.test(r)), requests.join(' | '));
    await page.evaluate(() => { window.__requests.length = 0; });
    await card('FILLER 2').locator('.c64-file-main').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(1200);
    requests = await page.evaluate(() => window.__requests);
    check('Enter startet ebenfalls', requests.some(r => /runners:run_prg/.test(r)), requests.join(' | '));
    await page.evaluate(() => { window.__requests.length = 0; });
    await card('ALGORITHM 2014').locator('.c64-file-main').dblclick();
    await page.waitForTimeout(600);
    requests = await page.evaluate(() => window.__requests);
    check('Doppelklick auf Verzierung startet nichts', !requests.some(r => /runners:/.test(r)), requests.join(' | '));

    /* The LOAD route: the app must type what you would type by hand. */
    await card('FORTY TRACK').locator('.c64-file-main').click();
    await page.waitForTimeout(200);
    await page.evaluate(() => { window.__requests.length = 0; });
    await page.locator('.c64-utility-row button', {hasText: /ÜBER LOAD STARTEN|START VIA LOAD/}).first().click();
    // The LOAD route waits for the prompt and for the transfer; wait for the
    // summary instead of guessing a duration.
    await page.waitForFunction(() => /über LOAD gestartet|through LOAD/.test(document.body.innerText), null, {timeout: 40000});
    requests = await page.evaluate(() => window.__requests);
    const writes = requests.filter(r => /machine:writemem/.test(r));
    const mounted = requests.findIndex(r => /drives\/a:mount/.test(r));
    const reset = requests.findIndex(r => /machine:reset/.test(r));
    check('LOAD-Weg: erst mounten, dann Reset', mounted >= 0 && reset > mounted, `mount@${mounted} reset@${reset}`);
    check('LOAD-Weg: Eingabe geht in den Tastaturpuffer',
      writes.filter(w => /address=0277/.test(w)).length === 2 && writes.some(w => /address=00c6/.test(w)),
      writes.join(' | '));
    check('LOAD-Weg: Bildschirmspeicher bleibt unberührt', !writes.some(w => /address=0400/.test(w)), writes.join(' | '));
    check('LOAD-Weg: kein run_prg', !requests.some(r => /runners:run_prg/.test(r)), requests.filter(r => /runners:/.test(r)).join(' | '));
    check('LOAD-Weg: Meldung erklärt es', /über LOAD gestartet|through LOAD/.test(await page.evaluate(() => document.body.innerText)));

    /* And it is remembered: a plain double-click now takes the LOAD route. */
    await page.evaluate(() => { window.__requests.length = 0; });
    await card('FORTY TRACK').locator('.c64-file-main').dblclick();
    await page.waitForFunction(() => window.__requests.some(r => /machine:writemem|runners:run_prg/.test(r)), null, {timeout: 40000});
    await page.waitForTimeout(500);
    requests = await page.evaluate(() => window.__requests);
    check('gemerkt: Doppelklick nimmt jetzt den LOAD-Weg',
      requests.some(r => /machine:writemem/.test(r)) && !requests.some(r => /runners:run_prg/.test(r)),
      requests.filter(r => /runners:|writemem/.test(r)).slice(0, 3).join(' | '));

    check('keine Laufzeitfehler', errors.length === 0, errors.join(' | '));
  } catch (error) { check('Ablauf', false, error.message.split('\n')[0]); }

  await page.screenshot({path: path.join(os.tmpdir(), 'directory-pattern-c.png')});
  await browser.close();
  for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'}  ${result.name}${result.ok || !result.detail ? '' : '  — ' + result.detail}`);
  const failed = results.filter(result => !result.ok).length;
  console.log(`\n${results.length - failed} von ${results.length} bestanden`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
