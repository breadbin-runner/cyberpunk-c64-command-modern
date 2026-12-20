'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');

// Nur explizit angegebene lokale Dateien übernehmen. Es gibt keinen Download
// beim App-Start. Selbst gebaute Decoder können weiterhin direkt abgelegt werden.
const files = [
  [
    'Apple-Silicon/ffmpeg',
    'weltradio/ffmpeg',
    'd96b05d5e7354c1b9fc307ac22c95e9361ce7d77eac199fb59524e86c4c30258',
  ],
  [
    'ffmpeg.exe',
    'release/ffmpeg-windows/ffmpeg.exe',
    '7f198e01109e4b11776fbf877aa66e21707e4ec9178a54c3dfc6bf0acafd94c8',
  ],
  [
    'FFMPEG-BUILD.txt',
    'release/ffmpeg-windows/FFMPEG-BUILD.txt',
    '01806645122cc063c05212d60afccb97566d78bd3960e0f5f6568bbd09c07f6e',
  ],
  [
    'FFMPEG-LICENSE.txt',
    'release/ffmpeg-windows/FFMPEG-LICENSE.txt',
    '246041b6ecf9bc32d718a62c57877c78b5eb397b6467e74ed7ae2626ab189c30',
  ],
  [
    'ffmpeg-7.1.6.tar.xz',
    'release/ffmpeg-windows/ffmpeg-7.1.6.tar.xz',
    'd1406dea139dba8b99409d78222272fe25fe30cc5dad7e11c70874f45e4ed17f',
  ],
];

function prepareFfmpeg(folder, destination = root) {
  if (!folder) throw Error('Bitte den entpackten Ordner FFmpeg angeben. Siehe BUILD.md.');
  // Erst alle Prüfsummen vergleichen. Eine fremde lokale Version bleibt erhalten.
  const verified = files.map(([source, target, expected]) => {
    const data = fs.readFileSync(path.resolve(folder, source));
    if (crypto.createHash('sha256').update(data).digest('hex') !== expected)
      throw Error('Falsche Prüfsumme für ' + source);
    const file = path.join(destination, target);
    if (fs.existsSync(file) && (fs.lstatSync(file).isSymbolicLink() || !data.equals(fs.readFileSync(file)))) {
      throw Error('Andere lokale Datei vorhanden. Bitte zuerst sichern und verschieben — ' + target);
    }
    return { file, data };
  });
  for (const { file, data } of verified) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!fs.existsSync(file)) fs.writeFileSync(file, data, { flag: 'wx' });
  }
  if (process.platform !== 'win32') fs.chmodSync(verified[0].file, 0o755);
}

if (require.main === module) {
  try {
    prepareFfmpeg(process.argv[2]);
    console.log('FFmpeg für Apple Silicon und Windows x64 geprüft und vorbereitet.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { prepareFfmpeg };
