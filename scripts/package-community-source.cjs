'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { zipSync } = require('fflate');
const { readPrivateNeedles, hasPrivateData } = require('./private-needles.cjs');
const { version } = require('../package.json');
const root = path.resolve(__dirname, '..');

// Nur diese Projektteile sind für Entwickler bestimmt. Die großen Downloads
// und alle lokal erzeugten App-Pakete bleiben außerhalb der ZIP-Datei.
const projectFiles = [
  '.github',
  '.gitignore',
  '.gitattributes',
  '.nvmrc',
  '.editorconfig',
  '.prettierrc.json',
  '.prettierignore',
  'package.json',
  'package-lock.json',
  'README.md',
  'BUILD.md',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'SUPPORT.md',
  'LICENSE',
  'THIRD-PARTY-NOTICES.md',
  'RELEASE-CHECKLIST.md',
  'WINDOWS-TEST.md',
  'Windows-Build.cmd',
  'Mac-Build.command',
  'NIGHT-SHIFT.d64',
  'src',
  'source',
  'scripts',
  'assets',
  'docs',
  'native',
  'patches',
  'test',
  'vendor',
  'weltradio',
];

function includeSource(relative) {
  const [top, ...parts] = relative.split('/');
  if (!projectFiles.includes(top)) return false;
  if (
    parts.some(
      part =>
        part.startsWith('.') || ['node_modules', '__pycache__', 'results', 'packager-tmp'].includes(part)
    )
  )
    return false;
  if (/^(native\/build|weltradio\/ffmpeg)(\/|$)/i.test(relative)) return false;
  if (/(^|\/)(credentials\.enc|install-counter[^/]*|live-wifi-[^/]*)\.json$/i.test(relative)) return false;
  return !/(Thumbs\.db|Desktop\.ini|\.(exe|node|dll|log|tmp|pyc|pfx|p12|key|pem|dmg|zip))$/i.test(relative);
}

function collectSource(rootDir, privateTerms) {
  const entries = {};
  function visit(relative) {
    if (!includeSource(relative)) return;
    const file = path.join(rootDir, relative);
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) throw Error('Symbolischer Link im Quellordner — ' + relative);
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(file).sort()) visit(relative + '/' + name);
      return;
    }
    if (!stat.isFile()) throw Error('Unbekannter Dateityp — ' + relative);
    const data = fs.readFileSync(file);
    if (hasPrivateData(data, privateTerms)) throw Error('Privater Suchbegriff in ' + relative);

    // Ausführbare Shell-Skripte auch beim Packen unter Windows erhalten.
    const mode = /\.(command|sh)$/.test(relative) ? 0o100755 : 0o100644;
    entries['Cyberpunk-C64-Command-Modern/' + relative] = [
      data,
      {
        os: 3,
        attrs: mode << 16,
        mtime: new Date(2000, 0, 1),
      },
    ];
  }
  for (const name of projectFiles) visit(name);
  return entries;
}

function exportSource() {
  const entries = collectSource(root, readPrivateNeedles());
  const release = process.env.COMMAND_RELEASE_DIR
    ? path.resolve(process.env.COMMAND_RELEASE_DIR)
    : path.join(root, 'release', 'v' + version);
  fs.mkdirSync(release, { recursive: true });
  const file = path.join(release, 'Cyberpunk-C64-Command-Modern-' + version + '-Source.zip');
  fs.writeFileSync(file + '.tmp', zipSync(entries, { level: 6 }));
  fs.renameSync(file + '.tmp', file);
  console.log(Object.keys(entries).length + ' Dateien in ' + file);
}
if (require.main === module) exportSource();
module.exports = { includeSource, collectSource };
