'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_FILES = 4,
  MAX_BYTES = 1200000;
function validateBounds(value) {
  if (value === null) return null;
  if (!value || typeof value !== 'object') throw Error('Invalid drop bounds.');
  const result = Object.fromEntries(
    ['x', 'y', 'width', 'height', 'viewportWidth', 'viewportHeight'].map(key => [key, value[key]])
  );
  if (Object.values(result).some(number => !Number.isFinite(number))) throw Error('Invalid drop bounds.');
  const { x, y, width, height, viewportWidth: vw, viewportHeight: vh } = result;
  if (
    x < 0 ||
    y < 0 ||
    width < 1 ||
    height < 1 ||
    vw < 1 ||
    vh < 1 ||
    vw > 16000 ||
    vh > 16000 ||
    x + width > vw + 1 ||
    y + height > vh + 1
  )
    throw Error('Drop bounds are outside the visible window.');
  return result;
}
function nativeFiles(files) {
  if (!Array.isArray(files) || !files.length || files.length > MAX_FILES)
    throw Error('Select one to four supported files.');
  return files.map(file => {
    if (
      typeof file?.name !== 'string' ||
      file.name.length > 255 ||
      !/^.+\.(d64|d71|d81|ue2)$/i.test(file.name) ||
      /[\\/\x00-\x1f\x7f]/.test(file.name)
    )
      throw Error('The ZIP drop contained an invalid disk name.');
    if (
      !Buffer.isBuffer(file.bytes) ||
      !file.bytes.length ||
      file.bytes.length > (/\.ue2$/i.test(file.name) ? 32 * 1024 * 1024 : MAX_BYTES)
    )
      throw Error('The ZIP drop contained invalid or incomplete disk bytes.');
    return { name: file.name, data: file.bytes.toString('base64') };
  });
}
function windowHandle(win) {
  const buffer = win.getNativeWindowHandle();
  return '0x' + (buffer.length === 8 ? buffer.readBigUInt64LE() : BigInt(buffer.readUInt32LE())).toString(16);
}

// Must be constructed before the first BrowserWindow. The C++ receiver is the
// unchanged source of the reference that received ZIP files on Windows.
function createWindowsOleDrop({ addonPath, outputRoot, loadAddon = require, environment = {} }) {
  const folder = path.join(
    outputRoot,
    new Date().toISOString().replace(/[:.]/g, '-') + '-' + crypto.randomUUID()
  );
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  const logPath = path.join(folder, 'diagnose.jsonl');
  // Keep only technical metadata. Native error strings can include user paths.
  const record = (type, detail) => {
    const fields = [
      'platform',
      'arch',
      'electron',
      'version',
      'patches',
      'livePatches',
      'coveredWindows',
      'registrations',
      'hr',
      'batchId',
      'count',
      'bytes',
    ];
    detail = Object.fromEntries(
      fields.filter(key => detail?.[key] !== undefined).map(key => [key, detail[key]])
    );
    try {
      fs.appendFileSync(logPath, JSON.stringify({ time: new Date().toISOString(), type, detail }) + '\n');
    } catch {}
  };
  record('environment', environment);
  let native = null,
    installError = '',
    active = null,
    stopped = false;
  const pending = new Map();
  const send = (owner, message) => {
    if (owner && !owner.win.isDestroyed()) owner.send(message);
  };
  function onNative(event) {
    if (stopped) return;
    if (event.type !== 'files') {
      record(event.type, event);
      if (event.type === 'native-drag-enter') send(active, { type: 'enter' });
      if (event.type === 'error')
        send(active, { type: 'error', message: event.message || 'Windows could not read the ZIP drop.' });
      return;
    }
    const owner = active;
    try {
      if (!owner || owner.win.isDestroyed()) throw Error('The Ultimate list is no longer available.');
      const files = nativeFiles(event.files),
        batchId = crypto.randomUUID();
      record('files-confirmed', {
        batchId,
        count: files.length,
        bytes: event.files.reduce((n, f) => n + f.bytes.length, 0),
      });
      while (pending.size >= 16) pending.delete(pending.keys().next().value);
      pending.set(batchId, owner.win);
      send(owner, { type: 'files', batchId, files });
    } catch (error) {
      record('error', { stage: 'native-to-ipc', message: error.message });
      send(owner, { type: 'error', message: error.message });
    }
  }
  try {
    native = loadAddon(addonPath);
    record('native-install', native.install(onNative, path.join(folder, 'native-temp')));
  } catch (error) {
    installError = error.message;
    native = null;
    record('error', { stage: 'native-install', message: installError });
  }
  return {
    logPath,
    setBounds(win, value, deliver) {
      if (stopped) return false;
      if (value === null) {
        if (active?.win === win) {
          native?.clearTarget();
          active = null;
        }
        return true;
      }
      const next = { win, send: deliver };
      try {
        const bounds = validateBounds(value);
        if (!native) throw Error('Windows ZIP drop is unavailable: ' + installError);
        const key = windowHandle(win) + JSON.stringify(bounds);
        if (active?.key === key) return true;
        const status = native.setTarget(win.getNativeWindowHandle(), bounds);
        if (!status?.livePatches || !status.coveredWindows)
          throw Error('The Windows drop target of this app window was not captured.');
        const first = active?.win !== win;
        active = { ...next, key };
        record('native-status', status);
        if (first) send(active, { type: 'ready' });
        return true;
      } catch (error) {
        if (active?.win === win) {
          native?.clearTarget();
          active = null;
        }
        record('error', { stage: 'set-target', message: error.message });
        send(next, { type: 'error', message: error.message });
        return false;
      }
    },
    detach(win) {
      if (active?.win === win) {
        native?.clearTarget();
        active = null;
      }
      for (const [id, owner] of pending) if (owner === win) pending.delete(id);
    },
    report(win, message) {
      if (!message || pending.get(message.batchId) !== win || !['queued', 'rejected'].includes(message.stage))
        return false;
      pending.delete(message.batchId);
      record('upload-' + message.stage, { batchId: message.batchId });
      return true;
    },
    shutdown() {
      if (stopped) return;
      stopped = true;
      active = null;
      pending.clear();
      native?.shutdown();
    },
  };
}
module.exports = { createWindowsOleDrop, nativeFiles, validateBounds };
