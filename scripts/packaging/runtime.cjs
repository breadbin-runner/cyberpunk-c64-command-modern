'use strict';

const fs = require('node:fs');
const path = require('node:path');
const manifest = require('../../package.json');

const manuals = ['Anleitung-Cyberpunk-C64-Command-DE.pdf', 'Manual-Cyberpunk-C64-Command-EN.pdf'];

// Alle Plattformen bekommen dieselbe Oberfläche. Nur für den Bau benötigte
// Zwischenstände und lokale Daten dürfen nicht im Programmarchiv landen.
function includeInRuntime(relative, platform) {
  const name = path.posix.basename(relative);
  if (name.startsWith('.') || name.endsWith('.map') || name.endsWith('.log')) return false;
  if (['dist/canonical-source.jsx', 'dist/adapted-source.jsx', 'weltradio/test'].includes(relative))
    return false;
  if (relative === 'src/windows/native-archive-drop.ps1') return false;
  if (platform !== 'win32' && relative === 'src/windows/windows-ole-drop.cjs') return false;
  if (platform === 'darwin') return true;

  // Unter Windows liegen Decoder und Lizenz separat in resources/ffmpeg. Unter Linux liefert sie die Distribution.
  return !['weltradio/ffmpeg', 'weltradio/FFMPEG-LICENSE.txt', 'weltradio/FFMPEG-BUILD.txt'].includes(
    relative
  );
}

function stageRuntime(root, stage, platform) {
  if (!['darwin', 'win32', 'linux'].includes(platform)) throw Error('Unbekannte Zielplattform');
  if (platform === 'darwin') {
    try {
      fs.accessSync(path.join(root, 'weltradio', 'ffmpeg'), fs.constants.X_OK);
    } catch {
      throw Error('FFmpeg für Apple Silicon fehlt oder ist nicht ausführbar. Siehe BUILD.md.');
    }
  }

  const runtime = path.join(stage, 'runtime');
  fs.mkdirSync(runtime);
  const files = [
    'package.json',
    'LICENSE',
    'THIRD-PARTY-NOTICES.md',
    'src',
    'dist',
    'weltradio',
    'docs/PCM-REU-STUDIO.md',
    'docs/PCM-REU-PLAYER.md',
    'docs/PCM-PROJECT-FORMAT.md',
    ...manuals.map(name => 'docs/pdf/' + name),
    ...Object.keys(manifest.dependencies).map(name => 'node_modules/' + name),
  ];
  for (const name of files) {
    fs.cpSync(path.join(root, name), path.join(runtime, name), {
      recursive: true,
      filter(file) {
        const relative = path.relative(root, file).split(path.sep).join('/');
        if (fs.lstatSync(file).isSymbolicLink()) throw Error('Unerwarteter symbolischer Link in ' + relative);
        return includeInRuntime(relative, platform);
      },
    });
  }
  return runtime;
}

function copyManuals(root, folder) {
  for (const name of manuals) fs.copyFileSync(path.join(root, 'docs', 'pdf', name), path.join(folder, name));
}

module.exports = { stageRuntime, copyManuals, includeInRuntime };
