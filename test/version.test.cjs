'use strict';
/* The version lives in three places that cannot import each other: the
   sandboxed preload cannot read package.json, and npm ci refuses a lockfile
   whose root disagrees with the manifest. This test is what keeps them in
   step - for weeks every build said 3.3.1 whatever it contained. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const preload = fs.readFileSync(path.join(root, 'src/preload.cjs'), 'utf8');

test('the version is semantic, including local test builds', () => {
  assert.match(manifest.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
});

test('the lockfile root carries the same version as the manifest', () => {
  assert.equal(lock.version, manifest.version);
  assert.equal(lock.packages[''].version, manifest.version);
});

test('the preload bridge reports the same version as the manifest', () => {
  const match = /version:\s*'([^']+)'/.exec(preload);
  assert.ok(match, 'preload.cjs exposes no version');
  assert.equal(match[1], manifest.version);
});

test('every test file is picked up by npm test', () => {
  const pattern = manifest.scripts.test;
  const files = fs.readdirSync(path.join(root, 'test')).filter(name => /\.test\.(cjs|mjs)$/.test(name));
  for (const file of files) {
    const extension = file.endsWith('.mjs') ? '*.test.mjs' : '*.test.cjs';
    assert.ok(pattern.includes(`test/${extension}`), `${file} would never run under npm test`);
  }
});
