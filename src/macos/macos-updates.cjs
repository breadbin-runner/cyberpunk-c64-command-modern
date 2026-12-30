'use strict';
const { checkForUpdates, directText } = require('../updates.cjs');
function createMacUpdateAction({
  app,
  dialog,
  shell,
  language,
  check = version => checkForUpdates(version, { platform: 'mac-arm64' }),
  onBusy = () => {},
  install = null,
}) {
  let pending = null;
  return function showUpdates() {
    if (pending) return pending;
    const de = language() === 'de',
      title = de ? 'Nach Updates suchen' : 'Check for updates';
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
                  ? 'Noch keine passende Apple-Silicon-Version veröffentlicht.'
                  : 'No matching Apple Silicon release has been published yet.'
                : de
                  ? 'Keine neuere Apple-Silicon-Version verfügbar.'
                  : 'No newer Apple Silicon version is available.',
            detail: `${de ? 'Installiert' : 'Installed'}: ${result.currentVersion}\n${de ? 'Update-Kanal' : 'Update channel'}: ${channel}`,
          });
          return;
        }
        const { latest } = result;
        const direct = install && latest.sha256 ? directText(de) : null;
        const dmg = latest.downloadURL.endsWith('.dmg');
        const manual = dmg
          ? de
            ? 'Öffne nach dem Download die DMG und ziehe die App in „Programme“.'
            : 'After downloading, open the DMG and drag the app to Applications.'
          : de
            ? 'Nach dem Download das ZIP entpacken und die neue App installieren.'
            : 'After downloading, extract the ZIP and install the new app.';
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
                ? 'Der Download öffnet sich im Browser. Beende laufende Übertragungen und schließe die App. '
                : 'The download opens in your browser. Finish transfers and close the app. ') + manual),
          buttons: [
            direct?.button || (de ? 'Apple-Silicon-Version herunterladen' : 'Download Apple Silicon version'),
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
            ? 'Bitte Internetverbindung prüfen und später erneut versuchen. GitHub kann vorübergehend nicht erreichbar sein oder Anfragen begrenzen.'
            : 'Check your internet connection and try again later. GitHub may be unavailable or rate-limit requests.',
        });
      }
    })().finally(() => {
      pending = null;
      onBusy(false);
    });
    return pending;
  };
}
module.exports = { createMacUpdateAction };
