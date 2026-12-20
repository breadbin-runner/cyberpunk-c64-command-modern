'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { includeSource } = require('../scripts/package-community-source.cjs');
const { includeInRuntime } = require('../scripts/packaging/runtime.cjs');
const { prepareFfmpeg } = require('../scripts/prepare-ffmpeg.cjs');

test('Source archive includes the original renderer, both platforms and the SID engine sources', () => {
  for (const file of [
    'source/original.html',
    'Mac-Build.command',
    'Windows-Build.cmd',
    'native/windows_lan.cc',
    'native/VicCapture.swift',
    'vendor/libsidplayfp-wasm/dist/complete-source.tar.gz',
    'src/disks/disk-workspace.jsx',
    '.github/workflows/test.yml',
    '.gitattributes',
    'LICENSE',
    'NIGHT-SHIFT.d64',
  ]) {
    assert.ok(includeSource(file), file);
    assert.ok(fs.existsSync(path.resolve(__dirname, '..', file)), file);
  }
});

test('Private files, installed dependencies and generated output stay out of source archives', () => {
  for (const name of [
    '.git/config',
    'dist/index.html',
    'release/v1/program.exe',
    'src/.env.local',
    'src/.private-needles',
    'docs/private.key',
    'test/results/profile.json',
    'weltradio/ffmpeg',
    'native/build/Release/a.node',
    'test/fixtures/live-wifi-user.json',
    'src/node_modules/tool/index.js',
    'src/credentials.enc.json',
  ]) {
    assert.equal(includeSource(name), false, name);
  }
});

test('macOS and Windows include the appropriate decoder and Explorer integration', () => {
  for (const platform of ['darwin', 'win32']) {
    assert.equal(includeInRuntime('weltradio/ffmpeg', platform), platform === 'darwin');
    assert.equal(includeInRuntime('src/windows/windows-ole-drop.cjs', platform), platform === 'win32');
    for (const name of [
      'weltradio/test',
      'dist/canonical-source.jsx',
      'dist/adapted-source.jsx',
      'src/windows/native-archive-drop.ps1',
      'src/.env',
    ]) {
      assert.equal(includeInRuntime(name, platform), false, name);
    }
    assert.ok(includeInRuntime('dist/app.js', platform));
  }
});

test('A damaged FFmpeg download cannot replace a local decoder', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-tools-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'Apple-Silicon'));
  fs.writeFileSync(path.join(dir, 'Apple-Silicon/ffmpeg'), 'damaged');
  fs.mkdirSync(path.join(dir, 'weltradio'));
  const local = path.join(dir, 'weltradio/ffmpeg');
  fs.writeFileSync(local, 'local build');
  assert.throws(() => prepareFfmpeg(dir, dir), /Prüfsumme/);
  assert.equal(fs.readFileSync(local, 'utf8'), 'local build');
  assert.ok(!fs.existsSync(path.join(dir, 'release')));
});
