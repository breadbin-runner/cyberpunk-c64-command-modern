'use strict';
const { stageRuntime, copyManuals } = require('./packaging/runtime.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { packager } = require('@electron/packager');
const { assignUniqueMachOUuid } = require('./unique-macho-uuid.cjs');
const { cleanMacMetadata } = require('./clean-mac-metadata.cjs');
const root = path.resolve(__dirname, '..');
const manifest = require('../package.json');

async function makePackage() {
  const arch = process.env.COMMAND_MAC_ARCH || 'arm64';
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-modern-package-'));
  const release = process.env.COMMAND_RELEASE_DIR
    ? path.resolve(process.env.COMMAND_RELEASE_DIR)
    : path.join(root, 'release', 'v' + manifest.version);
  fs.mkdirSync(release, { recursive: true });
  try {
    const runtime = stageRuntime(root, stage, 'darwin');
    const [folder] = await packager({
      dir: runtime,
      out: path.join(stage, 'built'),
      name: manifest.productName,
      platform: 'darwin',
      arch,
      appBundleId: 'local.c64.cyberpunk-command',
      appVersion: manifest.version,
      buildVersion: manifest.version,
      electronVersion: manifest.devDependencies.electron,
      icon: path.join(root, 'assets', 'AppIcon.icns'),
      asar: { unpackDir: 'weltradio' },
      prune: false,
      electronZipDir: process.env.COMMAND_ELECTRON_ZIP_DIR || undefined,
      extendInfo: {
        NSLocalNetworkUsageDescription:
          'Find your C64 Ultimate and connect to its file, radio and remote-control services.',
      },
    });
    const app = path.join(folder, manifest.productName + '.app');
    fs.renameSync(path.join(folder, 'LICENSE'), path.join(folder, 'LICENSE.electron.txt'));
    fs.copyFileSync(path.join(root, 'LICENSE'), path.join(folder, 'LICENSE'));
    const chromiumNotices = path.join(folder, 'LICENSES.chromium.html');
    if (fs.existsSync(chromiumNotices))
      fs.renameSync(chromiumNotices, path.join(app, 'Contents', 'Resources', 'LICENSES.chromium.html'));
    fs.rmSync(path.join(folder, 'version'), { force: true });
    // Keep an extra copy beside the app so both guides are readable before installation.
    copyManuals(root, folder);
    fs.copyFileSync(path.join(root, 'NIGHT-SHIFT.d64'), path.join(folder, 'NIGHT-SHIFT.d64'));
    const encoder = path.join(app, 'Contents', 'Resources', 'vic-capture');
    execFileSync(
      '/usr/bin/swiftc',
      [
        '-O',
        '-target',
        (arch === 'x64' ? 'x86_64' : 'arm64') + '-apple-macosx12.0',
        path.join(root, 'native', 'VicCapture.swift'),
        '-o',
        encoder,
      ],
      { stdio: 'inherit' }
    );
    execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', '--timestamp=none', encoder]);
    assignUniqueMachOUuid(app);
    cleanMacMetadata(app);
    execFileSync(
      '/usr/bin/codesign',
      [
        '--force',
        '--deep',
        '--sign',
        '-',
        '--preserve-metadata=entitlements,flags,runtime',
        '--timestamp=none',
        app,
      ],
      { stdio: 'inherit' }
    );
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app]);
    const name =
      'Cyberpunk-C64-Command-Modern-' +
      manifest.version +
      '-macOS-' +
      (arch === 'arm64' ? 'Apple-Silicon' : 'Intel') +
      '.zip';
    const zip = path.join(stage, name);
    execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', '--norsrc', '--noextattr', folder, zip]);
    fs.copyFileSync(zip, path.join(release, name + '.tmp'));
    fs.renameSync(path.join(release, name + '.tmp'), path.join(release, name));
    console.log(path.join(release, name));
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

makePackage().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
