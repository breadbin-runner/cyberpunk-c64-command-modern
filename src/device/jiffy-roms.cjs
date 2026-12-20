'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { crc32, inflateRawSync } = require('node:zlib');

const MAX_BYTES = 32 * 1024 * 1024;
const MAX_FILES = 32;
const MAX_ENTRIES = 2048;

// Digests only. The first two are the original C64 and 1541-II retail files
// verified on the owner's Ultimate. MAME also identifies an alternative full
// 1541-II ROM in src/devices/bus/cbmiec/c1541.cpp (CRC32 dd409902).
const known = {
  kernal: '29f21fb4060c7a21ff3da5e6c89d42f9de82baf89d16b6c3ab56cc1bf7365cae',
  drive: 'd4e5033a856fbbe5995443b6692f745a12495d42366757699d8b9fb135a51b96',
};
// Some licensed bundles additionally contain the 8 KiB upper chip for a
// physical 1541. It is not a complete 16 KiB image for an emulated drive.
const splitDriveHashes = new Set([
  'cf0298cd19c08ae242149032fdaecdbf7906c01a', // Retail 1541 6.00 (rebadged 5.0)
  'db6cfaa6d9b78d58746c811de29f3b1f44d99ddf', // MAME jiffydos 1541.uab5
]);
const errors = {
  JIFFY_FILES: 'Select your original JiffyDOS ZIP, BIN or ROM files.',
  JIFFY_LIMIT:
    'Select up to 32 original files, totalling at most 32 MiB. The ZIP contents must also fit within the import limit.',
  JIFFY_ZIP: 'The ZIP could not be read. Extract it and select the original BIN or ROM files.',
  JIFFY_ROM:
    'No supported original JiffyDOS C64 or 1541-II ROM was found. Select the original C64 KERNAL or the complete 1541-II drive ROM.',
  JIFFY_CONFLICT:
    'Two different original ROMs were found for the same device. Select the one you want to use.',
};

function fail(code) {
  throw Object.assign(new Error(errors[code]), { code });
}

function digest(bytes, algorithm) {
  return crypto.createHash(algorithm).update(bytes).digest('hex');
}

function identifyJiffyRom(bytes) {
  if (!(bytes instanceof Uint8Array)) return null;
  if (bytes.length === 8192 && digest(bytes, 'sha256') === known.kernal) return 'kernal';
  if (bytes.length === 16384) {
    if (digest(bytes, 'sha256') === known.drive) return 'drive';
    if (crc32(bytes) === 0xdd409902 && digest(bytes, 'sha1') === 'b1a5b826304d3df2a27d7163c6a81a532e040d32')
      return 'drive';
  }
  return null;
}

function endOfDirectory(zip) {
  // An ordinary ZIP has a 22-byte end record and an optional <=65535-byte comment.
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50 && i + 22 + zip.readUInt16LE(i + 20) === zip.length) return i;
  }
  fail('JIFFY_ZIP');
}

function readEntry(zip, central, directoryStart, packedName, state) {
  const flags = zip.readUInt16LE(central + 8);
  const method = zip.readUInt16LE(central + 10);
  const compressed = zip.readUInt32LE(central + 20);
  const size = zip.readUInt32LE(central + 24);
  const local = zip.readUInt32LE(central + 42);
  state.expanded += size;
  if (state.expanded > MAX_BYTES) fail('JIFFY_LIMIT');
  if (
    flags & 0x41 ||
    (method !== 0 && method !== 8) ||
    local + 30 > directoryStart ||
    zip.readUInt32LE(local) !== 0x04034b50 ||
    zip.readUInt16LE(local + 6) !== flags ||
    zip.readUInt16LE(local + 8) !== method
  )
    fail('JIFFY_ZIP');

  const nameEnd = local + 30 + zip.readUInt16LE(local + 26);
  const dataStart = nameEnd + zip.readUInt16LE(local + 28);
  if (dataStart + compressed > directoryStart || !packedName.equals(zip.subarray(local + 30, nameEnd)))
    fail('JIFFY_ZIP');
  const data = zip.subarray(dataStart, dataStart + compressed);
  let bytes = data;
  if (method === 8) {
    try {
      bytes = inflateRawSync(data, { maxOutputLength: Math.max(1, size) });
    } catch {
      fail('JIFFY_ZIP');
    }
  }
  if (bytes.length !== size || crc32(bytes) !== zip.readUInt32LE(central + 16)) fail('JIFFY_ZIP');
  return bytes;
}

