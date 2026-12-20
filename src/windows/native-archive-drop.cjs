'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const MAX_FILES = 4,
  MAX_BYTES = 1200000,
  MAX_LINE = 7200000;
function parseArchiveDrop(line) {
  const payload = JSON.parse(line);
  if (payload?.type === 'error') {
    if (typeof payload.message !== 'string' || payload.message.length > 250)
      throw Error('Invalid archive drop error.');
    return { type: 'error', message: payload.message };
  }
  if (
    payload?.type !== 'files' ||
    !Array.isArray(payload.files) ||
    !payload.files.length ||
    payload.files.length > MAX_FILES
  )
    throw Error('The native archive drop contained no supported disk images.');
  return {
    type: 'files',
    files: payload.files.map(entry => {
      const name = entry?.name,
        data = entry?.data;
      if (
        typeof name !== 'string' ||
        name.length > 255 ||
        !/^.+\.(d64|d71|d81)$/i.test(name) ||
        /[\\/\x00-\x1f\x7f]/.test(name)
      )
        throw Error('The archive drop contained an invalid disk name.');
      if (
        typeof data !== 'string' ||
        data.length > Math.ceil(MAX_BYTES / 3) * 4 + 4 ||
        !/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)
      )
        throw Error('The archive drop contained invalid disk data.');
      const bytes = Buffer.from(data, 'base64');
      if (!bytes.length || bytes.length > MAX_BYTES || bytes.toString('base64') !== data)
        throw Error('The archive disk is empty, too large or incomplete.');
      // IPC and contextBridge transfer strings consistently on Windows. Decode
      // again in the renderer after the native payload has been validated here.
      return { name, data };
    }),
  };
}

function startArchiveDrop({ script, send, onClose, spawnProcess = spawn, tempRoot = os.tmpdir() }) {
  const folder = fs.mkdtempSync(path.join(tempRoot, 'c64-native-drop-'));
  const scriptPath = path.join(folder, 'drop.ps1');
  fs.writeFileSync(scriptPath, script, { mode: 0o600 });
  let child,
    closed = false,
    received = false,
    stopping = false,
    failed = false,
    buffer = '';
  const deliver = message => {
    if (!closed) send(message);
  };
  const finish = () => {
    if (closed) return;
    closed = true;
    try {
      fs.rmSync(folder, { recursive: true, force: true });
    } catch {}
    onClose?.();
  };
  try {
    child = spawnProcess(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-STA', '-File', scriptPath],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }
    );
  } catch (error) {
    finish();
    throw error;
  }
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    if (buffer.length > MAX_LINE) {
      failed = true;
      deliver({ type: 'error', message: 'The archive drop exceeded the supported size.' });
      child.kill();
      return;
    }
    let end;
    while ((end = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, end).trim();
      buffer = buffer.slice(end + 1);
      if (!line) continue;
      try {
        const message = parseArchiveDrop(line);
        if (message.type === 'files') received = true;
        deliver(message);
      } catch {
        failed = true;
        deliver({ type: 'error', message: 'The Windows archive drop returned invalid data.' });
      }
    }
  });
  child.on('error', () => {
    failed = true;
    deliver({ type: 'error', message: 'The Windows archive window could not start.' });
    finish();
  });
  child.on('close', code => {
    if (code && !received && !stopping && !failed)
      deliver({ type: 'error', message: 'The Windows archive window stopped before importing a disk.' });
    finish();
  });
  return {
    stop: () => {
      stopping = true;
      child.kill();
    },
    get closed() {
      return closed;
    },
  };
}
module.exports = { parseArchiveDrop, startArchiveDrop, MAX_FILES, MAX_BYTES };
