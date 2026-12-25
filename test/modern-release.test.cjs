'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { checkForUpdates, releaseCandidate } = require('../src/updates.cjs');
const { createMacUpdateAction } = require('../src/macos/macos-updates.cjs');

const repo = 'breadbin-runner/cyberpunk-c64-command-modern';
const { version } = require('../package.json');
const tag = 'v' + version;
const releasePage = 'https://github.com/' + repo + '/releases';
function file(name) {
  return {
    name,
    browser_download_url: releasePage + '/download/' + tag + '/' + name,
    size: 100,
    state: 'uploaded',
  };
}
const stem = 'Cyberpunk-C64-Command-Modern-' + version + '-macOS-Apple-Silicon';
const dmg = file(stem + '.dmg');
const exe = file('Cyberpunk-C64-Command-' + version + '-Windows-x64-Setup.exe');
const beta = {
  draft: false,
  prerelease: true,
  published_at: '2026-12-20T12:00:00Z',
  tag_name: tag,
  assets: [exe, dmg, file('FFmpeg-7.1.6-Windows-macOS.zip'), file('SHA256SUMS.txt')],
  body: 'Langer Release-Text. '.repeat(200),
};
async function getReleases(url, options) {
  assert.equal(url, 'https://api.github.com/repos/' + repo + '/releases?per_page=100&page=1');
  assert.equal(options.redirect, 'error');
  return new Response(JSON.stringify([beta]));
}
for (const [platform, expected] of [['windows', exe], ['mac-arm64', dmg]]) {
  test(platform + ' uses the canonical beta asset without a redirect', async () => {
    const options = { platform, fetch: getReleases };
    const update = await checkForUpdates('3.22.0-beta.1', options);
    assert.equal(update.status, 'available');
    assert.equal(update.latest.downloadURL, expected.browser_download_url);
    assert.equal((await checkForUpdates(version, options)).status, 'current');
    assert.equal((await checkForUpdates('3.22.0', options)).status, 'no-release');
  });
}
test('macOS prefers the DMG and rejects wrong hosts or mismatched tags', () => {
  const withAssets = (...assets) => releaseCandidate({ ...beta, assets }, true, 'mac-arm64');
  assert.equal(withAssets(file(stem + '.zip'), dmg).downloadURL, dmg.browser_download_url);
  for (const bad of ['https://example.org/' + dmg.name, dmg.browser_download_url.replace(tag, 'v4.0.0')]) {
    assert.equal(withAssets({ ...dmg, browser_download_url: bad }), null);
  }
});
test('both languages describe opening the selected DMG', async () => {
  for (const language of ['de', 'en']) {
    const opened = [];
    let message;
    const run = createMacUpdateAction({
      app: { getVersion: () => '3.22.0-beta.1' },
      dialog: { showMessageBox: async box => { message = box; return { response: 0 }; } },
      shell: { openExternal: url => opened.push(url) },
      language: () => language,
      check: v => checkForUpdates(v, { fetch: getReleases, platform: 'mac-arm64' }),
    });
    await run();
    assert.match(message.detail, /DMG/);
    assert.doesNotMatch(message.detail, /ZIP/);
    // Der Release-Text machte das Fenster höher als den Bildschirm, die Knöpfe waren nicht erreichbar.
    assert.doesNotMatch(message.detail, /Release-Text/);
    assert.deepEqual(opened, [dmg.browser_download_url]);
  }
});
