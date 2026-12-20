'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { Readable, Writable } = require('node:stream');
const { createServices, isLocalAddress } = require('../src/services.cjs');

const BRIDGE = 'http://127.0.0.1:6464';
const CONFIG = { host: '192.168.1.64', port: 21, username: 'anonymous', password: '' };
const bytes = value => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
const json = response => JSON.parse(Buffer.from(response.body).toString());
const bridge = (route, method = 'POST', payload, extraHeaders = {}, config = CONFIG) => ({
  url: `${BRIDGE}${route}`, method,
  headers: { 'X-U64-Config': JSON.stringify(config), ...extraHeaders },
  body: payload === undefined ? null : payload instanceof Uint8Array ? payload : bytes(payload),
});

function mockFTP(overrides = {}) {
  const calls = [];
  const ftp = {
    calls,
    async access(value) { calls.push(['access', value]); },
    async list(value) { calls.push(['list', value]); return []; },
    async send(value) { calls.push(['send', value]); return { code: 250 }; },
    async rename(from, to) { calls.push(['rename', from, to]); },
    async remove(value) { calls.push(['remove', value]); },
    async uploadFrom(stream, value) {
      const chunks = [];
      for await (const chunk of stream) chunks.push(chunk);
      calls.push(['uploadFrom', value, Buffer.concat(chunks)]);
    },
    async downloadTo(sink, value) {
      calls.push(['downloadTo', value]);
      const finished = once(sink, 'finish');
      sink.end(Buffer.from([0, 1, 0x80, 0xff]));
      await finished;
    },
    close() { calls.push(['close']); },
    ...overrides,
  };
  return ftp;
}

function ftpService(ftp, options = {}) {
  return createServices({ ftpFactory: () => ftp, lookup: async () => { throw new Error('Unexpected DNS lookup'); }, ...options });
}

test('health and OPTIONS work without Python, credentials, or a listening bridge', async () => {
  let connected = false;
  const service = createServices({ ftpFactory: () => { connected = true; } });
  const health = await service.handleRequest({ url: `${BRIDGE}/health` });
  assert.equal(health.status, 200);
  assert.equal(json(health).service, 'U64 File Bridge');
  assert.equal(json(health).ok, true);
  const options = await service.handleRequest({ url: `${BRIDGE}/list`, method: 'OPTIONS' });
  assert.equal(options.status, 204);
  assert.equal(options.body.length, 0);
  assert.equal(connected, false);
});

test('list matches existing Python contract, normalizes path, sorts directories first and closes', async () => {
  const ftp = mockFTP({ async list(remotePath) {
    this.calls.push(['list', remotePath]);
    return [
      { name: 'z.sid', isDirectory: false, size: 3810 },
      { name: '.', isDirectory: true, size: 0 },
      { name: 'MUSIC', isDirectory: true, size: 0 },
      { name: '..', isDirectory: true, size: 0 },
      { name: 'A.d64', isDirectory: false, size: 174848 },
    ];
  } });
  const response = await ftpService(ftp).handleRequest(bridge('/list', 'POST', { path: '\\USB0\\GAMES\\..\\' }));
  assert.equal(response.status, 200);
  assert.deepEqual(json(response), { path: '/USB0/', entries: [
    { name: 'MUSIC', directory: true, size: 0, modifiedAt: null, datePrecision: 'unknown' },
    { name: 'A.d64', directory: false, size: 174848, modifiedAt: null, datePrecision: 'unknown' },
    { name: 'z.sid', directory: false, size: 3810, modifiedAt: null, datePrecision: 'unknown' },
  ] });
  assert.deepEqual(ftp.calls[0], ['access', { host: CONFIG.host, port: 21, user: 'anonymous', password: '', secure: false }]);
  assert.deepEqual(ftp.calls[1], ['list', '/USB0/']);
  assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
});

