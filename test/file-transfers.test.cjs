'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');
const { createHash } = require('node:crypto');
const { createFileTransfers } = require('../src/files/file-transfers.cjs');
const { createServices } = require('../src/services.cjs');

const ok = () => ({ status: 200, headers: {}, body: Buffer.from('{"ok":true}') });
const failed = () => ({ status: 400, headers: {}, body: Buffer.from('{"error":"FTP failed"}') });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function fixture(t, overrides = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'c64-file-transfers-test-'));
  // This tree contains only test-created fixtures, never user-selected data.
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const destination = path.join(directory, 'saved.sid');
  const services = {
    async uploadFile() { return ok(); },
    async downloadFile(_request, sink) { await pipeline(Readable.from([Buffer.from('new data')]), sink); return ok(); },
    ...overrides.services,
  };
  const transfer = createFileTransfers({ services, downloadsDirectory: directory,
    chooseSave: overrides.chooseSave || (async () => ({ canceled: false, filePath: destination })),
  });
  return { transfer, services, directory, destination };
}

async function assertNoStaging(directory) {
  assert.deepEqual((await fs.readdir(directory)).filter(name => name.startsWith('.c64-download-')), []);
}

test('upload streams byte-exact content above a small IPC cap and closes its descriptor', async t => {
  const bytes = Buffer.alloc(3 * 1024 * 1024 + 17);
  for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 37) & 255;
  let source;
  let received;
  const { transfer, directory } = await fixture(t, { services: {
    async uploadFile(request, stream) {
      assert.deepEqual(request, { marker: 'upload', body: null });
      source = stream;
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      received = Buffer.concat(chunks);
      return ok();
    },
  } });
  const file = path.join(directory, 'source.prg');
  await fs.writeFile(file, bytes);
  assert.equal((await transfer.upload({ marker: 'upload', body: null }, file)).status, 200);
  assert.equal(hash(received), hash(bytes));
  assert.equal(received.length, bytes.length);
  assert.equal(source.closed, true);
  assert.equal(source.fd, null);
});

test('upload rejects non-files and relative paths before calling the service', async t => {
  let calls = 0;
  const { transfer, directory } = await fixture(t, { services: { async uploadFile() { calls++; return ok(); } } });
  for (const file of [directory, 'relative.sid', path.join(directory, 'absent')]) {
    const response = await transfer.upload({}, file);
    assert.equal(response.status, 400);
  }
  assert.equal(calls, 0);
});

test('upload closes source when the service rejects or returns an HTTP failure', async t => {
  let source;
  let shouldThrow = false;
  const { transfer, directory } = await fixture(t, { services: { async uploadFile(_request, stream) {
    source = stream;
    if (shouldThrow) throw new Error('Network interrupted');
    return failed();
  } } });
  const file = path.join(directory, 'source');
  await fs.writeFile(file, 'existing source');
  assert.equal((await transfer.upload({}, file)).status, 400);
  assert.equal(source.closed, true);
  assert.equal(source.fd, null);
  shouldThrow = true;
  assert.equal((await transfer.upload({}, file)).status, 400);
  assert.equal(source.closed, true);
  assert.equal(source.fd, null);
  assert.equal(await fs.readFile(file, 'utf8'), 'existing source');
});

test('download streams exact bytes, commits only complete content and closes the sink', async t => {
  const bytes = Buffer.alloc(4 * 1024 * 1024 + 13, 0xa5);
  bytes[0] = 0; bytes[bytes.length - 1] = 255;
  let sink;
  const { transfer, directory, destination } = await fixture(t, { services: { async downloadFile(_request, stream) {
    sink = stream;
    assert.equal(await fs.readFile(destination, 'utf8'), 'keep until complete');
    await pipeline(Readable.from([bytes.subarray(0, 500), bytes.subarray(500)]), stream);
    return ok();
  } } });
  await fs.writeFile(destination, 'keep until complete');
  assert.deepEqual(await transfer.download({}, 'example.sid'), { cancelled: false, bytesWritten: bytes.length });
  const result = await fs.readFile(destination);
  assert.equal(hash(result), hash(bytes));
  assert.equal(result.length, bytes.length);
  assert.equal(sink.closed, true);
  assert.equal(sink.fd, null);
  await assertNoStaging(directory);
});

