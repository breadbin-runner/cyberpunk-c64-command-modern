'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const disk = path.resolve('test/fixtures/directory-art.d64');
// Unscaled VICE 3.9 PAL capture after LOAD "$",8 and LIST, from the title
// through READY. The snapshot is independent of the parser and font code.
const reference = 'data:image/png;base64,' + fs.readFileSync('test/fixtures/directory-art-reference.png').toString('base64');

async function compareListing(page) {
  const canvas = page.locator('.c64-directory-screen:visible canvas');
  await canvas.waitFor();
  // The canvas exists before the bundled character font has loaded.
  await page.waitForFunction(() => {
    const el = document.querySelector('.c64-directory-screen:not([hidden]) canvas');
    return el && el.getContext('2d').getImageData(0, 0, 1, 1).data[2] > 0;
  });
  const result = await canvas.evaluate(async (el, png) => {
    const img = new Image();
    img.src = png;
    await img.decode();
    const model = document.createElement('canvas');
    model.width = img.width;
    model.height = img.height;
    const ctx = model.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const expected = ctx.getImageData(0, 0, img.width, img.height).data;
    const observed = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
    let differences = 0;
    for (let i = 0; i < expected.length; i += 4) {
      if (expected[i] !== observed[i] || expected[i + 1] !== observed[i + 1] ||
        expected[i + 2] !== observed[i + 2] || expected[i + 3] !== observed[i + 3]) differences++;
    }
    const box = el.getBoundingClientRect();
    const visiblePoints = [0.01, 0.5, 0.99].every(rx => [0.01, 0.5, 0.99].every(ry =>
      document.elementFromPoint(box.left + box.width * rx, box.top + box.height * ry) === el));
    // Operation banners can paint over the preview even with pointer-events:none.
    const covered = [...document.querySelectorAll('.system-operation, .system-animation-console')].some(overlay => {
      const area = overlay.getBoundingClientRect();
      return area.width && area.height && area.right > box.left && area.left < box.right &&
        area.bottom > box.top && area.top < box.bottom;
    });
    return {dimensions: [el.width, el.height], expected: [img.width, img.height], differences,
      left: box.left, right: box.right, top: box.top, bottom: box.bottom,
      width: innerWidth, height: innerHeight, visiblePoints, covered, style: getComputedStyle(el).imageRendering};
  }, reference);
  assert.deepEqual(result.dimensions, result.expected, 'Listing dimensions must match all 40 columns through READY.');
  assert.equal(result.differences, 0, 'Rendered listing must match every VICE pixel.');
  assert.ok(result.left >= 0 && result.right <= result.width, 'All 40 columns must fit in the viewport.');
  assert.equal(result.style, 'pixelated', 'Display scaling must preserve the character pixels.');
  assert.ok(result.top >= 0 && result.bottom <= result.height, 'The entire short listing must fit without scrolling.');
  assert.ok(result.visiblePoints && !result.covered, 'No application header or operation banner may cover the listing.');
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
  try {
    for (const [width, height, scale] of [[1440, 900, 1], [720, 454, 1.25]]) {
      // At 125% a 900×600 macOS window leaves 720×454 logical pixels for the app.
      const page = await browser.newPage({viewport: {width, height}, deviceScaleFactor: scale});
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => {
        localStorage.setItem('c64-command-language', 'de');
        localStorage.setItem('c64-command-setup-done', '1');
        localStorage.setItem('c64-command-motion', 'off');
        localStorage.setItem('c64-command-preferences', JSON.stringify({autoConnect: false, startPage: 'disk'}));
      });
      await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
      await page.locator('.dw-workspace input[accept=".d64,.d71,.d81"]').first().setInputFiles(disk);
      await page.getByRole('tab', {name: 'Disk-Analyse'}).click();
      await compareListing(page);
      const analysis = page.locator('#wb-panel-analysis');
      await analysis.getByRole('button', {name: 'BAM', exact: true}).click();
      assert.ok(await analysis.locator('[title]').count() > 100);
      await analysis.getByRole('button', {name: /Verzeichnis/i}).click();
      await compareListing(page);
      if (process.env.C64_ART_SCREENSHOT_DIR) {
        await page.screenshot({path: path.join(process.env.C64_ART_SCREENSHOT_DIR, 'directory-art-' + width + '.png')});
      }
      assert.deepEqual(errors, []);
      console.log('PASS Directory-Art matches all 28,160 native VICE pixels at ' + width + '×' + height + ' and after switching to BAM and back.');
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
