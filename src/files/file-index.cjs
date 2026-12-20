'use strict';

const path = require('node:path').posix;
const {
  defaultFtpFactory,
  ftpHostFromConfig,
  resolveLocalHost,
  lookupUltimateHost,
} = require('../services.cjs');
const { entryData } = require('./ftp-entry.cjs');

const MAX_FOLDERS = 10000;
const MAX_ENTRIES = 100000;
const MAX_DEPTH = 64;
const INVALID_NAME = /[\\/\u0000-\u001f\u007f]/;
const DISK_IMAGE = /\.(?:d64|d71|d81|dnp|dsk|g64|t64|iso|fat)$/i;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function normalizedFolder(value) {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.length > 4096 ||
    /[\\\u0000-\u001f\u007f]/.test(value)
  )
    throw Error('Invalid indexed folder.');
  const result = path.normalize(value);
  if (result !== value && result + '/' !== value) throw Error('Invalid indexed folder.');
  return result;
}
function validEntry(file) {
  return (
    file &&
    typeof file.name === 'string' &&
    file.name.length > 0 &&
    file.name.length <= 255 &&
    file.name !== '.' &&
    file.name !== '..' &&
    !INVALID_NAME.test(file.name)
  );
}
function validateConfig(config) {
  if (!config || typeof config !== 'object') throw Error('Invalid Ultimate connection.');
  const host = ftpHostFromConfig(config.host);
  const port = config.port == null || config.port === '' ? 21 : Number(config.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid FTP port.');
  const user = config.username || 'anonymous',
    password = config.password || '';
  if (
    typeof user !== 'string' ||
    !user ||
    user.length > 1024 ||
    /[\u0000-\u001f\u007f]/.test(user) ||
    typeof password !== 'string' ||
    password.length > 4096 ||
    /[\u0000-\u001f\u007f]/.test(password)
  )
    throw Error('Invalid FTP credentials.');
  return { host, port, user, password, key: JSON.stringify([host, port, user, password]) };
}
function redact(message, password) {
  const value = String(message);
  return password ? value.split(password).join('[redacted]') : value;
}
function sortEntries(a, b, sort) {
  if (sort === 'date') {
    if (Boolean(a.modifiedAt) !== Boolean(b.modifiedAt)) return a.modifiedAt ? -1 : 1;
    if (a.modifiedAt && b.modifiedAt) {
      const order = b.modifiedAt.localeCompare(a.modifiedAt);
      if (order) return order;
    }
  } else if (sort === 'size') {
    const order = (b.size || 0) - (a.size || 0);
    if (order) return order;
  } else if (sort === 'type') {
    const extension = name => (name.includes('.') ? name.split('.').at(-1).toLowerCase() : '');
    const order = extension(a.name).localeCompare(extension(b.name));
    if (order) return order;
  }
  return (
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }) ||
    a.path.localeCompare(b.path)
  );
}

