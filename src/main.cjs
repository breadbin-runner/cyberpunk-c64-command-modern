'use strict';
// Startpunkt von Electron. Der Einstieg beim Programmstart steht am Ende der Datei.
const {
  app,
  BrowserWindow,
  Menu,
  protocol,
  session,
  ipcMain,
  shell,
  screen,
  dialog,
  safeStorage,
  systemPreferences,
  nativeImage,
  clipboard,
} = require('electron');
const fs = require('node:fs');
const i18n = require('./i18n/runtime.cjs');
const tr = s => i18n.text(s);
const uiError = value => i18n.error(typeof value === 'string' ? value : String(value?.message || value));
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const { createServices } = require('./services.cjs');
const vicSession = require('./live/vic-session.cjs');
const radioModule = require('./radio/world-radio.cjs');
const catalogModule = require('./radio/radio-catalog.cjs');
let radioCatalog;
// Der Senderkatalog wird erst beim ersten Zugriff für das aktuelle Profil geöffnet.
function catalog() {
  return (radioCatalog ||= catalogModule.createCatalog(
    path.join(app.getPath('userData'), 'Weltradio', 'senderkatalog.json'),
    url => catalogModule.checkAudio(url, radioModule.findFfmpeg())
  ));
}
let radioSessionPassword = '',
  radioSessionHost = '',
  radioWindowId;
const radioRoute = origin => vicSession.liveHost(contexts.get(radioWindowId), origin);
const { profileDevice, radioProfileStorage } = require('./radio/world-radio-profile.cjs');
const { createStudioLighting, studioLightDevice } = require('./device/studio-light-session.cjs');
const { createSidPlayback } = require('./sid/sid-playback.cjs');
const { createStereoSidStorage, createStereoSidSession } = require('./sid/stereo-sid-session.cjs');
let studioLighting = null;
let pcmReuWriting = false,
  ultimateControl;
let worldRadio = null,
  radioProfiles = null,
  pcmLightProfiles = null,
  radioQuitting = false,
  radioStopPromise = null;
function radioProfileError(error) {
  console.error('Weltradio:', error.message);
}
function reportRadioStartError(error) {
  if (error.code !== 'RADIO_STOPPED' && !radioQuitting) radioProfileError(error);
}
function radioStopped() {
  return Object.assign(Error('Der Radiodienst wird beendet.'), { code: 'RADIO_STOPPED' });
}
function pcmLightDevice(services, host, password = '') {
  if (
    typeof host !== 'string' ||
    !host ||
    host.length > 512 ||
    typeof password !== 'string' ||
    password.length > 4096
  )
    throw Error('Invalid Ultimate connection.');
  const device = profileDevice(services, host, password);
  // Only the native light player's fixed status block is used by this controller.
  device.readMemory = async (address, length) => {
    if (address !== '0810' || length !== 23) throw Error('Invalid PCM status address.');
    const reply = await services.handleRequest(
      {
        url: device.origin + '/v1/machine:readmem?address=0810&length=23',
        method: 'GET',
        headers: password ? { 'x-password': password } : {},
      },
      AbortSignal.timeout(3000)
    );
    if (reply.status !== 200 || reply.body?.length !== 23) throw Error('PCM player status unavailable.');
    return Buffer.from(reply.body);
  };
  return device;
}
async function stopProfileSession(sessionId, abort = false) {
  return radioProfiles?.stop(sessionId, (id, ticket) => worldRadio?.stopSession(id, ticket), abort);
}
async function stopWorldRadio() {
  if (radioStopPromise) return radioStopPromise;
  // Invalidate pending address lookups without making shutdown wait for DNS.
  radioStartPromise = null;
  radioStopPromise = (async () => {
    try {
      return await stopProfileSession();
    } finally {
      await worldRadio?.stop();
    }
  })();
  try {
    return await radioStopPromise;
  } finally {
    radioStopPromise = null;
  }
}

let radioStartPromise = null,
  radioExportAddress = null;
const radioTemplate = () =>
  path.join(
    app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : path.resolve(__dirname, '..'),
    'weltradio',
    'WELTRADIO-TEST.prg'
  );
function writeRadioExport(address) {
  radioModule.makeConfiguredProgram(radioTemplate(), radioFile(), address, {
    language: i18n.language,
    stations: catalog().stations(),
    favorites: catalog().favorites(),
  });
  radioExportAddress = address;
}
const radioFile = () => path.join(app.getPath('userData'), 'Weltradio', 'WELTRADIO.prg');
async function startWorldRadio() {
  if (radioQuitting || radioStopPromise) throw radioStopped();
  if (radioStartPromise) return radioStartPromise;
  worldRadio ||= radioModule.createWorldRadio({
    getStations: () => catalog().stations(),
    password: () => radioSessionPassword,
    trustedDevice: () => radioSessionHost,
    routeDevice: radioRoute,
    onClient: (origin, ticket, light) => {
      if (pcmReuWriting) throw Error('Die REU wird gerade mit einem Sample geladen.');
      if (ultimateControl?.writing) throw Error('REU_BUSY');
      if (radioQuitting || radioStopPromise) throw radioStopped();
      return radioProfiles?.connected(origin, ticket, light);
    },
    onDisconnect: (client, reason) => radioProfiles?.disconnected(client, reason),
    onEarlyStop: (origin, ticket) => radioProfiles?.earlyStop(origin, ticket).catch(radioProfileError),
    language: i18n.language,
    diagnostic: entry => {
      try {
        const file = path.join(app.getPath('userData'), 'Weltradio', 'start-diagnose.log');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        if (fs.existsSync(file) && fs.statSync(file).size > 262144) fs.writeFileSync(file, '');
        fs.appendFileSync(file, JSON.stringify({ time: new Date().toISOString(), ...entry }) + '\n');
      } catch {}
    },
  });
  const starting = (async () => {
    const info = await worldRadio.start();
    if (radioStartPromise !== starting) throw radioStopped();
    const address = await radioModule.localAddressForDevice(radioRoute(radioSessionHost), info.addresses);
    if (radioStartPromise !== starting) throw radioStopped();
    writeRadioExport(address);
    return { ...info, address };
  })().catch(error => {
    if (radioStartPromise !== starting) throw radioStopped();
    throw error;
  });
  radioStartPromise = starting;
  try {
    return await starting;
  } finally {
    if (radioStartPromise === starting) radioStartPromise = null;
  }
}
const { createFileIndex } = require('./files/file-index.cjs');
const { sendIndexProgress } = require('./files/window-progress.cjs');
const { LiveKeyboard } = require('./device/live-keyboard.cjs');
const { createFileTransfers } = require('./files/file-transfers.cjs');
const { loadReu } = require('./reu-dma.cjs');
const { DESIGN_PRESETS, validateDesignProfile } = require('./design/design-tokens.cjs');
const neonkernModule = process.platform === 'linux' ? require('./linux/neonkern.cjs') : null;
const onNeonkern = Boolean(neonkernModule?.isNeonkern?.());

const { checkForUpdates, createUpdateAction, RELEASES_URL } = require('./updates.cjs');
const { NAVIGATION } = require('./navigation.cjs');
let navigationModules = {};
let updateCheckBusy = false;
let updateAction, updateLoader, newVersion;
const macArm = process.platform === 'darwin' && process.arch === 'arm64';
function loader() {
  return (updateLoader ||= require('./update/loader.cjs').createLoader({
    app,
    BrowserWindow,
    screen,
    language: () => i18n.language,
    still: () => systemPreferences.getAnimationSettings().prefersReducedMotion,
    openSession() {
      const ses = session.fromPartition('persist:c64-command');
      installProtocol(ses);
      return ses;
    },
  }));
}
// Der rote Knopf in der Navigation. Das Fenster fragt nur, wenn die Suche in den Einstellungen an ist.
function findNewVersion() {
  if (!canReportInstallation() || (process.platform !== 'win32' && !macArm)) return null;
  return (newVersion ||= checkForUpdates(app.getVersion(), { platform: macArm ? 'mac-arm64' : 'windows' })
    .then(result => (result.status === 'available' ? result.latest.version : null))
    .catch(() => (newVersion = null)));
}
function showUpdates() {
  if (neonkernModule) return neonkernModule.openUpdates(() => shell.openExternal(RELEASES_URL));
  if (updateLoader?.window) return updateLoader.window.focus();
  updateAction ||= (macArm ? require('./macos/macos-updates.cjs').createMacUpdateAction : createUpdateAction)(
    {
      app,
      dialog,
      shell,
      language: () => i18n.language,
      install: app.isPackaged && loader().ready() ? latest => loader().open(latest) : null,
      onBusy: busy => {
        updateCheckBusy = busy;
        setMenu();
      },
    }
  );
  return updateAction();
}

const APP_URL = 'app://command/index.html';
const CSP =
  "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob: data:; media-src 'self' blob: data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'";
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
const configuredSessions = new WeakSet();
const contexts = new Map();
let ipcInstalled = false;
let archiveDrop = null;
function initializeArchiveDrop() {
  if (process.platform !== 'win32' || archiveDrop) return;
  archiveDrop = require('./windows/windows-ole-drop.cjs').createWindowsOleDrop({
    addonPath: app.isPackaged
      ? path.join(process.resourcesPath, 'native_ole_drop.node')
      : path.join(__dirname, '..', 'native', 'build', 'Release', 'native_ole_drop.node'),
    outputRoot: path.join(app.getPath('userData'), 'archive-drop'),
    environment: {
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      version: app.getVersion(),
    },
  });
  app.once('will-quit', () => archiveDrop?.shutdown());
}

function isAppFrame(event) {
  return (
    contexts.has(event.sender.id) &&
    event.senderFrame === event.sender.mainFrame &&
    event.senderFrame.url === APP_URL
  );
}
/* The one external address the app may open. A single constant so there is
 * exactly one place to change when the repository moves - and so the
 * allowlist below can never drift away from what the button actually opens. */
