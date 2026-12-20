'use strict';
const fs = require('node:fs');

// Beide Skripte kommen aus der mitgelieferten HTML-Fassung. Ein fehlender
// Abschnitt muss beim Bauen auffallen, bevor das Desktopfenster geöffnet wird.
function readOriginal(sourceFile) {
  const html = fs.readFileSync(sourceFile, 'utf8');
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];

  const originalSource = scripts.find(m => m[1].includes('text/babel'))?.[2];
  const storage = scripts.find(m => m[2].includes('function createSettingsStore'))?.[2];
  if (!originalSource || !storage)
    throw Error('In source/original.html fehlt die Oberfläche oder der Einstellungsspeicher.');
  return { html, originalSource, storage };
}
module.exports = { readOriginal };
