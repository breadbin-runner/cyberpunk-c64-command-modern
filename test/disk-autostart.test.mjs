import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
/* The module talks to globals the bundle provides (fetchData, mountFlipDisk,
   extractFile, diskSetHost, readRestResponse). Stub them, then load it. */
globalThis.fetchData = async () => ({errors: []});
globalThis.mountFlipDisk = async () => ({drive: {}, warning: ''});
globalThis.extractFile = () => new Uint8Array([0x01, 0x08, 0x0b]);
globalThis.diskSetHost = host => `http://${host}`;
globalThis.readRestResponse = r => r;
globalThis.diskFileType = name => (/\.(d64|d71|d81)$/i.exec(name || '') || [])[1]?.toLowerCase() || null;

const {autostartFromDisk, firstStartableEntry, programLoadAddress, formatLoadAddress, entryContentKind, mountItemFor,
  startViaLoad, screenCodes, petsciiCodes, keyChunks, loadPattern, runCommandFor, screenShowsReady,
  imageKey, rememberedStartMethod, rememberStartMethod} =
  require('../src/disks/disk-autostart.js');

const image = new Uint8Array(174848);
const entryOf = (name, over = {}) => ({name, type: 'PRG', track: 17, sector: 0, closed: true, ...over});
const diskOf = (...files) => ({diskName: 'TEST', files});

function harness({mountResult = {warning: ''}, program = [0x01, 0x08, 0x0b, 0x08], mountFails = null} = {}) {
  const calls = [];
  const request = async (url, options = {}) => {
    calls.push({url, method: options.method || 'GET', body: options.body, headers: options.headers});
    return {errors: []};
  };
  const mount = async args => {
    calls.push({url: 'MOUNT', drive: args.drive, name: args.item.name, source: args.item.source});
    if (mountFails) throw new Error(mountFails);
    return mountResult;
  };
  const extract = () => new Uint8Array(program);
  return {request, mount, extract, calls};
}

test('picks the first closed PRG, ignoring SEQ and unclosed entries', () => {
  const disk = diskOf(
    entryOf('NOTES', {type: 'SEQ'}),
    entryOf('HALF', {closed: false}),
    entryOf('GAME'),
    entryOf('LEVEL2'),
  );
  assert.equal(firstStartableEntry(disk).name, 'GAME');
});

test('falls back to an unclosed PRG when nothing else is startable', () => {
  assert.equal(firstStartableEntry(diskOf(entryOf('SPLAT', {closed: false}))).name, 'SPLAT');
  assert.equal(firstStartableEntry(diskOf(entryOf('GONE', {track: 0}))), null);
  assert.equal(firstStartableEntry(diskOf(entryOf('DATA', {type: 'SEQ'}))), null);
  assert.equal(firstStartableEntry(null), null);
});

test('ignores 0-block PRG decoration before a real loader', () => {
  const decoration = entryOf('----------------', {track:18, sector:0, sizeBlocks:0});
  const loader = entryOf('LEISURE SUIT LEO', {sizeBlocks:1});
  const disk = diskOf(decoration, loader);
  assert.equal(firstStartableEntry(disk), loader);
  assert.equal(loadPattern(loader, disk), 'LEISURE SUIT LEO');
});

test('reads the load address from the first two bytes, little endian', () => {
  assert.equal(programLoadAddress(new Uint8Array([0x01, 0x08])), 0x0801);
  assert.equal(programLoadAddress(new Uint8Array([0x00, 0xc0])), 0xc000);
  assert.equal(programLoadAddress(new Uint8Array([0x01])), null);
  assert.equal(formatLoadAddress(0x0801), '$0801');
  assert.equal(formatLoadAddress(null), 'unknown');
});

