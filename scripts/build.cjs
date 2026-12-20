'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const babel = require('@babel/core');
const postcss = require('postcss');
const tailwind = require('tailwindcss');
const root = path.resolve(__dirname, '..');
const sourceFile = path.join(root, 'source', 'original.html');
const dist = path.join(root, 'dist');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');

const { readOriginal } = require('./renderer/original.cjs');
const { adaptRenderer } = require('./renderer/adapt.cjs');
const { copyAssets } = require('./renderer/assets.cjs');
const { writePages } = require('./renderer/pages.cjs');
const localize = require('./localize.cjs');

async function build() {
  const { html, originalSource, storage } = readOriginal(sourceFile);
  const desktop = adaptRenderer(root, originalSource);
  localize.catalog();
  const source = localize.transform(desktop.source);

  fs.mkdirSync(dist, { recursive: true });
  copyAssets(root, dist, desktop);
  const startScene = writePages(root, dist, desktop);
  const transformed = babel.transformSync(source, {
    presets: [[require.resolve('@babel/preset-react'), { runtime: 'classic' }]],
    sourceType: 'script',
    babelrc: false,
    configFile: false,
    comments: true,
    compact: false,
  });
  require('./check-render-initialization.cjs')(transformed.code);
  fs.writeFileSync(path.join(dist, 'app.js'), transformed.code + '\n');
  fs.writeFileSync(path.join(dist, 'storage.js'), storage + '\n');
  const css = await postcss([
    tailwind({ content: [{ raw: source, extension: 'jsx' }], theme: { extend: {} }, plugins: [] }),
  ]).process('@tailwind base;\n@tailwind components;\n@tailwind utilities;', { from: undefined });
  fs.writeFileSync(path.join(dist, 'utilities.css'), css.css);

  // Die beiden JSX-Zwischenstände helfen bei der Fehlersuche und bleiben lokal.
  fs.writeFileSync(path.join(dist, 'adapted-source.jsx'), source);
  fs.writeFileSync(path.join(dist, 'canonical-source.jsx'), desktop.source);
  fs.writeFileSync(
    path.join(dist, 'build-manifest.json'),
    JSON.stringify(
      {
        sourceSha256: sha(html),
        originalJsSha256: sha(originalSource),
        adaptedJsSha256: sha(source),
        startSceneSha256: sha(startScene),
        compiledJsSha256: sha(transformed.code + '\n'),
        version: require('../package.json').version,
        bundledFont: desktop.bundledFont,
        adaptation: 'Modern desktop controls, original device photography and a first-paint launch scene.',
      },
      null,
      2
    ) + '\n'
  );
  console.log(`Built offline renderer. Original HTML SHA-256: ${sha(html)}`);
}
build().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