test('upload retains every binary byte and the exact filename without touching local files', async () => {
  const ftp = mockFTP();
  const full = Buffer.from([99, 0, 0xff, 0x80, 13, 10, 42]);
  const payload = full.subarray(1, 6);
  const response = await ftpService(ftp).handleRequest(bridge('/upload', 'POST', payload, {
    'Content-Type': 'application/octet-stream', 'X-U64-Path': '/USB0/MUSIC', 'X-U64-Name': 'Tune & One.sid',
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(json(response), { ok: true });
  assert.deepEqual(ftp.calls.find(call => call[0] === 'uploadFrom'), ['uploadFrom', '/USB0/MUSIC/Tune & One.sid', payload]);
  assert.equal(ftp.calls.at(-1)[0], 'close');
});

test('download parses URL parameters once and retains binary SID/D64 data', async () => {
  const ftp = mockFTP();
  const remote = '/USB0/Music/Tune & 100%.sid';
  const response = await ftpService(ftp).handleRequest(bridge(`/download?path=${encodeURIComponent(remote)}`, 'GET'));
  assert.equal(response.status, 200);
  assert.deepEqual(ftp.calls.find(call => call[0] === 'downloadTo'), ['downloadTo', remote]);
  assert.deepEqual(response.body, Buffer.from([0, 1, 0x80, 0xff]));
  assert.equal(response.headers['content-type'], 'application/octet-stream');
  assert.equal(response.headers['content-length'], '4');
  assert.match(response.headers['content-disposition'], /filename\*=UTF-8''/);
  assert.equal(ftp.calls.at(-1)[0], 'close');
});

test('mkdir, rename and file delete preserve exact routes and fields', async () => {
  const ftp = mockFTP();
  const service = ftpService(ftp);
  for (const request of [
    bridge('/mkdir', 'POST', { path: '/USB0', name: 'New Folder' }),
    bridge('/rename', 'POST', { from: '/USB0/Old.sid', to: '/USB0/New.sid' }),
    bridge('/delete', 'DELETE', { path: '/USB0/New.sid', directory: false }),
  ]) assert.deepEqual(json(await service.handleRequest(request)), { ok: true });
  assert.ok(ftp.calls.some(call => call[0] === 'send' && call[1] === 'MKD /USB0/New Folder'));
  assert.ok(ftp.calls.some(call => call[0] === 'rename' && call[1] === '/USB0/Old.sid' && call[2] === '/USB0/New.sid'));
  assert.deepEqual(ftp.calls.filter(call => call[0] === 'send').slice(-2), [['send', 'CWD /USB0'], ['send', 'DELE New.sid']]);
  assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 3);
});

test('Unicode FTP filenames retain the remote name while download headers remain Fetch-compatible', async () => {
  const ftp = mockFTP();
  const remote = '/USB0/Music/日本-🎵-Björk.sid';
  const response = await ftpService(ftp).handleRequest(bridge(`/download?path=${encodeURIComponent(remote)}`, 'GET'));
  assert.equal(response.status, 200);
  assert.deepEqual(ftp.calls.find(call => call[0] === 'downloadTo'), ['downloadTo', remote]);
  assert.doesNotThrow(() => new Headers(response.headers));
  const extended = response.headers['content-disposition'].split("filename*=UTF-8''")[1];
  assert.equal(decodeURIComponent(extended), '日本-🎵-Björk.sid');
});

test('directory delete uses only nonrecursive RMD after changing directory', async () => {
  const ftp = mockFTP();
  const response = await ftpService(ftp).handleRequest(bridge('/delete', 'DELETE', { path: '/USB0/Empty', directory: true }));
  assert.equal(response.status, 200);
  assert.deepEqual(ftp.calls.filter(call => call[0] === 'send'), [['send', 'CWD /USB0'], ['send', 'RMD Empty']]);
});

for (const failure of ['550 Permission denied', 'Connection lost']) {
  test(`failed file deletion preserves ${failure} without trying RMD`, async () => {
    const ftp = mockFTP({ async send(command) {
      this.calls.push(['send', command]);
      if (command.startsWith('DELE ')) throw Object.assign(new Error(failure), { code: failure.startsWith('550') ? 550 : 'ECONNRESET' });
    } });
    const response = await ftpService(ftp).handleRequest(bridge('/delete', 'DELETE', { path: '/SD/Test.sid', directory: false }));
    assert.equal(response.status, 400);
    assert.equal(json(response).error, `DELE /SD/Test.sid: ${failure}`);
    assert.deepEqual(ftp.calls.filter(call => call[0] === 'send'), [['send', 'CWD /SD'], ['send', 'DELE Test.sid']]);
    assert.equal(ftp.calls.at(-1)[0], 'close');
  });
}

test('failed directory change never issues a delete command', async () => {
  const ftp = mockFTP({ async send(command) { this.calls.push(['send', command]); throw new Error('550 Folder unavailable'); } });
  const response = await ftpService(ftp).handleRequest(bridge('/delete', 'DELETE', { path: '/SD/Test.sid', directory: false }));
  assert.equal(json(response).error, 'CWD /SD/Test.sid: 550 Folder unavailable');
  assert.deepEqual(ftp.calls.filter(call => call[0] === 'send'), [['send', 'CWD /SD']]);
  assert.equal(ftp.calls.at(-1)[0], 'close');
});

test('legacy delete resolves the entry type from the current folder', async () => {
  for (const directory of [true, false]) {
    const ftp = mockFTP({ async list(value) { assert.equal(value, undefined); return [{name:'Entry',isDirectory:directory}]; } });
    const response = await ftpService(ftp).handleRequest(bridge('/delete', 'DELETE', { path: '/SD/Entry' }));
    assert.equal(response.status, 200);
    assert.deepEqual(ftp.calls.filter(call => call[0] === 'send'), [['send', 'CWD /SD'], ['send', `${directory ? 'RMD' : 'DELE'} Entry`]]);
  }
});

test('missing legacy entry never issues DELE or RMD', async () => {
  const ftp = mockFTP();
  const response = await ftpService(ftp).handleRequest(bridge('/delete', 'DELETE', { path: '/SD/Missing' }));
  assert.equal(response.status, 404);
  assert.deepEqual(ftp.calls.filter(call => call[0] === 'send'), [['send', 'CWD /SD']]);
});

test('invalid delete type and injected filenames are rejected before connecting', async () => {
  const ftp = mockFTP();
  for (const data of [{path:'/SD/Test',directory:'false'}, {path:'/SD/Test',directory:null}, {path:'/SD/Test\r\nDELE other',directory:false}]) {
    assert.equal((await ftpService(ftp).handleRequest(bridge('/delete', 'DELETE', data))).status, 400);
  }
  assert.equal(ftp.calls.length, 0);
});

test('cancellation after CWD prevents the delete command', async () => {
  const controller = new AbortController();
  const ftp = mockFTP({ async send(command) { this.calls.push(['send', command]); controller.abort(); } });
  await assert.rejects(ftpService(ftp).handleRequest(bridge('/delete', 'DELETE', {path:'/SD/Test',directory:false}), controller.signal), {name:'AbortError'});
  assert.deepEqual(ftp.calls.filter(call => call[0] === 'send'), [['send', 'CWD /SD']]);
  assert.equal(ftp.calls.at(-1)[0], 'close');
});

test('REST retains HTTP methods, encoded config values, passwords, binary bodies and errors', async () => {
  const received = [];
  const service = createServices({ httpRequest: async (url, options) => {
    received.push([url, options]);
    return { status: 200, headers: { 'content-type': 'application/json' }, body: bytes({ errors: [] }) };
  } });
  const configURL = 'http://192.168.1.64/v1/configs/LED%20Strip%20Settings/Fixed%20Color?value=Lemon-Lime';
  const response = await service.handleRequest({ url: configURL, method: 'PUT', headers: { 'X-Password': 'test-secret' } });
  assert.equal(response.status, 200);
  assert.equal(received[0][0].href, configURL);
  assert.equal(received[0][1].method, 'PUT');
  assert.equal(received[0][1].headers['x-password'], 'test-secret');
  const binary = Buffer.from([0, 0xff, 1, 0x80, 13, 10]);
  await service.handleRequest({ url: 'http://192.168.1.64/v1/runners:sidplay', method: 'POST', headers: {
    'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="music.sid"',
  }, body: binary });
  assert.deepEqual(received[1][1].body, binary);
  assert.equal(received[1][1].headers['content-disposition'], 'attachment; filename="music.sid"');
  const failed = createServices({ httpRequest: async () => ({ status: 403, headers: { 'content-type': 'application/json', 'set-cookie': 'unsafe=1' }, body: bytes({ errors: ['Invalid password'] }) }) });
  const errorResponse = await failed.handleRequest({ url: configURL, method: 'PUT' });
  assert.equal(errorResponse.status, 403);
  assert.deepEqual(json(errorResponse), { errors: ['Invalid password'] });
  assert.equal(errorResponse.headers['set-cookie'], undefined);
});

test('REST redirects are returned once, never followed to other destinations', async () => {
  let calls = 0;
  const service = createServices({ httpRequest: async () => {
    calls++;
    return { status: 302, headers: { location: 'https://example.com/steal' }, body: Buffer.alloc(0) };
  } });
  const response = await service.handleRequest({ url: 'http://192.168.1.64/v1/info' });
  assert.equal(response.status, 302);
  assert.equal(calls, 1);
  assert.equal(response.headers.location, undefined);
});

test('local DNS addresses are pinned for HTTP and FTP, not resolved twice', async () => {
  let lookups = 0;
  const lookup = async (hostname, options) => {
    lookups++;
    assert.equal(hostname, 'ultimate.local');
    assert.equal(options.all, true);
    return [{ address: 'fd00::64', family: 6 }, { address: '192.168.1.64', family: 4 }];
  };
  const ftp = mockFTP();
  let options;
  const service = createServices({ lookup, ftpFactory: () => ftp, httpRequest: async (_url, value) => {
    options = value;
    return { status: 200, headers: {}, body: Buffer.alloc(0) };
  } });
  assert.equal((await service.handleRequest({ url: 'https://ultimate.local/v1/info' })).status, 200);
  const pin = await new Promise((resolve, reject) => options.lookup('ultimate.local', {}, (error, address, family) => error ? reject(error) : resolve({ address, family })));
  assert.deepEqual(pin, { address: CONFIG.host, family: 4 });
  const allPin = await new Promise((resolve, reject) => options.lookup('ultimate.local', { all: true }, (error, addresses) => error ? reject(error) : resolve(addresses)));
  assert.deepEqual(allPin, [{ address: CONFIG.host, family: 4 }]);
  await service.handleRequest(bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, host: 'ultimate.local' }));
  assert.equal(ftp.calls[0][1].host, CONFIG.host);
  assert.equal(lookups, 2);
});

