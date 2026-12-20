'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs');
const babel = require('@babel/core'),
  i18n = require('../src/i18n/runtime.cjs');
const path = require('node:path'),
  crypto = require('node:crypto');
test('paired interface messages exist in both catalogs, are referenced and preserve their exact translations', () => {
  const pairs = require('../src/i18n/pairs.json'),
    used = new Set();
  for (const [directory, extension] of [
    ['src', /\.(?:jsx|js)$/],
    ['scripts', /\.cjs$/],
  ]) {
    for (const name of fs
      .readdirSync(path.join(__dirname, '..', directory), { recursive: true })
      .filter(name => extension.test(name))) {
      const source = fs.readFileSync(path.join(__dirname, '..', directory, name), 'utf8');
      for (const match of source.matchAll(/CommandI18n\.message\(['"](pair\.[a-f0-9]{12})['"]/g))
        used.add(match[1]);
    }
  }
  assert.deepEqual(
    [...used].filter(id => !Object.hasOwn(pairs, id)),
    []
  );
  assert.deepEqual(
    Object.keys(pairs).filter(id => !used.has(id)),
    []
  );
  for (const [id, pair] of Object.entries(pairs)) {
    assert.equal(
      id,
      'pair.' +
        crypto
          .createHash('sha256')
          .update(JSON.stringify([pair.de, pair.en]))
          .digest('hex')
          .slice(0, 12)
    );
    assert.equal(i18n.message(id, 'de'), pair.de);
    assert.equal(i18n.message(id, 'en'), pair.en);
  }
});
test('known backend errors follow the interface language without changing unknown details', () => {
  const errors = require('../src/i18n/backend-errors.json');
  for (const [german, english] of Object.entries(errors)) {
    assert.equal(i18n.error(german, 'de'), german);
    assert.equal(i18n.error(german, 'en'), english);
    assert.equal(i18n.error(`Error invoking remote method 'c64:test': Error: ${german}`, 'en'), english);
  }
  assert.equal(i18n.error('Device says: example', 'en'), 'Device says: example');
  i18n.setLanguage('en');
  assert.equal(i18n.error('Invalid connection.', 'de'), 'Ungültige Verbindung.');
});
test('literal German backend errors have catalog translations and no unused error translations remain', () => {
  const errors = require('../src/i18n/backend-errors.json'),
    files = fs
      .readdirSync(path.join(__dirname, '../src'), { recursive: true })
      .filter(name => name.endsWith('.cjs'));
  const all = files.map(name => fs.readFileSync(path.join(__dirname, '../src', name), 'utf8')).join('\n'),
    missing = [];
  for (const name of files) {
    const source = fs.readFileSync(path.join(__dirname, '../src', name), 'utf8');
    const ast = babel.parseSync(source, {
      configFile: false,
      babelrc: false,
      parserOpts: { sourceType: 'unambiguous' },
    });
    const inspect = p => {
      const node = p.node;
      if (
        node.callee.type !== 'Identifier' ||
        node.callee.name !== 'Error' ||
        node.arguments[0]?.type !== 'StringLiteral'
      )
        return;
      const value = node.arguments[0].value;
      if (
        (/[äöüßÄÖÜ]/.test(value) ||
          /^(?:Der |Die |Das |Eine |Ein |Kein |Keine |Beende |Stelle |Starte |Weltradio |Ungueltig|Unbekanntes |DMA bereits|DMA Zeit|Audio-Stream)/.test(
            value
          )) &&
        !Object.hasOwn(errors, value)
      )
        missing.push(name + ': ' + value);
    };
    babel.traverse(ast, { CallExpression: inspect, NewExpression: inspect });
  }
  assert.deepEqual(missing, []);
  assert.deepEqual(
    Object.keys(errors).filter(value => !all.includes(value)),
    []
  );
});
test('literal paired texts on the startup, setup, settings and about screens have catalog entries', () => {
  const known = new Set(Object.values(i18n.catalog.en).map(value => value.toLowerCase()));
  const missing = [];
  for (const name of [
    'desktop/first-run.jsx',
    'desktop/settings-panel.jsx',
    'desktop/about-panel.jsx',
    'desktop/start-scene.js',
  ]) {
    const source = fs.readFileSync(require('node:path').join(__dirname, '../src', name), 'utf8');
    const ast = babel.parseSync(source, {
      configFile: false,
      babelrc: false,
      parserOpts: { plugins: ['jsx'] },
    });
    babel.traverse(ast, {
      CallExpression(p) {
        const node = p.node;
        if (
          !['catalogText', 't', 'label'].includes(node.callee.name) ||
          node.arguments.length !== 2 ||
          !node.arguments.every(arg => arg.type === 'StringLiteral')
        )
          return;
        const english = node.arguments[1].value;
        if (!known.has(english.toLowerCase())) missing.push(name + ': ' + english);
      },
    });
  }
  assert.deepEqual(missing, []);
  assert.equal(i18n.pair('Überspringen', 'Skip', 'de'), 'Überspringen');
  assert.equal(i18n.pair('Überspringen', 'Skip', 'en'), 'Skip');
  assert.equal(i18n.pair('Über die App', 'About this app', 'de'), 'Über die App');
});
