// Drives the real editor page in headless Chromium with a stubbed bridge.
const {chromium} = require('playwright');

// The expected order comes from the schema, so adding a module does not break
// this test.
const {DESIGN_NAV_ORDER, weakestContrast} = require('../../src/design/design-tokens.cjs');
const defaultOrder = DESIGN_NAV_ORDER.join();
const swappedOrder = [DESIGN_NAV_ORDER[1], DESIGN_NAV_ORDER[0], ...DESIGN_NAV_ORDER.slice(2)].join();
const results = [];
const check = (name, ok, detail = '') => results.push({name, ok: Boolean(ok), detail});

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
  const page = await browser.newPage({viewport: {width: 460, height: 860}});
  const openExtra = async () => {
    const extra = page.locator('.de-extra').first();
    if ((await extra.getAttribute('open')) === null) await extra.locator('summary').click();
  };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  await page.addInitScript(() => {
    localStorage.setItem('c64-command-language', 'de');
    window.__calls = {preview: [], save: [], export: 0, import: 0};
    // Past the first-run wizard: these tests are about the app itself.
    localStorage.setItem('c64-command-setup-done', '1');
    window.c64Desktop = {
      designProfile: {version: 1, tokens: {}, layout: {}},
      previewDesignProfile: profile => window.__calls.preview.push(JSON.parse(JSON.stringify(profile))),
      saveDesignProfile: async profile => { window.__calls.save.push(profile); return profile; },
      resetDesignProfile: async () => ({version: 1, tokens: {}}),
      exportDesignProfile: async () => { window.__calls.export += 1; return true; },
      importDesignProfile: async () => { window.__calls.import += 1; return {version: 1, tokens: {'--bg': '#112233','--transition-fast':'275ms'}, layout: {}}; },
    };
  });
  await page.goto(`file://${require('path').resolve(process.argv[2] || 'dist')}/editor.html`);
  await page.waitForSelector('.de-row');

  check('keine Laufzeitfehler beim Laden', errors.length === 0, errors.join(' | '));
  check('Titel ist deutsch', (await page.textContent('.de-head h1')) === 'Themeeditor');
  check('sieben Vorlagen', (await page.locator('.de-preset').count()) === 7);
  const tokenNames = new Set();
  for (const tab of ['colors', 'type']) {
    await page.click('#de-tab-' + tab);
    for (const name of await page.locator('.de-row[data-token]').evaluateAll(rows => rows.map(row => row.dataset.token)))
      tokenNames.add(name);
  }
  check('Farben und Schrift erreichbar, Feinregler ausgeblendet', tokenNames.size === 20 && await page.locator('#de-tab-details').count() === 0, String(tokenNames.size));
  await page.click('#de-tab-colors');
  await openExtra();
  check('Beschriftung deutsch', (await page.textContent('[data-token="--text-secondary"] .de-name')) === 'Gedämpfter Text');
  check('Hinweis deutsch', (await page.textContent('[data-token="--text-secondary"] .de-hint')).startsWith('Nebeninfos'));
  check('Speichern anfangs gesperrt', await page.isDisabled('[data-action=save]'));

  // The layout bug: on slider rows the reset button wrapped onto its own line.
  await page.click('#de-tab-type');
  const sliderRow = page.locator('[data-token="--fs-md"]');
  const label = await sliderRow.locator('.de-name').boundingBox();
  const reset = await sliderRow.locator('.de-reset').boundingBox();
  const range = await sliderRow.locator('.de-range').boundingBox();
  check('Zurücksetzen steht in derselben Zeile wie der Regler',
    Math.abs((reset.y + reset.height / 2) - (range.y + range.height / 2)) < 12,
    `reset y=${Math.round(reset.y)}, range y=${Math.round(range.y)}, label y=${Math.round(label.y)}`);

  // Presets preview live and arm the save button.
  await page.click('.de-preset[data-preset="c64"]');
  await page.waitForTimeout(80);
  const previews = await page.evaluate(() => window.__calls.preview);
  check('Vorlage schickt eine Vorschau', previews.length > 0 && previews.at(-1).tokens['--bg'] === '#352879');
  check('Vorlage ist als aktiv markiert', await page.getAttribute('.de-preset[data-preset="c64"]', 'aria-pressed') === 'true');
  check('Speichern nach Änderung frei', !(await page.isDisabled('[data-action=save]')));

  // Contrast warning: the purple from the screenshot.
  await page.click('.de-preset[data-preset="original"]');
  await page.click('#de-tab-colors');
  await openExtra();
  await page.$eval('[data-token="--text-secondary"] .de-color', input => {
    input.value = '#2d1f5c';
    input.dispatchEvent(new Event('input', {bubbles: true}));
  });
  const warning = await page.textContent('[data-token="--text-secondary"] .de-contrast');
  const expectedRatio=weakestContrast({'--text-secondary':'#2d1f5c'},'--text-secondary').ratio.toFixed(1).replace('.',',');
  check('Kontrastwarnung erscheint', warning.includes('Kontrast '+expectedRatio+' : 1'), warning);
  check('Zeile rot markiert', await page.$eval('[data-token="--text-secondary"]', row => row.classList.contains('is-low-contrast')));
  await page.click('[data-token="--text-secondary"] .de-reset');
  check('Warnung nach Zurücksetzen weg',
    (await page.textContent('[data-token="--text-secondary"] .de-contrast')) === '');

  // Typeface: the preview line renders in the chosen face.
  await page.click('#de-tab-type');
  await page.selectOption('[data-token="--font-main"] .de-select', {value: 'ui-monospace, SFMono-Regular, Menlo, monospace'});
  const previewFont = await page.$eval('.de-font-preview', element => element.style.fontFamily);
  check('Schriftvorschau folgt der Auswahl', previewFont.includes('Menlo'), previewFont);

  for (const id of ['night','paper']) {
    await page.locator('.de-preset[data-preset="'+id+'"]').click();
    await page.waitForFunction(theme=>window.__calls.preview.at(-1)?.layout.theme===theme,id);
    check(id+' übernimmt die gewählte Schrift', (await page.evaluate(()=>window.__calls.preview.at(-1))).tokens['--font-main'].includes('Menlo'));
  }

  // Save, then the button goes quiet again.
  await page.click('[data-action=save]');
  await page.waitForTimeout(50);
  const saves = await page.evaluate(() => window.__calls.save);
  check('Speichern ruft die Brücke', saves.length === 1 && saves[0].tokens['--font-main']);
  check('gespeichert wird ein ganzes Profil', saves[0] && saves[0].version === 1 && typeof saves[0].layout === 'object');
  check('Speichern danach wieder gesperrt', await page.isDisabled('[data-action=save]'));

  // Overflow menu.
  check('Menü anfangs zu', await page.$eval('.de-menu', menu => menu.hidden));
  const actions=page.getByRole('button',{name:'Weitere Designaktionen',exact:true});
  await actions.focus();await page.keyboard.press('Enter');
  const menuItems=page.getByRole('menuitem');
  const isFocus=el=>el===document.activeElement;
  check('Erste Designaktion erhält Startfokus',await menuItems.first().evaluate(isFocus));
  await page.keyboard.press('ArrowDown');check('Pfeil erreicht die zweite Aktion',await menuItems.nth(1).evaluate(isFocus));
  await page.keyboard.press('Escape');
  check('Escape schließt das Menü und fokussiert den Auslöser',await actions.evaluate(isFocus)&&await page.$eval('.de-menu',menu=>menu.hidden));
  await page.keyboard.press('ArrowUp');check('Pfeil hoch öffnet am Menüende',await menuItems.last().evaluate(isFocus));
  await page.keyboard.press('Shift+Tab');
  check('Tab verlässt das Designmenü',await page.$eval('.de-menu',menu=>menu.hidden)&&!await actions.evaluate(isFocus));
  await actions.click();
  await page.click('.de-menu button:nth-child(3)');
  await page.waitForTimeout(80);
  check('Import übernimmt Werte', (await page.textContent('.de-note')).includes('Werte importiert: 2'),
    await page.textContent('.de-note'));

  // Arrangement.
  await page.click('#de-tab-layout');
  check('Abschnitt Anordnung vorhanden', (await page.locator('.de-group', {hasText: 'Anordnung'}).count()) === 1);
  check('Hinweis nennt stabile Zahlentastenkürzel statt Funktionstasten', (await page.locator('[data-layout="order"] .de-hint').textContent()).includes('Zahlentastenkürzel'));
  const orderBefore = await page.$$eval('.de-order-item', items => items.map(item => item.dataset.order));
  check('Standardreihenfolge zu Beginn', orderBefore.join() === defaultOrder, orderBefore.join());
  check('erster Eintrag kann nicht nach oben', await page.isDisabled('[data-order="media"] [data-step="-1"]'));
  await page.click('[data-order="media"] [data-step="1"]');
  await page.waitForTimeout(80);
  const orderAfter = await page.$$eval('.de-order-item', items => items.map(item => item.dataset.order));
  check('Nach unten verschiebt das Modul', orderAfter.join() === swappedOrder, orderAfter.join());
  const focused = await page.evaluate(() => document.activeElement?.closest('[data-order]')?.dataset.order);
  check('Fokus bleibt beim verschobenen Modul', focused === 'media', String(focused));
  let last = (await page.evaluate(() => window.__calls.preview)).at(-1);
  check('Vorschau enthält die neue Reihenfolge', last.layout.order && last.layout.order[0] === 'files', JSON.stringify(last.layout));
  await page.click('.de-segment:has-text("Kompakt")');
  await page.waitForTimeout(80);
  last = (await page.evaluate(() => window.__calls.preview)).at(-1);
  check('Dichte landet im Profil', last.layout.density === 'compact', JSON.stringify(last.layout));
  check('Dichte ist als gewählt markiert', await page.getAttribute('.de-segment:has-text("Kompakt")', 'aria-pressed') === 'true');
  const aria = await page.getAttribute('[data-order="light"] [data-step="-1"]', 'aria-label');
  check('Vorlesetext vollständig deutsch', aria === 'Lichtstudio: Nach oben', aria);
  await page.click('.de-preset[data-preset="green"]');
  await page.waitForTimeout(80);
  last = (await page.evaluate(() => window.__calls.preview)).at(-1);
  check('Der frühere Animationswert bleibt nach Import und Themewechsel erhalten',last.tokens['--transition-fast']==='275ms');
  check('Vorlage lässt die Anordnung stehen', last.layout.density === 'compact' && last.layout.order?.[0] === 'files', JSON.stringify(last.layout));
  await page.click('[data-layout="order"] .de-reset');
  await page.waitForTimeout(80);
  const orderReset = await page.$$eval('.de-order-item', items => items.map(item => item.dataset.order));
  check('Zurücksetzen stellt die Reihenfolge wieder her', orderReset.join() === defaultOrder, orderReset.join());

  const historyAction = name => page.locator('[data-action="'+name+'"]');
  const checkedPreset = () => page.locator('.de-preset[aria-pressed=true]').getAttribute('data-preset');
  await historyAction('discard').click();
  check('Verwerfen schließt den bisherigen Verlauf ab', await historyAction('undo').isDisabled() && await historyAction('redo').isDisabled());
  await page.click('.de-preset[data-preset="c64"]');
  await page.click('.de-preset[data-preset="green"]');
  await page.keyboard.press('Meta+z');
  check('⌘Z nimmt genau die letzte Vorlage zurück', await checkedPreset() === 'c64' && await historyAction('undo').isEnabled());
  await page.keyboard.press('Meta+Shift+z');
  check('⇧⌘Z wiederholt die Vorlage', await checkedPreset() === 'green');
  await historyAction('undo').click();
  await page.click('#de-tab-layout');
  await page.click('.de-segment:has-text("Kompakt")');
  check('Neue Änderung entfernt den Wiederholungszweig', await historyAction('redo').isDisabled());
  await page.click('[data-order="media"] [data-step="1"]');
  await historyAction('undo').click();
  const orderNow = () => page.locator('.de-order-item').evaluateAll(items=>items.map(item=>item.dataset.order).join());
  check('Rückgängig stellt die vorherige Modulanordnung wieder her', await orderNow() === defaultOrder);
  await historyAction('redo').click();
  check('Wiederholen stellt die verschobene Anordnung wieder her', await orderNow() === swappedOrder);

  async function moveControl(selector, values) {
    await page.locator(selector).evaluate((control, values)=>{
      control.focus();
      for(const value of values){control.value=value;control.dispatchEvent(new Event('input',{bubbles:true}));}
      control.dispatchEvent(new Event('change',{bubbles:true}));
    }, values);
  }
  await page.click('#de-tab-colors');
  const bg = '[data-token="--bg"] input[type=color]';
  const originalBg = await page.locator(bg).inputValue();
  await moveControl(bg, ['#303133','#505153','#707173']);
  await historyAction('undo').click();
  check('Ein Farbwählervorgang ist ein Rückgängig-Schritt', await page.locator(bg).inputValue() === originalBg);
  await historyAction('redo').click();
  check('Farbwiederholung setzt den Endwert', await page.locator(bg).inputValue() === '#707173');

  await page.click('#de-tab-type');
  const slider='[data-token="--fs-md"] input[type=range]';
  const startSize = await page.locator(slider).inputValue();
  const sizes = await page.locator(slider).evaluate(control=>[control.min,control.max].map(Number));
  await moveControl(slider, [sizes[0],sizes[0]+1,sizes[1]]);
  await historyAction('undo').click();
  check('Ein Reglerzug ist ein Rückgängig-Schritt', await page.locator(slider).inputValue() === startSize);
  await historyAction('redo').click();
  check('Reglerwiederholung setzt den Endwert', Number(await page.locator(slider).inputValue()) === sizes[1]);

  const nativeTextUndo = await page.evaluate(()=>{
    const input=document.createElement('input');input.type='text';document.body.append(input);input.focus();
    const event=new KeyboardEvent('keydown',{key:'z',metaKey:true,bubbles:true,cancelable:true});
    input.dispatchEvent(event);input.remove();return !event.defaultPrevented;
  });
  check('⌘Z in einem Textfeld bleibt der Texteingabe überlassen', nativeTextUndo);
  check('Der Entwurfsverlauf speichert nichts selbst', (await page.evaluate(()=>window.__calls.save.length)) === 1);
  await historyAction('save').click();
  await page.waitForFunction(()=>document.querySelector('[data-action=save]').disabled);
  await historyAction('undo').click();
  check('Rückgängig nach dem Speichern erzeugt einen neuen Entwurf', await historyAction('save').isEnabled());
  await historyAction('discard').click();
  check('Verwerfen stellt den zuletzt gespeicherten Reglerwert wieder her', Number(await page.locator(slider).inputValue()) === sizes[1] && await historyAction('undo').isDisabled());

  // Nothing in the footer may be cut off.
  const foot = await page.locator('.de-foot').boundingBox();
  check('Fußzeile vollständig sichtbar', foot.y + foot.height <= 860 + 1, `endet bei ${Math.round(foot.y + foot.height)}`);

  check('auch nach der Bedienung keine Fehler', errors.length === 0, errors.join(' | '));
  await page.screenshot({path: require('path').join(require('os').tmpdir(),'editor.png')});

  /* The typeface fix, proven in a real cascade: an app-like .c64-root rule
     that redefines --font-main, then the generated stylesheet on top. */
  const cascade = await browser.newPage();
  await cascade.setContent(`
    <style>:root{--font-main:serif}.c64-root{--font-main:'C64 Pro Mono',monospace}</style>
    <div class="c64-root"><span id="probe" style="font-family:var(--font-main)">x</span></div>`);
  const before = await cascade.$eval('#probe', element => getComputedStyle(element).fontFamily);
  const oldWay = await cascade.evaluate(() => {
    document.documentElement.style.setProperty('--font-main', 'Arial');
    return getComputedStyle(document.getElementById('probe')).fontFamily;
  });
  await cascade.evaluate(() => document.documentElement.style.removeProperty('--font-main'));
  const {designTokenCss} = require('../../src/design/design-tokens.cjs');
  const css = designTokenCss({'--font-main': '-apple-system, BlinkMacSystemFont, system-ui, sans-serif'});
  const newWay = await cascade.evaluate(rule => {
    const sheet = document.createElement('style');
    sheet.textContent = rule;
    document.head.prepend(sheet); // deliberately BEFORE the app rule: specificity must win, not order
    return getComputedStyle(document.getElementById('probe')).fontFamily;
  }, css);
  check('alter Weg über <html> kommt nicht an (der Fehler)', oldWay === before, `${before} -> ${oldWay}`);
  check('neuer Weg setzt sich durch, selbst vor der App-Regel eingefügt', newWay.includes('apple-system'), newWay);

  await browser.close();
  for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'}  ${result.name}${result.ok || !result.detail ? '' : '  — ' + result.detail}`);
  const failed = results.filter(result => !result.ok).length;
  console.log(`\n${results.length - failed} von ${results.length} bestanden`);
  process.exit(failed ? 1 : 0);
})().catch(error => { console.error(error); process.exit(2); });