test('private IPv4/IPv6 checks reject public, unspecified, multicast and mapped-public addresses', () => {
  for (const address of ['10.0.0.1', '172.16.0.1', '172.31.255.1', '192.168.1.64', '127.0.0.1', '169.254.1.1', '::1', 'fc00::1', 'fdff::1', 'fe80::1', '::ffff:192.168.1.1', '::ffff:c0a8:101']) {
    assert.equal(isLocalAddress(address), true, address);
  }
  for (const address of ['8.8.8.8', '172.15.0.1', '172.32.0.1', '192.169.1.1', '0.0.0.0', '255.255.255.255', '224.0.0.1', '::', '2001:4860:4860::8888', 'ff02::1', '::ffff:8.8.8.8', '::ffff:808:808', 'not-an-ip']) {
    assert.equal(isLocalAddress(address), false, address);
  }
});

test('public and mixed DNS records cannot reach HTTP or FTP transports', async () => {
  let reached = false;
  const service = createServices({
    lookup: async () => [{ address: '192.168.1.1', family: 4 }, { address: '8.8.8.8', family: 4 }],
    ftpFactory: () => { reached = true; }, httpRequest: () => { reached = true; },
  });
  for (const request of [
    { url: 'http://8.8.8.8/v1/info' }, { url: 'http://mixed.example/v1/info' },
    bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, host: 'mixed.example' }),
    bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, host: '8.8.8.8' }),
  ]) assert.equal((await service.handleRequest(request)).status, 403);
  assert.equal(reached, false);
});

