#!/usr/bin/env node
/* Finds names the bundle uses that nothing in dist/ defines.
 *
 * Written after a patch removed a hook and left its call sites behind: the
 * syntax was valid, the tests passed, and the app died on first render with a
 * black window. node --check cannot see this, and neither can unit tests that
 * only exercise the extracted logic.
 *
 *   node patches/undefined-check.cjs dist
 *
 * Globals that genuinely come from elsewhere — React, the vendor bundles, the
 * preload bridge — are listed as known and ignored. Anything else is reported.
 */
const ts = (()=>{try{return require('typescript');}catch{console.error('TypeScript fehlt: npm install --no-save typescript');process.exit(2);}})();
const fs = require('fs');
const path = require('path');

const distDir = process.argv[2] || 'dist';
const KNOWN_GLOBALS = new Set([
  'React', 'ReactDOM', 'CommandI18n', 'Chart', 'JSZip',
  'appLocalStorage', 'appSessionStorage', 'desktopFetch', 'desktopSaveRemoteFile',
  'desktopUploadFile', 'createEmbeddedArtworkURL', 'c64Desktop',
]);

const files = fs.readdirSync(distDir).filter(name => name.endsWith('.js')).map(name => path.join(distDir, name));
if (!files.length) { console.error(`No .js files under ${distDir}`); process.exit(2); }

// Anything declared anywhere in dist counts as defined: the files share one scope.
const declared = new Set();
const declaration = /(?:^|\n)\s*(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g;
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  for (const match of text.matchAll(declaration)) declared.add(match[1]);
}

const program = ts.createProgram(files, {
  allowJs: true, checkJs: true, noEmit: true,
  target: ts.ScriptTarget.ES2022, lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
});

// The AudioWorklet scope is separate from the desktop page.
const workletGlobals = new Set(['AudioWorkletProcessor','currentTime','registerProcessor','sampleRate']);
const missing = new Map();
for (const diagnostic of ts.getPreEmitDiagnostics(program)) {
  if (diagnostic.code !== 2304) continue; // Cannot find name 'X'
  const name = /Cannot find name '([^']+)'/.exec(ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '))?.[1];
  if (path.basename(diagnostic.file.fileName)==='vic-stereo.js' && workletGlobals.has(name)) continue;
  if (!name || declared.has(name) || KNOWN_GLOBALS.has(name)) continue;
  const {line} = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
  if (!missing.has(name)) missing.set(name, []);
  missing.get(name).push(`${path.basename(diagnostic.file.fileName)}:${line + 1}`);
}

for (const [name, places] of missing) {
  console.log(`${name} — used at ${places.slice(0, 4).join(', ')}${places.length > 4 ? ` and ${places.length - 4} more` : ''}, defined nowhere`);
}
console.log(missing.size ? `${missing.size} undefined name(s)` : 'every name used is defined somewhere');
process.exit(missing.size ? 1 : 0);
