'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Worker } = require('node:worker_threads');

test('SID scan worker returns nested SID files and skips symlinks', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-hvsc-scan-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'MUSICIANS', 'H'), { recursive: true });
  fs.writeFileSync(path.join(root, 'MUSICIANS', 'H', 'one.sid'), 'PSID');
  fs.writeFileSync(path.join(root, 'MUSICIANS', 'H', 'ignore.txt'), 'other');
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-external-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outside, 'external.sid'), 'PSID');
  fs.symlinkSync(outside, path.join(root, 'outside'), process.platform === 'win32' ? 'junction' : 'dir');
  const worker = new Worker(path.join(__dirname, '..', 'src', 'sid/hvsc-scan-worker.cjs'), {
    workerData: { root },
  });
  t.after(() => worker.terminate());
  const result = await new Promise((resolve, reject) => {
    worker.on('message', message => {
      if (message.type === 'done') resolve(message);
    });
    worker.once('error', reject);
    worker.once('exit', code => {
      if (code !== 0) reject(new Error(`worker exited ${code}`));
    });
  });
  assert.equal(result.truncated, false);
  assert.deepEqual(
    result.files.map(file => path.relative(root, file.path)),
    [path.join('MUSICIANS', 'H', 'one.sid')]
  );
  assert.equal(result.files[0].size, 4);
});