test('save cancellation has no service calls or filesystem side effects', async t => {
  let calls = 0;
  let options;
  const { transfer, directory, destination } = await fixture(t, {
    chooseSave: async opts => { options = opts; return { canceled: true }; },
    services: { async downloadFile() { calls++; return ok(); } },
  });
  await fs.writeFile(destination, 'keep');
  assert.deepEqual(await transfer.download({}, '../../outside.sid'), { cancelled: true });
  assert.equal(options.defaultPath, path.join(directory, 'outside.sid'));
  assert.equal(calls, 0);
  assert.equal(await fs.readFile(destination, 'utf8'), 'keep');
  await assertNoStaging(directory);
});

test('HTTP failure and thrown transfer error preserve the chosen existing destination', async t => {
  for (const mode of ['http', 'throw', 'invalid-success', 'truncated']) {
    let sink;
    const { transfer, directory, destination } = await fixture(t, { services: { async downloadFile(_request, stream) {
      sink = stream;
      if (mode === 'truncated') { stream.destroy(); return ok(); }
      await new Promise((resolve, reject) => stream.write('partial transfer', error => error ? reject(error) : resolve()));
      if (mode === 'throw') throw new Error('Connection interrupted');
      if (mode === 'invalid-success') return { status: 200, body: Buffer.from('{"ok":false}') };
      return failed();
    } } });
    await fs.writeFile(destination, 'do not lose this');
    await assert.rejects(transfer.download({}, 'new.sid'));
    assert.equal(await fs.readFile(destination, 'utf8'), 'do not lose this');
    assert.equal(sink.closed, true);
    assert.equal(sink.fd, null);
    await assertNoStaging(directory);
  }
});

test('abort during upload closes its handle and propagates cancellation', async t => {
  const controller = new AbortController();
  let source;
  const { transfer, directory } = await fixture(t, { services: { async uploadFile(_request, stream) {
    source = stream;
    controller.abort();
    return ok();
  } } });
  const file = path.join(directory, 'source');
  await fs.writeFile(file, Buffer.alloc(1024));
  await assert.rejects(transfer.upload({}, file, controller.signal), { name: 'AbortError' });
  assert.equal(source.closed, true);
  assert.equal(source.fd, null);
});

test('abort during download keeps old data and removes the closed partial file', async t => {
  const controller = new AbortController();
  let sink;
  const { transfer, directory, destination } = await fixture(t, { services: { async downloadFile(_request, stream) {
    sink = stream;
    await new Promise((resolve, reject) => stream.write('partial', error => error ? reject(error) : resolve()));
    controller.abort();
    return ok();
  } } });
  await fs.writeFile(destination, 'original');
  await assert.rejects(transfer.download({}, 'file.sid', controller.signal), { name: 'AbortError' });
  assert.equal(await fs.readFile(destination, 'utf8'), 'original');
  assert.equal(sink.closed, true);
  assert.equal(sink.fd, null);
  await assertNoStaging(directory);
});

test('abort while save dialog is pending starts no transfer', async t => {
  const controller = new AbortController();
  let resolveChoice;
  let calls = 0;
  const { transfer, directory, destination } = await fixture(t, {
    chooseSave: () => new Promise(resolve => { resolveChoice = resolve; }),
    services: { async downloadFile() { calls++; return ok(); } },
  });
  const pending = transfer.download({}, 'file.sid', controller.signal);
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  resolveChoice({ canceled: false, filePath: destination });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 0);
  assert.deepEqual(await fs.readdir(directory), []);
});