test('URL schemes, credentials, path scope, methods and injected headers are rejected before network access', async () => {
  let reached = false;
  const service = createServices({ ftpFactory: () => { reached = true; }, httpRequest: () => { reached = true; } });
  for (const request of [
    { url: 'file:///etc/passwd' }, { url: 'http://name:secret@192.168.1.1/v1/info' },
    { url: 'http://192.168.1.1/admin' }, { url: 'http://192.168.1.1/v1/../admin' },
    { url: 'http://192.168.1.1/v10/info' }, { url: 'http://192.168.1.1/v1/info#fragment' },
    { url: 'http://192.168.1.1/v1/configs/a?value=%0d%0aINJECT' },
    { url: 'http://192.168.1.1/v1/info', method: 'CONNECT' },
    { url: 'http://192.168.1.1/v1/info', headers: { Host: 'public.example' } },
    { url: 'http://192.168.1.1/v1/info', headers: { 'X-Password': 'valid\r\nHost: evil' } },
    { url: 'http://192.168.1.1/v1/info', method: 'GET', body: bytes('not allowed') },
    { url: `${BRIDGE}/list`, method: 'PUT' }, { url: `${BRIDGE}/unknown`, method: 'POST' },
  ]) assert.ok((await service.handleRequest(request)).status >= 400, request.url);
  assert.equal(reached, false);
});

