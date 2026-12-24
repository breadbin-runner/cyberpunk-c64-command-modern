'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { collectPackage, generateList } = require('./generate-windows-uninstall-list.cjs');
const { verifyWindowsAddon, verifyWindowsLan } = require('./windows-native.cjs');

const root = path.resolve(__dirname, '..');
const version = require('../package.json').version;
const installerRevision = 12;
const { buildDialogs } = require('./windows-modern/dialogs.cjs');
const parts = /^(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?$/.exec(version);
if (!parts) throw new Error(`Unsupported Windows version: ${version}`);
const fileVersion = [...parts.slice(1, 4), parts[4] || '0'].join('.');
const release = path.join(root, 'release', `v${version}`);
const appDir = process.env.COMMAND_WINDOWS_APP_DIR || path.join(release, 'Cyberpunk C64 Command-win32-x64');
const uninstallList = path.join(release, 'windows-uninstall-files.nsh');
const output = path.join(release, `Cyberpunk-C64-Command-${version}-Windows-x64-Setup.exe`);
const temporary = `${output}.partial`;
const icon = path.join(root, 'assets', 'favicon.ico');
if (/[\$"\r\n]/.test(root)) throw new Error('NSIS build path contains unsupported characters');

const inventory = collectPackage(appDir);
const nativeLan = verifyWindowsLan(path.join(appDir, 'resources', 'c64-windows-lan.exe'));
const nativeAddon = verifyWindowsAddon(path.join(appDir, 'resources', 'native_ole_drop.node'));
for (const manual of ['Anleitung-Cyberpunk-C64-Command-DE.pdf', 'Manual-Cyberpunk-C64-Command-EN.pdf']) {
  if (!inventory.files.includes(manual)) throw new Error(`Required installer manual missing: ${manual}`);
}
if (!inventory.files.includes(`Neuerungen-${version}.txt`))
  throw Error('Required release notes are missing.');
fs.writeFileSync(uninstallList, generateList(inventory));
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const payload = Object.fromEntries(
  inventory.files.map(file => [file.replaceAll('\\', '/'), hash(path.join(appDir, ...file.split('\\')))])
);

const installManifest = path.join(release, 'windows-install-manifest.json');
fs.writeFileSync(installManifest, JSON.stringify({ version, files: payload }, null, 2) + '\n');

const ui = path.join(release, 'modern-dialogs.bin');
const artwork = path.join(__dirname, 'windows-modern', 'modern.bmp');
const displayVersion =
  parts[1] +
  '.' +
  parts[2] +
  (parts[3] === '0' ? '' : '.' + parts[3]) +
  (parts[4] ? ' BETA ' + parts[4] : '');
fs.writeFileSync(ui, buildDialogs());
const nsis = process.env.MAKENSIS || 'makensis';
const option = process.platform === 'win32' ? '/' : '-';
try {
  const build = spawnSync(
    nsis,
    [
      `${option}NOCONFIG`,
      `${option}WX`,
      `${option}V3`,
      // Ohne diese Angabe liest makensis die Texte unter Windows nicht als UTF-8.
      `${option}INPUTCHARSET`,
      'UTF8',
      `${option}DAPP_DIR=${appDir}`,
      `${option}DOUTPUT_FILE=${temporary}`,
      `${option}DAPP_ICON=${icon}`,
      `${option}DUNINSTALL_FILE_LIST=${uninstallList}`,
      `${option}DAPP_VERSION=${version}`,
      `${option}DINSTALLER_REVISION=${installerRevision}`,
      `${option}DAPP_FILE_VERSION=${fileVersion}`,
      `${option}DINSTALL_MANIFEST=${installManifest}`,
      `${option}DLEGACY_MANIFEST=${path.join(root, 'scripts', 'legacy-windows-3.12.1.json')}`,
      `${option}DDESKTOP_REMOVE_SCRIPT=${path.join(root, 'scripts', 'windows-remove-desktop-shortcut.ps1')}`,
      `${option}DTRANSACTION_SCRIPT=${path.join(root, 'scripts', 'windows-install-transaction.ps1')}`,
      `${option}DMODERN_UI=${ui}`,
      `${option}DMODERN_ART=${artwork}`,
      `${option}DMODERN_VERSION=${displayVersion}`,
      path.join(__dirname, 'windows-installer.nsi'),
    ],
    { stdio: 'inherit' }
  );
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error(`NSIS failed (status ${build.status}, signal ${build.signal})`);
  for (const [file, expected] of Object.entries(payload)) {
    if (hash(path.join(appDir, ...file.split('/'))) !== expected)
      throw new Error(`Package changed while building: ${file}`);
  }
  fs.renameSync(temporary, output);
  const sha256 = hash(output);
  fs.writeFileSync(`${output}.sha256`, `${sha256}  ${path.basename(output)}\n`);
  fs.writeFileSync(
    path.join(release, `installer-r${installerRevision}-audit.json`),
    JSON.stringify(
      {
        appVersion: version,
        installerRevision,
        modern: { displayVersion, artworkSha256: hash(artwork), dialogsSha256: hash(ui) },
        installer: path.basename(output),
        sha256,
        payload,
        nativeWindowsTested: false,
        nativeLan: { bytes: nativeLan.bytes, sha256: nativeLan.sha256 },
        nativeAddon: { bytes: nativeAddon.bytes, sha256: nativeAddon.sha256 },
      },
      null,
      2
    ) + '\n'
  );
  console.log(`Built installer r${installerRevision}: ${output}\nSHA-256: ${sha256}`);
} finally {
  // Only a temporary build output is removed, never an installed app directory.
  fs.rmSync(temporary, { force: true });
}