test('concurrent edits and a newly created target are detected before commit', async t => {
  for (const existed of [true, false]) {
    const { transfer, directory, destination } = await fixture(t, { services: { async downloadFile(_request, stream) {
      await pipeline(Readable.from(['download']), stream);
      await fs.writeFile(destination, 'concurrent user data');
      return ok();
    } } });
    if (existed) await fs.writeFile(destination, 'old');
    await assert.rejects(transfer.download({}, 'new.sid'), /destination changed/);
    assert.equal(await fs.readFile(destination, 'utf8'), 'concurrent user data');
    await assertNoStaging(directory);
  }
});

test('directory and symlink destinations are rejected without touching their contents', async t => {
  const { transfer, directory, destination } = await fixture(t);
  await fs.mkdir(destination);
  await assert.rejects(transfer.download({}, 'name'), /regular file/);
  await fs.rmdir(destination);
  const source = path.join(directory, 'keep');
  await fs.writeFile(source, 'original');
  await fs.symlink(source, destination);
  await assert.rejects(transfer.download({}, 'name'), /regular file/);
  assert.equal(await fs.readFile(source, 'utf8'), 'original');
  assert.equal((await fs.lstat(destination)).isSymbolicLink(), true);
  await assertNoStaging(directory);
});

test('real service boundary streams files beyond its preview cap without a buffered body', async t => {
  const bytes = Buffer.alloc(2 * 1024 * 1024 + 7, 0x7f);
  bytes[0] = 0; bytes[bytes.length - 1] = 0xff;
  let uploaded;
  let connections = 0;
  let closes = 0;
  const services = createServices({ maxBodyBytes: 16, ftpFactory: () => ({
    async access() { connections++; },
    async list() { return []; },
    close() { closes++; },
    async uploadFrom(source) {
      const chunks = [];
      for await (const chunk of source) chunks.push(chunk);
      uploaded = Buffer.concat(chunks);
    },
    async downloadTo(sink) { await pipeline(Readable.from([bytes]), sink); },
  }) });
  const { transfer, directory, destination } = await fixture(t, { services });
  const source = path.join(directory, 'source.prg');
  await fs.writeFile(source, bytes);
  const headers = { 'x-u64-config': JSON.stringify({ host: '192.168.1.64' }), 'x-u64-path': '/', 'x-u64-name': 'source.prg' };
  const response = await transfer.upload({ url: 'http://127.0.0.1:6464/upload', method: 'POST', headers }, source);
  assert.equal(response.status, 200);
  assert.equal(hash(uploaded), hash(bytes));
  assert.deepEqual(await transfer.download({ url: 'http://127.0.0.1:6464/download?path=/source.prg', method: 'GET', headers }, 'source.prg'), { cancelled: false, bytesWritten: bytes.length });
  assert.equal(hash(await fs.readFile(destination)), hash(bytes));
  assert.equal(connections, 2);
  assert.equal(closes, 2);
  await assertNoStaging(directory);
});

test('an immediate abort never opens a late save dialog', async t => {
  let dialogs = 0;
  const controller = new AbortController();
  const { transfer } = await fixture(t, { chooseSave: async () => { dialogs++; return { canceled: true }; } });
  const pending = transfer.download({}, 'file.sid', controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(dialogs, 0);
});

test('native downloads report progress while preserving byte-exact atomic saving', async t => {
  const seen=[];
  const {transfer,destination,directory}=await fixture(t,{services:{async downloadFile(request,sink,signal,onProgress){onProgress(2);await pipeline(Readable.from([Buffer.from('download')]),sink);onProgress(8);return ok();}}});
  assert.deepEqual(await transfer.download({},'progress.prg',undefined,n=>seen.push(n)),{cancelled:false,bytesWritten:8});
  assert.deepEqual(seen,[2,8]);assert.equal(await fs.readFile(destination,'utf8'),'download');await assertNoStaging(directory);
});