test('invalid FTP credentials, root changes, filenames and JSON cannot execute commands', async () => {
  let reached = false;
  const service = createServices({ ftpFactory: () => { reached = true; } });
  for (const request of [
    bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, password: 'x\r\nDELE /file' }),
    bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, username: 'x\0' }),
    bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, port: -1 }),
    bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, host: 'http://192.168.1.1/admin' }),
    bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, host: 'http://user:secret@192.168.1.1/' }),
    bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, host: 'https://192.168.1.1/?password=secret' }),
    bridge('/list', 'POST', { path: '/a\r\nDELE /b' }),
    bridge('/mkdir', 'POST', { path: '/', name: '../evil' }),
    bridge('/rename', 'POST', { from: '/', to: '/root' }),
    bridge('/delete', 'DELETE', { path: '/a/..' }),
    bridge('/delete', 'DELETE', {}),
    bridge('/upload', 'POST', bytes('abc'), { 'X-U64-Name': '../other/file' }),
    bridge('/list', 'POST', bytes('{not JSON}')),
  ]) assert.ok((await service.handleRequest(request)).status >= 400);
  assert.equal(reached, false);
});

test('FTP errors close once and redact a password echoed by a server', async () => {
  const ftp = mockFTP({ async access() { throw new Error('Login rejected: fake-password'); } });
  const result = await ftpService(ftp).handleRequest(bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, password: 'fake-password' }));
  assert.equal(result.status, 400);
  assert.match(json(result).error, /\[redacted\]/);
  assert.doesNotMatch(Buffer.from(result.body).toString(), /fake-password/);
  assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
});

test('FTP accepts the shared HTTP(S) origin setting but does not use its REST port', async () => {
  const ftp = mockFTP();
  const service = ftpService(ftp);
  for (const host of ['http://192.168.1.64', 'https://192.168.1.64:8443/']) {
    const response = await service.handleRequest(bridge('/list', 'POST', { path: '/' }, {}, { ...CONFIG, host }));
    assert.equal(response.status, 200);
  }
  for (const call of ftp.calls.filter(value => value[0] === 'access')) {
    assert.equal(call[1].host, '192.168.1.64');
    assert.equal(call[1].port, 21);
  }
});

test('native HTTP transport preserves bytes, pins DNS, disables redirects/proxies/cookies and validates TLS', async t => {
  const https = require('node:https');
  const { Readable } = require('node:stream');
  const { EventEmitter } = require('node:events');
  const payload = Buffer.from([0, 0x80, 0xff, 13, 10]);
  let options;
  let sent;
  let url;
  let calls = 0;
  t.mock.method(https, 'request', (target, config, callback) => {
    calls++; url = target; options = config;
    const request = new EventEmitter();
    request.end = body => {
      sent = body;
      const response = Readable.from([payload.subarray(0, 2), payload.subarray(2)]);
      response.statusCode = 200;
      response.headers = { 'content-type': 'application/octet-stream', 'content-length': String(payload.length), 'set-cookie': 'should-not-persist=1' };
      queueMicrotask(() => callback(response));
    };
    return request;
  });
  const service = createServices({ lookup: async () => [{ address: '192.168.1.64', family: 4 }] });
  const response = await service.handleRequest({ url: 'https://ultimate.local/v1/runners:sidplay', method: 'POST', headers: {
    'X-Password': 'fake-secret', 'Content-Type': 'application/octet-stream',
  }, body: payload });
  assert.equal(calls, 1);
  assert.equal(url.hostname, 'ultimate.local');
  assert.equal(options.rejectUnauthorized, true);
  assert.equal(options.agent, false);
  assert.equal(options.headers['accept-encoding'], 'identity');
  assert.equal(options.headers['content-length'], String(payload.length));
  assert.equal(options.headers['x-password'], 'fake-secret');
  assert.equal(options.family, 4);
  assert.equal(typeof options.lookup, 'function');
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(sent, payload);
  assert.deepEqual(response.body, payload);
  assert.equal(response.headers['set-cookie'], undefined);
});

