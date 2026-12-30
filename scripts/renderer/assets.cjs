'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Alle Pfade links beziehen sich auf das Projekt, rechts auf die fertige Oberfläche.
function copyAssets(root, dist, { bundledFont, fontFile }) {
  const copy = (from, to = from) => fs.copyFileSync(path.join(root, from), path.join(dist, to));
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(dist, 'vendor'), { recursive: true });
  for (const file of [
    'Command-Latin.woff2',
    'Command-German.woff2',
    'Command-Latin-LICENSE.txt',
    'favicon.ico',
    'breadbin-runner.jpg',
    'sid-unassigned.png',
    'design-editor-icon.svg',
    'neon-skyline.svg',
    'sid-motifs-15.png',
  ])
    copy('assets/' + file);
  for (const size of [16, 32, 64, 128, 180, 192, 256, 512, 1024]) copy('assets/icon-' + size + '.png');
  for (const name of fs.readdirSync(path.join(root, 'assets'))) {
    if (/^modern-[a-z-]+\.png$/.test(name)) copy('assets/' + name);
  }
  copy('assets/examples/SID-Check.sid', 'assets/SID-Check.sid');
  fs.cpSync(path.join(root, 'assets', 'originals'), path.join(dist, 'assets', 'originals'), {
    recursive: true,
  });
  for (const scene of ['arcade', 'space', 'cyberpunk', 'dungeon', 'high-score']) {
    fs.copyFileSync(
      path.join(root, 'assets', `sid-scene-${scene}.png`),
      path.join(dist, 'assets', `sid-scene-${scene}.png`)
    );
  }
  if (bundledFont) {
    fs.copyFileSync(path.join(root, 'assets', fontFile), path.join(dist, 'assets', fontFile));
    fs.copyFileSync(
      path.join(root, 'assets', 'license.txt'),
      path.join(dist, 'assets', 'C64-FONT-LICENSE.txt')
    );
  }
  fs.cpSync(path.join(root, 'vendor/libsidplayfp-wasm/dist'), path.join(dist, 'sid-engine'), {
    recursive: true,
  });
  fs.copyFileSync(path.join(root, 'src/sid/sid-worker.mjs'), path.join(dist, 'sid-worker.mjs'));
  fs.copyFileSync(path.join(root, 'src/live/vic-stereo.js'), path.join(dist, 'vic-stereo.js'));
  fs.copyFileSync(
    path.join(root, 'node_modules/react/umd/react.production.min.js'),
    path.join(dist, 'vendor/react.js')
  );
  fs.copyFileSync(
    path.join(root, 'node_modules/react-dom/umd/react-dom.production.min.js'),
    path.join(dist, 'vendor/react-dom.js')
  );
  const licenseDirectory = path.join(dist, 'licenses');
  fs.mkdirSync(licenseDirectory, { recursive: true });
  for (const [packageName, sourceName] of [
    ['react', 'LICENSE'],
    ['react-dom', 'LICENSE'],
    ['basic-ftp', 'LICENSE.txt'],
    ['tailwindcss', 'LICENSE'],
  ]) {
    fs.copyFileSync(
      path.join(root, 'node_modules', packageName, sourceName),
      path.join(licenseDirectory, `${packageName}-LICENSE.txt`)
    );
  }
  fs.copyFileSync(path.join(root, 'src/files/transfer-mini.html'), path.join(dist, 'transfer-mini.html'));
  fs.copyFileSync(path.join(root, 'src/update/update.html'), path.join(dist, 'update.html'));
  fs.copyFileSync(path.join(root, 'src/desktop/start-scene.js'), path.join(dist, 'startup.js'));
  for (const name of ['os', 'studio', 'pcm', 'radio']) {
    fs.copyFileSync(
      path.join(root, 'assets/neonhafen', name + '.png'),
      path.join(dist, 'assets', 'neon-' + name + '.png')
    );
  }
  fs.copyFileSync(
    path.join(root, 'assets/command-os/command-os.png'),
    path.join(dist, 'assets/command-os.png')
  );
}
module.exports = { copyAssets };