// Inspect candidate members in memory. Paths inside a purchased ZIP never
// become destination paths. PDFs, metadata and unrelated ROMs require no inflation.
function collectZip(zip, state, accept, depth = 0) {
  const end = endOfDirectory(zip);
  const count = zip.readUInt16LE(end + 10);
  const directoryStart = zip.readUInt32LE(end + 16);
  if (
    zip.readUInt32LE(end + 4) !== 0 ||
    zip.readUInt16LE(end + 8) !== count ||
    directoryStart + zip.readUInt32LE(end + 12) !== end
  )
    fail('JIFFY_ZIP');
  state.entries += count;
  if (state.entries > MAX_ENTRIES || depth > 2) fail('JIFFY_LIMIT');

  let offset = directoryStart;
  for (let i = 0; i < count; i++) {
    const central = offset;
    if (
      central + 46 > end ||
      zip.readUInt32LE(central) !== 0x02014b50 ||
      zip.readUInt16LE(central + 34) !== 0
    )
      fail('JIFFY_ZIP');
    const nameEnd = central + 46 + zip.readUInt16LE(central + 28);
    offset = nameEnd + zip.readUInt16LE(central + 30) + zip.readUInt16LE(central + 32);
    if (offset > end) fail('JIFFY_ZIP');
    const packedName = zip.subarray(central + 46, nameEnd);
    const member = packedName.toString('utf8').replaceAll('\\', '/');
    const parts = member.split('/');
    const name = parts.at(-1);
    if (
      !name ||
      parts.some(part => part.startsWith('.') || part === '__MACOSX') ||
      /[\x00-\x1f]/u.test(member)
    )
      continue;
    const size = zip.readUInt32LE(central + 24);
    const nested = path.extname(name).toLowerCase() === '.zip';
    if (!nested && size !== 8192 && size !== 16384) continue;
    const bytes = readEntry(zip, central, directoryStart, packedName, state);
    if (nested) collectZip(bytes, state, accept, depth + 1);
    else accept(name, bytes);
  }
  if (offset !== end) fail('JIFFY_ZIP');
}

function parseJiffyRoms(files) {
  if (!Array.isArray(files) || !files.length) fail('JIFFY_FILES');
  if (files.length > MAX_FILES) fail('JIFFY_LIMIT');
  const result = {};
  const state = { expanded: 0, entries: 0 };
  let total = 0;
  function accept(name, bytes) {
    const role = identifyJiffyRom(bytes);
    if (!role) return false;
    if (result[role] && !result[role].bytes.equals(bytes)) fail('JIFFY_CONFLICT');
    result[role] = { name, bytes: Buffer.from(bytes), sha256: digest(bytes, 'sha256') };
    return true;
  }

  for (const file of files) {
    if (typeof file?.name !== 'string' || !(file.bytes instanceof Uint8Array)) fail('JIFFY_FILES');
    total += file.bytes.byteLength;
    if (total > MAX_BYTES) fail('JIFFY_LIMIT');
    const name = path.win32.basename(file.name);
    if (!name || /[\x00-\x1f]/u.test(name)) fail('JIFFY_FILES');
    const ext = path.extname(name).toLowerCase();
    const data = Buffer.from(file.bytes.buffer, file.bytes.byteOffset, file.bytes.byteLength);
    if (ext === '.zip') collectZip(data, state, accept);
    else if (ext === '.bin' || ext === '.rom') {
      const recognized = accept(name, data);
      if (!recognized && !(data.length === 8192 && splitDriveHashes.has(digest(data, 'sha1'))))
        fail('JIFFY_ROM');
    } else fail('JIFFY_FILES');
  }
  if (!result.kernal && !result.drive) fail('JIFFY_ROM');
  return result;
}

module.exports = { identifyJiffyRom, parseJiffyRoms };