test('body and response limits prevent unbounded IPC transfer allocations', async () => {
  let requested = false;
  const service = createServices({ maxBodyBytes: 3, httpRequest: async () => {
    requested = true;
    return { status: 200, headers: {}, body: bytes('abcd') };
  } });
  const upload = await service.handleRequest({ url: 'http://192.168.1.1/v1/runners:run_prg', method: 'POST', body: bytes('abcd') });
  assert.equal(upload.status, 413);
  assert.equal(requested, false);
  const download = await service.handleRequest({ url: 'http://192.168.1.1/v1/info' });
  assert.equal(download.status, 413);
  const badType = await service.handleRequest({ url: 'http://192.168.1.1/v1/info', method: 'POST', body: 'not binary' });
  assert.equal(badType.status, 400);
});

test('oversized FTP download closes the request and never returns padded/corrupt bytes', async () => {
  const ftp = mockFTP();
  const response = await ftpService(ftp, { maxBodyBytes: 3 }).handleRequest(bridge('/download?path=%2Fbig.sid', 'GET'));
  assert.equal(response.status, 413);
  assert.equal(ftp.calls.at(-1)[0], 'close');
});

test('already-cancelled requests never open a connection', async () => {
  const controller = new AbortController();
  controller.abort();
  let opened = false;
  const service = createServices({ ftpFactory: () => { opened = true; } });
  await assert.rejects(service.handleRequest(bridge('/list', 'POST', { path: '/' }), controller.signal), { name: 'AbortError' });
  assert.equal(opened, false);
});

test('cancelling a pending FTP operation promptly closes its client exactly once', async () => {
  let began;
  const started = new Promise(resolve => { began = resolve; });
  const ftp = mockFTP({ async list() { began(); return new Promise(() => {}); } });
  const controller = new AbortController();
  const pending = ftpService(ftp).handleRequest(bridge('/list', 'POST', { path: '/' }), controller.signal);
  await started;
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
});

test('REST and DNS cancellation reject promptly without retries', async () => {
  let began;
  const started = new Promise(resolve => { began = resolve; });
  let requests = 0;
  let signal;
  const service = createServices({ httpRequest: (_url, options) => {
    requests++; signal = options.signal; began(); return new Promise(() => {});
  } });
  const controller = new AbortController();
  const pending = service.handleRequest({ url: 'http://192.168.1.1/v1/info' }, controller.signal);
  await started;
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(signal.aborted, true);
  assert.equal(requests, 1);
  const dnsController = new AbortController();
  const dnsService = createServices({ lookup: () => new Promise(() => {}) });
  const dnsPending = dnsService.handleRequest({ url: 'http://ultimate.local/v1/info' }, dnsController.signal);
  dnsController.abort();
  await assert.rejects(dnsPending, { name: 'AbortError' });
});

test('active uploads outlast the request timeout with and without a progress subscriber', async () => {
  for (const native of [true, false]) {
    let report;
    const observed = [];
    const ftp = mockFTP({
      trackProgress(callback) { report = callback; },
      async uploadFrom(source) {
        for await (const chunk of source) {
          for (let n = 1; n <= chunk.length; n++) {
            await new Promise(resolve => setTimeout(resolve, 25));
            report({ bytes: n });
          }
        }
      },
    });
    const service = ftpService(ftp, { timeoutMs: 150 });
    const payload = bytes('0123456789');
    const request = bridge('/upload', 'POST', native ? undefined : payload, { 'X-U64-Name': 'slow.pcm' });
    const response = native
      ? await service.uploadFile(request, Readable.from([payload]), undefined, n => observed.push(n))
      : await service.handleRequest(request);
    assert.equal(response.status, 200);
    if (native) assert.deepEqual(observed, [1,2,3,4,5,6,7,8,9,10]);
    assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
  }
});

test('repeated byte counts do not extend a stalled upload', async () => {
  let report, interval;
  const ftp = mockFTP({
    trackProgress(callback) { report = callback; },
    async uploadFrom() {
      report({ bytes: 1 });
      interval = setInterval(() => report({ bytes: 1 }), 5);
      await new Promise(resolve => setTimeout(resolve, 250));
    },
  });
  try {
    await assert.rejects(ftpService(ftp, { timeoutMs: 60 }).handleRequest(bridge('/upload', 'POST', bytes('abc'))), { name: 'TimeoutError' });
    assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
  } finally { clearInterval(interval); }
});