const PROJECT_ISSUES_URL = 'https://github.com/breadbin-runner/cyberpunk-c64-command-modern/issues';
const PROJECT_EMAIL = require('./contact.json').email;
const FEEDBACK_EMAIL_URL = 'mailto:' + PROJECT_EMAIL + '?subject=Cyberpunk%20C64%20Command%20Feedback';
const LIBRARY_URLS = Object.freeze({
  ffmpeg: 'https://ffmpeg.org/',
  sid: 'https://github.com/libsidplayfp/libsidplayfp',
});
const ART_SCENES = new Set(['arcade', 'space', 'cyberpunk', 'dungeon', 'high-score', 'custom']);
const sceneArtRoot = () => path.join(app.getPath('userData'), 'scene-art');
const sceneArtConfig = () => path.join(sceneArtRoot(), 'choices.json');
function sceneArtChoices() {
  try {
    const data = JSON.parse(fs.readFileSync(sceneArtConfig(), 'utf8'));
    if (!data || typeof data !== 'object') return {};
    return Object.fromEntries(
      Object.entries(data).filter(
        ([scene, choice]) =>
          ART_SCENES.has(scene) &&
          (choice?.kind === 'custom' ||
            (choice?.kind === 'preset' &&
              Number.isInteger(choice.index) &&
              choice.index >= 0 &&
              choice.index < 15))
      )
    );
  } catch {
    return {};
  }
}
function sceneArtView() {
  const choices = sceneArtChoices(),
    result = {};
  for (const [scene, choice] of Object.entries(choices)) {
    if (choice.kind === 'preset') {
      result[scene] = choice;
      continue;
    }
    try {
      const bytes = fs.readFileSync(path.join(sceneArtRoot(), `${scene}.png`));
      result[scene] = { kind: 'custom', url: `data:image/png;base64,${bytes.toString('base64')}` };
    } catch {}
  }
  return result;
}
function writeSceneArtChoice(scene, choice) {
  const choices = sceneArtChoices();
  if (choice) choices[scene] = choice;
  else delete choices[scene];
  fs.mkdirSync(sceneArtRoot(), { recursive: true, mode: 0o700 });
  fs.writeFileSync(sceneArtConfig(), JSON.stringify(choices), { mode: 0o600 });
  return sceneArtView();
}
const credentialFile = () => path.join(app.getPath('userData'), 'credentials.enc.json');
function credentialStorageAvailable() {
  return (
    safeStorage.isEncryptionAvailable() &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend?.() !== 'basic_text')
  );
}
function readCredentialRecord() {
  try {
    const value = JSON.parse(fs.readFileSync(credentialFile(), 'utf8'));
    return value && value.version === 1 && typeof value === 'object' ? value : { version: 1 };
  } catch {
    return { version: 1 };
  }
}
function readCredentials() {
  const result = { available: credentialStorageAvailable(), rest: '', ftp: '' };
  if (!result.available) return result;
  const record = readCredentialRecord();
  for (const key of ['rest', 'ftp']) {
    try {
      if (typeof record[key] === 'string')
        result[key] = safeStorage.decryptString(Buffer.from(record[key], 'base64'));
    } catch {}
  }
  return result;
}
function updateCredential(key, value) {
  if (!['rest', 'ftp'].includes(key) || typeof value !== 'string' || value.length > 4096)
    throw Error('Invalid credential request.');
  if (value && !credentialStorageAvailable())
    throw Error('Secure storage is unavailable on this computer. The password was not saved.');
  const record = readCredentialRecord();
  if (value) record[key] = safeStorage.encryptString(value).toString('base64');
  else delete record[key];
  if (!record.rest && !record.ftp) {
    try {
      fs.unlinkSync(credentialFile());
    } catch (error) {
      if (error.code !== 'ENOENT') throw Error('The saved password could not be removed.');
    }
    return true;
  }
  const target = credentialFile(),
    temporary = target + '.' + require('node:crypto').randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, JSON.stringify(record), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporary, target);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
  return true;
}

function isFeedbackURL(url) {
  try {
    const target = new URL(url);
    return (
      target.protocol === 'https:' &&
      (url === PROJECT_ISSUES_URL || Object.values(LIBRARY_URLS).includes(url))
    );
  } catch (_) {
    return false;
  }
}
async function runOwnedRequest(event, id, operation) {
  if (!isAppFrame(event)) return { ok: false, error: 'Untrusted application frame' };
  const owner = contexts.get(event.sender.id);
  if (
    typeof id !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    owner.pending.has(id) ||
    owner.pending.size >= 32
  )
    return { ok: false, error: 'Invalid or excessive concurrent request' };
  const controller = new AbortController();
  owner.pending.set(id, controller);
  try {
    return { ok: true, ...(await operation(owner, controller.signal)) };
  } catch (error) {
    return { ok: false, error: uiError(error.message || 'Request failed'), name: error.name || 'Error' };
  } finally {
    owner.pending.delete(id);
  }
}
/* The native About panel. Two languages, one function, called at startup
 * and again whenever the language changes - macOS has no hook of its own for
 * that, so the app.whenReady() below and the language IPC handler both call
 * this the same way. */
function applyAboutPanel(language) {
  const de = language === 'de';
  app.setAboutPanelOptions({
    applicationName: 'Cyberpunk C64 Command Modern — Community Edition',
    applicationVersion: app.getVersion().replace(/^(\d+\.\d+)\.0-beta\.(\d+)$/, '$1 Beta $2'),
    version: app.getVersion(),
    iconPath: path.join(__dirname, '..', 'dist', 'assets', 'breadbin-runner.jpg'),
    copyright: de
      ? '\u00a9 2026 Breadbin Runner\n\n' +
        'Fan-Projekt der Community ohne Verbindung zu Commodore, Ultimate oder der ' +
        'High Voltage SID Collection. Gebaut aus Zuneigung zu einem Rechner von 1982, ' +
        'freie Software unter GPL-2.0-or-later, ohne Gewähr.\n\n' +
        'Dank an alle, die diese App und ihre Werkzeuge möglich gemacht haben, ' +
        'steht ausführlich in der Bedienungsanleitung unter „Dank und Kleingedrucktes".'
      : '\u00a9 2026 Breadbin Runner\n\n' +
        'A community fan project with no connection to Commodore, Ultimate or the ' +
        'High Voltage SID Collection. Built out of fondness for a computer from 1982, ' +
        'free software under GPL-2.0-or-later, without warranty.\n\n' +
        'Full thanks to everyone who made this app and its tools possible are in the ' +
        'user manual, under "Thanks and small print".',
    credits: de
      ? 'Ultimate-Team \u00b7 High Voltage SID Collection \u00b7 Style (C64 Pro Mono) \u00b7 ' +
        'und alle, die für den C64 noch heute Demos, Spiele und Musik schreiben.'
      : 'The Ultimate team \u00b7 the High Voltage SID Collection \u00b7 Style (C64 Pro Mono) \u00b7 ' +
        'and everyone still writing demos, games and music for the C64.',
  });
}

// A prevented window close cancels app.quit() on macOS. Wait for key releases
// before closing any windows so a quit still runs the normal beforeunload checks.
let keyboardQuitPending = false;
function releaseKeysBeforeQuit(event) {
  if (keyboardQuitPending) {
    event.preventDefault();
    return;
  }
  const active = Array.from(contexts.values(), owner => owner.keyboard).filter(keyboard => keyboard.active);
  if (!active.length) return;
  event.preventDefault();
  keyboardQuitPending = true;
  void Promise.allSettled(active.map(keyboard => keyboard.stop())).then(results => {
    for (const result of results) if (result.status === 'rejected') console.error(result.reason?.message);
    setImmediate(() => {
      keyboardQuitPending = false;
      app.quit();
    });
  });
}

// Der Hauptprozess verbindet die Fenster mit den Diensten in den Fachordnern.
// Jeder Kanal hat ein Gegenstück in preload.cjs. Ein zweites Fenster verwendet
// dieselben Handler. Der Absender bestimmt, zu welchem Fenster ein Auftrag gehört.
function installIPC() {
  if (ipcInstalled) return;
  ipcInstalled = true;
  app.on('before-quit', releaseKeysBeforeQuit);
  registerWindowHandlers();
  registerLiveVideoHandlers();
  registerUltimateControlHandlers();
  registerJiffyHandlers();
  registerAudioProfileHandlers();
  registerPreferencesHandlers();
  registerRadioHandlers();
  registerCredentialsAndArtworkHandlers();
  registerDesignHandlers();
  registerHelpAndConsentHandlers();
  registerSidLibraryHandlers();
  registerDeviceRequestHandlers();
  registerKeyboardHandlers();
  registerFileTransferHandlers();
  registerReuHandlers();
  registerTransferControlHandlers();
}

const reportTransfer = (event, id) => bytes => {
  if (!event.sender.isDestroyed()) event.sender.send('c64:transfer-progress', { id, bytes });
};

function registerWindowHandlers() {
  ipcMain.handle('c64:update-check', event => (isAppFrame(event) ? findNewVersion() : null));
  ipcMain.on('c64:update-show', event => {
    if (isAppFrame(event)) void showUpdates();
  });
  ipcMain.handle(
    'c64:mini-open',
    (event, data) => isAppFrame(event) && contexts.get(event.sender.id).transferMini.open(data)
  );
  ipcMain.on('c64:mini-update', (event, data) => {
    if (isAppFrame(event)) contexts.get(event.sender.id).transferMini.update(data);
  });
  ipcMain.on('c64:about-ready', event => {
    if (!isAppFrame(event)) return;
    const owner = contexts.get(event.sender.id);
    owner.aboutReady = true;
    if (owner.aboutPending) {
      owner.aboutPending = false;
      event.sender.send('c64:show-about');
    }
  });
  ipcMain.on('c64:archive-drop-bounds', (event, bounds) => {
    if (process.platform !== 'win32' || !isAppFrame(event)) return;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    archiveDrop?.setBounds(win, bounds, message => {
      if (!event.sender.isDestroyed()) event.sender.send('c64:archive-drop', message);
    });
  });
  ipcMain.on('c64:archive-drop-result', (event, result) => {
    if (isAppFrame(event)) archiveDrop?.report(BrowserWindow.fromWebContents(event.sender), result);
  });
}

function registerLiveVideoHandlers() {
  const { createUltimateHostnames, identityStore } = require('./device/ultimate-hostnames.cjs');
  const names = createUltimateHostnames({
    storage: identityStore(path.join(app.getPath('userData'), 'modern-ultimate-identities.json')),
  });
  require('./services.cjs').useUltimateLookup(names.lookup);
  const support = require('./device/firmware-support.cjs');
  ipcMain.handle('c64:wifi-recovery', (event, id, base, password, deviceId, firmware) =>
    runOwnedRequest(event, id, async (owner, signal) => {
      if (
        !owner.vicWifi ||
        !support.supports('wifiMenu', firmware) ||
        !support.supports('live', firmware) ||
        !deviceId ||
        owner.recoveryPrompt ||
        radioQuitting
      )
        return {};
      const { wifiJournal, offerRecovery } = require('./live/wifi-journal.cjs');
      const win = BrowserWindow.fromWebContents(event.sender);
      const journal = wifiJournal(owner.journalDir, deviceId);
      owner.recoveryPrompt = true;
      try {
        const result = await offerRecovery(
          journal,
          async () => {
            if (signal.aborted || win.isDestroyed() || vicSession.isActive(owner)) return false;
            const answer = await dialog.showMessageBox(win, {
              type: 'question',
              buttons: [tr('Yes'), tr('Later')],
              defaultId: 1,
              cancelId: 1,
              noLink: true,
              message: tr(
                'C64 Ultimate Wi-Fi was paused during the last live video session and may still be off. Turn it back on now?'
              ),
              detail: tr('This may open the Ultimate menu and pause a running program.'),
            });
            return answer.response === 0 && !signal.aborted && !radioQuitting && !win.isDestroyed();
          },
          session => vicSession.run(owner, signal, id, base, password, { deviceId, pause: true }, session)
        );
        if (result && !result.busy && !signal.aborted && !win.isDestroyed()) {
          const message =
            result.wifiError === 'VIC_MENU'
              ? 'Check the menu on the C64. The previous view could not be verified.'
              : result.restored
                ? 'C64 Wi-Fi restored.'
                : 'Wi-Fi could not be verified. On the C64, select Enable in WiFi Network Setup and check the connection.';
          await dialog.showMessageBox(win, {
            type: result.wifiError ? 'warning' : 'info',
            message: tr(message),
          });
        }
        return result || {};
      } finally {
        owner.recoveryPrompt = false;
      }
    })
  );
  ipcMain.handle('c64:vic-start', (event, id, base, password, wifi) =>
    runOwnedRequest(event, id, async (owner, signal) => {
      const result = await vicSession.run(owner, signal, id, base, password, wifi);
      // The parent only supplies a new DHCP address after verifying the
      // return of this paired adapter. Keep pending undo on that device.
      if (result?.restored && result.address && wifi?.deviceId) {
        const route = owner.controlRoutes?.get(wifi.deviceId);
        if (route?.origin === new URL(base).origin) route.origin = 'http://' + result.address;
      }
      return result;
    })
  );
  ipcMain.handle('c64:vic-next', (event, id, previous) =>
    isAppFrame(event) ? vicSession.next(contexts.get(event.sender.id), id, previous) : null
  );
  ipcMain.handle('c64:vic-capture', (event, id, action, data) =>
    isAppFrame(event) ? vicSession.capture(contexts.get(event.sender.id), id, action, data) : { ok: false }
  );
  ipcMain.handle('c64:discover-ultimate', event => {
    if (!isAppFrame(event)) throw Error('Untrusted application frame');
    return names.choices();
  });
  ipcMain.handle('c64:confirm-ultimate-host', async (event, host, deviceId) => {
    if (!isAppFrame(event)) return { ok: false, error: 'Untrusted application frame' };
    try {
      await names.confirm(host, deviceId);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: uiError(error) };
    }
  });
}