function createFileIndex({
  ftpFactory = defaultFtpFactory,
  lookup = lookupUltimateHost,
  onProgress = () => {},
  delayMs = 80,
  maxFolders = MAX_FOLDERS,
  maxEntries = MAX_ENTRIES,
} = {}) {
  let current = null,
    generation = 0,
    records = new Map(),
    paused = false,
    scopeKey = '';
  let state = {
    phase: 'idle',
    foldersScanned: 0,
    pendingFolders: 0,
    entries: 0,
    errors: 0,
    partial: false,
    lastError: '',
    updatedAt: null,
    currentFolder: '',
  };
  const status = () => ({ ...state });
  const emit = () => onProgress(status());
  const cancel = () => {
    generation++;
    if (current) {
      current.controller.abort();
      try {
        current.ftp?.close();
      } catch {}
      current = null;
    }
    if (state.phase === 'scanning') {
      state = { ...state, phase: 'cancelled', pendingFolders: 0 };
      emit();
    }
    return status();
  };
  async function run(job, config) {
    const token = job.token,
      signal = job.controller.signal;
    const live = () => token === generation && !signal.aborted;
    try {
      const target = await resolveLocalHost(config.host, lookup, signal);
      if (!live()) return;
      const ftp = ftpFactory(30000);
      job.ftp = ftp;
      await ftp.access({
        host: target.address,
        port: config.port,
        user: config.user,
        password: config.password,
        secure: false,
      });
      if (!live()) return;
      const queue = [{ folder: '/', depth: 0 }],
        visited = new Set(['/']);
      while (queue.length && live()) {
        while (paused && live()) await wait(100);
        if (!live()) break;
        if (state.foldersScanned >= maxFolders || records.size >= maxEntries) {
          state = { ...state, partial: true, lastError: 'Index limit reached.' };
          break;
        }
        const { folder, depth } = queue.shift();
        state = { ...state, currentFolder: folder, pendingFolders: queue.length };
        emit();
        let files;
        try {
          files = await ftp.list(folder);
        } catch (error) {
          if (!live()) break;
          const message = redact(error.message || 'Cannot list folder.', config.password);
          state = {
            ...state,
            errors: state.errors + 1,
            lastError: `${folder}: ${message}`,
            foldersScanned: state.foldersScanned + 1,
            pendingFolders: queue.length,
          };
          emit();
          if (folder === '/') throw error;
          continue;
        }
        if (!live()) break;
        for (const file of files) {
          if (!validEntry(file)) continue;
          if (records.size >= maxEntries) {
            state = { ...state, partial: true, lastError: 'Index limit reached.' };
            break;
          }
          const fullPath = path.join(folder, file.name);
          const entry = { ...entryData(file), path: fullPath, parent: folder };
          records.set(fullPath, entry);
          if (
            entry.directory &&
            !file.isSymbolicLink &&
            !DISK_IMAGE.test(file.name) &&
            depth < MAX_DEPTH &&
            !visited.has(fullPath)
          ) {
            visited.add(fullPath);
            queue.push({ folder: fullPath, depth: depth + 1 });
          }
        }
        state = {
          ...state,
          foldersScanned: state.foldersScanned + 1,
          pendingFolders: queue.length,
          entries: records.size,
        };
        emit();
        if (delayMs > 0 && queue.length) await wait(delayMs);
      }
      if (live()) {
        state = {
          ...state,
          phase: 'complete',
          pendingFolders: 0,
          currentFolder: '',
          updatedAt: new Date().toISOString(),
          partial: state.partial || state.errors > 0,
        };
        emit();
      }
    } catch (error) {
      if (live()) {
        const message = redact(error.message || 'Indexing failed.', config.password);
        state = {
          ...state,
          phase: 'error',
          lastError: message,
          pendingFolders: 0,
          currentFolder: '',
          partial: true,
        };
        emit();
      }
    } finally {
      try {
        job.ftp?.close();
      } catch {}
      if (current === job) current = null;
    }
  }
  const start = (rawConfig, { force = false } = {}) => {
    const config = validateConfig(rawConfig);
    if (!force && current?.key === config.key) return status();
    if (!force && state.phase === 'complete' && scopeKey === config.key) return status();
    cancel();
    records = new Map();
    scopeKey = config.key;
    state = {
      phase: 'scanning',
      foldersScanned: 0,
      pendingFolders: 1,
      entries: 0,
      errors: 0,
      partial: false,
      lastError: '',
      updatedAt: null,
      currentFolder: '/',
    };
    const job = { key: config.key, token: generation, controller: new AbortController(), ftp: null };
    current = job;
    emit();
    void run(job, config);
    return status();
  };
  const matches = rawConfig => validateConfig(rawConfig).key === scopeKey;
  const setPaused = value => {
    paused = Boolean(value);
    return status();
  };
  const updateFolder = (folder, entries) => {
    folder = normalizedFolder(folder);
    if (!Array.isArray(entries) || entries.length > 10000) throw Error('Invalid indexed folder entries.');
    const old = [...records.values()].filter(entry => entry.parent === folder);
    const next = new Set();
    for (const item of entries) {
      if (!validEntry(item)) continue;
      const fullPath = path.join(folder, item.name);
      next.add(fullPath);
      const time =
        typeof item.modifiedAt === 'string' && Number.isFinite(Date.parse(item.modifiedAt))
          ? new Date(item.modifiedAt).toISOString()
          : null;
      records.set(fullPath, {
        name: item.name,
        path: fullPath,
        parent: folder,
        directory: Boolean(item.directory),
        size: Number.isFinite(item.size) && item.size >= 0 ? item.size : 0,
        modifiedAt: time,
        datePrecision:
          time && ['exact', 'approximate'].includes(item.datePrecision) ? item.datePrecision : 'unknown',
      });
    }
    for (const entry of old)
      if (!next.has(entry.path)) {
        records.delete(entry.path);
        if (entry.directory)
          for (const name of records.keys()) if (name.startsWith(entry.path + '/')) records.delete(name);
      }
    state = { ...state, entries: records.size };
    emit();
    return status();
  };
  const search = (query, sort = 'name', offset = 0, type = 'all') => {
    if (!['all', 'disk', 'prg', 'crt', 'sid'].includes(type)) throw Error('Invalid file type.');
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > MAX_ENTRIES)
      throw Error('Invalid search offset.');
    if (typeof query !== 'string' || query.length > 256 || /[\u0000-\u001f\u007f]/.test(query))
      throw Error('Invalid search text.');
    if (!['name', 'date', 'type', 'size'].includes(sort)) throw Error('Invalid search order.');
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return { status: status(), total: 0, results: [] };
    const all = [];
    for (const entry of records.values())
      if (
        (type === 'all' ||
          (!entry.directory &&
            (type === 'disk'
              ? /\.(d64|d71|d81)$/i.test(entry.name)
              : entry.name.toLowerCase().endsWith('.' + type)))) &&
        (entry.name.toLocaleLowerCase().includes(needle) || entry.path.toLocaleLowerCase().includes(needle))
      )
        all.push(entry);
    all.sort((a, b) => sortEntries(a, b, sort));
    return { status: status(), total: all.length, results: all.slice(offset, offset + 200) };
  };
  return { start, cancel, status, search, setPaused, updateFolder, matches };
}
module.exports = { createFileIndex, sortEntries, validateConfig };