test('mounts before starting, so multiload titles find the disk', async () => {
  const h = harness();
  const phases = [];
  const result = await autostartFromDisk({
    bytes: image, format: 'd64', diskInfo: diskOf(entryOf('GAME')),
    host: '10.0.0.5', password: 'pw',
    request: h.request, mount: h.mount, extract: h.extract,
    onStatus: ({phase}) => phases.push(phase),
  });

  const order = h.calls.map(c => c.url === 'MOUNT' ? 'MOUNT' : c.url);
  assert.equal(order[0], 'MOUNT', 'the mount must come before the start');
  assert.match(order[1], /\/v1\/runners:run_prg$/);
  assert.deepEqual(phases, ['reading', 'mounting', 'starting']);
  assert.equal(result.name, 'GAME');
  assert.equal(result.address, 0x0801);
  assert.equal(result.warning, '');
});

test('sends the extracted program as the request body with the password header', async () => {
  const h = harness({program: [0x01, 0x08, 0xaa, 0xbb]});
  await autostartFromDisk({
    bytes: image, format: 'd64', diskInfo: diskOf(entryOf('GAME')),
    host: '10.0.0.5', password: 'secret',
    request: h.request, mount: h.mount, extract: h.extract,
  });
  const run = h.calls.find(c => String(c.url).includes('run_prg'));
  assert.equal(run.method, 'POST');
  assert.deepEqual([...run.body], [0x01, 0x08, 0xaa, 0xbb]);
  assert.equal(run.headers['X-Password'], 'secret');
  assert.match(run.headers['Content-Disposition'], /autostart\.prg/);
});

test('a failed mount stops the sequence before anything is started', async () => {
  const h = harness({mountFails: 'Drive A is disabled.'});
  await assert.rejects(
    () => autostartFromDisk({
      bytes: image, format: 'd64', diskInfo: diskOf(entryOf('GAME')),
      host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
    }),
    /Drive A is disabled/);
  assert.equal(h.calls.filter(c => String(c.url).includes('run_prg')).length, 0);
});

