'use strict';
const REPOSITORY = 'breadbin-runner/cyberpunk-c64-command-modern';
const RELEASES_URL = `https://github.com/${REPOSITORY}/releases`;
const API_URL = `https://api.github.com/repos/${REPOSITORY}/releases`;
function parseVersion(value) {
  const match = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-beta\.(0|[1-9]\d*))?$/.exec(value);
  if (!match) throw Error('Invalid release version');
  const parts = match.slice(1).map(v => (v === undefined ? null : Number(v)));
  if (parts.some(v => v !== null && !Number.isSafeInteger(v))) throw Error('Invalid release version');
  return parts;
}
function compareVersions(a, b) {
  const x = parseVersion(a),
    y = parseVersion(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  if (x[3] === y[3]) return 0;
  if (x[3] === null) return 1;
  if (y[3] === null) return -1;
  return x[3] > y[3] ? 1 : -1;
}
function releaseCandidate(release, betaChannel, platform = 'windows') {
  try {
    if (!release || release.draft || !release.published_at) return null;
    const parsed = parseVersion(release.tag_name);
    const beta = parsed[3] !== null;
    if (Boolean(release.prerelease) !== beta || (beta && !betaChannel)) return null;
    const version = release.tag_name.replace(/^v/, '');
    if (!['windows', 'mac-arm64'].includes(platform)) return null;
    const names =
      platform === 'mac-arm64'
        ? [
            `Cyberpunk-C64-Command-Modern-${version}-macOS-Apple-Silicon.dmg`,
            `Cyberpunk-C64-Command-Modern-${version}-macOS-Apple-Silicon.zip`,
            `Cyberpunk-C64-Command-${version}-macOS-Apple-Silicon.zip`,
          ]
        : [`Cyberpunk-C64-Command-${version}-Windows-x64-Setup.exe`];
    const asset = names
      .map(name =>
        release.assets?.find(
          a =>
            a.name === name &&
            a.browser_download_url === `${RELEASES_URL}/download/${release.tag_name}/${name}` &&
            a.state === 'uploaded' &&
            a.size > 0
        )
      )
      .find(Boolean);
    if (!asset) return null;
    return {
      version,
      downloadURL: asset.browser_download_url,
      size: asset.size,
      sha256: /^sha256:([0-9a-f]{64})$/.exec(asset.digest)?.[1],
      releaseURL: `${RELEASES_URL}/tag/${release.tag_name}`,
    };
  } catch {
    return null;
  }
}
async function checkForUpdates(
  currentVersion,
  { fetch: fetcher = globalThis.fetch, platform = 'windows' } = {}
) {
  if (!['windows', 'mac-arm64'].includes(platform)) throw Error('Unsupported update platform');
  const betaChannel = parseVersion(currentVersion)[3] !== null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const candidates = [];
    // Bound response size, runtime and pagination; never report 'up to date'
    // from a truncated listing or a failed request.
    for (let page = 1; page <= 5; page++) {
      const response = await fetcher(`${API_URL}?per_page=100&page=${page}`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Cyberpunk-C64-Command',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: controller.signal,
        redirect: 'error',
      });
      if (!response.ok)
        throw Error(response.status === 403 || response.status === 429 ? 'rate-limit' : 'network');
      const reader = response.body.getReader();
      const chunks = [];
      let length = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          length += value.length;
          if (length > 4 * 1024 * 1024) throw Error('response-too-large');
          chunks.push(Buffer.from(value));
        }
      } finally {
        await reader.cancel().catch(() => {});
      }
      const releases = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (!Array.isArray(releases)) throw Error('Invalid release list');
      for (const release of releases) {
        const candidate = releaseCandidate(release, betaChannel, platform);
        if (candidate) candidates.push(candidate);
      }
      if (releases.length < 100) {
        candidates.sort((a, b) => compareVersions(b.version, a.version));
        if (!candidates.length) return { status: 'no-release', betaChannel, currentVersion };
        const latest = candidates[0];
        return {
          status: compareVersions(latest.version, currentVersion) > 0 ? 'available' : 'current',
          betaChannel,
          currentVersion,
          latest,
        };
      }
    }
    throw Error('release-list-too-long');
  } finally {
    clearTimeout(timer);
  }
}
// Kann die App sich selbst austauschen, ersetzt dieser Text den Weg über den Browser.
const directText = de => ({
  detail: de
    ? 'Die App lädt die neue Version und prüft sie. Deine Dateien und Einstellungen bleiben erhalten.'
    : 'The app downloads and verifies the new version. Your files and settings are kept.',
  button: de ? 'Jetzt laden' : 'Load now',
});
// install ist null, wenn die App sich hier nicht selbst austauschen kann.
function createUpdateAction({
  app,
  dialog,
  shell,
  language,
  check = checkForUpdates,
  onBusy = () => {},
  install = null,
}) {
  let pending = null;
  return function showUpdates() {
    if (pending) return pending;
    const de = language() === 'de';
    const title = de ? 'Nach Updates suchen' : 'Check for updates';
    onBusy(true);
    pending = (async () => {
      try {
        const result = await check(app.getVersion());
        const channel = result.betaChannel ? 'Beta' : de ? 'Stabil' : 'Stable';
        if (result.status !== 'available') {
          await dialog.showMessageBox({
            type: 'info',
            title,
            buttons: ['OK'],
            message:
              result.status === 'no-release'
                ? de
                  ? 'Noch keine passende Windows-Version veröffentlicht.'
                  : 'No matching Windows release has been published yet.'
                : de
                  ? 'Keine neuere Windows-Version verfügbar.'
                  : 'No newer Windows version is available.',
            detail: `${de ? 'Installiert' : 'Installed'}: ${result.currentVersion}\n${de ? 'Update-Kanal' : 'Update channel'}: ${channel}`,
          });
          return;
        }
        const { latest } = result;
        const direct = install && latest.sha256 ? directText(de) : null;
        const answer = await dialog.showMessageBox({
          type: 'info',
          title,
          message: de
            ? `Version ${latest.version} ist verfügbar.`
            : `Version ${latest.version} is available.`,
          detail:
            `${de ? 'Installiert' : 'Installed'}: ${result.currentVersion}\n${de ? 'Update-Kanal' : 'Update channel'}: ${channel}\n\n` +
            (direct?.detail ||
              (de
                ? 'Der Download öffnet sich im Browser. Nach dem Download laufende Übertragungen beenden, die App schließen und die Setup-Datei starten.'
                : 'The download opens in your browser. Once downloaded, finish any transfers, close the app and run the setup file.')),
          buttons: [
            direct?.button || (de ? 'Windows-Installer herunterladen' : 'Download Windows installer'),
            ...(de ? ['Versionshinweise öffnen', 'Später'] : ['Open release notes', 'Later']),
          ],
          defaultId: 0,
          cancelId: 2,
        });
        if (answer.response === 0) await (direct ? install(latest) : shell.openExternal(latest.downloadURL));
        if (answer.response === 1) await shell.openExternal(latest.releaseURL);
      } catch {
        await dialog.showMessageBox({
          type: 'warning',
          title,
          buttons: ['OK'],
          message: de ? 'Updateprüfung nicht möglich.' : 'Unable to check for updates.',
          detail: de
            ? 'Bitte Internetverbindung prüfen und später erneut versuchen. GitHub kann vorübergehend nicht erreichbar sein oder Anfragen begrenzen. Die App kann weiter verwendet werden.'
            : 'Check your internet connection and try again later. GitHub may be unavailable or rate-limit requests. You can continue using the app.',
        });
      }
    })().finally(() => {
      pending = null;
      onBusy(false);
    });
    return pending;
  };
}
module.exports = {
  parseVersion,
  compareVersions,
  releaseCandidate,
  checkForUpdates,
  createUpdateAction,
  directText,
  RELEASES_URL,
};
