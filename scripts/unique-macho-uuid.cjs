'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// Electron's prebuilt launcher has the same Mach-O UUID in every packaged copy.
// macOS local-network privacy uses this UUID to distinguish applications.
function assignUniqueMachOUuid(appPath) {
  const info = require('node:child_process').execFileSync('/usr/libexec/PlistBuddy',
    ['-c', 'Print :CFBundleExecutable', path.join(appPath, 'Contents', 'Info.plist')],
    { encoding: 'utf8' }).trim();
  const executable = path.join(appPath, 'Contents', 'MacOS', info);
  const bytes = fs.readFileSync(executable);
  const magic = bytes.readUInt32LE(0);
  if (magic !== 0xfeedfacf) throw new Error(`Expected a thin 64-bit Mach-O: ${executable}`);
  const commands = bytes.readUInt32LE(16);
  let offset = 32;
  let found = false;
  for (let index = 0; index < commands; index++) {
    if (offset + 8 > bytes.length) throw new Error('Invalid Mach-O load commands.');
    const type = bytes.readUInt32LE(offset);
    const size = bytes.readUInt32LE(offset + 4);
    if (size < 8 || offset + size > bytes.length) throw new Error('Invalid Mach-O load command size.');
    if (type === 0x1b) {
      if (size !== 24 || found) throw new Error('Unexpected Mach-O UUID command.');
      Buffer.from(randomUUID().replaceAll('-', ''), 'hex').copy(bytes, offset + 8);
      found = true;
    }
    offset += size;
  }
  if (!found) throw new Error('Mach-O executable has no UUID.');
  fs.writeFileSync(executable, bytes);
  return executable;
}

module.exports = { assignUniqueMachOUuid };