test('machine code is started but flagged, since RUN would not apply', async () => {
  const h = harness({program: [0x00, 0xc0, 0x4c]});
  const result = await autostartFromDisk({
    bytes: image, format: 'd64', diskInfo: diskOf(entryOf('DEMO')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
  });
  assert.equal(result.address, 0xc000);
  assert.match(result.warning, /\$C000/);
  assert.match(result.warning, /machine code/);
});

test('an unclosed entry and a mount warning are both reported', async () => {
  const h = harness({mountResult: {warning: 'Mount accepted; status could not be refreshed.'}});
  const result = await autostartFromDisk({
    bytes: image, format: 'd64', diskInfo: diskOf(entryOf('SPLAT', {closed: false})),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
  });
  assert.match(result.warning, /status could not be refreshed/);
  assert.match(result.warning, /unclosed/);
});

test('an explicitly chosen entry overrides the directory order', async () => {
  const h = harness();
  const chosen = entryOf('LEVEL2');
  const result = await autostartFromDisk({
    bytes: image, format: 'd64', diskInfo: diskOf(entryOf('GAME'), chosen),
    entry: chosen, drive: 'b',
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
  });
  assert.equal(result.name, 'LEVEL2');
  assert.equal(result.drive, 'b');
  assert.equal(h.calls[0].drive, 'b');
});

test('refuses without an image, without a startable file, and for non-PRG', async () => {
  const h = harness();
  const base = {host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract};
  await assert.rejects(() => autostartFromDisk({...base, bytes: null, format: 'd64'}), /Open a disk image first/);
  await assert.rejects(() => autostartFromDisk({...base, bytes: image, format: 'd64', diskInfo: diskOf()}), /no startable PRG/);
  await assert.rejects(
    () => autostartFromDisk({...base, bytes: image, format: 'd64', diskInfo: diskOf(), entry: entryOf('NOTES', {type: 'SEQ'})}),
    /is a SEQ file/);
  assert.equal(h.calls.length, 0);
});

test('an empty extraction is caught instead of starting nothing', async () => {
  const h = harness({program: [0x01]});
  await assert.rejects(
    () => autostartFromDisk({
      bytes: image, format: 'd64', diskInfo: diskOf(entryOf('BROKEN')),
      host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
    }),
    /empty or could not be read/);
});


/* SID tunes sit on disk as ordinary PRG entries, so the button has to judge by
   content. The name is no help — the directory truncates it to ".AKOS_.UBA.SID". */
const sidBytes = [0x50, 0x53, 0x49, 0x44, 0x00, 0x02];   // "PSID"
const rsidBytes = [0x52, 0x53, 0x49, 0x44, 0x00, 0x02];  // "RSID"

test('recognises PSID and RSID by signature, not by name', () => {
  const entry = entryOf('.AKOS_.UBA.SID');
  const extract = () => new Uint8Array(sidBytes);
  assert.equal(entryContentKind(new Uint8Array(4), 'd64', entry, extract), 'sid');
  assert.equal(entryContentKind(new Uint8Array(4), 'd64', entry, () => new Uint8Array(rsidBytes)), 'sid');
  assert.equal(entryContentKind(new Uint8Array(4), 'd64', entry, () => new Uint8Array([0x01, 0x08, 0x0b])), 'prg');
});

test('a name ending in .SID proves nothing on its own', () => {
  const entry = entryOf('FAKE.SID');
  assert.equal(entryContentKind(new Uint8Array(4), 'd64', entry, () => new Uint8Array([0x01, 0x08, 0x0b])), 'prg');
});

test('non-PRG entries and unreadable chains stay unknown', () => {
  assert.equal(entryContentKind(new Uint8Array(4), 'd64', entryOf('NOTES', {type: 'SEQ'}), () => new Uint8Array(sidBytes)), 'unknown');
  assert.equal(entryContentKind(new Uint8Array(4), 'd64', entryOf('GONE', {track: 0}), () => new Uint8Array(sidBytes)), 'unknown');
  assert.equal(entryContentKind(new Uint8Array(4), 'd64', entryOf('BROKEN'), () => { throw new Error('bad chain'); }), 'unknown');
});

test('the extraction is cached per image and entry', () => {
  let calls = 0;
  const image = new Uint8Array(8);
  const extract = () => { calls += 1; return new Uint8Array(sidBytes); };
  const entry = entryOf('TUNE');
  entryContentKind(image, 'd64', entry, extract);
  entryContentKind(image, 'd64', entry, extract);
  entryContentKind(image, 'd64', {...entry}, extract);
  assert.equal(calls, 1, 'the directory re-renders often; extracting every time would be wasteful');
});

test('a SID plays through sidplay and leaves the drive alone', async () => {
  const h = harness({program: sidBytes});
  const result = await autostartFromDisk({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('.AKOS_.UBA.SID')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
  });
  assert.equal(result.kind, 'sid');
  assert.equal(result.drive, null);
  assert.equal(h.calls.filter(c => c.url === 'MOUNT').length, 0, 'mounting would swap the disk for nothing');
  const run = h.calls.find(c => String(c.url).includes('runners:'));
  assert.match(run.url, /runners:sidplay$/);
  assert.match(run.headers['Content-Disposition'], /autostart\.sid/);
});

test('a real program still mounts first and goes to run_prg', async () => {
  const h = harness({program: [0x01, 0x08, 0x0b]});
  const result = await autostartFromDisk({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('GAME')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
  });
  assert.equal(result.kind, 'prg');
  assert.equal(h.calls[0].url, 'MOUNT');
  assert.match(h.calls[1].url, /runners:run_prg$/);
});

test('a SID is not flagged for loading outside $0801', async () => {
  const h = harness({program: sidBytes});
  const result = await autostartFromDisk({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('TUNE')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
  });
  assert.equal(result.warning, '', 'the $0801 note is about BASIC, not about music');
});


/* Mounting by path: the device-path case. An image opened from the Ultimate is
   mounted as the original file on the device, not as an uploaded copy. */
const deviceOrigin = bytes => ({source: 'ultimate', path: '/SD/demos/test-disk-40t.d64', host: '192.168.1.64', bytes});

test('an unmodified image from the Ultimate is mounted by path', () => {
  const bytes = new Uint8Array(196608);
  const {item, from} = mountItemFor({bytes, format: 'd64', origin: deviceOrigin(bytes)});
  assert.equal(from, 'device');
  assert.equal(item.source, 'ultimate');
  assert.equal(item.path, '/SD/demos/test-disk-40t.d64');
  assert.equal(item.name, 'test-disk-40t.d64', 'the real name, so the drive type can be derived');
  assert.equal(item.bytes, undefined, 'nothing is uploaded');
});

test('an edited image is uploaded, because the device copy is stale', () => {
  const loaded = new Uint8Array(196608);
  const edited = new Uint8Array(196608);
  const {item, from} = mountItemFor({bytes: edited, format: 'd64', origin: deviceOrigin(loaded)});
  assert.equal(from, 'upload', 'mounting the original would start the old version');
  assert.equal(item.source, 'local');
  assert.equal(item.bytes, edited);
});

test('an image from the Mac is uploaded', () => {
  const bytes = new Uint8Array(174848);
  assert.equal(mountItemFor({bytes, format: 'd64', origin: null}).from, 'upload');
});

test('an origin without a disk extension falls back to uploading', () => {
  const bytes = new Uint8Array(174848);
  const origin = {...deviceOrigin(bytes), path: '/SD/demos/TESTDISK'};
  assert.equal(mountItemFor({bytes, format: 'd64', origin}).from, 'upload');
});

test('an incomplete origin never produces a path mount', () => {
  const bytes = new Uint8Array(174848);
  for (const broken of [{...deviceOrigin(bytes), host: ''}, {...deviceOrigin(bytes), path: ''}, {...deviceOrigin(bytes), source: 'mac'}]) {
    assert.equal(mountItemFor({bytes, format: 'd64', origin: broken}).from, 'upload');
  }
});

test('autostart hands the path mount to the drive and reports it', async () => {
  const h = harness();
  const bytes = new Uint8Array(196608);
  const result = await autostartFromDisk({
    bytes, format: 'd64', diskInfo: diskOf(entryOf('FORTY TRACK')), imageOrigin: deviceOrigin(bytes),
    host: '192.168.1.64', request: h.request, mount: async args => {
      h.calls.push({url: 'MOUNT', source: args.item.source, path: args.item.path});
      return {warning: ''};
    }, extract: h.extract,
  });
  const mount = h.calls.find(call => call.url === 'MOUNT');
  assert.equal(mount.source, 'ultimate');
  assert.equal(mount.path, '/SD/demos/test-disk-40t.d64');
  assert.equal(result.mountedFrom, 'device');
});

test('a SID never mounts at all, origin or not', async () => {
  const h = harness({program: sidBytes});
  const bytes = new Uint8Array(174848);
  await autostartFromDisk({
    bytes, format: 'd64', diskInfo: diskOf(entryOf('TUNE')), imageOrigin: deviceOrigin(bytes),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
  });
  assert.equal(h.calls.filter(call => call.url === 'MOUNT').length, 0);
});


/* ------------------------------------------------------- starting via LOAD -- */

const asPetscii = bytes => bytes.map(code => String.fromCharCode(code)).join('');
const asText = bytes => [...bytes].map(code => String.fromCharCode(code >= 1 && code <= 26 ? code + 0x40 : code)).join('');

test('screen codes are not PETSCII', () => {
  assert.deepEqual([...screenCodes('A')], [0x01], '"A" is $01 on screen, not $41');
  assert.deepEqual([...screenCodes('LOAD"*",8,1')], [0x0c, 0x0f, 0x01, 0x04, 0x22, 0x2a, 0x22, 0x2c, 0x38, 0x2c, 0x31]);
  assert.deepEqual([...screenCodes(' ')], [0x20], 'punctuation and digits stay as they are');
});

test('the load pattern avoids names that can never match', () => {
  const first = entryOf('GAME');
  const disk = diskOf(first, entryOf('  FORTY TRACK  '), entryOf('LEVEL2'));
  assert.equal(loadPattern(first, disk), '*', 'the first program is what * means');
  assert.equal(loadPattern(entryOf('  FORTY TRACK  '), disk), '*', 'leading spaces cannot be typed as a match');
  assert.equal(loadPattern(entryOf('LEVEL2 '), disk), 'LEVEL2*', 'trailing spaces become a prefix match');
  assert.equal(loadPattern(entryOf('LEVEL2'), disk), 'LEVEL2');
});

test('RUN is for BASIC, SYS for anything else', () => {
  assert.equal(runCommandFor(0x0801), 'RUN');
  assert.equal(runCommandFor(null), 'RUN');
  assert.equal(runCommandFor(0xc000), 'SYS 49152');
});

test('the prompt is recognised on the screen', () => {
  const screen = new Uint8Array(1000).fill(0x20);
  assert.equal(screenShowsReady(screen), false);
  screen.set(screenCodes('READY.'), 120);
  assert.equal(screenShowsReady(screen), true);
  assert.equal(screenShowsReady(null), false);
});

function loadHarness({readable = true} = {}) {
  const calls = [];
  const screen = new Uint8Array(1000).fill(0x20);
  screen.set(screenCodes('READY.'), 0);
  const request = async (url, options = {}, reader) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    calls.push({path, method: options.method || 'GET', body: options.body ? [...options.body] : null});
    if (path.startsWith('/v1/machine:readmem')) {
      if (!readable) throw new Error('HTTP 404');
      return reader ? new Uint8Array(screen) : screen;
    }
    return {errors: []};
  };
  const mount = async args => { calls.push({path: 'MOUNT', drive: args.drive}); return {warning: ''}; };
  return {request, mount, calls, extract: () => new Uint8Array([0x01, 0x08, 0x0b]), sleep: async () => {}};
}

