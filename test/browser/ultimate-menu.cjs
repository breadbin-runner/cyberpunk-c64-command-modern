'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

async function verify() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 940 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('c64-command-language', 'de');
      localStorage.setItem('c64-command-setup-done', '1');
      localStorage.setItem('c64-command-motion', 'off');
      localStorage.setItem('c64u-host', '192.168.1.64');
      localStorage.setItem('c64tool-ultimate-enabled', 'true');
      window.menuFixture = { mode: 'closed', keys: [], toggles: 0, reads: 0, row: 4 };
      const json = (body, status = 200) => ({
        ok: true, status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
      });
      window.c64Desktop = {
        version: '3.12.3-beta.10', cancel() {}, setLanguage() {},
        designProfile: { version: 1, tokens: {}, layout: {} },
        credentials: { initial: { rest: 'test-network-password' } },
        async request(_id, request) {
          const route = new URL(request.url).pathname;
          const fixture = window.menuFixture;
          if (route === '/v1/info') return json({ firmware_version: '1.2.1', errors: [] });
          if (route === '/v1/drives') return json({ drives: [], errors: [] });
          if (!route.startsWith('/v1/machine:')) return json({ errors: [] });
          if (request.headers['x-password'] !== 'test-network-password') {
            return json({ errors: ['Unauthorized'] }, 403);
          }
          if (route === '/v1/machine:menu_button') {
            fixture.toggles++;
            fixture.mode = fixture.mode === 'open' ? 'closed' : 'open';
            return json({ errors: [] });
          }
          if (route === '/v1/machine:input') {
            fixture.keys.push(...JSON.parse(new TextDecoder().decode(request.body)).events);
            fixture.row = 5;
            return json({ errors: [] });
          }
          fixture.reads++;
          if (fixture.mode === 'closed') return json({ errors: ['Menu screen unavailable.'] }, 404);
          if (fixture.mode === 'unsupported') return json({ errors: ['Unknown route'] }, 404);
          const bytes = new Uint8Array(fixture.mode === 'invalid' ? 129 : 2000);
          if (bytes.length === 2000) {
            bytes.fill(32, 0, 1000);
            bytes.fill(0x61, 1000);
            const write = (row, column, value) => {
              bytes.set(Array.from(value, char => char.charCodeAt(0)), row * 40 + column);
            };
            write(1, 2, 'Commodore 64 Ultimate');
            write(1, 32, '1.2.1');
            write(4, 3, 'SD');
            write(5, 3, 'Flash');
            write(6, 3, 'Temp');
            for (let index = fixture.row * 40; index < (fixture.row + 1) * 40; index++) {
              bytes[index] |= 0x80;
              bytes[1000 + index] = 0x67;
            }
          }
          return { ok: true, status: 200, headers: { 'content-type': 'application/octet-stream' }, body: bytes };
        },
      };
    });
    await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    await page.locator('.modern-navigation [data-page="remote"]').click();
    await page.getByRole('button', { name: 'ULTIMATE-MENÜ', exact: true }).click();

    const menu = page.locator('.ultimate-menu');
    const show = menu.getByRole('button', { name: 'Ultimate-Menü öffnen' });
    const hide = menu.getByRole('button', { name: 'Ultimate-Menü schließen' });
    const down = menu.getByRole('button', { name: 'Nach unten' });
    const screen = menu.locator('canvas');
    const selectedColor = row => screen.evaluate((canvas, row) =>
      Array.from(canvas.getContext('2d').getImageData(0, Math.round(row * canvas.height / 25), 1, 1).data), row);
    const waitForHighlight = row => page.waitForFunction(row => {
      const canvas = document.querySelector('.ultimate-menu canvas');
      return canvas.getContext('2d').getImageData(0, Math.round(row * canvas.height / 25), 1, 1).data[0] === 255;
    }, row);

    await menu.getByText('Das Menü ist am Ultimate geschlossen.').waitFor();
    assert.equal(await down.isDisabled(), true);
    await show.click();
    await waitForHighlight(4);
    assert.deepEqual(await selectedColor(4), [255, 229, 63, 255]);
    assert.deepEqual(await selectedColor(0), [11, 20, 48, 255]);
    assert.equal(await screen.evaluate(canvas => canvas.width === Math.round(canvas.getBoundingClientRect().width * 2)), true);
    await page.waitForFunction(() => document.activeElement?.matches('.ultimate-menu canvas'));
    assert.ok(await screen.evaluate(canvas => {
      const bounds=canvas.getBoundingClientRect(), nav=document.querySelector('.modern-navigation').getBoundingClientRect();
      const separate=bounds.left>=nav.right-1 || bounds.right<=nav.left+1 || bounds.top>=nav.bottom-1 || bounds.bottom<=nav.top+1;
      const inside=bounds.left>=0 && bounds.top>=0 && bounds.right<=innerWidth+1 && bounds.bottom<=innerHeight+1;
      return separate && inside && [bounds.left+2,bounds.right-2].every(x=>
        [bounds.top+2,bounds.bottom-2].every(y=>document.elementFromPoint(x,y)===canvas));
    }), 'The entire Ultimate canvas must be visible and clear of the navigation');
    const folder = path.resolve('test/results/ultimate-menu');
    fs.mkdirSync(folder, { recursive: true });
    await page.screenshot({ path: path.join(folder, 'ultimate-menu-de.png') });

    await page.keyboard.press('ArrowDown');
    await waitForHighlight(5);
    await screen.focus();
    await page.keyboard.press('F2');
    await page.waitForFunction(() => window.menuFixture.keys.length === 2);
    await page.waitForFunction(() => !document.querySelector('.ultimate-menu-arrows [data-direction="ArrowDown"]').disabled);
    await page.keyboard.press('s');
    await page.waitForFunction(() => window.menuFixture.keys.length === 3);
    assert.deepEqual(await page.evaluate(() => window.menuFixture.keys), [
      { kind: 'keyboard', inputs: ['cursor_up_down'], transition: 'tap' },
      { kind: 'keyboard', inputs: ['left_shift', 'f1'], transition: 'tap' },
      { kind: 'keyboard', inputs: ['s'], transition: 'tap' },
    ]);
    assert.equal(await menu.isVisible(), true, 'F2 stays in the menu when the screen has focus');

    await hide.click();
    await menu.getByText('Das Menü ist am Ultimate geschlossen.').waitFor();
    assert.equal(await down.isDisabled(), true);
    await page.evaluate(() => { window.menuFixture.mode = 'invalid'; });
    await menu.getByRole('alert').getByText(/ungültige Daten/).waitFor();
    assert.equal(await down.isDisabled(), true);
    await page.evaluate(() => { window.menuFixture.mode = 'unsupported'; });
    await menu.getByText(/stellt die Menüanzeige nicht bereit/).waitFor();
    assert.equal(await show.isDisabled(), true);
    await menu.getByRole('button', { name: 'Zur C64-Steuerung' }).click();
    assert.equal(await menu.count(), 0);
    assert.equal(await page.evaluate(() => window.menuFixture.toggles), 2);
    assert.deepEqual(errors, []);
    console.log('Passed: open/close, colour and reverse video, keyboard routing, and unavailable/malformed frames.');
  } finally {
    await browser.close();
  }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