function registerUltimateControlHandlers() {
  ultimateControl = require('./device/ultimate-control.cjs').createControl(
    key => radioProfileStorage(path.join(app.getPath('userData'), 'ultimate-control-' + key + '.json')),
    { busy: () => pcmReuWriting || !!worldRadio?.connectedClients }
  );
  ipcMain.handle('c64:ultimate-control', async (event, action, options) => {
    if (!isAppFrame(event) || radioQuitting) return { ok: false, code: 'CONTROL_BUSY' };
    const owner = contexts.get(event.sender.id);
    try {
      const { host, password = '', id } = options;
      if (
        typeof host !== 'string' ||
        host.length > 512 ||
        typeof password !== 'string' ||
        password.length > 4096
      )
        throw Error();
      const configured = profileDevice(owner.services, host, password);
      // Re-evaluate the paired path per request, including during shutdown,
      // when the original wireless interface becomes available again.
      owner.controlRoutes ??= new Map();
      let route = owner.controlRoutes.get(id);
      if (!route || route.origin !== configured.origin) route = { origin: configured.origin };
      const device = {
        request: (...args) =>
          profileDevice(owner.services, vicSession.liveHost(owner, route.origin), password).request(...args),
      };
      const result = await ultimateControl.run(action, device, {
        id,
        values: options.values,
        expected: options.expected,
      });
      owner.controlRoutes.set(id, route);
      return { ok: true, ...result };
    } catch (error) {
      return { ok: false, code: /^CONTROL_/.test(error.code) ? error.code : 'CONTROL_NETWORK' };
    }
  });
}

function registerJiffyHandlers() {
  const { createJiffyController } = require('./device/jiffy-device.cjs');
  const { jiffyDevice, jiffyStorage } = require('./device/jiffy-transport.cjs');
  const jiffy = createJiffyController(jiffyStorage(path.join(app.getPath('userData'), 'JiffyDOS')));
  ipcMain.handle('c64:jiffy', async (event, action, options = {}) => {
    if (!isAppFrame(event))
      return { ok: false, code: 'JIFFY_CONNECTION', error: 'Untrusted application frame' };
    let device;
    try {
      if (!['status', 'import', 'enable', 'disable'].includes(action))
        throw Error('Unknown JiffyDOS action.');
      if (action !== 'status' && (typeof options?.deviceId !== 'string' || !options.deviceId))
        throw Object.assign(Error('Check the selected Ultimate again.'), { code: 'JIFFY_DEVICE' });
      device = jiffyDevice(contexts.get(event.sender.id).services, options);
      return {
        ok: true,
        ...(await jiffy.run(action, device, {
          deviceId: options.deviceId,
          revision: options.revision,
          files: options.files,
        })),
      };
    } catch (error) {
      return { ok: false, code: error.code || 'JIFFY_CONNECTION', error: uiError(error) };
    } finally {
      device?.close();
    }
  });
}

function registerAudioProfileHandlers() {
  const radioStorage = radioProfileStorage(path.join(app.getPath('userData'), 'modern-radio-restore.json'));
  const lightStorage = radioProfileStorage(
    path.join(app.getPath('userData'), 'modern-pcm-light-restore.json')
  );
  const { createAudioProfiles } = require('./audio-profile-sessions.cjs');
  const studioStorage = radioProfileStorage(
    path.join(app.getPath('userData'), 'modern-studio-light-restore.json')
  );
  const audioProfiles = createAudioProfiles(radioStorage, lightStorage, {
    studioStorage,
    radioConnected: () => Boolean(worldRadio?.connectedClients),
    onRadioError: radioProfileError,
    onPcmError: error => console.error('PCM/REU:', error.message),
    radioBusyError: () =>
      Error(
        i18n.language === 'de'
          ? 'Beende zuerst das Lichtprofil im PCM/REU-Studio.'
          : 'End the light profile in PCM/REU Studio first.'
      ),
  });
  ({ radio: radioProfiles, pcm: pcmLightProfiles } = audioProfiles);
  studioLighting = createStudioLighting(studioStorage, {
    coordinate: audioProfiles.coordinate,
    canAcquire: audioProfiles.canStartStudioLighting,
  });
  ipcMain.handle('c64:studio-lighting', async (event, action, options = {}) => {
    if (!isAppFrame(event)) return { ok: false, error: 'Untrusted application frame' };
    try {
      const owner = contexts.get(event.sender.id).studioLightOwner;
      if (action === 'release')
        return { ok: true, ...(await studioLighting.release(owner, options?.sessionId)) };
      if (action === 'status') return { ok: true, ...(await studioLighting.status(owner)) };
      if (!['acquire', 'check'].includes(action) || radioQuitting)
        throw Error('Musikstudio-Licht ist nicht verfügbar.');
      const device = studioLightDevice(
        contexts.get(event.sender.id).services,
        options?.host,
        options?.password
      );
      if (action === 'check')
        return { ok: true, ...(await studioLighting.checkZones(device, options.zones)) };
      return { ok: true, ...(await studioLighting.acquire(owner, device, options?.zones)) };
    } catch (error) {
      return { ok: false, code: error.code, error: uiError(error) };
    }
  });
  ipcMain.handle('c64:pcm-light-profile', async (event, action, options = {}) => {
    if (!isAppFrame(event)) return { ok: false, error: 'Untrusted application frame' };
    const owner = contexts.get(event.sender.id),
      view = owner.pcmView;
    try {
      if (
        !['status', 'inspect-start', 'begin', 'launched', 'stop', 'abort', 'restore'].includes(action) ||
        !options ||
        typeof options !== 'object'
      )
        throw Error('Unknown PCM light action.');
      if (radioQuitting && action !== 'abort') throw Error('Command is closing.');
      const device =
        action === 'status' && !options.host
          ? null
          : pcmLightDevice(owner.services, options.host, options.password);
      const result = await pcmLightProfiles.run(action, device, options);
      if (action === 'begin') {
        if (event.sender.isDestroyed() || view !== owner.pcmView) {
          await pcmLightProfiles.run('abort', null, { sessionId: result.sessionId });
          throw Error('PCM transfer cancelled.');
        }
        owner.pendingPcmLight = result.sessionId;
      } else if (
        ['launched', 'abort', 'stop'].includes(action) &&
        owner.pendingPcmLight === options.sessionId
      ) {
        owner.pendingPcmLight = null;
      }
      return { ok: true, ...result };
    } catch (error) {
      return { ok: false, code: error.code, error: uiError(error) };
    }
  });
  ipcMain.handle('c64:radio-profile', async (event, action, options = {}) => {
    if (!isAppFrame(event)) return { ok: false, error: 'Untrusted application frame' };
    try {
      if (
        ![
          'status',
          'inspect',
          'apply',
          'restore',
          'inspect-start',
          'begin',
          'inspect-studio',
          'begin-studio',
          'verify-studio',
          'launched',
          'abort',
          'stop',
        ].includes(action)
      )
        throw Error('Ungültige Radioprofil-Aktion.');
      if (radioQuitting) throw Error('Die App wird beendet.');
      if (['apply', 'restore', 'begin', 'begin-studio'].includes(action) && worldRadio?.connectedClients)
        throw Error('Beende das Radio am C64 mit der Leertaste oder Q und versuche es erneut.');
      if (action === 'stop' || action === 'abort') {
        if (action === 'abort' && !options.sessionId) throw Error('Die Radiositzung fehlt.');
        return { ok: true, ...(await stopProfileSession(options.sessionId, action === 'abort')) };
      }
      let device = null;
      if (action !== 'status') {
        const owner = contexts.get(event.sender.id),
          password = radioSessionPassword;
        device = profileDevice(owner.services, radioSessionHost, password);
        if (action === 'inspect-studio' || action === 'begin-studio') {
          // Keep the paired origin for the relay. The LAN path can change
          // while video is open or closing, including during restoration.
          const origin = device.origin;
          device = {
            origin,
            request: (...args) =>
              profileDevice(owner.services, vicSession.liveHost(owner, origin), password).request(...args),
          };
        }
      }
      return { ok: true, ...(await radioProfiles.run(action, device, options)) };
    } catch (error) {
      return { ok: false, error: uiError(error) };
    }
  });
}

function registerPreferencesHandlers() {
  ipcMain.handle('c64:archive-drop-log', event =>
    isAppFrame(event) && archiveDrop ? shell.openPath(archiveDrop.logPath) : false
  );
  ipcMain.on('c64:language', (event, language) => {
    if (!isAppFrame(event) || !['en', 'de'].includes(language)) return;
    const changed = language !== i18n.language;
    i18n.setLanguage(language);
    applyAboutPanel(language);
    if (changed) {
      worldRadio?.setLanguage(language);
      if (radioExportAddress) {
        try {
          writeRadioExport(radioExportAddress);
        } catch (error) {
          radioProfileError(error);
        }
      }
    }
    try {
      fs.writeFileSync(path.join(app.getPath('userData'), 'language.json'), JSON.stringify({ language }));
    } catch {}
    setMenu();
  });
  ipcMain.on('c64:navigation-modules', (event, modules) => {
    if (!isAppFrame(event) || !modules || typeof modules !== 'object') return;
    navigationModules = Object.fromEntries(NAVIGATION.map(page => [page.id, modules[page.id] !== false]));
    setMenu();
  });
  ipcMain.handle('c64:feedback-email', event =>
    isAppFrame(event) ? shell.openExternal(FEEDBACK_EMAIL_URL).then(() => true) : false
  );
  ipcMain.handle('c64:report-issue', event =>
    isAppFrame(event) && isFeedbackURL(PROJECT_ISSUES_URL)
      ? shell.openExternal(PROJECT_ISSUES_URL).then(() => true)
      : false
  );
  ipcMain.handle('c64:open-library', (event, id) => {
    const url = typeof id === 'string' && Object.hasOwn(LIBRARY_URLS, id) ? LIBRARY_URLS[id] : null;
    return isAppFrame(event) && url && isFeedbackURL(url) ? shell.openExternal(url).then(() => true) : false;
  });
  ipcMain.handle('c64:custom-font', async (event, action) => {
    if (!isAppFrame(event) && !(action === 'read' && isEditorFrame(event)))
      return { ok: false, error: 'Untrusted application frame' };
    try {
      const store = require('./design/custom-font.cjs').createFontStore(app.getPath('userData'));
      if (action === 'read') return { ok: true, font: store.read() };
      if (action === 'reset') {
        store.reset();
        return { ok: true, font: null };
      }
      if (action === 'choose') {
        const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
          properties: ['openFile'],
          filters: [{ name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] }],
        });
        if (result.canceled || !result.filePaths.length) return { ok: true, canceled: true };
        return { ok: true, font: store.choose(result.filePaths[0]) };
      }
      return { ok: false, error: 'Unknown font action' };
    } catch (error) {
      return { ok: false, error: uiError(error) };
    }
  });
}

