// End-to-end: the the 40-track fixture case in the real main window.
//
// Opens the actual test-disk-40t.d64 from a simulated Ultimate file listing,
// moves it into the workbench, presses "Mount and start" and records what the
// app sends to the device. Before this change the app uploaded the image as a
// temporary copy; the drive then treated it as a 35-track disk and the demo
// hung. It must now mount the original file on the Ultimate by path.
//
// A second run opens the same image from the Mac, where uploading is correct.
const {chromium} = require('playwright');
const fs = require('fs');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const image = fs.readFileSync(path.resolve(process.argv[3] || 'test-disk-40t.d64'));
const HOST = '192.168.1.64';
const results = [];
const check = (name, ok, detail = '') => results.push({name, ok: Boolean(ok), detail});

async function openApp(browser) {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.exposeFunction('__respond', ({url, method}) => {
    const target = new URL(url);
    const json = value => ({ok: true, status: 200, headers: {'content-type': 'application/json'}, body: JSON.stringify(value)});
    if (target.pathname === '/list') {
      return json({path: '/', entries: [{name: 'test-disk-40t.d64', directory: false, size: image.length}]});
    }
    if (target.pathname === '/download') {
      return {ok: true, status: 200, headers: {'content-type': 'application/octet-stream'}, body: [...image]};
    }
    if (target.pathname === '/v1/info') return json({product: 'C64 Ultimate', firmware_version: '1.1.0s2', errors: []});
    if (target.pathname === '/v1/drives') {
      return json({drives: [{a: {enabled: true, bus_id: 8, type: '1541', image_file: '', image_path: ''}},
        {b: {enabled: false, bus_id: 9, type: '1541'}}], errors: []});
    }
    return json({errors: []});
  });
  await page.addInitScript(({host}) => {
    localStorage.setItem('c64-command-language', 'de');
    localStorage.setItem('c64u-host', host);
    localStorage.setItem('c64u-ftp-user', 'anonymous');
    localStorage.setItem('c64tool-ultimate-enabled', 'true');
    window.__requests = [];
    // Past the first-run wizard: these tests are about the app itself.
    localStorage.setItem('c64-command-setup-done', '1');
    window.c64Desktop = {
      request: async (_id, request) => {
        window.__requests.push({url: request.url, method: request.method, bytes: request.body ? request.body.length : 0});
        const response = await window.__respond(request);
        return response.body && Array.isArray(response.body) ? {...response, body: new Uint8Array(response.body)} : response;
      },
      uploadFile: async () => ({ok: false}), saveRemoteFile: async () => ({ok: false}),
      cancel: () => {}, setLanguage: () => {},
      designProfile: {version: 1, tokens: {}, layout: {}}, onDesignProfile: () => () => {},
      openDesignEditor: async () => true, previewDesignProfile: () => {},
      saveDesignProfile: async p => p, resetDesignProfile: async () => ({version: 1, tokens: {}}),
      exportDesignProfile: async () => true, importDesignProfile: async () => null,
      version: 'test',
    };
  }, {host: HOST});
  await page.goto(`file://${dist}/index.html`);
  await page.waitForSelector('.c64-root', {timeout: 15000});
  // The boot sequence ignores function keys until it is skipped, exactly as
  // for a person at the keyboard.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  return {page, errors};
}

const mountRequests = requests => requests.filter(r => /\/v1\/drives\/a:mount/.test(r.url));
const clickText = async (page, pattern) => {
  const matches = page.locator('button', {hasText: pattern});
  if (!(await matches.count())) throw Error(`No button for ${pattern}: ` + (await page.locator('button').allTextContents()).join(' | ').slice(0,1200));
  await matches.first().click({timeout: 5000});
};

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});

  /* ---------------------------------------- 1. opened from the Ultimate -- */
  try {
    const {page, errors} = await openApp(browser);
    await page.keyboard.press('Meta+2');
    await page.locator('text=test-disk-40t.d64').first().waitFor({timeout: 10000});
    await page.locator('text=test-disk-40t.d64').first().click();
    await clickText(page, /Disk-Verzeichnis ansehen|View disk directory/);
    await page.locator('.c64-file-card').first().waitFor({timeout: 10000});
    check('Image aus der Ultimate-Liste in der Werkbank geöffnet', true);
    await page.locator('.c64-file-card .c64-file-main').first().click();

    await page.evaluate(() => { window.__requests.length = 0; });
    await page.locator('.dw-workbench-more > summary').click();
    await clickText(page, /Einlegen & starten|Mount and start/i);
    await page.waitForTimeout(1500);
    const requests = await page.evaluate(() => window.__requests);
    const mounts = mountRequests(requests);

    check('genau ein Mount-Befehl', mounts.length === 1, JSON.stringify(mounts));
    const mount = mounts[0] || {url: '', method: ''};
    check('gemountet per Pfad (PUT), nicht hochgeladen (POST)', mount.method === 'PUT', `${mount.method} ${mount.url}`);
    check('der Pfad zeigt auf die Originaldatei', mount.url.includes('image=%2Ftest-disk-40t.d64'), mount.url);
    check('keine Bytes übertragen', mount.bytes === 0, `${mount.bytes} Bytes`);
    const started = requests.findIndex(r => /runners:run_prg/.test(r.url));
    const mounted = requests.findIndex(r => /drives\/a:mount/.test(r.url));
    check('erst gemountet, dann gestartet', mounted >= 0 && started > mounted);
    const notice = await page.locator('.dw-notice').first().textContent().catch(() => '');
    check('Meldung nennt die Originaldatei', /Originaldatei|original file/.test(notice), notice);
    check('keine Laufzeitfehler', errors.length === 0, errors.join(' | '));
    await page.close();
  } catch (error) { check('Fall 1 läuft durch', false, error.message.slice(0,1200)); }

  /* --------------------------------------------- 2. opened from the Mac -- */
  try {
    const {page, errors} = await openApp(browser);
    await page.keyboard.press('Meta+6');
    const tempFile = path.join(require('os').tmpdir(), 'test-disk-40t.d64');
    fs.writeFileSync(tempFile, image);
    // Both pages stay in the DOM; the file manager has an upload input too.
    await page.locator('.dw-workspace input[type=file]').first().setInputFiles(tempFile);
    await page.locator('.c64-file-card').first().waitFor({timeout: 10000});
    await page.locator('.c64-file-card .c64-file-main').first().click();
    await page.evaluate(() => { window.__requests.length = 0; });
    await page.locator('.dw-workbench-more > summary').click();
    await clickText(page, /Einlegen & starten|Mount and start/i);
    await page.waitForTimeout(1500);
    const mounts = mountRequests(await page.evaluate(() => window.__requests));
    const mount = mounts[0] || {url: '', method: '', bytes: 0};
    check('Mac-Datei wird hochgeladen (POST)', mount.method === 'POST', `${mount.method} ${mount.url}`);
    check('dabei werden die Image-Bytes übertragen', mount.bytes === image.length, `${mount.bytes} Bytes`);
    check('keine Laufzeitfehler (Mac-Weg)', errors.length === 0, errors.join(' | '));
    await page.close();
  } catch (error) { check('Fall 2 läuft durch', false, error.message.slice(0,1200)); }

  await browser.close();
  for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'}  ${result.name}${result.ok || !result.detail ? '' : '  — ' + result.detail}`);
  const failed = results.filter(result => !result.ok).length;
  console.log(`\n${results.length - failed} von ${results.length} bestanden`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
