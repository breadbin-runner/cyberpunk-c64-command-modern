'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');
const { ACCENTS, openUpdates, readLook, watchLook } = require('../src/linux/neonkern.cjs');
const { keyringOpen } = require('../src/linux/keyring.cjs');
const { askLinux, queryLinux } = require('../src/live/neighbors.cjs');
const { changedField } = require('../src/live/device.cjs');
const { monitor } = require('../src/live/wifi-session.cjs');
const { movie } = require('../src/live/vic-capture.cjs');
const { DESIGN_PRESETS, DESIGN_MIN_CONTRAST, contrastRatio, systemTokens, validateDesignProfile } = require('../src/design/design-tokens.cjs');

const folder = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-linux-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  return dir;
};
const preset = DESIGN_PRESETS.find(item => item.id === 'neonkern');

test('the Neonkern look falls back to a fresh installation and never collides with magenta', t => {
  const file = path.join(folder(t), 'neonkern.json');
  const fresh = { accent: ACCENTS.cyan, hot: '#ff2a6d', scanlines: true };
  assert.deepEqual(readLook(file), fresh);
  for (const broken of ['{', 'null', '{"accent":"toString"}', '{"accent":"#fff"}']) {
    fs.writeFileSync(file, broken);
    assert.deepEqual(readLook(file), fresh);
  }
  fs.writeFileSync(file, '{"accent":"magenta","scanlines":false}');
  assert.deepEqual(readLook(file), { accent: ACCENTS.magenta, hot: ACCENTS.yellow, scanlines: false });
});

// Neither runs on macOS or Windows. A watcher there may miss a change made right after its start.
const linuxOnly = { skip: process.platform !== 'linux', timeout: 10_000 };
test('a replaced settings file reaches the running app once', linuxOnly, async t => {
  const file = path.join(folder(t), 'neonkern.json');
  const seen = [];
  let arrived;
  const change = new Promise(resolve => (arrived = resolve));
  const stop = watchLook(look => arrived(seen.push(look.accent)), file);
  t.after(stop);
  fs.writeFileSync(file + '.new', '{"accent":"green"}');
  fs.renameSync(file + '.new', file);
  await change;
  assert.deepEqual(seen, [ACCENTS.green]);
});

test('the system accent replaces only untouched colours of the Neonkern theme', () => {
  const system = { accent: ACCENTS.violet, hot: '#ff2a6d' };
  const profile = (theme, tokens) => validateDesignProfile({ tokens, layout: { theme } });
  assert.equal(systemTokens(profile('neonkern', preset.tokens), system)['--selected'], ACCENTS.violet);
  const own = { ...preset.tokens, '--highlight': '#ffffff' };
  assert.equal(systemTokens(profile('neonkern', own), system)['--highlight'], '#ffffff');
  assert.equal(systemTokens(profile('night', preset.tokens), system)['--selected'], ACCENTS.cyan);
  for (const accent of Object.values(ACCENTS))
    assert.ok(contrastRatio(accent, preset.tokens['--panel']) >= DESIGN_MIN_CONTRAST, accent);
});

test('passwords are stored only when the keyring is already open', () => {
  assert.equal(keyringOpen(() => 'b false\n'), true);
  assert.equal(keyringOpen(() => 'b true\n'), false);
  assert.equal(
    keyringOpen(() => {
      throw Error('no bus');
    }),
    false
  );
});

test('the Linux neighbour table merges adapters and prefers the address in use', async () => {
  const row = (dst, lladdr, state, dev = 'enp1s0') => ({ dst, dev, lladdr, state: [state] });
  const table = async rows => (await queryLinux({ run: async () => ({ stdout: JSON.stringify(rows) }) })).trim().split('\n');
  const wire = '02:c6:40:00:00:64';
  // Cable and Wi-Fi of this computer in one network, plus a lease the C64 no longer has.
  assert.deepEqual(
    await table([
      row('192.168.64.64', wire, 'STALE', 'wlp1s0'),
      row('192.168.64.64', wire, 'REACHABLE'),
      row('192.168.64.99', wire, 'STALE'),
      row('192.168.64.65', '02:c6:40:00:00:65', 'STALE'),
      { dst: '192.168.64.70', dev: 'enp1s0', state: ['FAILED'] },
    ]),
    ['(192.168.64.64) at ' + wire + ' on LAN', '(192.168.64.65) at 02:c6:40:00:00:65 on LAN']
  );
  // Two addresses in use stay ambiguous.
  assert.equal((await table([row('192.168.64.64', wire, 'DELAY'), row('192.168.64.99', wire, 'PROBE')])).length, 2);
});

