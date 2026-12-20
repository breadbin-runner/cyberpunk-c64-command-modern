'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { crc32, deflateRawSync } = require('node:zlib');
const { identifyJiffyRom, parseJiffyRoms } = require('../src/device/jiffy-roms.cjs');

function zip(entries, comment = '') {
  const central = [], local = [];
  let size = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name), bytes = Buffer.from(entry.bytes);
    const method = entry.stored ? 0 : 8;
    const data = method ? deflateRawSync(bytes) : bytes;
    const header = Buffer.alloc(30), dir = Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4);
    header.writeUInt16LE(method, 8); header.writeUInt32LE(crc32(bytes), 14);
    header.writeUInt32LE(data.length, 18); header.writeUInt32LE(bytes.length, 22);
    header.writeUInt16LE(name.length, 26);
    dir.writeUInt32LE(0x02014b50); dir.writeUInt16LE(20, 4);
    header.copy(dir, 6, 4, 28);
    dir.writeUInt32LE(size, 42);
    local.push(header, name, data); central.push(dir, name);
    size += header.length + name.length + data.length;
  }
  const end = Buffer.alloc(22), directory = Buffer.concat(central), note = Buffer.from(comment);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(size, 16); end.writeUInt16LE(note.length, 20);
  return Buffer.concat([...local, directory, end, note]);
}

const kernal = Buffer.alloc(8192, 0x4b);
const drive = Buffer.alloc(16384, 0x44);
const otherDrive = Buffer.alloc(16384, 0x51);

// No licensed bytes are test fixtures. Only replace the fingerprint result for
// these exact artificial payloads, scoped to the positive-path tests.
function recognizeTestPayloads(t) {
  const real = crypto.createHash;
  const known = [[kernal, '29f21fb4060c7a21ff3da5e6c89d42f9de82baf89d16b6c3ab56cc1bf7365cae'],
    [drive, 'd4e5033a856fbbe5995443b6692f745a12495d42366757699d8b9fb135a51b96'],
    [otherDrive, 'd4e5033a856fbbe5995443b6692f745a12495d42366757699d8b9fb135a51b96']];
  t.mock.method(crypto, 'createHash', algorithm => {
    const hash = real(algorithm);
    return { update(bytes) {
      const sample = known.find(([fixture]) => fixture.equals(bytes));
      return algorithm === 'sha256' && sample ? { digest: () => sample[1] } : hash.update(bytes);
    } };
  });
}

test('raw validation ignores plausible names and embedded JiffyDOS text; sliced buffers respect their boundaries', t => {
  const impostor = Buffer.alloc(8192); impostor.write('JIFFYDOS V6.01 (C)1989 CMD');
  assert.equal(identifyJiffyRom(impostor), null);
  assert.equal(identifyJiffyRom(drive), null);
  assert.throws(() => parseJiffyRoms([{name:'JiffyDOS_C64_6.01.bin', bytes:impostor}]), {code:'JIFFY_ROM'});
  recognizeTestPayloads(t);
  const slice = Buffer.concat([Buffer.from([0]), kernal, Buffer.from([0])]).subarray(1, 8193);
  const out = parseJiffyRoms([{name:'renamed.BiN',bytes:new Uint8Array(slice.buffer,slice.byteOffset,slice.length)}]);
  assert.deepEqual(out.kernal.bytes,kernal);
  assert.equal(out.drive,undefined);
});

test('purchased ZIP imports complete original roles, stored or deflated, and tolerates PDFs, extra ROMs and metadata', t => {
  recognizeTestPayloads(t);
  const files = [{name:'docs/readme.pdf', bytes:'manual'}, {name:'1581.rom', bytes:Buffer.alloc(32768)},
    {name:'__MACOSX/._kernal',bytes:otherDrive}, {name:'Roms/renamed',bytes:kernal},
    {name:'Roms/drive.BIN',bytes:drive,stored:true}, {name:'Roms/duplicate.rom',bytes:kernal}];
  const out = parseJiffyRoms([{name:'my pack.zip', bytes:zip(files, 'pack comment')}]);
  assert.deepEqual(Object.keys(out).sort(),['drive','kernal']);
  assert.deepEqual(out.kernal.bytes,kernal);
  assert.equal(out.drive.name,'drive.BIN');
  assert.deepEqual(out.drive.bytes,drive);
});

test('separately purchased or nested archives combine roles, while conflicting images are rejected', t => {
  recognizeTestPayloads(t);
  const a = {name:'first.zip',bytes:zip([{name:'k.bin',bytes:kernal}])};
  const b = {name:'second.zip',bytes:zip([{name:'d.rom',bytes:drive}])};
  const nested = {name:'standard.zip',bytes:zip([a,b])};
  assert.deepEqual(parseJiffyRoms([a,b]),parseJiffyRoms([nested]));
  assert.throws(() => parseJiffyRoms([nested,{name:'another.rom',bytes:otherDrive}]), {code:'JIFFY_CONFLICT'});
  assert.throws(() => parseJiffyRoms([nested,{name:'wrong.rom',bytes:Buffer.alloc(16384)}]), {code:'JIFFY_ROM'});
});

test('incomplete, encrypted, truncated and corrupt archives cannot provide an import', () => {
  const good = zip([{name:'d.rom',bytes:drive,stored:true}]);
  const directory = good.readUInt32LE(good.length - 6);
  const broken = good.subarray(0,-3);
  const misdeclared = Buffer.from(good); misdeclared.writeUInt32LE(0xffffffff,directory+20);
  const encrypted = Buffer.from(good); encrypted.writeUInt16LE(1,directory+8);
  const corrupted = Buffer.from(good); corrupted[35] ^= 1;
  for (const bytes of [Buffer.alloc(0),broken,misdeclared,encrypted,corrupted]) {
    assert.throws(() => parseJiffyRoms([{name:'input.zip',bytes}]),{code:'JIFFY_ZIP'});
  }
});

test('expansion and input bounds are checked before accepting any ROM data', () => {
  const nested = zip([{name:'inner.zip',bytes:'x'}]);
  const dir = nested.readUInt32LE(nested.length-6);
  nested.writeUInt32LE(0xffffffff,dir+24);
  assert.throws(() => parseJiffyRoms([{name:'large.zip',bytes:nested}]),{code:'JIFFY_LIMIT'});
  assert.throws(() => parseJiffyRoms(Array(33).fill({name:'a.bin',bytes:kernal})),{code:'JIFFY_LIMIT'});
  assert.throws(() => parseJiffyRoms([{name:'huge.bin',bytes:Buffer.alloc(32*1024*1024+1)}]),{code:'JIFFY_LIMIT'});
  assert.throws(() => parseJiffyRoms([{name:'a.zip',bytes:zip([{name:'readme.txt',bytes:'text'}])}]),{code:'JIFFY_ROM'});
  assert.throws(() => parseJiffyRoms([{name:'readme.txt',bytes:Buffer.alloc(0)}]),{code:'JIFFY_FILES'});
});
