'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Diese Seiten, Worker und Brücken laufen unabhängig vom React-Hauptfenster.
function writePages(root, dist, { fontSource, bundledFont }) {
  fs.writeFileSync(
    path.join(dist, 'i18n.js'),
    fs.readFileSync(path.join(root, 'src/design/first-look.js'), 'utf8') +
      'window.COMMAND_CATALOG=' +
      fs.readFileSync(path.join(root, 'src/i18n/catalog.json'), 'utf8') +
      ';\n' +
      fs.readFileSync(path.join(root, 'src/i18n/runtime.cjs'), 'utf8')
  );
  // Gilt für alle Fenster, wirkt aber nur mit dem Design „Neonkern“.
  fs.copyFileSync(path.join(root, 'src/design/neonkern.css'), path.join(dist, 'neonkern.css'));
  // Design editor: its own page, its own window. editor.js carries the shared
  // token schema so the editor validates exactly what the main process does.
  fs.writeFileSync(
    path.join(dist, 'editor.html'),
    fs.readFileSync(path.join(root, 'src/design/design-editor.html'), 'utf8')
  );
  fs.writeFileSync(
    path.join(dist, 'editor.css'),
    fs.readFileSync(path.join(root, 'src/design/design-editor.css'), 'utf8')
  );
  fs.writeFileSync(
    path.join(dist, 'editor.js'),
    fs.readFileSync(path.join(root, 'src/design/design-tokens.cjs'), 'utf8') +
      '\n' +
      fs.readFileSync(path.join(root, 'src/design/custom-font-faces.js'), 'utf8') +
      '\n' +
      fs.readFileSync(path.join(root, 'src/design/design-editor.js'), 'utf8')
  );
  // One self-contained worker under the renderer's existing self-only CSP.
  fs.writeFileSync(
    path.join(dist, 'idf-worker.js'),
    ['text', 'vision', 'worker']
      .map(name => fs.readFileSync(path.join(root, 'src/idf', name + '.js'), 'utf8'))
      .join('\n')
  );
  fs.writeFileSync(
    path.join(dist, 'transport.js'),
    ['renderer-transport.js', 'device/command-os-link.js']
      .map(name => fs.readFileSync(path.join(root, 'src', name), 'utf8'))
      .join('\n')
  );
  const sceneCSS = fs.readFileSync(path.join(root, 'src/desktop/start-scene.css'), 'utf8');
  fs.writeFileSync(
    path.join(dist, 'startup.css'),
    `@font-face {font-family:'C64 Pro Mono';${fontSource}font-weight:normal;font-style:normal;font-display:swap;}\n` +
      sceneCSS
  );
  const bands = Array.from({ length: 16 }, (_, row) => {
    const shift = row % 2 === 0 ? '14%' : '-10%';
    const style =
      '--top:' +
      row * 6.25 +
      '%;--bottom:' +
      Math.max(0, 100 - (row + 1) * 6.25 - 0.15) +
      '%;--delay:' +
      (190 + row * 34) +
      'ms;--shift:' +
      shift;
    return '<i class="launch-band" style="' + style + '"></i>';
  }).join('');
  const loading = fs
    .readFileSync(path.join(root, 'src/desktop/start-scene.html'), 'utf8')
    .replace('<!-- photograph-bands -->', bands)
    .replace('__APP_VERSION__', require('../../package.json').version);
  fs.writeFileSync(
    path.join(dist, 'index.html'),
    `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>Cyberpunk C64 Command Modern</title>
<meta name="application-name" content="Cyberpunk C64 Command">
<meta name="apple-mobile-web-app-title" content="Cyberpunk C64 Command">
<link rel="icon" type="image/png" sizes="32x32" href="assets/icon-32.png">
<link rel="apple-touch-icon" sizes="180x180" href="assets/icon-180.png"><meta name="theme-color" content="#02060c">
${bundledFont ? '<link rel="preload" href="assets/C64_Pro_Mono-STYLE.woff2" as="font" type="font/woff2" crossorigin>' : ''}
<link rel="stylesheet" href="utilities.css"><link rel="stylesheet" href="startup.css"><link rel="stylesheet" href="neonkern.css">
<script defer src="vendor/react.js"></script><script defer src="vendor/react-dom.js"></script>
<script src="i18n.js"></script><script defer src="storage.js"></script><script defer src="transport.js"></script><script defer src="app.js"></script>
</head><body><div id="root"></div>${loading}<script src="startup.js"></script></body></html>`
  );

  return loading + sceneCSS + fs.readFileSync(path.join(root, 'src/desktop/start-scene.js'), 'utf8');
}
module.exports = { writePages };