function registerRadioHandlers() {
  ipcMain.handle('c64:radio-catalog', async (event, action, payload = {}) => {
    if (!isAppFrame(event)) return { ok: false };
    try {
      const library = catalog();
      if (action === 'add') await library.add(payload.stations);
      else if (action === 'remove') {
        if (worldRadio?.connectedClients)
          throw Error('Stop World Radio on the C64 before deleting a station.');
        library.remove(payload.id);
      } else if (action === 'favorite') library.toggle(payload.id);
      else if (action === 'migrate') library.migrate(payload.favorites);
      else if (!['list', 'image'].includes(action)) throw Error('Unknown catalog action.');
      if (['favorite', 'add', 'remove', 'migrate'].includes(action) && radioExportAddress)
        writeRadioExport(radioExportAddress);
      const stations = library.stations();
      return {
        ok: true,
        stations: stations.map(({ id, name, genre, country, url }, i) => ({
          id,
          name,
          genre,
          country,
          index: i + 1,
          ...(id.startsWith('user-') ? { custom: true, url } : {}),
        })),
        favorites: library.favorites(),
        packs: catalogModule.packs,
        image: action === 'image' ? catalogModule.catalogImage(stations, library.favorites()) : undefined,
      };
    } catch (error) {
      return { ok: false, error: uiError(error) };
    }
  });
  ipcMain.handle('c64:studio-radio-address', async event => {
    if (!isAppFrame(event)) return { ok: false };
    try {
      return { ok: true, address: (await startWorldRadio()).address };
    } catch (error) {
      return { ok: false, error: uiError(error) };
    }
  });
  ipcMain.handle('c64:radio-program', async (event, options = {}) => {
    if (!isAppFrame(event)) return { ok: false, error: uiError('Nicht autorisiert') };
    try {
      if (radioQuitting) throw Error('Die App wird beendet.');
      let ticket;
      if (options.sessionId) {
        const device = profileDevice(
          contexts.get(event.sender.id).services,
          radioSessionHost,
          radioSessionPassword
        );
        ({ ticket } = await radioProfiles.run('program', device, options));
      }
      const { address } = await startWorldRadio();
      if (options.programmatic) {
        if (!ticket || options.light)
          throw Error('Das Musikstudio benötigt eine bestätigte Radiositzung ohne SID-Lichtprofil.');
        return { ok: true, address, ticket };
      }
      return {
        ok: true,
        bytes: radioModule.configuredProgram(radioTemplate(), address, {
          station: options.station,
          quality: options.quality,
          autoplay: true,
          light: !!options.light,
          ticket,
          language: i18n.language,
          stations: catalog().stations(),
          favorites: catalog().favorites(),
        }),
      };
    } catch (error) {
      return { ok: false, error: uiError(error) };
    }
  });
  ipcMain.on('c64:radio-password', (event, password, host) => {
    if (
      !isAppFrame(event) ||
      typeof password !== 'string' ||
      password.length > 4096 ||
      typeof host !== 'string' ||
      host.length > 255
    )
      return;
    radioSessionPassword = password;
    radioSessionHost = host;
    radioWindowId = event.sender.id;
    if (!host || radioQuitting) return;
    try {
      const device = profileDevice(contexts.get(event.sender.id).services, host, password);
      void studioLighting
        .recover(studioLightDevice(contexts.get(event.sender.id).services, host, password))
        .catch(e => console.error('Musikstudio:', e.message));
      void pcmLightProfiles.run('recover', device).catch(e => console.error('PCM/REU:', e.message));
      void radioProfiles.run('recover', device).catch(radioProfileError);
    } catch {
      /* The connection editor can send a partially entered host. */
    }
  });
}

function registerCredentialsAndArtworkHandlers() {
  ipcMain.on('c64:credentials-sync', event => {
    event.returnValue = isAppFrame(event) ? readCredentials() : { available: false, rest: '', ftp: '' };
  });
  ipcMain.handle('c64:credentials', async (event, action, key, value) => {
    if (!isAppFrame(event)) return false;
    if (action === 'save') return updateCredential(key, value);
    if (action === 'delete') return updateCredential(key, '');
    return false;
  });
  ipcMain.handle('c64:scene-art', async (event, action, scene, value) => {
    if (!isAppFrame(event)) return null;
    if (action === 'list') return sceneArtView();
    if (!ART_SCENES.has(scene)) throw Error('Unknown SID scene.');
    if (action === 'restore') return writeSceneArtChoice(scene, null);
    if (action === 'preset') {
      if (!Number.isInteger(value) || value < 0 || value >= 15) throw Error('Unknown image motif.');
      return writeSceneArtChoice(scene, { kind: 'preset', index: value });
    }
    if (action === 'custom') {
      // The sandboxed preload derives this path from a real File with
      // webUtils.getPathForFile. Recheck type, byte size and decoded dimensions.
      if (
        typeof value !== 'string' ||
        !path.isAbsolute(value) ||
        !['.png', '.jpg', '.jpeg', '.webp'].includes(path.extname(value).toLowerCase())
      )
        throw Error('Choose a PNG, JPG or WEBP image.');
      const stat = fs.statSync(value);
      if (!stat.isFile() || stat.size > 10 * 1024 * 1024)
        throw Error('The image must be smaller than 10 MB.');
      const image = nativeImage.createFromBuffer(fs.readFileSync(value));
      const size = image.getSize();
      if (image.isEmpty() || size.width < 64 || size.height < 64 || size.width > 8192 || size.height > 8192)
        throw Error('The image dimensions are unsupported.');
      fs.mkdirSync(sceneArtRoot(), { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(sceneArtRoot(), `${scene}.png`), image.toPNG(), { mode: 0o600 });
      return writeSceneArtChoice(scene, { kind: 'custom' });
    }
    return null;
  });
}

function registerDesignHandlers() {
  // Design profile. The app window may read the profile and open the editor;
  // only the editor window may write, reset, export or import. Every value is
  // validated against the shared schema before it touches disk or another
  // window, and again in the renderer before it reaches a stylesheet.
  ipcMain.on('c64:design-profile-sync', event => {
    event.returnValue =
      isAppFrame(event) || isEditorFrame(event)
        ? withSystemLook(readDesignProfile())
        : validateDesignProfile(null);
  });
  ipcMain.handle('c64:design-open', event => {
    if (!isAppFrame(event)) return false;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win) openDesignEditor(win);
    return true;
  });
  ipcMain.on('c64:design-preview', (event, profile) => {
    if (!isEditorFrame(event)) return;
    pushDesignProfile(profile);
  });
  ipcMain.handle('c64:design-profile', async (event, action, payload) => {
    if (!isEditorFrame(event)) return null;
    if (action === 'write') {
      const clean = validateDesignProfile(payload);
      try {
        fs.writeFileSync(designProfilePath(), JSON.stringify(clean, null, 2));
      } catch (error) {
        throw new Error(tr('The design could not be saved: ') + error.message);
      }
      pushDesignProfile(clean);
      return clean;
    }
    if (action === 'reset') {
      try {
        fs.unlinkSync(designProfilePath());
      } catch {}
      const empty = validateDesignProfile(null);
      pushDesignProfile(empty);
      return empty;
    }
    if (action === 'export') {
      const { canceled, filePath } = await dialog.showSaveDialog(designEditor.win, {
        title: tr('Export theme'),
        defaultPath: path.join(app.getPath('documents'), 'design-profile.json'),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (canceled || !filePath) return false;
      fs.writeFileSync(filePath, JSON.stringify(validateDesignProfile(payload), null, 2));
      return true;
    }
    if (action === 'import') {
      const { canceled, filePaths } = await dialog.showOpenDialog(designEditor.win, {
        title: tr('Import theme'),
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (canceled || !filePaths?.[0]) return null;
      // A design profile is a few hundred bytes; anything large is the wrong file.
      if (fs.statSync(filePaths[0]).size > 65536)
        throw new Error(tr('That file is too large to be a design profile.'));
      return validateDesignProfile(JSON.parse(fs.readFileSync(filePaths[0], 'utf8')));
    }
    return readDesignProfile();
  });
}

function registerHelpAndConsentHandlers() {
  // The manuals live inside the packaged app, so they are always there and
  // always match the version. They are copied into the temp folder first
  // because macOS cannot open a file from inside the archive.
  ipcMain.handle('c64:manual', async (event, language) => {
    if (!isAppFrame(event)) return false;
    const file =
      language === 'en' ? 'Manual-Cyberpunk-C64-Command-EN.pdf' : 'Anleitung-Cyberpunk-C64-Command-DE.pdf';
    const source = path.join(__dirname, '..', 'docs', 'pdf', file);
    if (!fs.existsSync(source)) return false;
    const target = path.join(app.getPath('temp'), file);
    try {
      fs.copyFileSync(source, target);
      const failure = await shell.openPath(target);
      return !failure;
    } catch {
      return false;
    }
  });

  // No counter or network failure means no displayed number.
  // Both operations are local. Only a trusted app frame can change consent.
  ipcMain.on('c64:counter-consent', event => {
    event.returnValue = isAppFrame(event) && readCounterConsent();
  });
  ipcMain.on('c64:set-counter-consent', (event, allowed) => {
    event.returnValue = isAppFrame(event) && saveCounterConsent(allowed);
  });
  ipcMain.handle('c64:install-count', async event => {
    if (!isAppFrame(event) || !INSTALL_COUNTER_URL) return null;
    return readInstallCount();
  });
}

function registerSidLibraryHandlers() {
  // Only a directory picked here or restored from our own index grants
  // read access. Neither a scan request nor a save can replace that grant.
  const hvscLibrary = require('./sid/hvsc-library.cjs').library(hvscIndexPath, tr);
  ipcMain.handle('c64:hvsc', async (event, action, payload) => {
    if (!isAppFrame(event)) return null;
    const win = BrowserWindow.fromWebContents(event.sender);
    if (action === 'list-own') return listOwnSids();
    if (action === 'import-own') return importOwnSids(payload);
    if (action === 'choose-own') {
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: tr('Add own SID files'),
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'SID', extensions: ['sid'] }],
      });
      return canceled ? null : importOwnSids(filePaths);
    }
    if (action === 'delete-own') {
      const root = ownSidRoot();
      const files = [...new Set(Array.isArray(payload) ? payload : [])].filter(
        file =>
          typeof file === 'string' &&
          path.dirname(path.resolve(file)) === root &&
          /\.sid$/i.test(file) &&
          fs.existsSync(file) &&
          fs.lstatSync(file).isFile()
      );
      if (!files.length) return { deleted: [] };
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        buttons: [tr('Cancel'), tr('Move to Trash')],
        defaultId: 0,
        cancelId: 0,
        message: tr('Delete the selected own SIDs?'),
        detail: tr('The selected files will be moved to the Trash or Recycle Bin.'),
      });
      if (response !== 1) return { deleted: [] };
      const deleted = [];
      for (const file of files) {
        await shell.trashItem(file);
        deleted.push(file);
      }
      return { deleted };
    }
    if (action === 'export-scenes') {
      const scenes = validateHvscScenes(payload?.scenes || payload);
      const customScene = validateHvscCustomScene(payload?.customScene);
      const document = { format: HVSC_SCENES_FORMAT, version: 1, scenes, customScene };
      const json = JSON.stringify(document, null, 2);
      if (Buffer.byteLength(json) > 2 * 1024 * 1024) throw new Error(tr('The scene file is too large.'));
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: tr('Export SID scenes'),
        defaultPath: path.join(app.getPath('documents'), 'sid-scenes.json'),
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (canceled || !filePath) return false;
      fs.writeFileSync(filePath, json);
      return true;
    }
    if (action === 'import-scenes') {
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: tr('Import SID scenes'),
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }],
      });
      if (canceled || !filePaths?.[0]) return null;
      if (fs.statSync(filePaths[0]).size > 2 * 1024 * 1024)
        throw new Error(tr('The scene file is too large.'));
      const document = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
      if (document?.format !== HVSC_SCENES_FORMAT || ![1, 2].includes(document?.version))
        throw new Error(tr('This is not a SID scenes file.'));
      return {
        scenes: validateHvscScenes(document),
        customScene: validateHvscCustomScene(document.customScene),
      };
    }
    if (action === 'choose') {
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: tr('Choose the HVSC folder'),
        properties: ['openDirectory'],
        message: tr('Choose the folder you unpacked HVSC into.'),
      });
      if (canceled || !filePaths?.[0]) return null;
      return hvscLibrary.choose(filePaths[0]);
    }
    if (action === 'scan') {
      const root = hvscLibrary.scan(payload?.root);
      if (!fs.statSync(root).isDirectory()) throw new Error(tr('Choose the HVSC folder'));
      const owner = contexts.get(event.sender.id);
      if (owner.scan) throw new Error(tr('A SID scan is already running.'));
      return new Promise((resolve, reject) => {
        const worker = new Worker(path.join(__dirname, 'sid', 'hvsc-scan-worker.cjs'), {
          workerData: { root },
        });
        let settled = false;
        const finish = (error, value) => {
          if (settled) return;
          settled = true;
          owner.scan = null;
          if (error) reject(error);
          else resolve(value);
        };
        owner.scan = {
          cancel: () => {
            worker.terminate().catch(() => {});
            finish(Object.assign(new Error(tr('SID scan cancelled.')), { name: 'AbortError' }));
          },
        };
        worker.on('message', message => {
          if (settled) return;
          if (message?.type === 'progress' && !event.sender.isDestroyed())
            event.sender.send('c64:hvsc-scan-progress', { files: message.files, folders: message.folders });
          if (message?.type === 'done')
            finish(null, { root: message.root, files: message.files, truncated: message.truncated });
        });
        worker.once('error', error => finish(error));
        worker.once('exit', code => {
          if (!settled) finish(new Error(`SID scan stopped (${code}).`));
        });
      });
    }
    if (action === 'cancel-scan') {
      contexts.get(event.sender.id).scan?.cancel();
      return true;
    }
    if (action === 'read') {
      const file = String(payload?.path || '');
      const ownFile =
        path.dirname(path.resolve(file)) === ownSidRoot() &&
        fs.existsSync(file) &&
        fs.lstatSync(file).isFile();
      if ((!ownFile && !hvscLibrary.allows(file)) || !/\.sid$/i.test(file))
        throw new Error(tr('That file is outside the SID folders.'));
      const stat = fs.statSync(file);
      if (stat.size > HVSC_MAX_FILE_BYTES) throw new Error(tr('That file is too large to be a SID tune.'));
      return fs.readFileSync(file);
    }
    if (action === 'load-index') return hvscLibrary.load();
    if (action === 'save-index') return hvscLibrary.save(payload);
    return null;
  });
}

