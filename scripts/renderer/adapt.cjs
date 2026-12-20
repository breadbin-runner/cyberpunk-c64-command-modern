'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

// Die HTML-Vorlage erwartet einen externen Dateidienst. Hier werden
// Netzwerkzugriffe und Speichern mit der Desktop-Schnittstelle verbunden.
function connectDesktop(originalSource, fontSource) {
  let source = originalSource;
  replaceOnce(
    'const [showUltimateConnection, setShowUltimateConnection] = useState(false);',
    `useEffect(() => { window.c64Desktop?.syncRadioPassword?.(savedUltimatePassword,savedUltimateHost); }, [savedUltimatePassword,savedUltimateHost]);\n  const [showUltimateConnection, setShowUltimateConnection] = useState(false);`
  );
  function replaceOnce(before, after) {
    assert.equal(source.split(before).length - 1, 1, `Expected one adaptation site: ${before.slice(0, 90)}`);
    source = source.replace(before, after);
  }
  replaceOnce(
    'await fetch(url, { ...options, signal: controller.signal })',
    'await desktopFetch(url, { ...options, signal: controller.signal })'
  );
  // A dismissed native save dialog is neither an access failure nor a download success.
  replaceOnce(
    'status: success ? "success" : "error", resultDetail',
    'status: success === "cancelled" ? "cancelled" : success ? "success" : "error", resultDetail'
  );
  replaceOnce(
    'const title = state === "success" ? config.success :',
    'const title = animation.resultDetail === "DOWNLOAD CANCELLED" ? "DOWNLOAD CANCELLED" : state === "success" ? config.success :'
  );
  replaceOnce(
    'const detail = state === "running" ? (animation.detail || config.detail) :',
    'const detail = animation.resultDetail === "DOWNLOAD CANCELLED" ? "NO FILE WAS DOWNLOADED" : state === "running" ? (animation.detail || config.detail) :'
  );
  replaceOnce(
    'const blob = await fetchData(`${bridgeUrl.replace(/\\/$/, "")}/download?path=${encodeURIComponent(join(path, selected.name))}`, { headers: configHeader() }, readBridgeDownload, 120000);\n      const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = selected.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);\n      activity?.finish(true, "DOWNLOAD COMPLETE");',
    'const saved = await desktopSaveRemoteFile(`${bridgeUrl.replace(/\\/$/, "")}/download?path=${encodeURIComponent(join(path, selected.name))}`, { headers: configHeader() }, selected.name);\n      activity?.finish(true, saved ? "DOWNLOAD COMPLETE" : "DOWNLOAD CANCELLED");'
  );
  replaceOnce(
    "src: url('./C64_Pro_Mono-STYLE.woff2') format('woff2'),\n         url('./C64_Pro_Mono-STYLE.woff') format('woff');",
    fontSource
  );
  const phrases = new Map([
    [
      'For the Ultimate file manager, start start_u64_file_bridge.command on the Mac. The saved Ultimate IP is reused and the file list connects automatically when opened. FTP credentials are available under Info → File Manager.',
      'The Ultimate file manager is built into the desktop app. The saved Ultimate IP is reused and the file list connects automatically when opened. FTP credentials are available under Info → File Manager.',
    ],
    [
      'Disk editing runs locally in the browser. The Ultimate file manager uses the local FTP bridge on this Mac. Its password is kept only for the current browser session.',
      'Disk editing runs locally in this app. The Ultimate file manager uses the built-in FTP connection. Its password is kept only for the current app session.',
    ],
    ['LOCAL · 127.0.0.1:6464', 'BUILT-IN · NO TERMINAL REQUIRED'],
    [
      'Start <code>start_u64_file_bridge.command</code> on this Mac. After saving, the File Manager connects automatically when its page is opened.',
      'The FTP connection is built into this app. After saving, the File Manager connects automatically when its page is opened.',
    ],
    [
      'The local FTP bridge is not reachable. Start start_u64_file_bridge.command on the Mac and keep its Terminal window open.',
      'The FTP connection failed. Check the Ultimate address, FTP settings and local network access.',
    ],
    [
      'The saved Ultimate IP is reused automatically. Start <code>start_u64_file_bridge.command</code> on this Mac before opening the File Manager. FTP settings are available under F7 Info.',
      'The saved Ultimate IP is reused automatically. The FTP connection is built in; no Terminal or Python is needed. FTP settings are available under F7 Info.',
    ],
    [
      'Manage Ultimate files through the local FTP bridge',
      'Manage Ultimate files through the built-in FTP connection',
    ],
    ['LOCAL BRIDGE ↔ ULTIMATE', 'BUILT-IN FTP ↔ ULTIMATE'],
    ['LOCAL IN BROWSER', 'LOCAL IN APP'],
  ]);
  for (const [before, after] of phrases) source = source.split(before).join(after);

  return source;
}

