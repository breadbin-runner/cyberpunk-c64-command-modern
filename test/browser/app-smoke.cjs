// Boots the real main window from dist/ with a stubbed preload bridge.
// Written because both black-screen failures in this project were render-time
// errors in the main window that syntax checks and unit tests could not see.
const {chromium} = require('playwright');
const dist = require('path').resolve(process.argv[2] || 'dist');
const results = [];
const check = (name, ok, detail = '') => results.push({name, ok: Boolean(ok), detail});

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.addInitScript(() => {
    localStorage.setItem('c64-command-language', 'de');
    const listeners = [];
    window.__designListeners = listeners;
    // Past the first-run wizard: these tests are about the app itself.
    localStorage.setItem('c64-command-setup-done', '1');
    localStorage.setItem('c64-command-preferences', JSON.stringify({autoConnect:false,reducedMotion:true}));
    window.c64Desktop = {
      // Device calls fail the way an unreachable Ultimate would.
      request: async () => ({ok: false, status: 0, headers: {}, body: '', error: 'offline in test'}),
      uploadFile: async () => ({ok: false}), saveRemoteFile: async () => ({ok: false}),
      cancel: () => {}, setLanguage: () => {},
      designProfile: {version: 1, tokens: {'--font-main': 'ui-monospace, SFMono-Regular, Menlo, monospace', '--bg': '#352879'},
        layout: {order: ['light', 'media', 'disk', 'files', 'remote'], density: 'compact'}},
      openDesignEditor: async () => { window.__editorOpened = true; return true; },
      previewDesignProfile: () => {}, saveDesignProfile: async p => p, resetDesignProfile: async () => ({version: 1, tokens: {}}),
      exportDesignProfile: async () => true, importDesignProfile: async () => null,
      onDesignProfile: callback => { listeners.push(callback); return () => {}; },
      version: '3.3.1',
    };
  });

  await page.goto(`file://${dist}/index.html`);
  // Wait for the app itself rather than a fixed pause: on a first run the
  // startup screen now holds for three seconds before React renders.
  await page.waitForSelector('.cc-module-nav .cc-key', {timeout: 20000,state:'attached'}).catch(() => {});

  const root = await page.$('.c64-root');
  check('Hauptfenster rendert (kein schwarzer Bildschirm)', root !== null);
  const navKeys = await page.$$eval('.cc-module-nav .cc-key', nodes => nodes.map(node => node.textContent.trim()));
  check('Info-Taste sitzt hinter den Modulen und die Navigation verwendet Zahlentasten',
    await page.getByRole('button',{name:'Über die App',exact:true}).count() === 1 && navKeys.every(key => /^⌘[1-9]$/.test(key)), navKeys.join(' '));

  // Info: die Listen sind raus, die Anleitung kommt als PDF.
  await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
  await page.getByRole('navigation',{name:'Einstellungsbereiche'}).getByRole('button',{name:'Hilfe',exact:true}).click();
  await page.waitForTimeout(400);
  // count() nimmt nur eine Momentaufnahme - der Dialog braucht einen Moment.
  await page.waitForSelector('.cx-manual-row button', {timeout: 8000}).catch(() => {});
  const infoText = await page.evaluate(() => document.body.innerText);
  check('Info zeigt die Anleitung als PDF',
    await page.locator('.cx-manual-row button').count() === 2,
    String(await page.locator('.cx-manual-row button').count()));
  check('Info enthält keine Funktionsliste mehr',
    !/Funktionsliste|Feature list|Quick guide|Kurzanleitung/i.test(infoText));
  const asked = [];
  await page.exposeFunction('__manual', language => { asked.push(language); return true; });
  await page.evaluate(() => { window.c64Desktop.openManual = window.__manual; });
  await page.getByRole('button',{name:'Handbuch öffnen (Deutsch)',exact:true}).click();
  await page.getByRole('button',{name:'Handbuch öffnen (Englisch)',exact:true}).click();
  await page.waitForTimeout(300);
  check('beide Sprachen werden angefordert', asked.join() === 'de,en', asked.join());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);

  check('keine Laufzeitfehler beim Start', errors.length === 0, errors.slice(0, 3).join(' | '));
  const visibleText = (await page.evaluate(() => document.body.innerText)).length;
  check('sichtbarer Inhalt vorhanden', visibleText > 200, `${visibleText} Zeichen`);

  if (root) {
    const font = await page.$eval('.c64-root', element => getComputedStyle(element).getPropertyValue('--font-main').trim());
    check('gespeicherte Schrift greift auf .c64-root', font.includes('SFMono-Regular'), font);
    const bg = await page.$eval('.c64-root', element => getComputedStyle(element).getPropertyValue('--bg').trim());
    check('gespeicherte Farbe greift', bg === '#352879', bg);

    // Arrangement: the stored order must reach the DOM, not just the paint -
    // keyboard focus follows DOM order, which CSS `order` would not change.
    const order = await page.locator('.modern-nav-item[data-page]').evaluateAll(nodes => nodes.map(node=>node.dataset.page));
    check('Startdeck folgt der gespeicherten Modulreihenfolge', order.indexOf('home')===1 && order[0]==='light' && order[2]==='disk',order.join(' | '));
    check('Medienstart ist im Startdeck bedienbar', await page.locator('.modern-deck-top').isVisible() && await page.locator('.modern-media-hero').isVisible());
    const spacing = await page.$eval('.c64-root', element => getComputedStyle(element).getPropertyValue('--sp-16').trim());
    check('Dichte „kompakt“ verkleinert die Abstände', spacing === '12px', spacing);

    await page.evaluate(() => window.__designListeners.forEach(listener => listener({version: 1, tokens: {'--bg': '#021006'}, layout: {}})));
    const live = await page.$eval('.c64-root', element => getComputedStyle(element).getPropertyValue('--bg').trim());
    check('Live-Vorschau aus dem Editor kommt an', live === '#021006', live);
    const fontAfter = await page.$eval('.c64-root', element => getComputedStyle(element).getPropertyValue('--font-main').trim());
    check('Vorschau ersetzt vollständig (Schrift zurück auf Standard)', !fontAfter.includes('SFMono-Regular'), fontAfter);
    const after = await page.locator('.modern-nav-item[data-page]').evaluateAll(nodes=>nodes.map(node=>node.dataset.page));
    check('Vorschau ohne Anordnung stellt die Standardreihenfolge her',after[0]==='home'&&after[1]==='files'&&after[2]==='flip',after.join(' | '));

  }

  check('auch nach der Vorschau keine Fehler', errors.length === 0, errors.slice(0, 3).join(' | '));
  await page.screenshot({path: require('path').join(require('os').tmpdir(),'app-smoke.png')});
  await browser.close();
  for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'}  ${result.name}${result.ok || !result.detail ? '' : '  — ' + result.detail}`);
  const failed = results.filter(result => !result.ok).length;
  console.log(`\n${results.length - failed} von ${results.length} bestanden`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
