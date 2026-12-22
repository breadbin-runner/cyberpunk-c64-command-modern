'use strict';
// Neonkern legt sein Aussehen in ~/.config/neonkern.json ab. Die App übernimmt daraus
// Akzentfarbe und Scanlines und folgt einer Änderung, solange sie läuft.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ACCENTS = {
  cyan: '#00e5ff',
  magenta: '#ff2a8a',
  yellow: '#fcee0a',
  green: '#39ff7a',
  violet: '#b47cff',
};
// Schriften von Neonkern für alles, was in der App nur „serifenlos“ oder „Festbreite“ verlangt.
const FONTS = { sansSerif: 'Inter', monospace: 'JetBrains Mono' };
const isNeonkern = (exists = fs.existsSync) => exists('/usr/lib/neonkern/nk.py');
const lookFile = (env = process.env) =>
  path.join(env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'neonkern.json');

function readLook(file = lookFile()) {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8')) || {};
  } catch {} // Ohne gespeicherte Auswahl gilt das Aussehen einer frischen Installation.
  const name = Object.hasOwn(ACCENTS, saved.accent) ? saved.accent : 'cyan';
  // Magenta liegt zu nah am üblichen Warnton. Neonkern nimmt dann Gelb.
  return {
    accent: ACCENTS[name],
    hot: name === 'magenta' ? ACCENTS.yellow : '#ff2a6d',
    scanlines: saved.scanlines !== false,
  };
}

// Neonkern ersetzt die Datei beim Speichern. Deshalb beobachtet die App den Ordner.
function watchLook(onChange, file = lookFile()) {
  let last = JSON.stringify(readLook(file)),
    timer;
  const check = () => {
    const look = readLook(file),
      next = JSON.stringify(look);
    if (next === last) return;
    last = next;
    onChange(look);
  };
  try {
    const watcher = fs.watch(path.dirname(file), (_event, name) => {
      if (name && name !== path.basename(file)) return;
      clearTimeout(timer);
      timer = setTimeout(check, 60);
    });
    watcher.on('error', () => {});
    return () => {
      clearTimeout(timer);
      watcher.close();
    };
  } catch {
    return () => {};
  }
}

// Neonkern lädt und installiert neue Versionen selbst. Sonst hilft die Seite mit den Paketen.
function openUpdates(openPage, { exists = fs.existsSync, start = spawn } = {}) {
  const loader = '/usr/bin/neonkern-c64';
  if (!exists(loader)) return openPage();
  const child = start(loader, [], { detached: true, stdio: 'ignore' });
  child.on('error', openPage);
  child.unref();
}
module.exports = { ACCENTS, FONTS, isNeonkern, lookFile, openUpdates, readLook, watchLook };
