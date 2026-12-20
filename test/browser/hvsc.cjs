// End-to-end: the HVSC module in the real main window.
//
// The folder, the files and the device are simulated; everything else is the
// real module: indexing, searching, reading the header, playing and collecting.
const {chromium} = require('playwright');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const results = [];
const check = (name, ok, detail = '') => results.push({name, ok: Boolean(ok), detail});

const TUNES = [
  'MUSICIANS/H/Hubbard_Rob/Commando.sid',
  'MUSICIANS/H/Hubbard_Rob/Commando_Remix.sid',
  'MUSICIANS/H/Hubbard_Rob/Monty_on_the_Run.sid',
  'MUSICIANS/T/Tel_Jeroen/Cybernoid_II.sid',
  'GAMES/A/Arkanoid.sid',
  'DEMOS/T/Testgroup/Test_Tune.sid',
];

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.addInitScript(({tunes}) => {
    localStorage.setItem('c64-command-language', 'de');
    localStorage.setItem('c64u-host', '192.168.1.64');
    localStorage.setItem('c64tool-ultimate-enabled', 'true');
    window.__requests = [];
    window.__saved = null;
    // A PSID header with three subtunes, built the way a real file looks.
    const sid = (() => {
      const bytes = new Uint8Array(0x7c);
      'PSID'.split('').forEach((c, i) => { bytes[i] = c.charCodeAt(0); });
      const setWord = (o, v) => { bytes[o] = v >> 8; bytes[o + 1] = v & 0xff; };
      setWord(4, 2); setWord(6, 0x7c); setWord(14, 3); setWord(16, 1); setWord(0x76, 0x14);
      const setText = (o, text) => text.split('').forEach((c, i) => { bytes[o + i] = c.charCodeAt(0); });
      setText(0x16, 'Commando'); setText(0x36, 'Rob Hubbard'); setText(0x56, '1985 Elite');
      return bytes;
    })();
    // Past the first-run wizard: these tests are about the app itself.
    localStorage.setItem('c64-command-setup-done', '1');
    window.c64Desktop = {
      request: async (_id, request) => {
        window.__requests.push({url: request.url, method: request.method, bytes: request.body ? request.body.length : 0});
        return {ok: true, status: 200, headers: {'content-type': 'application/json'}, body: '{"errors":[]}'};
      },
      uploadFile: async () => ({ok: false}), saveRemoteFile: async () => ({ok: false}),
      cancel: () => {}, setLanguage: () => {},
      designProfile: {version: 1, tokens: {}, layout: {}}, onDesignProfile: () => () => {},
      openDesignEditor: async () => true, previewDesignProfile: () => {},
      saveDesignProfile: async p => p, resetDesignProfile: async () => ({}),
      exportDesignProfile: async () => true, importDesignProfile: async () => null,
      hvsc: {
        choose: async () => ({root: '/Users/test/HVSC'}),
        scan: async root => ({root, files: tunes.map(t => ({path: `${root}/C64Music/${t}`, size: 4926}))}),
        read: async () => sid,
        loadIndex: async () => null,
        saveIndex: async index => { window.__saved = index; return true; },
      },
      version: 'test',
    };
  }, {tunes: TUNES});

  try {
    await page.goto(`file://${dist}/index.html`);
    await page.waitForSelector('.c64-root', {timeout: 15000});
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.keyboard.press('Meta+4');
    await page.waitForTimeout(300);

    check('F7 öffnet das Modul', await page.locator('main[data-workspace=hvsc] .hvsc-layout:visible').count() === 1);
    await page.locator('button', {hasText: /HVSC-ORDNER WÄHLEN|CHOOSE HVSC FOLDER/}).first().click();
    await page.waitForSelector('.hvsc-search', {timeout: 10000});
    const saved = await page.evaluate(() => window.__saved);
    check('Ordner wird eingelesen und der Index gespeichert', saved?.count === 6, JSON.stringify(saved?.count));
    check('Statuszeile nennt Anzahl und Ordner',
      /6 Stücke|6 tunes/.test(await page.evaluate(() => document.body.innerText)));

    await page.locator('.hvsc-tabs button').nth(1).click();
    await page.locator('.hvsc-alphabet button',{hasText:'H'}).click();
    let composerTitles=await page.$$eval('.hvsc-results .c64-file-name',nodes=>nodes.map(n=>n.textContent.trim()));
    check('A–Z zeigt alle Titel des Komponistenbuchstabens',composerTitles.length===3,composerTitles.join(' | '));
    await page.locator('.hvsc-composer-select select').selectOption('Hubbard, Rob');
    check('Komponist lässt sich gezielt wählen',await page.locator('.hvsc-results .c64-file-name').count()===3);
    await page.locator('.hvsc-filters button',{hasText:/SPIELE|GAMES/}).first().click();
    check('Sammlungswechsel löscht den alten Buchstabenfilter',await page.locator('.hvsc-results .c64-file-name').count()===1);
    await page.locator('.hvsc-filters button',{hasText:/ALLE|ALL/}).first().click();

    await page.fill('.hvsc-search', 'hubbard commando');
    await page.waitForTimeout(300);
    let titles = await page.$$eval('.hvsc-results .c64-file-name', nodes => nodes.map(n => n.textContent.trim()));
    check('jedes Wort grenzt ein', titles.length === 2, titles.join(' | '));
    check('der exakte Titel steht oben', titles[0] === 'Commando', titles.join(' | '));

    await page.fill('.hvsc-search', 'hubbard');
    await page.waitForTimeout(300);
    await page.locator('button', {hasText: /^\s*(SPIELE|GAMES)\s*$/}).first().click();
    await page.waitForTimeout(300);
    titles = await page.$$eval('.hvsc-results .c64-file-name', nodes => nodes.map(n => n.textContent.trim()));
    check('Filter grenzt auf die Sammlung ein', titles.length === 0, titles.join(' | '));
    await page.locator('button', {hasText: /^\s*(ALLE|ALL)\s*$/}).first().click();
    await page.waitForTimeout(300);

    await page.locator('.hvsc-results .c64-file-main').first().click();
    await page.waitForTimeout(400);
    const details = await page.evaluate(() => document.body.innerText);
    check('Kopfdaten werden gelesen', /Rob Hubbard/.test(details) && /1985 Elite/.test(details));
    check('Format und Chip stehen da', /PSID v2/.test(details) && /MOS 6581/.test(details), details.slice(0, 0));
    check('Unterlieder werden angeboten', /1 von 3|1 of 3/.test(details));

    await page.locator('.hvsc-subtune button', {hasText: '▶'}).first().click();
    await page.waitForTimeout(200);
    check('Unterlied lässt sich wechseln', /2 von 3|2 of 3/.test(await page.evaluate(() => document.body.innerText)));

    await page.evaluate(() => { window.__requests.length = 0; });
    await page.locator('button', {hasText: /^(?:AUF ULTIMATE ABSPIELEN|PLAY ON ULTIMATE)$/i}).first().click();
    await page.waitForTimeout(600);
    const played = (await page.evaluate(() => window.__requests)).find(r => /runners:sidplay/.test(r.url));
    check('Abspielen schickt das Stück an den Ultimate', Boolean(played), JSON.stringify(await page.evaluate(() => window.__requests)));
    check('mit der gewählten Unterliednummer', /songnr=2/.test(played?.url || ''), played?.url);
    check('die Datei geht im Rumpf mit', played?.bytes === 124, String(played?.bytes));

    await page.locator('button', {hasText: /IN SAMMELKORB|ADD TO BASKET/}).first().click();
    await page.waitForTimeout(400);
    check('Sammelkorb nimmt das Stück auf',
      /sammelkorb|basket/i.test(await page.evaluate(() => document.body.innerText)));

    // Sterne: vergeben, gespeichert, nochmal geklickt wieder entfernt.
    await page.locator('.hvsc-rating .hvsc-star').nth(3).click();
    await page.waitForTimeout(300);
    const stars = await page.evaluate(() => JSON.parse(localStorage.getItem('c64-sid-ratings') || '{}'));
    check('Wertung wird gespeichert', Object.values(stars)[0] === 4, JSON.stringify(stars));
    check('gespeichert wird der Pfad in der Sammlung',
      Object.keys(stars)[0]?.startsWith('MUSICIANS/'), Object.keys(stars).join());
    check('bewertete Zeile zeigt Sterne', await page.locator('.hvsc-results .hvsc-stars').count() > 0);
    await page.locator('.hvsc-rating .hvsc-star').nth(3).click();
    await page.waitForTimeout(300);
    check('derselbe Stern nochmal entfernt die Wertung',
      Object.keys(await page.evaluate(() => JSON.parse(localStorage.getItem('c64-sid-ratings') || '{}'))).length === 0);

    check('keine Laufzeitfehler', errors.length === 0, errors.slice(0, 2).join(' | '));

    /* Neustart: Der Hauptprozess vergisst den gewählten Ordner. Diese Seite
       bildet seine Regel nach - erst das Laden des Index gibt den Ordner
       wieder frei. Vor der Korrektur scheiterte hier jedes Lesen. */
    const {hvscPathAllowed, hvscRootFromIndex} = require('../../src/sid/hvsc.js');
    const stored = await page.evaluate(() => window.__saved);
    const restarted = await browser.newPage({viewport: {width: 1440, height: 1000}});
    const restartErrors = [];
    restarted.on('pageerror', error => restartErrors.push(error.message));
    await restarted.addInitScript(({stored}) => {
      localStorage.setItem('c64-command-language', 'de');
      localStorage.setItem('c64u-host', '192.168.1.64');
      localStorage.setItem('c64tool-ultimate-enabled', 'true');
      localStorage.setItem('c64-command-setup-done', '1');
      window.__root = '';                       // wie nach dem Beenden der App
      window.__refused = 0;
      window.c64Desktop = {
        request: async () => ({ok: true, status: 200, headers: {'content-type': 'application/json'}, body: '{"errors":[]}'}),
        uploadFile: async () => ({ok: false}), saveRemoteFile: async () => ({ok: false}),
        cancel: () => {}, setLanguage: () => {},
        designProfile: {version: 1, tokens: {}, layout: {}}, onDesignProfile: () => () => {},
        version: 'test',
        hvsc: {
          choose: async () => null, scan: async () => ({root: '', files: []}),
          loadIndex: async () => { window.__root = await window.__allow(stored); return stored; },
          saveIndex: async () => true,
          read: async file => {
            if (!(await window.__inside(window.__root, file))) {
              window.__refused++;
              throw new Error("Error invoking remote method 'c64:hvsc': Error: Diese Datei liegt außerhalb des HVSC-Ordners.");
            }
            return new Uint8Array(await window.__sid());
          },
        },
      };
    }, {stored});
    await restarted.exposeFunction('__allow', index => hvscRootFromIndex(index));
    await restarted.exposeFunction('__inside', (root, file) => hvscPathAllowed(root, file));
    await restarted.exposeFunction('__sid', () => {
      const bytes = new Uint8Array(0x7c);
      'PSID'.split('').forEach((c, i) => { bytes[i] = c.charCodeAt(0); });
      const setWord = (o, v) => { bytes[o] = v >> 8; bytes[o + 1] = v & 0xff; };
      setWord(4, 2); setWord(6, 0x7c); setWord(14, 1); setWord(16, 1); setWord(0x76, 0x24);
      return [...bytes];
    });
    await restarted.goto(`file://${dist}/index.html`);
    await restarted.waitForSelector('.c64-root', {timeout: 15000});
    await restarted.keyboard.press('Escape');
    await restarted.waitForTimeout(500);
    await restarted.keyboard.press('Meta+4');
    await restarted.waitForSelector('.hvsc-search', {timeout: 10000});
    check('nach dem Neustart steht die Liste ohne neues Einlesen',
      /6 Stücke|6 tunes/.test(await restarted.evaluate(() => document.body.innerText)));
    await restarted.fill('.hvsc-search', 'commando');
    await restarted.waitForTimeout(300);
    await restarted.locator('.hvsc-results .c64-file-main').first().click();
    await restarted.waitForTimeout(600);
    const afterRestart = await restarted.evaluate(() => document.body.innerText);
    check('und die Stücke lassen sich weiterhin lesen',
      !/außerhalb des HVSC|outside the HVSC/.test(afterRestart), afterRestart.slice(0, 0));
    check('keine Ablehnung durch die Zugriffsprüfung',
      (await restarted.evaluate(() => window.__refused)) === 0);
    check('die Kopfdaten sind wieder da', /MOS 8580/.test(afterRestart));
    check('keine Laufzeitfehler nach dem Neustart', restartErrors.length === 0, restartErrors.slice(0, 2).join(' | '));
    await restarted.close();
  } catch (error) { check('Ablauf', false, error.message.split('\n')[0]); }

  await browser.close();
  for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'}  ${result.name}${result.ok || !result.detail ? '' : '  — ' + result.detail}`);
  const failed = results.filter(result => !result.ok).length;
  console.log(`\n${results.length - failed} von ${results.length} bestanden`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
