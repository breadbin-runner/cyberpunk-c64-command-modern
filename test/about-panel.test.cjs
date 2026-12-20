'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

/* Loads main.cjs the way branding.test.cjs does: a fake 'electron' so the
 * file's top-level requires succeed, without setting require.main to module,
 * so the require.main === module bootstrap block never runs and nothing here
 * needs a real single-instance lock, window or file system. */
function loadMain() {
  const calls = [];
  const app = {
    getVersion: () => '3.10.1',
    setAboutPanelOptions: options => calls.push(options),
  };
  const entry = { exports: {} };
  const fakeRequire = name =>
    name === 'electron'
      ? { app, protocol: { registerSchemesAsPrivileged() {} } }
      : name.startsWith('./') || name.startsWith('../')
        ? {}
        : require(name);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8'), {
    require: fakeRequire,
    module: entry,
    __dirname: path.join(__dirname, '../src'),
    process,
  });
  return { applyAboutPanel: entry.exports.applyAboutPanel, calls };
}

test('the About panel carries the Community Edition name and the current version', () => {
  const { applyAboutPanel, calls } = loadMain();
  applyAboutPanel('de');
  assert.equal(calls.length, 1);
  const [options] = calls;
  assert.equal(options.applicationName, 'Cyberpunk C64 Command Modern — Community Edition');
  assert.equal(options.applicationVersion, '3.10.1');
  assert.equal(options.version, '3.10.1');
  assert.equal(options.iconPath, path.resolve(__dirname, '../dist/assets/breadbin-runner.jpg'));
});

test('the copyright names the fan project, not Commodore or Ultimate, in either language', () => {
  const { applyAboutPanel, calls } = loadMain();
  applyAboutPanel('de');
  applyAboutPanel('en');
  const [de, en] = calls;
  for (const options of [de, en]) {
    assert.match(options.copyright, /Breadbin Runner/);
    assert.match(options.copyright, /2026/);
  }
  assert.match(de.copyright, /Fan-Projekt/);
  assert.match(de.copyright, /Commodore/);
  assert.match(en.copyright, /fan project/);
  assert.match(en.copyright, /Commodore/);
  // Text actually changes with the language - not just a language tag on
  // otherwise identical copy.
  assert.notEqual(de.copyright, en.copyright);
});

test('the copyright points to the manual for the full thanks, in either language', () => {
  const { applyAboutPanel, calls } = loadMain();
  applyAboutPanel('de');
  applyAboutPanel('en');
  const [de, en] = calls;
  assert.match(de.copyright, /Bedienungsanleitung/);
  assert.match(en.copyright, /user manual/);
});

test('the credits name the same three groups as the manual, in either language', () => {
  const { applyAboutPanel, calls } = loadMain();
  applyAboutPanel('de');
  applyAboutPanel('en');
  const [de, en] = calls;
  for (const options of [de, en]) {
    assert.match(options.credits, /Ultimate/);
    assert.match(options.credits, /High Voltage SID Collection/);
    assert.match(options.credits, /C64 Pro Mono/);
  }
});

test('an unknown language falls back to English rather than throwing', () => {
  const { applyAboutPanel, calls } = loadMain();
  applyAboutPanel('fr');
  assert.match(calls[0].copyright, /fan project/);
});

test('About lists only project contact options in both languages', () => {
  const { applyAboutPanel, calls } = loadMain();
  for (const language of ['de', 'en']) applyAboutPanel(language);
  for (const panel of calls) {
    assert.match(panel.copyright, /Breadbin Runner/);
    assert.doesNotMatch(panel.copyright, /https?:|qrcodes/i);
  }
  const main = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  assert.match(main, /github[.]com\/breadbin-runner\/cyberpunk-c64-command-modern\/issues/);
});

test('the issue link in the markup matches what the main process will open', () => {
  // Two places hold the URL: the anchor in the markup and the allowlist in
  // main.cjs. If they drift apart the button silently stops working, because
  // isFeedbackURL refuses anything it does not recognise verbatim.
  const main = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  const markup = fs.readFileSync(path.join(__dirname, '../source/original.html'), 'utf8');
  const allowed = /const PROJECT_ISSUES_URL = '([^']+)';/.exec(main);
  assert.ok(allowed, 'PROJECT_ISSUES_URL not found in main.cjs');
  assert.match(allowed[1], /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues$/);
  assert.ok(markup.includes(`href="${allowed[1]}"`), `the markup does not link to ${allowed[1]}`);
});

test('the requested Email feedback action opens the established address', () => {
  const main = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8');
  const panel = fs.readFileSync(path.join(__dirname, '../src/desktop/about-panel.jsx'), 'utf8');
  const email = require('../src/contact.json').email;
  assert.equal(
    require('node:crypto').createHash('sha256').update(email).digest('hex'),
    '3855bcf4ded0de90fd42aa4c36f28a62020d21463e3090c45b6feb1897a8d62d'
  );
  assert.ok(main.includes("const PROJECT_EMAIL = require('./contact.json').email;"));
  assert.ok(
    main.includes(
      "const FEEDBACK_EMAIL_URL = 'mailto:' + PROJECT_EMAIL + '?subject=Cyberpunk%20C64%20Command%20Feedback';"
    )
  );
  assert.match(main, /shell\.openExternal\(FEEDBACK_EMAIL_URL\)/);
  assert.match(panel, /openFeedbackEmail/);
});
test('issue and library actions are guarded and restricted to fixed destinations', () => {
  const main = fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8').replace(/\s+/g, '');
  const preload = fs.readFileSync(path.join(__dirname, '../src/preload.cjs'), 'utf8');
  const panel = fs.readFileSync(path.join(__dirname, '../src/desktop/about-panel.jsx'), 'utf8');
  assert.match(
    main,
    /ipcMain\.handle\('c64:report-issue',event=>isAppFrame\(event\)&&isFeedbackURL\(PROJECT_ISSUES_URL\)/
  );
  assert.match(main, /Object\.hasOwn\(LIBRARY_URLS,id\)/);
  assert.match(main, /isAppFrame\(event\)&&url&&isFeedbackURL\(url\)/);
  assert.match(preload, /openIssues:.*c64:report-issue/);
  assert.match(panel, /openIssues/);
  assert.match(panel, /FFmpeg/);
  assert.match(panel, /libsidplayfp/);
  assert.doesNotMatch(panel, new RegExp(['private', 'fan project'].join(' '), 'i'));
});