function registerDeviceRequestHandlers() {
  const stereoSession = createStereoSidSession(
    createStereoSidStorage(path.join(app.getPath('userData'), 'Stereo SID'))
  );
  const handlePlayback = createSidPlayback(
    (origin, task) => studioLighting.afterSidStart(origin, task),
    result => {
      if (result.status === 'restored')
        console.info(
          'SID Music:',
          result.sources || result.source,
          'zones',
          result.zones,
          result.secondAddress || 'single SID'
        );
      if (result.status === 'error') console.warn('SID Music:', result.reason);
    },
    stereoSession
  );
  ipcMain.handle('c64:request', (event, id, request) =>
    runOwnedRequest(event, id, (owner, signal) =>
      handlePlayback(
        owner.services,
        vicSession.liveRequest(owner, request),
        signal,
        reportTransfer(event, id)
      )
    )
  );
}

function registerKeyboardHandlers() {
  ipcMain.handle('c64:live-keyboard', async (event, action, payload = {}) => {
    if (!isAppFrame(event)) throw Error('Untrusted application frame');
    const owner = contexts.get(event.sender.id),
      keyboard = owner.keyboard;
    if (action === 'start') {
      const { host, password } = payload;
      if (typeof host !== 'string' || typeof password !== 'string' || password.length > 4096)
        throw Error('Invalid connection.');
      const url = new URL(host);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash
      )
        throw Error('Invalid Ultimate address.');
      const origin = url.origin,
        headers = password ? { 'X-Password': password } : {};
      // Keep press and release on the same interface, even if the viewer
      // starts restoring Wi-Fi while a key is still down.
      const inputUrl = vicSession.liveRequest(owner, {
        url: origin + '/v1/machine:input',
        method: 'GET',
      }).url;
      const request = async (method, events) => {
        const response = await owner.services.handleRequest({
          url: inputUrl,
          method,
          headers: { ...headers, ...(events ? { 'Content-Type': 'application/json' } : {}) },
          ...(events ? { body: Buffer.from(JSON.stringify({ events }), 'utf8') } : {}),
        });
        const text = Buffer.from(response.body).toString('utf8');
        let data = null;
        if (text) {
          try {
            data = JSON.parse(text);
          } catch {
            if (method === 'GET') throw Error('Invalid keyboard response.');
          }
        }
        const errors = Array.isArray(data?.errors)
          ? data.errors.filter(value => typeof value === 'string')
          : [];
        if (response.status < 200 || response.status >= 300 || errors.length)
          throw Error(errors.join(', ') || `Keyboard request failed (HTTP ${response.status}).`);
        return data;
      };
      const ultimate = {
        origin,
        checkKeyboard: async () => {
          const state = await request('GET');
          if (!Array.isArray(state?.keyboard?.inputs))
            throw Error('The connected firmware does not provide the keyboard interface.');
        },
        keyboardEvents: events => request('POST', events),
      };
      return keyboard.start(ultimate);
    }
    if (action === 'input')
      return keyboard.input(payload.id, payload.source, payload.keys, payload.stepStation === true);
    if (action === 'stop') return keyboard.stop(payload.id);
    throw Error('Unknown keyboard action.');
  });
}

function registerFileTransferHandlers() {
  ipcMain.handle('c64:copy-connection-status', (event, ultimate, ftp) => {
    if (!isAppFrame(event)) return false;
    const allowed = new Set(['ONLINE', 'OFFLINE', 'CONNECTING']);
    if (!allowed.has(ultimate) || !allowed.has(ftp)) return false;
    clipboard.writeText(`Cyberpunk C64 Command ${app.getVersion()}\nUltimate: ${ultimate}\nFTP: ${ftp}`);
    return true;
  });
  ipcMain.handle('c64:file-index', (event, action, config, payload = {}) => {
    if (!isAppFrame(event)) return { ok: false, error: 'Untrusted application frame' };
    const index = contexts.get(event.sender.id).fileIndex;
    try {
      if (action === 'start') return { ok: true, status: index.start(config) };
      if (action === 'refresh') return { ok: true, status: index.start(config, { force: true }) };
      if (action === 'cancel') return { ok: true, status: index.cancel() };
      if (action === 'pause') return { ok: true, status: index.setPaused(payload?.paused) };
      if (action === 'status') return { ok: true, status: index.status() };
      if (action === 'search') {
        if (!index.matches(config))
          return { ok: false, error: 'No file index is available for this device.' };
        return {
          ok: true,
          ...index.search(payload?.query, payload?.sort, payload?.offset ?? 0, payload?.type ?? 'all'),
        };
      }
      if (action === 'update-folder')
        return {
          ok: true,
          status: index.matches(config)
            ? index.updateFolder(payload?.folder, payload?.entries)
            : index.status(),
        };
      return { ok: false, error: 'Unknown file index action.' };
    } catch (error) {
      return { ok: false, error: uiError(error.message || 'File index failed.') };
    }
  });

  // File objects come from the chooser or a drop. Only the isolated preload
  // resolves paths. A time-limited grant could expire while a batch waits.
  // file-transfers checks the absolute path and the opened descriptor.
  ipcMain.handle('c64:upload-file', (event, id, request, filePath) =>
    runOwnedRequest(event, id, (owner, signal) =>
      owner.files.upload(request, filePath, signal, reportTransfer(event, id))
    )
  );
  ipcMain.handle('c64:download-folder', (event, id, request, remotePath, name) =>
    runOwnedRequest(event, id, (owner, signal) =>
      require('./files/folder-download.cjs').downloadFolder({
        services: owner.services,
        chooseDirectory: () => {
          owner.transferMini.dismiss({ navigate: false });
          return dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
            title: tr('Choose destination folder'),
            properties: ['openDirectory', 'createDirectory'],
          });
        },
        request,
        remotePath,
        name,
        signal,
        onProgress: reportTransfer(event, id),
      })
    )
  );
  ipcMain.handle('c64:save-remote-file', (event, id, request, filename) =>
    runOwnedRequest(event, id, (owner, signal) =>
      owner.files.download(request, filename, signal, reportTransfer(event, id))
    )
  );
  ipcMain.handle('c64:save-disk-image', (event, filename, bytes) => {
    if (!isAppFrame(event)) throw new Error('Untrusted application frame');
    return contexts.get(event.sender.id).files.saveDiskImage(filename, bytes);
  });
  ipcMain.on('c64:confirm-disk-unload', async (event, filename, bytes) => {
    let outcome = 'cancelled';
    try {
      if (!isAppFrame(event)) return;
      const owner = contexts.get(event.sender.id);
      const win = BrowserWindow.fromWebContents(event.sender);
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        title: tr('Disk workbench'),
        message: tr('Save the changes to the disk image?'),
        detail: filename,
        buttons: [tr('Save a copy…'), tr('Cancel'), tr('Discard changes')],
        defaultId: 0,
        cancelId: 1,
        noLink: true,
      });
      if (response === 2) outcome = 'discarded';
      if (response === 0) outcome = await owner.files.saveDiskImage(filename, bytes);
    } catch (error) {
      outcome = 'failed';
      console.error('Disk workbench:', error.message);
    } finally {
      event.returnValue = outcome;
    }
  });
}

function registerReuHandlers() {
  ipcMain.handle('c64:pcm-load-reu', (event, id, host, password, sample, marker) =>
    runOwnedRequest(event, id, async (owner, signal) => {
      if (pcmReuWriting || ultimateControl?.writing || worldRadio?.connectedClients) throw Error('REU_BUSY');
      pcmReuWriting = true;
      try {
        return await loadReu(
          vicSession.liveHost(owner, host),
          password,
          sample,
          marker,
          signal,
          (bytes, total) => {
            if (!event.sender.isDestroyed()) event.sender.send('c64:pcm-reu-progress', { id, bytes, total });
          }
        );
      } finally {
        pcmReuWriting = false;
      }
    })
  );
}