test('the screen is read, so a fast machine is not waited out', async () => {
  const h = loadHarness();
  await startViaLoad({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('GAME')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract, sleep: h.sleep,
  });
  assert.ok(h.calls.some(call => call.path.includes('readmem')), 'the prompt should be detected, not guessed');
});

test('a firmware without memory reading still works and says so', async () => {
  const h = loadHarness({readable: false});
  const result = await startViaLoad({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('GAME')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract, sleep: h.sleep,
  });
  assert.match(result.warning, /waiting times were estimated/);
  // Screen and keyboard buffer are asked separately, and each stops asking
  // after its own first failure.
  const byAddress = {};
  for (const call of h.calls.filter(call => call.path.includes('readmem'))) {
    const address = /address=([0-9a-f]+)/.exec(call.path)[1];
    byAddress[address] = (byAddress[address] || 0) + 1;
  }
  assert.ok(Object.values(byAddress).every(count => count === 1), JSON.stringify(byAddress));
});

test('machine code is started with SYS and flagged', async () => {
  const h = loadHarness();
  h.extract = () => new Uint8Array([0x00, 0xc0, 0x4c]);
  const result = await startViaLoad({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('DEMO')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract, sleep: h.sleep,
  });
  assert.equal(result.command, 'SYS 49152');
  assert.match(result.warning, /machine code/);
});

