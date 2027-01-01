'use strict';
// Updates per Klick unter Windows und macOS. Die App lädt das Paket von GitHub, vergleicht die
// Prüfsumme und tauscht sich beim Beenden aus. Bis dahin bleibt die alte Version unangetastet.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { once } = require('node:events');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { setTimeout: sleep } = require('node:timers/promises');
const run = require('node:util').promisify(execFile);
const { compareVersions } = require('../updates.cjs');

// Electron hält app.asar sonst für einen Ordner und kann die alte Mac-App nicht löschen.
const { rm } = require(process.versions.electron ? 'original-fs' : 'node:fs').promises;

const PAGE = 'app://command/update.html';
const downloads = app => path.join(app.getPath('userData'), 'Update');
// Neben der App, denn nur auf demselben Laufwerk ist der Austausch ein einziges Umbenennen.
const macStage = place => path.join(path.dirname(place), '.c64-command-update');
const pretty = version => version.replace(/\.0(?=-|$)/, '').replace('-beta.', ' Beta ');

// Ordner oder Bundle der installierten App. null heißt: Hier hilft nur der Download im Browser.
function installedApp(app, platform = process.platform) {
  if (!app.isPackaged) return null;
  const exe = app.getPath('exe');
  try {
    if (platform === 'win32') {
      fs.accessSync(path.join(path.dirname(exe), '.c64-install.json')); // vom Setup angelegt
      return path.dirname(exe);
    }
    const place = path.resolve(exe, '../../..');
    if (platform !== 'darwin' || !place.endsWith('.app') || place.includes('/AppTranslocation/')) return null;
    for (const target of [place, path.dirname(place)]) fs.accessSync(target, fs.constants.W_OK);
    return place;
  } catch {
    return null;
  }
}

async function download(latest, file, { fetch, signal, onProgress = () => {} }) {
  const stalled = new AbortController();
  const wait = setTimeout(() => stalled.abort(Error('No data for 30 seconds')), 30000);
  const either = AbortSignal.any([signal, stalled.signal]);
  const hash = crypto.createHash('sha256');
  let done = 0;
  try {
    const response = await fetch(latest.downloadURL, { signal: either });
    if (!response.ok) throw Error('HTTP ' + response.status);
    await pipeline(
      Readable.fromWeb(response.body),
      async function* (chunks) {
        for await (const chunk of chunks) {
          wait.refresh();
          done += chunk.length;
          if (done > latest.size) break;
          hash.update(chunk);
          onProgress(done / latest.size);
          yield chunk;
        }
      },
      fs.createWriteStream(file, { flags: 'wx', mode: 0o600 }),
      { signal: either }
    );
  } finally {
    clearTimeout(wait);
  }
  if (done !== latest.size || hash.digest('hex') !== latest.sha256)
    throw Object.assign(Error('Checksum mismatch'), { code: 'DAMAGED' });
}

async function unpackMac(dmg, place, version) {
  const stage = macStage(place),
    fresh = path.join(stage, 'new.app'),
    mount = path.join(path.dirname(dmg), 'dmg');
  await rm(stage, { recursive: true, force: true });
  await fs.promises.mkdir(stage);
  await fs.promises.mkdir(mount);
  await run('/usr/bin/hdiutil', [
    'attach',
    '-quiet',
    '-readonly',
    '-nobrowse',
    '-noautoopen',
    '-mountpoint',
    mount,
    dmg,
  ]);
  try {
    const name = fs.readdirSync(mount).find(entry => entry.endsWith('.app'));
    if (!name) throw Error('No app in the disk image');
    await run('/usr/bin/ditto', [path.join(mount, name), fresh]);
  } finally {
    await run('/usr/bin/hdiutil', ['detach', '-quiet', '-force', mount]).catch(() => {});
  }
  await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh]);
  const plist = path.join(fresh, 'Contents', 'Info.plist');
  const { stdout } = await run('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', plist]);
  if (stdout.trim() !== version) throw Error('Wrong version in the disk image');
}

// Läuft erst, wenn die App alles beendet hat. Beide Schritte sind reines Umbenennen.
function swapMac(place) {
  const old = path.join(macStage(place), 'old.app');
  fs.renameSync(place, old);
  try {
    fs.renameSync(path.join(macStage(place), 'new.app'), place);
  } catch (error) {
    fs.renameSync(old, place);
    throw error;
  }
}

function reopenMac(place) {
  const script = 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; exec /usr/bin/open "$2"';
  spawn('/bin/sh', ['-c', script, 'sh', String(process.pid), place], {
    detached: true,
    stdio: 'ignore',
  }).unref();
}