// Die Reihenfolge zählt. Spätere Schritte suchen Stellen, die vorherige
// Schritte eingefügt haben. Änderungen am Ergebnis in dist/ werden überschrieben.
function adaptRenderer(root, originalSource) {
  const fontFile = 'C64_Pro_Mono-STYLE.woff2';
  const bundledFont = fs.existsSync(path.join(root, 'assets', fontFile));
  const fontSource = bundledFont
    ? "src: url('./assets/C64_Pro_Mono-STYLE.woff2') format('woff2'), local('C64 Pro Mono');"
    : "src: local('C64 Pro Mono'), local('C64ProMono');";
  let source = connectDesktop(originalSource, fontSource);
  source = require('./workspace-adaptation.cjs')(source);
  source = require('./experience-adaptation.cjs')(source);
  source = require('./drag-drop-adaptation.cjs')(source);
  source = require('./compact-layout-adaptation.cjs')(source);
  source = require('./transfer-adaptation.cjs')(source);
  source = require('./pcm-adaptation.cjs')(source);
  source = require('./world-radio-adaptation.cjs')(source);
  source = require('./platform-copy-adaptation.cjs')(source);
  source = require('./file-manager-selection-adaptation.cjs')(source);
  source = require('./modern-navigation-adaptation.cjs')(source);
  source = require('./workbench-concept-adaptation.cjs')(source);
  source = require('./device-concept-adaptation.cjs')(source);
  source = require('./drive-story-adaptation.cjs')(source);
  source = require('./start-scene-adaptation.cjs')(source);
  const { DESIGN_GROUPS, DESIGN_FONTS } = require('../../src/design/design-tokens.cjs');
  const studioDefaults = DESIGN_GROUPS.find(group => group.id === 'colors')
    .tokens.map(token => token.name + ':' + token.fallback)
    .join(';');
  const studioBase = '.modern-shell{' + studioDefaults + ';--font-main:' + DESIGN_FONTS[2] + '}';
  source =
    'const STUDIO_STYLES=' +
    JSON.stringify(
      studioBase +
        fs.readFileSync(path.join(root, 'src/design/studio.css'), 'utf8') +
        fs.readFileSync(path.join(root, 'src/design/neonhafen.css'), 'utf8') +
        fs.readFileSync(path.join(root, 'src/device/ultimate-control.css'), 'utf8')
    ) +
    ';\n' +
    source.replace(
      '<style>{DRIVE_EXCHANGE_STYLE}</style>',
      '<style>{DRIVE_EXCHANGE_STYLE}</style><style>{STUDIO_STYLES}</style>'
    );
  const osImage = fs.readFileSync(path.join(root, 'assets/command-os/command-os.prg'));
  source = fs.readFileSync(path.join(root, 'src/device/ultimate-control.jsx'), 'utf8') + '\n' + source;
  const osPanel = fs.readFileSync(path.join(root, 'src/device/command-os-panel.jsx'), 'utf8');
  source =
    'const COMMAND_OS_IMAGE=' + JSON.stringify(osImage.toString('base64')) + ';\n' + osPanel + '\n' + source;
  source = require('../remove-unused-renderer.cjs')(source);

  return { source, fontFile, fontSource, bundledFont };
}
module.exports = { adaptRenderer };