function registerTransferControlHandlers() {
  ipcMain.handle('c64:transfer-pause', (event, id, paused) => {
    if (!isAppFrame(event) || typeof paused !== 'boolean') return false;
    const owner = contexts.get(event.sender.id);
    const pending = owner.pending.get(id);
    return !!pending && owner.services.setTransferPaused?.(pending.signal, paused) === true;
  });
  ipcMain.on('c64:cancel', (event, id) => {
    if (isAppFrame(event)) contexts.get(event.sender.id).pending.get(id)?.abort();
  });
}

// Das interne app://-Protokoll liefert die gebaute Oberfläche aus dist/.
function installProtocol(ses, rendererDir = path.join(__dirname, '../dist')) {
  if (configuredSessions.has(ses)) return;
  configuredSessions.add(ses);
  const mime = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.wasm': 'application/wasm',
    '.css': 'text/css',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.sid': 'application/octet-stream',
  };
  const photos = new Set([
    '/assets/originals/1541.webp',
    '/assets/originals/disk.webp',
    '/assets/originals/c64-keyboard.webp',
    '/assets/breadbin-runner.jpg',
  ]);
  ses.protocol.handle('app', async request => {
    try {
      const url = new URL(request.url);
      if (url.host !== 'command' || request.method !== 'GET')
        return new Response('Not found', { status: 404 });
      const resource = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const listen = /^\/radio\/([a-z0-9-]+)$/.exec(resource);
      if (listen)
        return await radioModule.stationAudio(listen[1], request.signal, fetch, [
          ...catalog().stations(),
          ...catalogModule.available,
        ]);
      // Only the generated renderer, never app source, settings or arbitrary local files.
      if (
        resource !== '/assets/SID-Check.sid' &&
        !photos.has(resource) &&
        !/^\/(?:(?:index|editor|transfer-mini|update)\.html|(?:app|storage|startup|transport|i18n|editor|vic-stereo|idf-worker)\.js|(?:utilities|startup|editor|neonkern)\.css|vendor\/(?:react|react-dom)\.js|sid-worker\.mjs|sid-engine\/(?:sidlite\/)?[A-Za-z0-9_.-]+\.(?:js|wasm)|assets\/favicon\.ico|assets\/[A-Za-z0-9_.-]+\.(?:woff2?|webp|png|svg))$/.test(
          resource
        )
      )
        return new Response('Not found', { status: 404 });
      const body = await fs.promises.readFile(path.join(rendererDir, resource.slice(1)));
      return new Response(body, {
        headers: {
          'Content-Type': `${mime[path.extname(resource)]}; charset=utf-8`,
          'Content-Security-Policy':
            resource === '/sid-worker.mjs'
              ? "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'self'"
              : CSP,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    } catch (_) {
      return new Response('Not found', { status: 404 });
    }
  });
  const livePermission = (contents, permission) =>
    permission === 'fullscreen' &&
    !!contents &&
    contents.getURL() === APP_URL &&
    vicSession.isActive(contexts.get(contents.id));
  ses.setPermissionRequestHandler((contents, permission, callback) =>
    callback(livePermission(contents, permission))
  );
  ses.setPermissionCheckHandler(livePermission);
  // Device traffic is handled by the validated main-process adapter, not a relaxed renderer.
  ses.webRequest.onBeforeRequest((details, callback) => {
    const scheme = new URL(details.url).protocol;
    callback({ cancel: !['app:', 'data:', 'blob:', 'devtools:'].includes(scheme) });
  });
  ses.on('will-download', (event, item, contents) => {
    if (!contents || !contexts.has(contents.id) || !item.getURL().startsWith('blob:app://command/')) {
      event.preventDefault();
      return;
    }
    if (!item.getSavePath())
      item.setSaveDialogOptions({
        title: tr('Save C64 file'),
        buttonLabel: tr('Save'),
        defaultPath: path.join(app.getPath('downloads'), path.basename(item.getFilename())),
      });
    item.once('done', (_event, state) => {
      if (state === 'interrupted' && !contents.isDestroyed()) {
        const win = BrowserWindow.fromWebContents(contents);
        dialog.showMessageBox(win, {
          type: 'error',
          title: tr('File not saved'),
          message: tr('The download was interrupted. Please try saving the file again.'),
        });
      }
    });
  });
}

function readBounds() {
  try {
    return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'window.json'), 'utf8'));
  } catch (_) {
    return null;
  }
}
function designProfilePath() {
  return path.join(app.getPath('userData'), 'design-profile.json');
}
function readDesignProfile() {
  try {
    return validateDesignProfile(JSON.parse(fs.readFileSync(designProfilePath(), 'utf8')));
  } catch {
    const { theme, tokens } = (onNeonkern && DESIGN_PRESETS.find(preset => preset.id === 'neonkern')) || {};
    return validateDesignProfile({ tokens, layout: { theme } });
  }
}
// Neonkern liefert Akzentfarbe und Scanlines mit. Das gespeicherte Profil bleibt davon frei.
const withSystemLook = profile => (onNeonkern ? { ...profile, system: neonkernModule.readLook() } : profile);
function followNeonkern() {
  const stop = neonkernModule.watchLook(() => {
    for (const win of BrowserWindow.getAllWindows())
      if (contexts.has(win.webContents.id))
        win.webContents.send('c64:design-profile-changed', withSystemLook(readDesignProfile()));
  });
  app.once('will-quit', stop);
}
// Consent is separate from the durable counted flag. Existing installations
// have no consent until the user chooses to enable both network requests.
const INSTALL_COUNTER_URL = 'https://cyberpunk-c64-counter.breadbin-runner.workers.dev';

function installCounterPath() {
  return path.join(app.getPath('userData'), 'install-counter.json');
}
function consentPath() {
  return path.join(app.getPath('userData'), 'install-counter-consent.json');
}
function readCounterConsent() {
  try {
    return JSON.parse(fs.readFileSync(consentPath(), 'utf8'))?.allowed === true;
  } catch {
    return false;
  }
}
function canReportInstallation() {
  return app.isPackaged === true && !app.commandLine?.getSwitchValue('user-data-dir');
}
let pendingInstall = null,
  consentRevision = 0;