// Ein Helfer zeigt den Ladebildschirm weiter, ruft das Setup auf und startet danach die App.
async function startWindowsHelper({ dir, setup, exe, window, screen, still }) {
  const script = path.join(dir, 'install.ps1'),
    picture = path.join(dir, 'screen.png');
  fs.writeFileSync(script, fs.readFileSync(path.join(__dirname, 'install.ps1')));
  fs.writeFileSync(picture, (await window.webContents.capturePage()).toPNG());
  const { x, y, width, height } = window.getContentBounds();
  const job = { setup, exe, picture, x, y, width, height, still };
  job.screenWidth = screen.getPrimaryDisplay().size.width;
  fs.writeFileSync(path.join(dir, 'install.json'), JSON.stringify(job));
  // PowerShell läuft nur mit einer Konsole. Als Kind würde Windows den Helfer mit der App beenden,
  // als Enkel über cmd überlebt er. Der Pfad kommt aus der Umgebung, damit Sonderzeichen nichts auslösen.
  const command =
    'start "" /b "%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" ' +
    '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%C64_UPDATE%"';
  const starter = spawn('cmd.exe', ['/d', '/s', '/c', `"${command}"`], {
    env: { ...process.env, C64_UPDATE: script },
    stdio: 'ignore',
    windowsHide: true,
    windowsVerbatimArguments: true,
  });
  const [code] = await once(starter, 'exit');
  if (code) throw Error('The helper did not start');
  await sleep(2500); // So lange braucht das Fenster des Helfers, bis es an derselben Stelle steht.
}

// Die übrigen Fenster dürfen das Schließen ablehnen, etwa bei einer ungespeicherten Diskette.
async function closeOthers(BrowserWindow, keep) {
  for (const other of BrowserWindow.getAllWindows()) {
    if (other === keep || other.isDestroyed()) continue;
    const closed = await new Promise(resolve => {
      other.once('closed', () => resolve(true));
      other.webContents.once('will-prevent-unload', () => resolve(false));
      other.close();
    });
    if (!closed) return false;
  }
  return true;
}

function cleanUp(app, platform = process.platform) {
  const place = installedApp(app, platform);
  const folders = [downloads(app), ...(place && platform === 'darwin' ? [macStage(place)] : [])];
  return Promise.all(
    folders.map(folder =>
      rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 }).catch(error =>
        console.error('Update:', error.message)
      )
    )
  );
}

// Beim Start nach einem Update: Reste entfernen und ehrlich sagen, wenn noch die alte Version läuft.
// Läuft dieselbe oder eine neuere, kam sie auf einem anderen Weg, und es gibt nichts zu melden.
async function finishUpdate({ app, dialog, language, platform }) {
  let failed = false;
  try {
    const wanted = fs.readFileSync(path.join(downloads(app), 'version.txt'), 'utf8');
    failed = compareVersions(wanted, app.getVersion()) > 0;
  } catch {}
  await cleanUp(app, platform);
  if (!failed) return;
  const de = language() === 'de';
  await dialog.showMessageBox({
    type: 'warning',
    title: 'Update',
    buttons: ['OK'],
    message: de ? 'Das Update hat nicht geklappt.' : 'The update did not go through.',
    detail: de
      ? 'Die bisherige Version läuft weiter. Deine Dateien und Einstellungen sind unverändert.'
      : 'The previous version keeps running. Your files and settings are unchanged.',
  });
}

