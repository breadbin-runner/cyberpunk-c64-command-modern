#!/usr/bin/env node
/* Finds names declared twice in the bundle's one shared script scope.
 *
 * Written after a new module brought its own parseSidHeader() while the app
 * already had one. Two function declarations with the same name are legal
 * JavaScript - the later one silently replaces the earlier - so nothing warns
 * and the wrong implementation simply runs. The symptom was a SID chip shown
 * as "not stated"; the cause took a while to find.
 *
 *   node patches/duplicate-check.cjs dist
 *
 * Only files that share a scope are compared: dist/*.js are all plain scripts
 * loaded into the same page.
 */
'use strict';
const ts = (() => { try { return require('typescript'); } catch { console.error('TypeScript fehlt: npm install --no-save typescript'); process.exit(2); } })();
const fs = require('fs');
const path = require('path');

const distDir = process.argv[2] || 'dist';
// editor.js runs in a window of its own, so it shares nothing with the app.
// AudioWorklet processors also execute in a separate global scope.
const SEPARATE_SCOPES = ['editor.js', 'vic-stereo.js'];

const files = fs.readdirSync(distDir)
  .filter(name => name.endsWith('.js') && !SEPARATE_SCOPES.includes(name))
  .map(name => path.join(distDir, name));

const declarations = new Map();
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS);
  for (const statement of source.statements) {
    const names = [];
    if (ts.isFunctionDeclaration(statement) && statement.name) names.push(statement.name.text);
    if (ts.isClassDeclaration(statement) && statement.name) names.push(statement.name.text);
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) names.push(declaration.name.text);
      }
    }
    for (const name of names) {
      const {line} = source.getLineAndCharacterOfPosition(statement.getStart(source));
      if (!declarations.has(name)) declarations.set(name, []);
      declarations.get(name).push(`${path.basename(file)}:${line + 1}`);
    }
  }
}

const duplicates = [...declarations].filter(([, places]) => places.length > 1);
for (const [name, places] of duplicates) {
  console.log(`${name} — declared at ${places.join(' and ')}; the later one wins silently`);
}
console.log(duplicates.length ? `${duplicates.length} duplicate name(s)` : 'no name is declared twice');
process.exit(duplicates.length ? 1 : 0);
