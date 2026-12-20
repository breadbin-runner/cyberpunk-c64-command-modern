'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'source/original.html'), 'utf8');
const diskReader = source.slice(source.indexOf('function sectorsPerTrack('), source.indexOf('// eine Datei anhand ihrer Start-Spur'));
const tokens = source.slice(source.indexOf('const BASIC_TOKENS ='), source.indexOf('// PETSCII-Kontroll'));
const renderer = fs.readFileSync(path.join(root, 'src/disks/directory-screen.js'), 'utf8');
const api = vm.runInNewContext(diskReader + tokens + renderer + '\n({readDisk, directoryScreenRows})');
const fixture = name => fs.readFileSync(path.join(__dirname, 'fixtures', name));
function screen(bytes, format = 'd64') {
  return api.directoryScreenRows(bytes, format, api.readDisk(bytes, format));
}
function decoded(row) {
  return Array.from(row, cell => {
    const code = cell & 0x7f;
    return String.fromCharCode(code < 32 ? code + 64 : code);
  }).join('');
}

test('the Directory-Art image matches every cell of a real VICE LIST, including padding and inverse glyphs', () => {
  const bytes = fixture('directory-art.d64');
  const expected = fixture('directory-art-screen.hex').toString().split(/\r?\n/).filter(line => line && !line.startsWith('#'));
  const rows = screen(bytes);
  assert.deepEqual(Array.from(rows, row => Buffer.from(row).toString('hex')), expected);
  assert.equal(rows.length, 11);
  assert.ok(rows.colors.every(row => row.length === 40 && row.every(color => color === 14)));
  assert.equal(rows.lowerCase, false);
});

test('high PETSCII ranges, quoted controls and PI retain their distinct C64 screen codes', () => {
  const bytes = fixture('directory-art.d64');
  const entry = api.readDisk(bytes, 'd64').files[0].entryOffset;
  bytes.fill(0xa0, entry + 5, entry + 21);
  bytes.set([0x5c,0x5e,0x5f,0x60,0x7f,0xa1,0xbf,0xc0,0xdf,0xe0,0xfe,0xff,0x1c,0x92], entry + 5);
  const rows = screen(bytes);
  assert.deepEqual(Array.from(rows[1].slice(6, 20)),[0x1c,0x1e,0x1f,0x40,0x5f,0x61,0x7f,0x40,0x5f,0x60,0x7e,0x5e,0x9c,0xd2]);
  assert.ok(rows.colors[1].every(color => color === 14));
});

test('an early quote permits color, reverse and charset control; quoted DELETE erases the opening quote', () => {
  const bytes = fixture('directory-art.d64');
  const [first] = api.readDisk(bytes, 'd64').files;
  bytes.fill(0xa0, first.entryOffset + 5, first.entryOffset + 21);
  bytes.set([0x14,0x42,0x22,0x1c,0x12,0x41,0x0e], first.entryOffset + 5);
  const rows = screen(bytes);
  assert.deepEqual(Array.from(rows[1].slice(5, 8)), [0x02,0x22,0x81]);
  assert.equal(rows.colors[1][5],14);
  assert.equal(rows.colors[1][7],2);
  assert.equal(rows.lowerCase,true);
  assert.equal(rows[2][6],0x42,'RETURN resets reverse mode before the following line');
  assert.equal(rows.colors[2][6],2,'ink remains selected on the following line');
});

test('scratched entries are hidden while closed DELs, splat and locked files remain at DOS columns', () => {
  const bytes = fixture('directory-art.d64');
  const {files} = api.readDisk(bytes, 'd64');
  bytes[files[0].entryOffset + 2] = 0; // stale name and nonzero first track
  bytes[files[0].entryOffset + 3] = 1;
  const entry = files[1].entryOffset;
  bytes[entry + 2] = 0x42; // open, locked PRG
  for (const [blocks, quote, flags] of [[12,5,23],[123,5,23],[1234,6,24]]) {
    bytes.writeUInt16LE(blocks, entry + 30);
    const rows = screen(bytes);
    assert.equal(rows.length,10);
    assert.equal(decoded(rows[1]).indexOf('"'),quote);
    assert.equal(decoded(rows[1]).indexOf('*PRG<'),flags);
    assert.ok(decoded(rows[2]).includes('DEL'));
  }
});

test('1541 extended, 1571 and 1581 images use their own header and directory offsets', () => {
  for (const [name, format, first] of [
    ['test-disk-40t.d64','d64','FORTY TRACK'],
    ['vice-1571-authentic.d71','d71','HELLO'],
    ['vice-1581-authentic.d81','d81','HELLO'],
  ]) {
    const bytes = fixture(name);
    const disk = api.readDisk(bytes, format), rows = screen(bytes, format);
    assert.ok(decoded(rows[0]).includes(disk.diskName));
    assert.ok(decoded(rows[0]).includes(disk.diskId.slice(0, 2)));
    assert.ok(decoded(rows[1]).includes(first));
    assert.equal(decoded(rows.at(-2)).trim(),disk.freeBlocks + ' BLOCKS FREE.');
    if (format === 'd81') {
      assert.match(decoded(rows[0]),/3D/);
      assert.ok(rows.some(row => decoded(row).includes('CBM')));
    }
  }
});
