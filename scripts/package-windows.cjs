'use strict';
const { stageRuntime, copyManuals } = require('./packaging/runtime.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { packager } = require('@electron/packager');
const { windowsAddon, verifyWindowsAddon, verifyWindowsLan } = require('./windows-native.cjs');
const root = path.resolve(__dirname, '..');
const manifest = require('../package.json');
const { version } = manifest;
const out = process.env.COMMAND_WINDOWS_PACKAGE_OUT || path.join(root, 'release', 'v' + version);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
async function makePackage() {
  const addon = windowsAddon(root);
  const lan = verifyWindowsLan(path.join(root, 'native', 'build', 'Release', 'c64-windows-lan.exe'));
  const ff = path.join(root, 'release', 'ffmpeg-windows');
  const video = path.join(ff, 'ffmpeg.exe');
  const bytes = fs.readFileSync(video);
  if (
    bytes.length < 512 ||
    bytes.toString('ascii', 0, 2) !== 'MZ' ||
    bytes.readUInt16LE(bytes.readUInt32LE(60) + 4) !== 0x8664
  )
    throw Error('Windows x64 FFmpeg required. See BUILD.md.');
  if (
    hash(path.join(ff, 'ffmpeg-7.1.6.tar.xz')) !==
    'd1406dea139dba8b99409d78222272fe25fe30cc5dad7e11c70874f45e4ed17f'
  )
    throw Error('FFmpeg source mismatch.');
  const tmp = process.env.COMMAND_WINDOWS_PACKAGE_TMP || os.tmpdir();
  fs.mkdirSync(tmp, { recursive: true });
  const stage = fs.mkdtempSync(path.join(tmp, 'c64-windows-'));
  try {
    const runtime = stageRuntime(root, stage, 'win32');
    const [folder] = await packager({
      dir: runtime,
      out,
      name: 'Cyberpunk C64 Command',
      platform: 'win32',
      arch: 'x64',
      appVersion: version,
      buildVersion: version.includes('-beta.') ? version.replace('-beta.', '.') : version + '.0',
      electronVersion: manifest.devDependencies.electron,
      icon: path.join(root, 'assets', 'favicon.ico'),
      asar: { unpackDir: 'weltradio' },
      extraResource: [addon.file, lan.file],
      prune: false,
      overwrite: true,
      electronZipDir: process.env.COMMAND_ELECTRON_ZIP_DIR || undefined,
      tmpdir: stage,
      win32metadata: {
        CompanyName: 'Breadbin Runner',
        ProductName: manifest.productName,
        FileDescription: 'Cyberpunk C64 Command Modern',
      },
    });
    const { flipFuses, FuseVersion, FuseV1Options: f } = require('@electron/fuses');
    // Keep RunAsNode for the dedicated Live worker spawned with fork().
    await flipFuses(path.join(folder, 'Cyberpunk C64 Command.exe'), {
      version: FuseVersion.V1,
      [f.EnableNodeOptionsEnvironmentVariable]: false,
      [f.EnableNodeCliInspectArguments]: false,
      [f.EnableEmbeddedAsarIntegrityValidation]: true,
      [f.OnlyLoadAppFromAsar]: true,
      [f.GrantFileProtocolExtraPrivileges]: false,
    });
    const packaged = verifyWindowsAddon(path.join(folder, 'resources', 'native_ole_drop.node'));
    if (packaged.sha256 !== addon.sha256) throw Error('Packaged native module mismatch.');
    if (verifyWindowsLan(path.join(folder, 'resources', 'c64-windows-lan.exe')).sha256 !== lan.sha256)
      throw Error('Packaged Windows LAN helper mismatch.');
    const tools = path.join(folder, 'resources', 'ffmpeg');
    fs.mkdirSync(tools);
    for (const name of ['ffmpeg.exe', 'FFMPEG-LICENSE.txt', 'FFMPEG-BUILD.txt', 'ffmpeg-7.1.6.tar.xz']) {
      fs.copyFileSync(path.join(ff, name), path.join(tools, name));
      if (hash(path.join(tools, name)) !== hash(path.join(ff, name)))
        throw Error('FFmpeg packaging mismatch.');
    }
    fs.copyFileSync(
      path.join(root, 'scripts', 'build-ffmpeg-windows.sh'),
      path.join(tools, 'build-ffmpeg-windows.sh')
    );
    copyManuals(root, folder);
    for (const name of ['docs/Neuerungen-' + version + '.txt', 'THIRD-PARTY-NOTICES.md'])
      fs.copyFileSync(path.join(root, name), path.join(folder, path.basename(name)));
    fs.renameSync(path.join(folder, 'LICENSE'), path.join(folder, 'LICENSE.electron.txt'));
    fs.copyFileSync(path.join(root, 'LICENSE'), path.join(folder, 'LICENSE'));
    console.log('Packaged:', folder);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}
makePackage().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
