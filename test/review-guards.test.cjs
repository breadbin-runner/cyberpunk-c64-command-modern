'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const fw = require('../src/device/firmware-support.cjs');
const i18n = require('../src/i18n/runtime.cjs');
const { library } = require('../src/sid/hvsc-library.cjs');
const { buildHvscIndex } = require('../src/sid/hvsc.js');
test('Tested firmware only, with localized actual and expected versions for every capability', () => {
  assert.deepEqual(Object.keys(fw.tested), ['live', 'wifiMenu', 'sidLight', 'studioLight', 'jiffy']);
  for (const feature of Object.keys(fw.tested)) {
    assert.equal(fw.supports(feature, '1.2.1'), true);
    for (const version of ['1.2.2', '1.2.10', '1.2.1-beta', undefined, null, 121])
      assert.equal(fw.supports(feature, version), false);
    assert.match(
      fw.message(feature, '1.2.2', s => i18n.text(s, 0, 'de')),
      /1\.2\.1 geprüft\. Deine Firmware ist 1\.2\.2\. Bitte/
    );
    assert.match(
      fw.message(feature, '1.2.2', s => i18n.text(s, 0, 'en')),
      /1\.2\.1\. Your firmware is 1\.2\.2\. Please/
    );
  }
  assert.equal(fw.supports('toString', '1.2.1'), false);
});
test('No JiffyDOS requests beyond identity or generic stream start on unknown firmware', async () => {
  const info = { product: 'C64 Ultimate', unique_id: 'test-64', firmware_version: '1.2.2' };
  const jiffy = require('../src/device/jiffy-device.cjs').createJiffyController({});
  for (const action of ['status', 'import', 'enable', 'disable']) {
    const calls = [];
    await assert.rejects(
      jiffy.run(action, {
        request: async r => {
          calls.push(r);
          return info;
        },
      }),
      { code: 'unsupported-firmware' }
    );
    assert.deepEqual(calls, ['info']);
  }
  const dev = await require('../src/live/vic-session.cjs').device(
    {
      handleRequest: async req => {
        assert.equal(req.method, 'GET');
        return { status: 200, body: Buffer.from(JSON.stringify(info)) };
      },
    },
    'http://192.168.10.2',
    '',
    new AbortController().signal
  );
  await assert.rejects(dev.verify(), /VIC_DEVICE/);
});
test('Destination chooser is localized in English and German', () => {
  assert.equal(i18n.text('Choose destination folder', 0, 'en'), 'Choose destination folder');
  assert.equal(i18n.text('Choose destination folder', 0, 'de'), 'Zielordner wählen');
  assert.match(
    fs.readFileSync(require.resolve('../src/main.cjs'), 'utf8'),
    /c64:download-folder(?:(?!ipcMain\.)[\s\S])*title:\s*tr\('Choose destination folder'\)/
  );
});
test('Only a chosen or restored HVSC root works, including after relaunch and failed saves', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hvsc-review-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'Music'),
    outside = path.join(dir, 'Other'),
    index = () => path.join(dir, 'index.json');
  fs.mkdirSync(root);
  fs.mkdirSync(outside);
  const tune = path.join(root, 'item.sid'),
    other = path.join(outside, 'outside.sid');
  fs.writeFileSync(tune, 'test');
  fs.writeFileSync(other, 'outside');
  const data = buildHvscIndex([tune], { root });
  const lib = library(index, s => s, 1024);
  assert.throws(() => lib.scan(root));
  assert.throws(() => lib.save(data));
  assert.equal(lib.allows(tune), false);
  lib.choose(root);
  assert.equal(lib.scan(root), root);
  assert.equal(lib.scan(undefined), root);
  for (const value of [outside, null, root + '/', root + '/../Other', '']) {
    assert.throws(() => lib.scan(value));
    assert.throws(() => lib.save({ ...data, root: value }));
  }
  assert.ok(lib.save(data));
  assert.throws(() => lib.save({ ...data, extra: 'ä'.repeat(520) }), /too large/);
  const restarted = library(index, s => s);
  assert.deepEqual(restarted.load(), data);
  assert.equal(restarted.scan(root), root);
  assert.ok(restarted.allows(tune));
  assert.equal(fs.readFileSync(tune, 'utf8'), 'test');
  assert.equal(restarted.allows(other), false);
  if (process.platform !== 'win32') {
    fs.symlinkSync(outside, path.join(root, 'alias'));
    assert.equal(restarted.allows(path.join(root, 'alias', 'outside.sid')), false);
  }
  restarted.choose(outside);
  assert.equal(restarted.load(), null);
  assert.throws(() => restarted.save(data));
  assert.equal(restarted.scan(outside), outside);
});