test('the wired address is asked for on the adapter that receives the stream', async () => {
  const interfaces = () => ({ enp1s0: [{ address: '192.168.64.20' }], wlp1s0: [{ address: '192.168.64.21' }] });
  const calls = [];
  const run = async (file, args) => {
    calls.push([file, args[args.indexOf('-I') + 1], args[args.indexOf('-s') + 1], args.at(-1)]);
    throw Error('ENOENT');
  };
  await askLinux('192.168.64.64', '192.168.64.21', undefined, { run, interfaces });
  await askLinux('192.168.64.64', '10.0.0.1', undefined, { run, interfaces });
  assert.deepEqual(calls, [['arping', 'wlp1s0', '192.168.64.21', '192.168.64.64']]);
});

test('live video starts with Wi-Fi off since power-on and from either address of the C64', async () => {
  const info = { product: 'C64 Ultimate', hostname: 'c64', ethernet_mac: 'a', unique_id: 'id' };
  assert.equal(changedField(info, { ...info }), undefined);
  assert.equal(changedField(info, { ...info, wifi_mac: 'b' }), 'wifi_mac');
  assert.equal(changedField({ ...info, ethernet_mac: undefined }, { ...info, ethernet_mac: undefined }), 'ethernet_mac');
  const lan = '192.168.64.64';
  const wlan = '192.168.64.65';
  const start = (host, video) => {
    const target = { ip: lan, interfaces: [lan, wlan], hostname: 'c64', deviceId: 'id', firmware: '1.2.1' };
    const open = async () => ({ target, useVerifiedWire: async () => ({ ...target, ethernetVerified: true }) });
    return monitor({ host, deviceId: 'id', signal: new AbortController().signal, emit() {}, open, video });
  };
  const video = async (device, report) => (report.stopped = true);
  for (const host of [lan, wlan]) assert.equal((await start(host, video)).wifiError, undefined, host);
  assert.equal((await start('192.168.64.66', video)).wifiError, 'VIC_WIRE');
  const silent = await start(lan, async () => {
    throw Error('0 Pakete');
  });
  assert.deepEqual([silent.wifiError, silent.detail], ['VIC_LAN', '0 Pakete']);
});

test('a recording survives an encoder that starts slowly', linuxOnly, async t => {
  const dir = folder(t);
  const slow = path.join(dir, 'ffmpeg');
  fs.writeFileSync(slow, '#!/bin/sh\nsleep 1\nfor last; do :; done\ncat > "$last"\n', { mode: 0o755 });
  const file = path.join(dir, 'take.mp4');
  const frame = { height: 272, bytes: Buffer.alloc(192 * 272) };
  let failed = false;
  const take = movie(slow, file, frame, false, () => (failed = true), true);
  await pause(1300);
  const { count } = await take.finish();
  assert.equal(failed, false);
  assert.equal(fs.statSync(file).size, count * 384 * 272 * 4);
});

test('the update menu starts the loader of Neonkern or opens the release page', () => {
  const calls = [];
  const page = () => calls.push('page');
  let fail;
  const start = (...args) => {
    calls.push(args);
    return { on: (_event, handler) => (fail = handler), unref: () => calls.push('unref') };
  };
  openUpdates(page, { exists: () => false, start });
  assert.deepEqual(calls.splice(0), ['page']);
  openUpdates(page, { exists: () => true, start });
  assert.deepEqual(calls.splice(0), [['/usr/bin/neonkern-c64', [], { detached: true, stdio: 'ignore' }], 'unref']);
  fail();
  assert.deepEqual(calls, ['page']);
});