test('service deadline cancels and closes FTP without retrying writes', async () => {
  const ftp = mockFTP({ async uploadFrom() { return new Promise(() => {}); } });
  const keeper = setTimeout(() => {}, 500);
  try {
    await assert.rejects(ftpService(ftp, { timeoutMs: 20 }).handleRequest(bridge('/upload', 'POST', bytes('abc'), { 'X-U64-Name': 'test.prg' })), { name: 'TimeoutError' });
    assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
  } finally { clearTimeout(keeper); }
});

test('explicit native upload streams beyond the IPC cap without changing binary content', async () => {
  const chunks = Array.from({ length: 64 }, (_, index) => Buffer.alloc(1024, index));
  const source = Readable.from(chunks);
  const ftp = mockFTP();
  const service = ftpService(ftp, { maxBodyBytes: 3 });
  const request = bridge('/upload', 'POST', undefined, { 'X-U64-Path': '/USB0', 'X-U64-Name': 'archive.zip' });
  const response = await service.uploadFile(request, source);
  assert.equal(response.status, 200);
  assert.deepEqual(json(response), { ok: true });
  const upload = ftp.calls.find(call => call[0] === 'uploadFrom');
  assert.equal(upload[1], '/USB0/archive.zip');
  assert.deepEqual(upload[2], Buffer.concat(chunks));
  assert.equal(source.destroyed, true);
  assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
  const buffered = await service.handleRequest({ ...request, body: Buffer.alloc(4) });
  assert.equal(buffered.status, 413);
});

test('explicit native download streams beyond the IPC cap directly into the supplied sink', async () => {
  let count = 0;
  let total = 0;
  const sink = new Writable({ write(chunk, _encoding, callback) {
    assert.deepEqual(chunk, Buffer.alloc(1024, count));
    count++; total += chunk.length; callback();
  } });
  const ftp = mockFTP({ async downloadTo(target, remotePath) {
    this.calls.push(['downloadTo', remotePath]);
    const finished = once(target, 'finish');
    for (let index = 0; index < 64; index++) {
      if (!target.write(Buffer.alloc(1024, index))) await once(target, 'drain');
    }
    target.end();
    await finished;
  } });
  const service = ftpService(ftp, { maxBodyBytes: 3 });
  const response = await service.downloadFile(bridge('/download?path=%2FUSB0%2Farchive.zip', 'GET'), sink);
  assert.equal(response.status, 200);
  assert.deepEqual(json(response), { ok: true });
  assert.equal(total, 64 * 1024);
  assert.equal(count, 64);
  assert.equal(sink.destroyed, true);
  assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
});

test('native stream APIs reject mismatched routes, IPC bodies, and fake streams before connecting', async () => {
  let connections = 0;
  const service = createServices({ ftpFactory: () => { connections++; } });
  const scenarios = [
    () => service.uploadFile(bridge('/list', 'POST', { path: '/' }), Readable.from([bytes('abc')])),
    () => service.uploadFile(bridge('/upload', 'GET'), Readable.from([bytes('abc')])),
    () => service.uploadFile(bridge('/upload', 'POST', bytes('abc')), Readable.from([bytes('abc')])),
    () => service.downloadFile({ url: 'http://192.168.1.1/v1/info' }, new Writable({ write(_chunk, _encoding, callback) { callback(); } })),
    () => service.downloadFile(bridge('/upload', 'POST'), new Writable({ write(_chunk, _encoding, callback) { callback(); } })),
    () => service.downloadFile(bridge('/download?path=%2Fx', 'GET'), { write() {}, destroy() {} }),
  ];
  for (const scenario of scenarios) assert.ok((await scenario()).status >= 400);
  assert.equal(connections, 0);
});