test('an image opened from the Ultimate is still mounted by path', async () => {
  const h = loadHarness();
  const bytes = new Uint8Array(196608);
  const result = await startViaLoad({
    bytes, format: 'd64', diskInfo: diskOf(entryOf('FORTY TRACK')),
    imageOrigin: {source: 'ultimate', path: '/SD/test-disk-40t.d64', host: '10.0.0.5', bytes},
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract, sleep: h.sleep,
  });
  assert.equal(result.mountedFrom, 'device');
});


/* --------------------------------------------------- remembering the method -- */

const fakeStorage = () => {
  const data = new Map();
  return {getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), data};
};

test('the key identifies the disk, not where it came from', () => {
  const bytes = new Uint8Array(174848);
  const disk = {diskName: 'TESTDISK 40T', diskId: 'ON', files: []};
  assert.equal(imageKey(disk, bytes), imageKey({...disk}, new Uint8Array(174848)));
  assert.notEqual(imageKey(disk, bytes), imageKey({...disk, diskId: 'XX'}, bytes));
  assert.equal(imageKey(null, bytes), null);
});

test('what worked is offered again next time', () => {
  const storage = fakeStorage();
  const key = 'TESTDISK 40T|ON|196608';
  assert.equal(rememberedStartMethod(key, storage), null, 'nothing is remembered at first');
  rememberStartMethod(key, 'load', storage);
  assert.equal(rememberedStartMethod(key, storage), 'load');
  rememberStartMethod(key, 'dma', storage);
  assert.equal(rememberedStartMethod(key, storage), 'dma', 'a later choice wins');
});

