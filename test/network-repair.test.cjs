'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');

/* Same harness as about-panel.test.cjs: a fake 'electron' so main.cjs loads
 * outside Electron, with dialog and shell recording what they were asked to
 * do instead of actually doing it. */
function loadMain({ language = 'de', choose = 0 } = {}) {
  const shown = [];
  const opened = [];
  const app = {
    getVersion: () => '0.0.0-test',
    setAboutPanelOptions: () => {},
    getPath: () => os.tmpdir(),
  };
  const dialog = {
    showMessageBox: async (_win, options) => {
      shown.push(options);
      return { response: choose };
    },
  };
  const shell = {
    openExternal: async url => {
      opened.push(url);
    },
  };
  const entry = { exports: {} };
  const fakeRequire = name => {
    if (name === 'electron') return { app, dialog, shell, protocol: { registerSchemesAsPrivileged() {} } };
    if (name.endsWith('i18n/runtime.cjs')) {
      const real = require('../src/i18n/runtime.cjs');
      real.setLanguage(language);
      return real;
    }
    return name.startsWith('./') || name.startsWith('../') ? {} : require(name);
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8'), {
    require: fakeRequire,
    module: entry,
    __dirname: path.join(__dirname, '../src'),
    process,
    fetch: async () => ({ ok: false }),
  });
  return { repairNetworkAccess: entry.exports.repairNetworkAccess, shown, opened };
}

test('the repair entry explains the local network permission, in German', async () => {
  const { repairNetworkAccess, shown } = loadMain({ language: 'de', choose: 1 });
  await repairNetworkAccess(null);
  assert.equal(shown.length, 1);
  assert.match(shown[0].detail, /Lokales Netzwerk/);
  assert.match(shown[0].detail, /nur einmal/, 'the one-time nature of the prompt is the whole point');
  assert.match(shown[0].detail, /beenden und neu starten/);
});

test('and in English', async () => {
  const { repairNetworkAccess, shown } = loadMain({ language: 'en', choose: 1 });
  await repairNetworkAccess(null);
  assert.match(shown[0].detail, /Local Network/);
  assert.match(shown[0].detail, /only asks once/);
});

test('choosing cancel opens nothing', async () => {
  const { repairNetworkAccess, opened } = loadMain({ choose: 1 });
  await repairNetworkAccess(null);
  assert.deepEqual(opened, []);
});

test('confirming opens the local network pane directly', async () => {
  const { repairNetworkAccess, opened } = loadMain({ choose: 0 });
  await repairNetworkAccess(null);
  assert.equal(opened.length, 1);
  assert.match(opened[0], /^x-apple\.systempreferences:/);
  assert.match(opened[0], /Privacy_LocalNetwork/, 'straight to the right pane, not just Settings');
});

test('the menu offers the repair entry', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  assert.match(
    source,
    /label:\s*'Repair network access…',\s*click:\s*\(_item,\s*win\)\s*=>\s*repairNetworkAccess\(win\)/
  );
});