test('native file uploads and downloads preserve abort semantics and destroy their supplied streams', async () => {
  for (const kind of ['upload', 'download']) {
    let began;
    const started = new Promise(resolve => { began = resolve; });
    const ftp = mockFTP({
      async uploadFrom() { began(); return new Promise(() => {}); },
      async downloadTo() { began(); return new Promise(() => {}); },
    });
    const stream = kind === 'upload' ? Readable.from([Buffer.alloc(65536)]) : new Writable({ write(_chunk, _encoding, callback) { callback(); } });
    const request = kind === 'upload' ? bridge('/upload', 'POST', undefined, { 'X-U64-Name': 'archive.zip' }) : bridge('/download?path=%2Farchive.zip', 'GET');
    const controller = new AbortController();
    const pending = ftpService(ftp)[`${kind}File`](request, stream, controller.signal);
    await started;
    controller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(stream.destroyed, true);
    assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
  }
});

test('failed native file streams stop FTP and retain a useful error without credential exposure', async () => {
  const sink = new Writable({ write(_chunk, _encoding, callback) { callback(new Error('Disk write failed; fake-secret')); } });
  const ftp = mockFTP();
  const result = await ftpService(ftp).downloadFile(bridge('/download?path=%2Farchive.zip', 'GET', undefined, {}, { ...CONFIG, password: 'fake-secret' }), sink);
  assert.equal(result.status, 400);
  assert.match(json(result).error, /Disk write failed/);
  assert.doesNotMatch(json(result).error, /fake-secret/);
  assert.equal(sink.destroyed, true);
  assert.equal(ftp.calls.filter(call => call[0] === 'close').length, 1);
});

test('an already-cancelled native upload closes its source without opening FTP', async () => {
  const controller = new AbortController();
  controller.abort();
  const source = Readable.from([bytes('abc')]);
  let opened = false;
  const service = createServices({ ftpFactory: () => { opened = true; } });
  await assert.rejects(service.uploadFile(bridge('/upload', 'POST'), source, controller.signal), { name: 'AbortError' });
  assert.equal(source.destroyed, true);
  assert.equal(opened, false);
});

test('uploads reject existing files case-insensitively unless replacement is explicit', async () => {
  const ftp=mockFTP({async list(){return [{name:'SAVE.D64',isDirectory:false}];}});
  const service=ftpService(ftp),request=bridge('/upload','POST',Buffer.from([1,2]),{'X-U64-Path':'/games','X-U64-Name':'save.d64'});
  assert.equal((await service.handleRequest(request)).status,409);
  assert.equal(ftp.calls.some(call=>call[0]==='uploadFrom'),false);
  request.headers['X-U64-Overwrite']='replace';
  assert.equal((await service.handleRequest(request)).status,200);
  assert.deepEqual(ftp.calls.find(call=>call[0]==='uploadFrom')[2],Buffer.from([1,2]));
});
test('replacement never overwrites a directory and failed conflict checks never upload', async () => {
  for(const list of [async()=>[{name:'SAVE.D64',isDirectory:true}],async()=>{throw Error('Listing failed');}]){
    const ftp=mockFTP({list}),response=await ftpService(ftp).handleRequest(bridge('/upload','POST',Buffer.from([1]),{'X-U64-Name':'save.d64','X-U64-Overwrite':'replace'}));
    assert.notEqual(response.status,200);assert.equal(ftp.calls.some(call=>call[0]==='uploadFrom'),false);
  }
});
test('buffered and native uploads report bytes through the same progress callback', async () => {
  for(const native of [false,true]){
    let report;const observed=[];
    const ftp=mockFTP({trackProgress(callback){report=callback;},async uploadFrom(source){for await(const chunk of source){report({bytes:chunk.length});}}});
    const service=ftpService(ftp),request=bridge('/upload','POST',native?undefined:Buffer.from([1,2,3]),{'X-U64-Name':'new.prg'});
    const response=native?await service.uploadFile(request,Readable.from([Buffer.from([1,2,3])]),undefined,bytes=>observed.push(bytes)):await service.handleRequest(request,undefined,bytes=>observed.push(bytes));
    assert.equal(response.status,200);assert.deepEqual(observed,[3]);
  }
});

test('native FTP download progress is forwarded during the stream', async()=>{
 let report;const seen=[];const ftp=mockFTP({trackProgress(callback){report=callback;},async downloadTo(sink){sink.write(Buffer.from('abc'));report({bytes:3});sink.end();}});
 const sink=new Writable({write(chunk,encoding,done){done();}});
 const result=await ftpService(ftp).downloadFile(bridge('/download?path=%2Ftest.prg','GET'),sink,undefined,n=>seen.push(n));
 assert.equal(result.status,200);assert.deepEqual(seen,[3]);
});
