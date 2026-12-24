'use strict';
// Baut das Debian-Paket für Neonkern und andere Systeme ab Ubuntu 24.04 (x64). Braucht dpkg-deb.
const { stageRuntime } = require('./packaging/runtime.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { packager } = require('@electron/packager');
const { flipFuses, FuseVersion, FuseV1Options: f } = require('@electron/fuses');
const root = path.resolve(__dirname, '..');
const manifest = require('../package.json');
const { version } = manifest;
const id = 'cyberpunk-c64-command';
// Hochzählen, wenn dieselbe App-Version neu gepackt wird. Sonst bietet apt das Paket nicht als neuer an.
const revision = 1;
const out = path.join(root, 'release', 'v' + version);

// Die Geräte antworten von UDP-Port 64 auf die Suche und senden Bild und Ton an 11000 und 11001.
// Das Radioprogramm meldet sich über TCP 6467. ufw verwirft beides sonst. Offen nur für Heimnetze.
const firewall = action => `if command -v ufw >/dev/null; then
  for net in 192.168.0.0/16 10.0.0.0/8 172.16.0.0/12; do
    ufw ${action} proto udp from $net port 64 to any port 32768:60999 comment 'C64 Command'
    ufw ${action} proto udp from $net to any port 11000:11001 comment 'C64 Command'
    ufw ${action} proto tcp from $net to any port 6467 comment 'C64 Command'
  done >/dev/null 2>&1 || true
fi
`;
// Ubuntu erlaubt Programmen nur rund 200 KB Empfangspuffer. Das sind wenige Bilder und auf
// langsamen Rechnern gehen dann Teile des Livebilds verloren. Ein höherer Wert bleibt stehen.
const sysctl = `/usr/lib/sysctl.d/60-${id}.conf`;
const buffers = `[ "$(sysctl -n net.core.rmem_max)" -ge 4194304 ] || sysctl -q -p ${sysctl} || true
`;
// Alles Weitere, was Electron braucht, bringt GTK 3 mit.
const depends = [
  'ffmpeg',
  'iproute2',
  'iputils-arping',
  'libasound2t64 | libasound2',
  'libgbm1',
  'libgtk-3-0t64 | libgtk-3-0',
  'libnss3',
  'libsecret-1-0',
  'procps',
  'xdg-utils',
];

async function makePackage() {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-linux-'));
  try {
    const [built] = await packager({
      dir: stageRuntime(root, stage, 'linux'),
      out: path.join(stage, 'built'),
      name: manifest.productName,
      executableName: id,
      platform: 'linux',
      arch: 'x64',
      appVersion: version,
      electronVersion: manifest.devDependencies.electron,
      asar: { unpackDir: 'weltradio' },
      prune: false,
      electronZipDir: process.env.COMMAND_ELECTRON_ZIP_DIR || undefined,
    });
    // Keep RunAsNode for the dedicated Live worker spawned with fork().
    await flipFuses(path.join(built, id), {
      version: FuseVersion.V1,
      [f.EnableNodeOptionsEnvironmentVariable]: false,
      [f.EnableNodeCliInspectArguments]: false,
      [f.OnlyLoadAppFromAsar]: true,
      [f.GrantFileProtocolExtraPrivileges]: false,
    });
    fs.renameSync(path.join(built, 'LICENSE'), path.join(built, 'LICENSE.electron.txt'));
    for (const name of ['LICENSE', 'THIRD-PARTY-NOTICES.md'])
      fs.copyFileSync(path.join(root, name), path.join(built, name));
    // Die App spricht Deutsch und Englisch. Für alle anderen Sprachen nimmt Chromium Englisch.
    for (const name of fs.readdirSync(path.join(built, 'locales')))
      if (!['de.pak', 'en-US.pak'].includes(name)) fs.rmSync(path.join(built, 'locales', name));
    fs.chmodSync(built, 0o755);
    fs.chmodSync(path.join(built, 'chrome-sandbox'), 0o4755);

    const deb = path.join(stage, 'deb');
    const put = (name, text, mode = 0o644) => {
      const file = path.join(deb, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text, { mode });
    };
    put(
      `usr/share/applications/${id}.desktop`,
      `[Desktop Entry]
Type=Application
Name=C64 Command
GenericName=${manifest.productName}
Comment=Control the C64 Ultimate, manage disks and watch the live picture
Comment[de]=C64 Ultimate steuern, Disks verwalten und das Livebild ansehen
Exec=${id}
Icon=${id}
Categories=Utility;
StartupWMClass=${id}
`
    );
    put(sysctl.slice(1), 'net.core.rmem_max = 4194304\n');
    for (const size of [32, 64, 128, 256, 512])
      put(
        `usr/share/icons/hicolor/${size}x${size}/apps/${id}.png`,
        fs.readFileSync(path.join(root, 'assets', `icon-${size}.png`))
      );
    put(
      `usr/share/doc/${id}/copyright`,
      `${manifest.productName}, ${manifest.license}\nhttps://github.com/breadbin-runner/cyberpunk-c64-command-modern\nLicences: /opt/${id}/LICENSE, THIRD-PARTY-NOTICES.md, LICENSE.electron.txt and LICENSES.chromium.html\n`
    );
    fs.mkdirSync(path.join(deb, 'usr', 'bin'));
    fs.symlinkSync(`/opt/${id}/${id}`, path.join(deb, 'usr', 'bin', id));
    fs.mkdirSync(path.join(deb, 'opt'));
    fs.renameSync(built, path.join(deb, 'opt', id));
    const [size] = execFileSync('du', ['-sk', deb], { encoding: 'utf8' }).split('\t');
    put(
      'DEBIAN/control',
      `Package: ${id}
Version: ${version.replace('-', '~')}-${revision}
Architecture: amd64
Maintainer: Breadbin Runner <breadbin-runner@users.noreply.github.com>
Installed-Size: ${size}
Depends: ${depends.join(', ')}
Section: utils
Priority: optional
Homepage: https://github.com/breadbin-runner/cyberpunk-c64-command-modern
Description: Desktop tools for the C64 Ultimate
 Disk workshop, file transfers, live picture, device control and world radio.
 An unofficial community project, not affiliated with Commodore.
`
    );
    put('DEBIAN/postinst', `#!/bin/sh\nset -e\n[ "$1" = configure ] || exit 0\n${buffers}${firewall('allow')}`, 0o755);
    put('DEBIAN/postrm', `#!/bin/sh\nset -e\n[ "$1" = remove ] || exit 0\n${firewall('delete allow')}`, 0o755);

    fs.mkdirSync(out, { recursive: true });
    const target = path.join(out, `Cyberpunk-C64-Command-Modern-${version}-Linux-x64.deb`);
    execFileSync('dpkg-deb', ['--build', '--root-owner-group', '-Zxz', deb, target], { stdio: 'inherit' });
    console.log('Packaged:', target);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}
makePackage().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