test('rubbish in storage is ignored rather than trusted', () => {
  const storage = fakeStorage();
  storage.setItem('c64-start-methods', 'not json');
  assert.equal(rememberedStartMethod('a|b|1', storage), null);
  storage.setItem('c64-start-methods', JSON.stringify({'a|b|1': 'rm -rf'}));
  assert.equal(rememberedStartMethod('a|b|1', storage), null, 'only the two known methods count');
});

test('a full or blocked storage never breaks a start', () => {
  const storage = {getItem: () => '{}', setItem: () => { throw new Error('QuotaExceeded'); }};
  assert.doesNotThrow(() => rememberStartMethod('a|b|1', 'load', storage));
  assert.doesNotThrow(() => rememberStartMethod('a|b|1', 'load', null));
});

test('the list of remembered disks stays bounded', () => {
  const storage = fakeStorage();
  for (let i = 0; i < 260; i++) rememberStartMethod(`disk${i}|x|${i}`, 'load', storage);
  assert.ok(Object.keys(JSON.parse(storage.getItem('c64-start-methods'))).length <= 201);
});


test('mounting is given time before the machine is reset', async () => {
  // The mount resets the C64 by itself and the drive has to take the image;
  // resetting into that lands in the middle of it.
  const h = loadHarness();
  const waits = [];
  await startViaLoad({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('GAME')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract,
    sleep: async ms => { waits.push({ms, after: h.calls.length}); },
    timings: {mountSettleMs: 5000, bootMs: 0, transferMs: 0},
  });
  const mountedAt = h.calls.findIndex(call => call.path === 'MOUNT');
  const resetAt = h.calls.findIndex(call => /machine:reset/.test(call.path));
  const settled = waits.filter(w => w.after > mountedAt && w.after <= resetAt).reduce((sum, w) => sum + w.ms, 0);
  assert.equal(settled, 5000, 'five seconds between mounting and the reset');
  assert.ok(resetAt > mountedAt);
});


test('the keyboard buffer speaks PETSCII, not screen codes', () => {
  assert.deepEqual([...petsciiCodes('A')], [0x41], 'screen memory would want $01 here');
  assert.deepEqual([...petsciiCodes('LOAD"*",8,1')], [76, 79, 65, 68, 34, 42, 34, 44, 56, 44, 49]);
});

test('input is cut into buffer-sized chunks', () => {
  assert.deepEqual(keyChunks('LOAD"*",8,1\rRUN\r'), ['LOAD"*",8,', '1\rRUN\r']);
  assert.deepEqual(keyChunks('RUN\r'), ['RUN\r']);
  assert.equal(keyChunks('x'.repeat(25)).length, 3);
  assert.ok(keyChunks('x'.repeat(25)).every(chunk => chunk.length <= 10));
});

test('LOAD and RUN are typed into the buffer, never onto the screen', async () => {
  const h = loadHarness();
  const result = await startViaLoad({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('  FORTY TRACK  ')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract, sleep: h.sleep,
    timings: {mountSettleMs: 0, bootMs: 0},
  });
  const writes = h.calls.filter(call => call.path.includes('writemem'));
  assert.ok(!writes.some(write => /address=0400/.test(write.path)), 'screen memory is no longer touched');

  const typed = writes.filter(write => /address=0277/.test(write.path)).map(write => asPetscii(write.body));
  assert.deepEqual(typed, ['LOAD"*",8,', '1\rRUN\r'], 'two chunks, the second carrying RUN along');
  const counts = writes.filter(write => /address=00c6/.test(write.path)).map(write => write.body[0]);
  assert.deepEqual(counts, [10, 6], 'the buffer is told how many characters are waiting');
  assert.equal(result.command, 'RUN');
});

