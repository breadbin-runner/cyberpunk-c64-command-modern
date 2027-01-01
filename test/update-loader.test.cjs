'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { installedApp, download, swapMac, closeOthers, finishUpdate, pretty } = require('../src/update/loader.cjs');
const { createUpdateAction, releaseCandidate, RELEASES_URL } = require('../src/updates.cjs');
const { createMacUpdateAction } = require('../src/macos/macos-updates.cjs');

function folder(t) {
  const name = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-update-'));
  t.after(() => fs.rmSync(name, { recursive: true, force: true }));
  return name;
}
const bytes = crypto.randomBytes(300000);
const latest = { downloadURL: 'https://example.invalid/app', size: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
const signal = new AbortController().signal;

test('a download only counts with the right size and checksum', async t => {
  const dir = folder(t), shares = [];
  const get = (body, options) => async () => new Response(body, options);
  await download(latest, path.join(dir, 'good'), { fetch: get(bytes), signal, onProgress: share => shares.push(share) });
  assert.ok(fs.readFileSync(path.join(dir, 'good')).equals(bytes));
  assert.equal(shares.at(-1), 1);
  const changed = Buffer.from(bytes); changed[1000] ^= 1;
  for (const [name, body] of [['changed', changed], ['short', bytes.subarray(1)], ['long', Buffer.concat([bytes, bytes])]])
    await assert.rejects(download(latest, path.join(dir, name), { fetch: get(body), signal }), { code: 'DAMAGED' });
  await assert.rejects(download(latest, path.join(dir, 'missing'), { fetch: get('', { status: 404 }), signal }), /404/);
  await assert.rejects(download(latest, path.join(dir, 'good'), { fetch: get(bytes), signal }), { code: 'EEXIST' });
});

test('only an app this account may replace offers the direct update', t => {
  const dir = folder(t), app = exe => ({ isPackaged: true, getPath: () => exe });
  const windows = path.join(dir, 'App.exe');
  assert.equal(installedApp(app(windows), 'win32'), null, 'unpacked copy without the setup');
  fs.writeFileSync(path.join(dir, '.c64-install.json'), '{}');
  assert.equal(installedApp(app(windows), 'win32'), dir);
  assert.equal(installedApp({ ...app(windows), isPackaged: false }, 'win32'), null);
  assert.equal(installedApp(app(windows), 'linux'), null);
  const bundle = path.join(dir, 'Mein C64.app');
  fs.mkdirSync(bundle);
  assert.equal(installedApp(app(path.join(bundle, 'Contents/MacOS/x')), 'darwin'), bundle);
  assert.equal(installedApp(app(path.join(dir, 'Fehlt.app/Contents/MacOS/x')), 'darwin'), null);
});

test('replacing the Mac app is all or nothing', t => {
  const dir = folder(t), place = path.join(dir, 'C64.app'), stage = path.join(dir, '.c64-command-update');
  const read = () => fs.readFileSync(path.join(place, 'v'), 'utf8');
  fs.mkdirSync(place); fs.writeFileSync(path.join(place, 'v'), 'old'); fs.mkdirSync(stage);
  assert.throws(() => swapMac(place));
  assert.equal(read(), 'old');
  fs.mkdirSync(path.join(stage, 'new.app')); fs.writeFileSync(path.join(stage, 'new.app', 'v'), 'new');
  swapMac(place);
  assert.equal(read(), 'new');
});

test('unsaved work in another window stops the installation', async () => {
  const window = prevented => {
    const win = Object.assign(new EventEmitter(), { isDestroyed: () => false, webContents: new EventEmitter() });
    win.close = () => (prevented ? win.webContents.emit('will-prevent-unload') : win.emit('closed'));
    return win;
  };
  const keep = window(true), all = list => ({ getAllWindows: () => list });
  assert.equal(await closeOthers(all([keep, window(false)]), keep), true);
  assert.equal(await closeOthers(all([window(false), window(true), keep]), keep), false);
});

test('the next start removes leftovers and reports a failed update once', async t => {
  for (const [version, reports] of [['4.0.0-beta.3', 1], ['4.0.0-beta.2', 0], ['4.0.0-beta.1', 0], ['kaputt', 0], [null, 0]]) {
    const dir = folder(t), boxes = [], left = path.join(dir, 'Update');
    fs.mkdirSync(left);
    if (version) fs.writeFileSync(path.join(left, 'version.txt'), version);
    const app = { isPackaged: true, getVersion: () => '4.0.0-beta.2', getPath: name => (name === 'exe' ? path.join(dir, 'App.exe') : dir) };
    const options = { app, platform: 'win32', language: () => 'de', dialog: { showMessageBox: async box => boxes.push(box) } };
    await finishUpdate(options); await finishUpdate(options);
    assert.equal(boxes.length, reports);
    assert.ok(!fs.existsSync(left));
  }
});

test('the dialog loads directly only when a checksum is known', async () => {
  for (const [create, platform, name] of [[createUpdateAction, 'windows', 'Cyberpunk-C64-Command-4.0.1-Windows-x64-Setup.exe'],
    [createMacUpdateAction, 'mac-arm64', 'Cyberpunk-C64-Command-Modern-4.0.1-macOS-Apple-Silicon.dmg']])
    for (const digest of ['sha256:' + 'a'.repeat(64), undefined, 'sha256:zu-kurz']) {
      const found = releaseCandidate({ tag_name: 'v4.0.1', draft: false, prerelease: false, published_at: 'x',
        assets: [{ name, digest, state: 'uploaded', size: 5, browser_download_url: `${RELEASES_URL}/download/v4.0.1/${name}` }] }, false, platform);
      const installed = [], opened = [];
      await create({ app: { getVersion: () => '4.0.0' }, language: () => 'de', dialog: { showMessageBox: async () => ({ response: 0 }) },
        shell: { openExternal: async url => opened.push(url) }, install: item => installed.push(item.version),
        check: async () => ({ status: 'available', latest: found, currentVersion: '4.0.0', betaChannel: false }) })();
      const direct = digest?.length === 71;
      assert.deepEqual([installed, opened], direct ? [['4.0.1'], []] : [[], [found.downloadURL]]);
    }
  assert.deepEqual(['4.0.0-beta.3', '4.0.0', '4.1.2'].map(pretty), ['4.0 Beta 3', '4.0', '4.1.2']);
});