function saveCounterConsent(allowed) {
  if (typeof allowed !== 'boolean') return false;
  const file = consentPath(),
    temp = file + '.' + require('node:crypto').randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify({ allowed }), { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, file);
  } catch {
    try {
      fs.rmSync(temp, { force: true });
    } catch {}
    return false;
  }
  consentRevision++;
  if (allowed && canReportInstallation()) void pingInstallCounterOnce();
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && contexts.has(win.webContents.id) && !win.webContents.isDestroyed())
      win.webContents.send('c64:counter-consent-changed', allowed);
  }
  return true;
}
async function readInstallCount() {
  if (!INSTALL_COUNTER_URL || !readCounterConsent()) return null;
  const revision = consentRevision;
  try {
    const response = await fetch(INSTALL_COUNTER_URL + '/count', {
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (revision !== consentRevision || !readCounterConsent()) return null;
    return Number.isSafeInteger(data.count) && data.count >= 0 ? data.count : null;
  } catch {
    return null;
  }
}
// One in-flight request per profile. Revoking consent keeps the counted flag,
// including when a previously authorized request finishes after revocation.
async function pingInstallCounterOnce() {
  if (!INSTALL_COUNTER_URL || !canReportInstallation() || !readCounterConsent()) return;
  if (pendingInstall) return pendingInstall;
  try {
    if (JSON.parse(fs.readFileSync(installCounterPath(), 'utf8'))?.counted === true) return;
  } catch (error) {
    if (error.code !== 'ENOENT') return;
  }
  pendingInstall = (async () => {
    try {
      const response = await fetch(INSTALL_COUNTER_URL + '/increment', {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok)
        fs.writeFileSync(installCounterPath(), JSON.stringify({ counted: true }), { mode: 0o600 });
    } catch {} // An offline start must not block launch. Retry next authorized launch.
  })().finally(() => {
    pendingInstall = null;
  });
  return pendingInstall;
}

const HVSC_MAX_FILE_BYTES = 1024 * 1024;
const {
  validateHvscScenes,
  validateHvscCustomScene,
  parseHvscSidHeader,
  HVSC_SCENES_FORMAT,
} = require('./sid/hvsc.js');
function hvscIndexPath() {
  return path.join(app.getPath('userData'), 'hvsc-index.json');
}
function ownSidRoot() {
  return path.resolve(app.getPath('userData'), 'own-sids');
}
function listOwnSids() {
  const root = ownSidRoot();
  fs.mkdirSync(root, { recursive: true });
  const files = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true }).slice(0, 10000)) {
    if (!entry.isFile() || !/\.sid$/i.test(entry.name)) continue;
    const file = path.join(root, entry.name);
    try {
      const stat = fs.statSync(file);
      if (stat.size < 0x76 || stat.size > HVSC_MAX_FILE_BYTES) continue;
      const header = parseHvscSidHeader(fs.readFileSync(file));
      if (!header) continue;
      files.push({
        path: file,
        title: header.name || entry.name.replace(/\.sid$/i, ''),
        author: header.author || '',
        size: stat.size,
      });
    } catch {}
  }
  return files.sort((a, b) => a.title.localeCompare(b.title));
}
function saveOwnSid(root, stem, bytes) {
  for (let number = 1; number <= 999; number++) {
    const filename = `${stem}${number === 1 ? '' : ` (${number})`}.sid`;
    const destination = path.join(root, filename);
    try {
      fs.writeFileSync(destination, bytes, { flag: 'wx' });
      return destination;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  throw new Error('Too many files with the same name');
}
function importOwnSids(rawPaths) {
  const paths = Array.isArray(rawPaths) ? rawPaths : [];
  const root = ownSidRoot();
  fs.mkdirSync(root, { recursive: true });
  const addedPaths = [];
  let rejected = Math.max(0, paths.length - 200);
  for (const raw of paths.slice(0, 200)) {
    let source, bytes;
    try {
      if (typeof raw === 'string') {
        if (!/\.sid$/i.test(raw)) throw new Error('extension');
        source = fs.realpathSync(raw);
        const stat = fs.statSync(source);
        if (!stat.isFile() || stat.size < 0x76 || stat.size > HVSC_MAX_FILE_BYTES) throw new Error('size');
        bytes = fs.readFileSync(source);
      } else {
        if (
          !raw ||
          typeof raw.name !== 'string' ||
          !/\.sid$/i.test(raw.name) ||
          !(raw.bytes instanceof Uint8Array) ||
          raw.bytes.length < 0x76 ||
          raw.bytes.length > HVSC_MAX_FILE_BYTES
        )
          throw new Error('invalid SID');
        source = raw.name;
        bytes = Buffer.from(raw.bytes);
      }
      if (!parseHvscSidHeader(bytes)) throw new Error('header');
    } catch {
      rejected++;
      continue;
    }
    const stem =
      path
        .basename(source)
        .replace(/\.sid$/i, '')
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
        .slice(0, 100)
        .trim() || 'SID';
    try {
      addedPaths.push(saveOwnSid(root, stem, bytes));
    } catch (error) {
      if (!addedPaths.length) throw error;
      return {
        added: addedPaths.length,
        addedPaths,
        rejected: paths.length - addedPaths.length,
        error: error.message,
      };
    }
  }
  return { added: addedPaths.length, addedPaths, rejected };
}
const EDITOR_URL = 'app://command/editor.html';
let designEditor = null;
function sendEditorHistory(win, action) {
  if (win && !win.isDestroyed() && win.webContents.getURL() === EDITOR_URL) {
    win.webContents.send('c64:design-history', action);
  }
}
function isEditorFrame(event) {
  return (
    Boolean(designEditor) &&
    !designEditor.win.isDestroyed() &&
    event.sender.id === designEditor.win.webContents.id &&
    event.senderFrame === event.sender.mainFrame &&
    event.senderFrame.url === EDITOR_URL
  );
}
function pushDesignProfile(profile) {
  if (!designEditor) return;
  const target = BrowserWindow.getAllWindows().find(
    win => !win.isDestroyed() && win.webContents.id === designEditor.targetId
  );
  if (target && !target.webContents.isDestroyed())
    target.webContents.send('c64:design-profile-changed', withSystemLook(validateDesignProfile(profile)));
}
/* A window of its own, placed beside the app when there is room, so the app
   stays fully visible at its real size while you work on it. */
function openDesignEditor(appWin) {
  if (designEditor && !designEditor.win.isDestroyed()) {
    designEditor.targetId = appWin.webContents.id;
    designEditor.win.show();
    designEditor.win.focus();
    return;
  }
  const area = screen.getDisplayMatching(appWin.getBounds()).workArea;
  const bounds = appWin.getBounds();
  const width = Math.min(540, area.width),
    height = Math.min(860, area.height);
  const besideRight = bounds.x + bounds.width + 8 + width <= area.x + area.width;
  const x = besideRight ? bounds.x + bounds.width + 8 : Math.max(area.x, area.x + area.width - width);
  const y = Math.max(area.y, Math.min(bounds.y, area.y + area.height - height));
  const win = new BrowserWindow({
    width,
    height,
    x,
    y,
    minWidth: Math.min(430, area.width),
    minHeight: Math.min(480, area.height),
    show: false,
    backgroundColor: '#02060c',
    title: tr('Theme editor'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      session: appWin.webContents.session,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });
  designEditor = { win, targetId: appWin.webContents.id };
  win.on('focus', () => setMenu(true));
  win.on('blur', () => setMenu(false));
  win.webContents.on('before-input-event', (event, input) => {
    const primary =
      process.platform === 'darwin' ? input.meta && !input.control : input.control && !input.meta;
    if (
      input.type !== 'keyDown' ||
      input.isComposing ||
      input.alt ||
      !primary ||
      input.key.toLowerCase() !== 'z'
    )
      return;
    // Consume the key before Chromium or the native menu also runs the action.
    event.preventDefault();
    sendEditorHistory(win, input.shift ? 'redo' : 'undo');
  });
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.once('ready-to-show', () => {
    if (!win.isDestroyed() && !radioQuitting) win.show();
  });
  win.once('closed', () => {
    // An unsaved preview must not outlive the editor: hand the app its saved
    // look back before letting go of the target.
    pushDesignProfile(readDesignProfile());
    designEditor = null;
    setMenu(false);
  });
  win.loadURL(EDITOR_URL).catch(() => {});
}
// Jedes Fenster hat eigene Aufträge, Übertragungen und eine eigene Gerätesitzung.
function createDesktopWindow({
  services = createServices(),
  rendererDir,
  persistBounds = true,
  chooseSave,
  show = true,
  partition = 'persist:c64-command',
  width,
  height,
  captureFolder,
  chooseCaptureFolder,
  vicWifi = ['darwin', 'win32', 'linux'].includes(process.platform)
    ? require('./live/controller.cjs').start
    : null,
} = {}) {
  initializeArchiveDrop();
  installIPC();
  const ses = session.fromPartition(partition);
  installProtocol(ses, rendererDir);
  const area = screen.getPrimaryDisplay().workArea;
  const previous = persistBounds ? readBounds() : null;
  const size = {
    width: width || Math.min(previous?.width || 1440, area.width),
    height: height || Math.min(previous?.height || 900, area.height),
  };
  const win = new BrowserWindow({
    ...size,
    useContentSize: true,
    // Hidden test windows have no macOS Space to transition into or out of.
    disableHtmlFullscreenWindowResize: !show,
    show: false,
    backgroundColor: onNeonkern ? '#0b0714' : '#02060c',
    title: 'Cyberpunk C64 Command Modern',
    ...(process.platform === 'linux'
      ? { icon: path.join(__dirname, '..', 'dist', 'assets', 'icon-256.png') }
      : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      session: ses,
      ...(onNeonkern ? { defaultFontFamily: neonkernModule.FONTS } : {}),
      additionalArguments: vicWifi ? ['--c64-wifi-pause'] : [],
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      backgroundThrottling: false,
    },
  });
  // Saved sizes describe the content, but the minimum includes the system title bar.
  win.setMinimumSize(Math.min(900, area.width), Math.min(600, area.height));
  const transferMini = require('./files/transfer-mini.cjs').createTransferMini(win, {
    BrowserWindow,
    screen,
  });
  const files = createFileTransfers({
    services,
    downloadsDirectory: app.getPath('downloads'),
    chooseSave: options => {
      transferMini.dismiss({ navigate: false });
      return chooseSave
        ? chooseSave(options)
        : dialog.showSaveDialog(win, {
            ...options,
            title: tr(options.title),
            buttonLabel: tr(options.buttonLabel),
          });
    },
  });
  const owner = {
    services,
    files,
    transferMini,
    vicWifi,
    journalDir: app.getPath('userData'),
    studioLightOwner: {},
    pending: new Map(),
    scan: null,
    keyboard: new LiveKeyboard(),
    pcmView: 0,
    pendingPcmLight: null,
    aboutReady: false,
    aboutPending: false,
  };
  const folderFile = path.join(app.getPath('userData'), 'livebild-ordner.json');
  let destination = captureFolder;
  if (!destination) {
    try {
      const saved = JSON.parse(fs.readFileSync(folderFile, 'utf8'));
      if (typeof saved === 'string' && path.isAbsolute(saved)) destination = saved;
    } catch {}
    destination ||= path.join(app.getPath('videos'), 'Cyberpunk C64');
  }
  owner.createCapture = () =>
    require('./live/vic-capture.cjs').createCapture({
      folder: () => destination,
      async choose() {
        const result = chooseCaptureFolder
          ? await chooseCaptureFolder()
          : await dialog.showOpenDialog(win, {
              defaultPath: destination,
              properties: ['openDirectory', 'createDirectory'],
            });
        const choice = result.filePaths?.[0];
        if (result.canceled || !choice || !path.isAbsolute(choice)) return;
        if (!captureFolder) await fs.promises.writeFile(folderFile, JSON.stringify(choice), { mode: 0o600 });
        destination = choice;
      },
      encodePNG: (bytes, height) =>
        nativeImage.createFromBitmap(bytes, { width: 384, height, scaleFactor: 1 }).toPNG(),
    });
  const contents = win.webContents;
  owner.fileIndex = createFileIndex({ onProgress: status => sendIndexProgress(win, contents, status) });
  contexts.set(win.webContents.id, owner);
  const abortAll = () => {
    transferMini.dismiss({ restore: !win.isDestroyed(), navigate: false });
    owner.aboutReady = false;
    void studioLighting?.release(owner.studioLightOwner).catch(e => console.error('Musikstudio:', e.message));
    owner.studioLightOwner = {};
    owner.pcmView++;
    if (owner.pendingPcmLight) {
      void pcmLightProfiles
        ?.run('abort', null, { sessionId: owner.pendingPcmLight })
        .catch(e => console.error('PCM/REU:', e.message));
      owner.pendingPcmLight = null;
    }
    for (const pending of owner.pending.values()) pending.abort();
    owner.pending.clear();
    owner.scan?.cancel();
    owner.fileIndex?.cancel();
    void owner.keyboard.stop().catch(() => {});
    archiveDrop?.detach(win);
  };
  win.webContents.on('render-process-gone', abortAll);
  win.webContents.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => {
    if (isMainFrame) abortAll();
  });
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('will-attach-webview', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    // The only external link currently provided by the app is its feedback email.
    if (isFeedbackURL(url)) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (isFeedbackURL(url)) shell.openExternal(url).catch(() => {});
  });
  win.once('ready-to-show', () => {
    if (show && !win.isDestroyed() && !radioQuitting) win.show();
  });
  win.on('blur', () => {
    void owner.keyboard.stop().catch(() => {});
  });
  let keyboardClosing = false;
  win.on('close', event => {
    if (keyboardClosing || keyboardQuitPending) {
      event.preventDefault();
      return;
    }
    if (owner.keyboard.active) {
      event.preventDefault();
      keyboardClosing = true;
      void owner.keyboard
        .stop()
        .catch(error => console.error(error.message))
        .finally(() => {
          keyboardClosing = false;
          if (!keyboardQuitPending && !win.isDestroyed()) win.close();
        });
      return;
    }
    if (persistBounds && !win.isFullScreen()) {
      try {
        const [contentWidth, contentHeight] = win.getContentSize();
        fs.writeFileSync(
          path.join(app.getPath('userData'), 'window.json'),
          JSON.stringify({ width: contentWidth, height: contentHeight })
        );
      } catch (_) {}
    }
  });
  const id = win.webContents.id;
  win.once('closed', () => {
    abortAll();
    contexts.delete(id);
    if (designEditor && designEditor.targetId === id && !designEditor.win.isDestroyed())
      designEditor.win.close();
  });
  // Tests and callers can attach load/error observers synchronously before navigation.
  queueMicrotask(async () => {
    if (win.isDestroyed() || contents.isDestroyed()) return;
    try {
      await win.loadURL(APP_URL);
    } catch (error) {
      // Reloading or closing during startup cancels the initial navigation.
      if (error.code === 'ERR_ABORTED' || error.errno === -3 || win.isDestroyed() || contents.isDestroyed())
        return;
      if (show) dialog.showErrorBox(tr('App could not start'), tr(error.message));
    }
  });
  return win;
}

function showAboutFromMenu(_item, focused) {
  if (radioQuitting || keyboardQuitPending) return;
  const isMain = win => win && !win.isDestroyed() && contexts.has(win.webContents.id);
  const windows = BrowserWindow.getAllWindows().filter(isMain);
  const existing = isMain(focused)
    ? focused
    : windows.find(win => win.webContents.id === designEditor?.targetId) || windows[0];
  const win = existing || createDesktopWindow();
  if (existing) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
  const owner = contexts.get(win.webContents.id);
  if (owner.aboutReady) win.webContents.send('c64:show-about');
  else owner.aboutPending = true; // Deliver once React is listening, including on first launch.
}

async function showRadioStatus(win) {
  let options;
  try {
    const info = await startWorldRadio();
    options = {
      type: 'info',
      message: tr('World Radio service ready'),
      detail:
        tr('The C64 program is configured for this computer.') +
        '\n' +
        tr('Network address:') +
        ' ' +
        info.address +
        '\n\n' +
        tr(
          'Choose World Radio > Show C64 program to copy and start it on the C64. The service starts with the app.'
        ),
    };
  } catch (error) {
    if (error.code === 'RADIO_STOPPED') return;
    options = { type: 'error', message: tr('World Radio service could not start'), detail: uiError(error) };
  }
  if (radioQuitting || keyboardQuitPending || radioStopPromise || win?.isDestroyed()) return;
  if (win) await dialog.showMessageBox(win, options);
  else await dialog.showMessageBox(options);
}

// Das Systemmenü und die Oberfläche lesen ihre Tastenkürzel aus navigation.cjs.
function setMenu(
  editorFocused = Boolean(designEditor && !designEditor.win.isDestroyed() && designEditor.win.isFocused())
) {
  const mac = process.platform === 'darwin';
  const fileItems = [];
  if (!app.isPackaged) {
    fileItems.push(
      {
        label: 'Reload App',
        accelerator: 'CmdOrCtrl+Alt+Shift+R',
        click: (_item, win) => win?.webContents.reload(),
      },
      { type: 'separator' }
    );
  }
  if (mac)
    fileItems.push(
      { label: 'Repair network access…', click: (_item, win) => repairNetworkAccess(win) },
      { type: 'separator' }
    );
  fileItems.push({ role: mac ? 'close' : 'quit' });
  const aboutItem = { id: 'app-about', label: 'About this app', click: showAboutFromMenu };
  const sendNavigation = (id, win) => {
    const target =
      win && contexts.has(win.webContents.id)
        ? win
        : BrowserWindow.getAllWindows().find(w => contexts.has(w.webContents.id));
    if (target && !target.isDestroyed()) target.webContents.send('c64:navigate', id);
  };
  const settingsItem = {
    label: tr('Settings…'),
    accelerator: 'CmdOrCtrl+,',
    click: (_item, win) => sendNavigation('settings', win),
  };
  const helpItems = [];
  if (!mac || process.arch === 'arm64') {
    helpItems.push({
      label: updateCheckBusy ? 'Checking for updates…' : 'Check for updates…',
      enabled: !updateCheckBusy,
      click: () => {
        void showUpdates();
      },
    });
  }
  if (!mac) helpItems.push(aboutItem);
  const historyItems = ['undo', 'redo'].map(action =>
    editorFocused
      ? {
          id: 'design-' + action,
          label: action === 'undo' ? 'Undo' : 'Redo',
          accelerator: action === 'undo' ? 'CmdOrCtrl+Z' : 'CmdOrCtrl+Shift+Z',
          click: () => sendEditorHistory(designEditor?.win, action),
        }
      : { role: action }
  );
  const template = [
    ...(mac
      ? [
          {
            label: app.name,
            submenu: [
              aboutItem,
              settingsItem,
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    { label: 'File', submenu: fileItems },
    {
      label: 'Edit',
      submenu: [
        ...historyItems,
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: tr('Workspaces'),
      submenu: NAVIGATION.filter(page => navigationModules[page.id] !== false).map(page => ({
        label: i18n.language === 'de' ? page.de : page.en,
        ...(page.shortcut ? { accelerator: 'CmdOrCtrl+' + page.shortcut } : {}),
        click: (_item, win) => sendNavigation(page.id, win),
      })),
    },
    {
      label: 'World Radio',
      submenu: [
        {
          label: 'Start World Radio service / status',
          click: (_item, win) => showRadioStatus(win).catch(reportRadioStartError),
        },
        {
          label: 'Stop World Radio service',
          click: () => {
            void stopWorldRadio().catch(radioProfileError);
          },
        },
        {
          label: 'Show C64 program',
          click: () => {
            void startWorldRadio()
              .then(() => {
                if (!radioQuitting && !radioStopPromise) shell.showItemInFolder(radioFile());
              })
              .catch(error => {
                if (error.code !== 'RADIO_STOPPED' && !radioQuitting)
                  dialog.showErrorBox(tr('World Radio'), uiError(error));
              });
          },
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        {
          label: tr('Theme editor…'),
          accelerator: 'CmdOrCtrl+Shift+D',
          click: (_item, win) => {
            if (win && contexts.has(win.webContents.id)) openDesignEditor(win);
            else if (designEditor && !designEditor.win.isDestroyed()) designEditor.win.focus();
          },
        },
        { type: 'separator' },
        {
          label: 'Full Screen',
          accelerator: 'CmdOrCtrl+Shift+F',
          click: (_item, win) => win?.setFullScreen(!win.isFullScreen()),
        },
      ],
    },
    ...(helpItems.length ? [{ label: 'Help', submenu: helpItems }] : []),
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(mac ? [{ role: 'front' }] : [])],
    },
  ];
  const roles = {
    hide: 'Hide',
    hideOthers: 'Hide Others',
    unhide: 'Show All',
    quit: 'Quit',
    close: 'Close',
    undo: 'Undo',
    redo: 'Redo',
    cut: 'Cut',
    copy: 'Copy',
    paste: 'Paste',
    selectAll: 'Select All',
    resetZoom: 'Actual Size',
    zoomIn: 'Zoom In',
    zoomOut: 'Zoom Out',
    minimize: 'Minimize',
    zoom: 'Zoom',
    front: 'Bring All to Front',
  };
  const translate = items =>
    items.map(item => ({
      ...item,
      ...(item.label ? { label: tr(item.label) } : roles[item.role] ? { label: tr(roles[item.role]) } : {}),
      ...(item.submenu ? { submenu: translate(item.submenu) } : {}),
    }));
  Menu.setApplicationMenu(Menu.buildFromTemplate(translate(template)));
}

/* macOS asks once, on the first connection attempt, whether the app may reach
 * devices on the local network. Answer "Don't Allow" - or answer nothing at
 * all, which happens easily when the dialog appears behind a window - and it
 * never asks again. Everything that needs the Ultimate then fails with no
 * visible reason, because from the app's side it just looks like a device
 * that will not answer.
 *
 * There is no API to re-trigger that prompt: the decision lives in a system
 * database only the user can change. So this opens the exact settings pane
 * and explains what to look for, which is the honest version of "repair". */
async function repairNetworkAccess(win) {
  const de = i18n.language === 'de';
  const { response } = await dialog.showMessageBox(win, {
    type: 'info',
    buttons: [tr('Open Settings'), tr('Cancel')],
    defaultId: 0,
    cancelId: 1,
    message: tr('Repair network access'),
    detail: de
      ? 'Findet die App den Ultimate nicht, obwohl die Adresse stimmt, fehlt ' +
        'meist die Freigabe fürs lokale Netzwerk. macOS fragt nur einmal danach.\n\n' +
        'In den Systemeinstellungen unter „Datenschutz & Sicherheit" → „Lokales Netzwerk" ' +
        'muss der Schalter für Cyberpunk C64 Command eingeschaltet sein.\n\n' +
        'Nach dem Einschalten die App einmal beenden und neu starten.'
      : 'If the app cannot find the Ultimate even though the address is right, ' +
        'the local network permission is usually missing. macOS only asks once.\n\n' +
        'In System Settings under "Privacy & Security" → "Local Network", the ' +
        'switch for Cyberpunk C64 Command has to be on.\n\n' +
        'After switching it on, quit the app once and start it again.',
  });
  if (response !== 0) return;
  // Deep link straight to the pane; harmless on anything that cannot open it.
  await shell
    .openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_LocalNetwork')
    .catch(() =>
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security').catch(() => {})
    );
}

// Mit `electron .` lädt Electron diese Datei über import(). Dann zeigt require.main
// auf Electron selbst und nur der App-Ordner verrät, dass die App starten soll.
const startsApp =
  require.main === module ||
  (process.defaultApp === true && app.getAppPath() === path.resolve(__dirname, '..'));

// Ein unterbrochenes Windows-Update muss vor dem regulären Start abgeschlossen sein.
if (
  startsApp &&
  process.platform === 'win32' &&
  app.isPackaged &&
  fs.existsSync(`${path.dirname(app.getPath('exe'))}.update-backup/journal.json`)
) {
  app.whenReady().then(() => {
    i18n.setLanguage(app.getLocale().startsWith('de') ? 'de' : 'en');
    dialog.showErrorBox(tr('Installation / Update'), tr('Rerun setup to finish or recover the update.'));
    app.quit();
  });
} else if (startsApp) {
  // Keep the established technical profile identity across this display-name change.
  // No settings are moved, renamed or discarded.
  const profileOverride = app.commandLine?.getSwitchValue('user-data-dir');
  const existingProfile = profileOverride
    ? path.resolve(profileOverride)
    : path.join(app.getPath('appData'), 'CYBERPUNK 2077 COMMAND');
  fs.mkdirSync(existingProfile, { recursive: true });
  app.setPath('userData', existingProfile);
  app.setPath('sessionData', existingProfile);
  app.setName('Cyberpunk C64 Command');
  const single = app.requestSingleInstanceLock();
  if (!single) app.quit();
  else {
    if (process.platform === 'linux') {
      app.commandLine.appendSwitch(
        'password-store',
        require('./linux/keyring.cjs').keyringOpen() ? 'gnome-libsecret' : 'basic'
      );
      // Sonst lädt Electron beim Start ein Wörterbuch von einem Google-Server.
      app.on('session-created', created => created.setSpellCheckerLanguages([]));
    }
    initializeArchiveDrop();
    let radioShutdownDone = false;
    // A window can still cancel quitting in beforeunload. Keep its device sessions usable until then.
    app.on('will-quit', event => {
      if (radioShutdownDone || !radioProfiles) return;
      event.preventDefault();
      if (radioQuitting) return;
      radioQuitting = true;
      void Promise.allSettled([
        vicSession.shutdown(),
        studioLighting.shutdown(),
        pcmLightProfiles.shutdown(),
        stopWorldRadio(),
      ]).then(async results => {
        const pending = await ultimateControl?.shutdown().catch(() => 1);
        if (pending)
          dialog.showErrorBox(
            tr('Ultimate Control'),
            tr('Could not verify restoration. Reopen Ultimate Control to check the backup.')
          );
        for (const result of results) if (result.status === 'rejected') console.error(result.reason?.message);
        radioShutdownDone = true;
        // Let Electron finish cancelling the first will-quit before retrying.
        setImmediate(() => app.quit());
      });
    });
    app.on('second-instance', () => {
      if (radioQuitting || keyboardQuitPending) return;
      const win = BrowserWindow.getAllWindows()[0];
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
      }
    });
    app.whenReady().then(() => {
      try {
        i18n.setLanguage(
          JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'language.json'), 'utf8')).language
        );
      } catch {}
      applyAboutPanel(i18n.language);
      setMenu();
      createDesktopWindow();
      if (app.isPackaged && process.platform !== 'linux')
        void require('./update/loader.cjs').finishUpdate({ app, dialog, language: () => i18n.language });
      if (onNeonkern) followNeonkern();
      // macOS can send activate before Electron sessions are available.
      // Startup owns the first window. Later activations may reopen it.
      app.on('activate', () => {
        if (!radioQuitting && !keyboardQuitPending && !BrowserWindow.getAllWindows().length)
          createDesktopWindow();
      });
      if (app.isPackaged && !profileOverride && readCounterConsent()) void pingInstallCounterOnce();
      void startWorldRadio().catch(reportRadioStartError);
    });
    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') app.quit();
    });
  }
}
module.exports = {
  createDesktopWindow,
  installProtocol,
  setMenu,
  applyAboutPanel,
  readInstallCount,
  pingInstallCounterOnce,
  readCounterConsent,
  saveCounterConsent,
  repairNetworkAccess,
  APP_URL,
};