test('the next chunk waits until the editor has emptied the buffer', async () => {
  const h = loadHarness();
  let pending = 10;
  const request = async (url, options = {}, reader) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, '');
    if (path.startsWith('/v1/machine:readmem?address=00c6')) {
      const value = pending;
      pending = 0;                       // the editor takes the characters
      h.calls.push({path, method: 'GET', body: null});
      return new Uint8Array([value]);
    }
    return h.request(url, options, reader);
  };
  await startViaLoad({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('GAME')),
    host: '10.0.0.5', request, mount: h.mount, extract: h.extract, sleep: h.sleep,
    timings: {mountSettleMs: 0, bootMs: 0},
  });
  const order = h.calls.filter(call => /address=0277|address=00c6/.test(call.path)).map(call =>
    call.method === 'GET' ? 'check' : /0277/.test(call.path) ? 'chunk' : 'count');
  assert.deepEqual(order, ['chunk', 'count', 'check', 'check', 'chunk', 'count'],
    'first chunk, then wait for the buffer to drain, then the second');
});

test('without memory reading the chunks are spaced by time', async () => {
  const h = loadHarness({readable: false});
  const result = await startViaLoad({
    bytes: new Uint8Array(174848), format: 'd64', diskInfo: diskOf(entryOf('GAME')),
    host: '10.0.0.5', request: h.request, mount: h.mount, extract: h.extract, sleep: h.sleep,
    timings: {mountSettleMs: 0, bootMs: 0, chunkMs: 250},
  });
  const typed = h.calls.filter(call => /address=0277/.test(call.path)).length;
  assert.equal(typed, 2, 'both chunks still go out');
  assert.match(result.warning, /waiting times were estimated/);
});

test('explicit wildcard LOAD accepts zero-block artwork directories without extracting a PRG', async () => {
  const h=loadHarness(),disk=diskOf(entryOf('                ',{track:18,sector:2,sizeBlocks:0}));
  assert.equal(firstStartableEntry(disk),null);
  const result=await startViaLoad({bytes:image,format:'d64',diskInfo:disk,wildcard:true,host:'10.0.0.5',request:h.request,mount:h.mount,sleep:h.sleep,extract:()=>{throw Error('Wildcard LOAD must leave reading to the drive');}});
  const typed=h.calls.filter(c=>c.path.includes('writemem?address=0277')).flatMap(c=>c.body);
  assert.equal(asPetscii(typed),'LOAD"*",8,1\rRUN\r');
  assert.equal(h.calls[0].path,'MOUNT');assert.equal(result.pattern,'*');
  assert.ok(h.calls.some(c=>c.path.includes('machine:reset')));
});
test('wildcard loading can omit RUN and does not guess a SYS address', async () => {
  const h=loadHarness();
  await startViaLoad({bytes:image,format:'d64',diskInfo:diskOf(),wildcard:true,runAfterLoad:false,host:'10.0.0.5',request:h.request,mount:h.mount,sleep:h.sleep});
  assert.equal(asPetscii(h.calls.filter(c=>c.path.includes('writemem?address=0277')).flatMap(c=>c.body)),'LOAD"*",8,1\r');
});

test('LOAD uses the mounted drive device number reported by the Ultimate', async()=>{
 const h=loadHarness();
 await startViaLoad({bytes:image,format:'d64',diskInfo:diskOf(),drive:'b',wildcard:true,host:'10.0.0.5',request:h.request,mount:async()=>({drive:{bus_id:9}}),sleep:h.sleep});
 assert.equal(asPetscii(h.calls.filter(c=>c.path.includes('writemem?address=0277')).flatMap(c=>c.body)),'LOAD"*",9,1\rRUN\r');
});