function createLoader({
  app,
  BrowserWindow,
  screen,
  session,
  installProtocol,
  language,
  still = () => false,
  platform = process.platform,
  fetch = globalThis.fetch,
}) {
  let current = null;

  function open(latest) {
    const place = installedApp(app, platform);
    const de = language() === 'de';
    const t = (german, english) => (de ? german : english);
    const version = pretty(latest.version),
      dir = downloads(app),
      file = path.join(dir, path.basename(new URL(latest.downloadURL).pathname));
    const cancelled = new AbortController();
    const state = {
      language: de ? 'de' : 'en',
      lines: [],
      loading: null,
      hint: '',
      error: false,
      action: '',
      close: '',
    };
    let next = null,
      leaving = false;
    // Eine eigene Sitzung, sonst übernimmt das Fenster die Vergrößerung der App.
    const ses = session.fromPartition('c64-command-update');
    installProtocol(ses);
    const window = (current = new BrowserWindow({
      width: 704,
      height: 560,
      useContentSize: true,
      resizable: false,
      maximizable: false,
      fullscreenable: false,
      show: false,
      title: t('C64 Command laden', 'Load C64 Command'),
      backgroundColor: '#706deb',
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        session: ses,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        webviewTag: false,
        backgroundThrottling: false,
      },
    }));
    window.removeMenu?.();
    window.setMenu = () => {}; // Menu.setApplicationMenu gibt sonst jedem Fenster das Menü zurück.
    window.setContentSize(704, 560); // Unter Windows wächst der Inhalt sonst um die Höhe des Menüs.
    const contents = window.webContents;
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', event => event.preventDefault());
    window.on('page-title-updated', event => event.preventDefault());

    const show = change => {
      Object.assign(state, change);
      if (!window.isDestroyed()) contents.send('c64:update-state', state);
    };
    const put = (...lines) => show({ lines: [...state.lines, ...lines].slice(-24) });
    async function type(text) {
      put('');
      for (let i = 1; i <= text.length; i++) {
        await sleep(28, undefined, { signal: cancelled.signal });
        show({ lines: [...state.lines.slice(0, -1), text.slice(0, i)] });
      }
    }
    const offer = (action, hint, step, error = false) => {
      next = step;
      show({ action, hint, error, close: t('Später', 'Later') });
    };

    async function load() {
      show({ hint: t(`Version ${version} wird geladen …`, `Loading version ${version} …`), error: false });
      try {
        await type(`LOAD"${version.toUpperCase()}",8,1`);
        put('', `SEARCHING FOR ${version.toUpperCase()}`);
        await cleanUp(app, platform);
        await fs.promises.mkdir(dir, { recursive: true });
        await download(latest, file, {
          fetch,
          signal: cancelled.signal,
          onProgress(share) {
            if (state.loading === null) put('LOADING');
            const loading = Math.floor(share * 200) / 200;
            if (loading !== state.loading) show({ loading });
          },
        });
        show({ loading: null, hint: t('Die Datei wird geprüft …', 'Verifying the file …') });
        put('VERIFYING');
        if (platform === 'darwin') await unpackMac(file, place, latest.version);
        cancelled.signal.throwIfAborted();
        put('OK', 'READY.');
        offer(
          t('Installieren', 'Install'),
          t(
            `Version ${version} ist geladen und geprüft. Beim Installieren schließt sich die App und startet neu.`,
            `Version ${version} is downloaded and verified. The app closes to install it, then starts again.`
          ),
          install
        );
      } catch (error) {
        await cleanUp(app, platform);
        if (cancelled.signal.aborted) return;
        console.error('Update:', error.message);
        show({ loading: null });
        put('', '?LOAD  ERROR', 'READY.');
        offer(
          t('Noch einmal', 'Try again'),
          error.code === 'DAMAGED'
            ? t(
                'Die Datei kam beschädigt an. An deiner App hat sich nichts geändert.',
                'The file arrived damaged. Nothing has changed in your app.'
              )
            : t(
                'Das Laden hat nicht geklappt. Prüfe Internet und freien Speicherplatz. An deiner App hat sich nichts geändert.',
                'Loading failed. Check your internet connection and free disk space. Nothing has changed in your app.'
              ),
          load,
          true
        );
      }
    }

    async function install() {
      if (!(await closeOthers(BrowserWindow, window))) {
        offer(
          t('Installieren', 'Install'),
          t(
            'In der App läuft noch etwas. Beende oder speichere es und klicke dann noch einmal.',
            'The app is still busy. Finish or save your work, then click again.'
          ),
          install,
          true
        );
        return;
      }
      if (window.isDestroyed()) return;
      leaving = true;
      put('RUN');
      show({
        hint: t(
          'Wird installiert. Die App startet gleich von selbst.',
          'Installing. The app will start by itself.'
        ),
      });
      try {
        fs.writeFileSync(path.join(dir, 'version.txt'), latest.version);
        if (platform === 'win32') {
          await sleep(200); // Das Bild für den Helfer soll den letzten Text schon zeigen.
          await startWindowsHelper({
            dir,
            setup: file,
            exe: app.getPath('exe'),
            window,
            screen,
            still: still(),
          });
        } else {
          app.once('quit', () => {
            try {
              swapMac(place);
            } catch (error) {
              console.error('Update:', error.message);
            }
            reopenMac(place);
          });
        }
      } catch (error) {
        console.error('Update:', error.message);
        app.relaunch(); // Die alte Version startet wieder und meldet den Fehlschlag.
      }
      app.quit();
    }

    contents.ipc.on('c64:update-action', (event, action) => {
      if (event.senderFrame !== contents.mainFrame || event.senderFrame.url !== PAGE) return;
      if (action === 'close') window.close();
      if (action !== 'next' || !next) return;
      const step = next;
      next = null;
      show({ action: '', close: '' });
      void step();
    });
    window.once('closed', () => {
      cancelled.abort();
      if (current === window) current = null;
      if (!leaving) void cleanUp(app, platform);
    });
    const memory = Math.round(os.totalmem() / 2 ** 30) || 1,
      disk = fs.statfsSync(app.getPath('userData'));
    state.lines = [
      '',
      '      **** C64 COMMAND MODERN ****',
      '',
      ` ${memory}G RAM SYSTEM  ${disk.bavail * disk.bsize} BYTES FREE`,
      '',
      'READY.',
    ].map(line => line.slice(0, 40));
    window
      .loadURL(PAGE)
      .then(() => {
        window.show();
        return load();
      })
      .catch(error => console.error('Update:', error.message));
    return window;
  }

  return {
    ready: () => Boolean(installedApp(app, platform)),
    open: latest => (current ? current.focus() : void open(latest)),
    get window() {
      return current;
    },
  };
}
module.exports = { createLoader, finishUpdate, installedApp, download, swapMac, closeOthers, pretty };
