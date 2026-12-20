// End-to-end: 40-track images in the real workbench.
//
// Before 3.4.0 deleting file "15" from the 40-track fixture 64 in the workbench wrote the
// BAM entries for tracks 36-38 into the disk name, turning "TESTDISK 40T" into
// garbage. This drives the real UI: load the image, read the header and the
// BAM grid, delete the file, and check the name survives. A second run wipes
// the extended BAM so the format cannot be identified: the delete must then be
// refused with a message, and nothing may change.
const {chromium} = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const original = fs.readFileSync(path.resolve(process.argv[3] || 'test/fixtures/test-disk-40t.d64'));
const results = [];
const check = (name, ok, detail = '') => results.push({name, ok: Boolean(ok), detail});

const spt = track => (track <= 17 ? 21 : track <= 24 ? 19 : track <= 30 ? 18 : 17);
const bamOffset = (() => { let offset = 0; for (let t = 1; t < 18; t++) offset += spt(t) * 256; return offset; })();

async function openImage(browser, bytes, name) {
  const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('c64-command-language', 'de');
    localStorage.setItem('c64tool-ultimate-enabled', 'false');
    // Past the first-run wizard: these tests are about the app itself.
    localStorage.setItem('c64-command-setup-done', '1');
    window.c64Desktop = {
      request: async () => ({ok: false, status: 0, headers: {}, body: '', error: 'offline'}),
      uploadFile: async () => ({ok: false}), saveRemoteFile: async () => ({ok: false}),
      cancel: () => {}, setLanguage: () => {},
      designProfile: {version: 1, tokens: {}, layout: {}}, onDesignProfile: () => () => {},
      openDesignEditor: async () => true, previewDesignProfile: () => {},
      saveDesignProfile: async p => p, resetDesignProfile: async () => ({}),
      exportDesignProfile: async () => true, importDesignProfile: async () => null, version: 'test',
    };
  });
  await page.goto(`file://${dist}/index.html`);
  await page.waitForSelector('.c64-root', {timeout: 15000});
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await page.keyboard.press('Meta+6');
  const file = path.join(os.tmpdir(), name);
  fs.writeFileSync(file, bytes);
  await page.locator('.dw-workspace input[type=file]').first().setInputFiles(file);
  await page.locator('.c64-file-card').first().waitFor({timeout: 10000});
  await page.locator('#wb-tab-analysis').click();
  return {page, errors};
}

const pageText = page => page.evaluate(() => document.body.innerText);
const entryCard = (page, name) => page.locator('.c64-file-card').filter({has: page.locator('.c64-file-name', {hasText: new RegExp(`^\\s*${name}\\s*$`)})});
// Since 3.5.0 a row only selects; delete lives in the inspector beside it.
async function deleteEntry(page, name) {
  await page.locator('#wb-tab-content').click();
  await entryCard(page, name).locator('.c64-file-main').click();
  await page.locator('.dw-inspector-manage button', {hasText: /LÖSCHEN|DELETE/}).first().click();
  await page.getByRole('dialog').getByRole('button',{name:/^(Datei löschen|Delete file)$/i}).click();
  await page.waitForTimeout(400);
}
async function extendedCells(page) {
  return page.$$eval('[title]', nodes => nodes
    .map(node => node.getAttribute('title'))
    .filter(title => /(Track|Spur) (3[6-9]|40),/.test(title)));
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});

  /* ------------------------------------------ 1. SPEED DOS, recognised -- */
  try {
    const {page, errors} = await openImage(browser, original, 'test-disk-40t.d64');
    let text = await pageText(page);
    check('Kopfzeile nennt 40 Spuren', /40 SPUREN|40 TRACKS/.test(text));
    // 650 frei auf den Standardspuren + 35 auf den Zusatzspuren. Ohne die
    // Erweiterung käme die App auf 650 und ließe die Extraspuren unter den
    // Tisch fallen - genau das ist hier der Unterschied.
    const freeShown = Number((text.match(/\b(\d+) (FREI|FREE)/) || [0, 0])[1]);
    check("Freiblöcke enthalten die Extraspuren (686 statt 651)", freeShown === 686, `${freeShown} FREI`);

    await page.locator('button', {hasText: /^\s*BAM\s*$/}).first().click();
    await page.waitForTimeout(300);
    const cells = await extendedCells(page);
    check('BAM-Karte zeigt Spur 36 bis 40', cells.length === 5 * 17, `${cells.length} Zellen`);
    check('keine unbekannten Zellen bei erkanntem Format', !cells.some(title => /unknown/.test(title)));
    text = await pageText(page);
    check('Hinweis nennt SPEED DOS', /SPEED DOS/.test(text));
    await page.locator('button', {hasText: /^\s*(VERZEICHNIS|DIRECTORY)\s*$/}).first().click();

    check('Datei EXT B vor dem Löschen vorhanden', (await entryCard(page, 'EXT B').count()) === 1);
    await deleteEntry(page, 'EXT B');
    await page.locator('#wb-tab-analysis').click();
    text = await pageText(page);
    check('Datei EXT B gelöscht', (await entryCard(page, 'EXT B').count()) === 0);
    check('Diskettenname bleibt „TESTDISK 40T\u201c', /TESTDISK 40T/.test(text), (text.match(/[A-Z]{4,}[^\n]{0,12}/) || [''])[0]);
    check('Freiblöcke steigen um die Länge der Datei', /\b(\d+) (FREI|FREE)/.test(text) && Number(text.match(/\b(\d+) (FREI|FREE)/)[1]) > 686,
      (text.match(/\d+ (FREI|FREE)/) || [''])[0]);
    check('keine Laufzeitfehler (erkannt)', errors.length === 0, errors.join(' | '));
    await page.close();
  } catch (error) { check('Fall 1 läuft durch', false, error.message.split('\n')[0]); }

  /* --------------------------------------------- 2. format unknown -- */
  try {
    const wiped = Buffer.from(original);
    wiped.fill(0, bamOffset + 0xac, bamOffset + 0xd4);
    const {page, errors} = await openImage(browser, wiped, 'unknown-format.d64');
    let text = await pageText(page);
    check('Kopfzeile meldet unbekannte Extraspuren', /SPUR 36–40 UNBEKANNT|TRACKS 36–40 UNKNOWN/.test(text));
    await page.locator('button', {hasText: /^\s*BAM\s*$/}).first().click();
    await page.waitForTimeout(300);
    const cells = await extendedCells(page);
    check('Extraspuren als unbekannt gezeichnet', cells.length === 85 && cells.every(title => /unknown|unbekannt/i.test(title)),
      `${cells.length} Zellen, erste: ${cells[0]}`);
    await page.locator('button', {hasText: /^\s*(VERZEICHNIS|DIRECTORY)\s*$/}).first().click();

    await deleteEntry(page, 'EXT B');
    text = await pageText(page);
    check('Löschen wird verweigert', (await entryCard(page, 'EXT B').count()) === 1);
    check('mit verständlicher Meldung', /Zum Schutz des Images|to protect the image/.test(text));
    check('Diskettenname unverändert', /TESTDISK 40T/.test(text));
    check('keine Laufzeitfehler (unbekannt)', errors.length === 0, errors.join(' | '));
    await page.close();
  } catch (error) { check('Fall 2 läuft durch', false, error.message.split('\n')[0]); }

  await browser.close();
  for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'}  ${result.name}${result.ok || !result.detail ? '' : '  — ' + result.detail}`);
  const failed = results.filter(result => !result.ok).length;
  console.log(`\n${results.length - failed} von ${results.length} bestanden`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
