'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
function verifyWindowsAddon(file) {
  if (!fs.existsSync(file))
    throw Error(
      'Windows native addon is missing: ' +
        file +
        '. Compile the current source with Windows-Build.cmd or scripts/build-windows-drop.sh.'
    );
  const bytes = fs.readFileSync(file);
  if (bytes.length < 256 || bytes.toString('ascii', 0, 2) !== 'MZ')
    throw Error('The native addon is not a Windows PE binary.');
  const pe = bytes.readUInt32LE(0x3c);
  if (
    pe + 26 > bytes.length ||
    bytes.toString('ascii', pe, pe + 4) !== 'PE\0\0' ||
    bytes.readUInt16LE(pe + 4) !== 0x8664 ||
    bytes.readUInt16LE(pe + 24) !== 0x20b ||
    !(bytes.readUInt16LE(pe + 22) & 0x2000)
  )
    throw Error('The native addon must be a Windows x64 DLL.');
  return { file, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
}
function windowsAddon(root) {
  return verifyWindowsAddon(path.join(root, 'native', 'build', 'Release', 'native_ole_drop.node'));
}
function verifyWindowsLan(file) {
  const bytes = fs.readFileSync(file);
  const pe = bytes.length >= 256 ? bytes.readUInt32LE(60) : bytes.length;
  if (
    bytes.toString('ascii', 0, 2) !== 'MZ' ||
    pe + 26 > bytes.length ||
    bytes.toString('ascii', pe, pe + 4) !== 'PE\0\0' ||
    bytes.readUInt16LE(pe + 4) !== 0x8664 ||
    bytes.readUInt16LE(pe + 24) !== 0x20b ||
    (bytes.readUInt16LE(pe + 22) & 0x2002) !== 2 ||
    !bytes.includes('ResolveIpNetEntry2\0') ||
    !bytes.includes('GetBestInterfaceEx\0') ||
    !bytes.includes('GetBestRoute2\0')
  )
    throw Error('Expected the x64 Windows LAN helper. Rebuild both native targets.');
  return { file, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
}
module.exports = { verifyWindowsAddon, windowsAddon, verifyWindowsLan };
