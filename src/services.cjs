'use strict';

// Main-process only. The existing renderer's two transports keep the same
// response contract, but neither needs browser CORS exceptions or a Python port.
const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns/promises');
const net = require('node:net');
const path = require('node:path').posix;
const { Readable, Writable } = require('node:stream');
const { entryData } = require('./files/ftp-entry.cjs');
const { pipeTransfer } = require('./files/transfer-control.cjs');
let desktopLookup = dns.lookup;
function useUltimateLookup(lookup) {
  desktopLookup = lookup;
}
function lookupUltimateHost(host, options) {
  return desktopLookup(host, options);
}

const BRIDGE_ORIGIN = 'http://127.0.0.1:6464';
const MAX_BODY_BYTES = 256 * 1024 * 1024;
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;
const REST_HEADERS = new Set(['accept', 'content-type', 'content-disposition', 'x-password']);
const BRIDGE_HEADERS = new Set([
  'accept',
  'content-type',
  'x-u64-config',
  'x-u64-path',
  'x-u64-name',
  'x-u64-overwrite',
]);
const RESPONSE_HEADERS = new Set(['content-type', 'content-disposition', 'content-length', 'cache-control']);
const BRIDGE_ROUTES = new Map([
  ['/health', 'GET'],
  ['/list', 'POST'],
  ['/mkdir', 'POST'],
  ['/rename', 'POST'],
  ['/upload', 'POST'],
  ['/delete', 'DELETE'],
  ['/download', 'GET'],
]);
const FTP_WRITE_ROUTES = new Set(['/mkdir', '/rename', '/upload', '/delete']);

class RequestError extends Error {
  constructor(message, status = 400, options) {
    super(message, options);
    this.status = status;
  }
}

function ftpWriteHint(error, remotePath) {
  const message = error?.message || '';
  if (/\b(?:read[ -]?only|write[ -]?protect\w*|locked)\b/i.test(message)) {
    return 'Check the write protection on the disk image or storage medium.';
  }
  if (
    /\b(?:in use|open for writ(?:e|ing)|(?:file|disk|drive|resource|device) (?:is )?busy)\b/i.test(message)
  ) {
    return 'Close the file on the C64. If its disk image is mounted, eject it before trying again.';
  }
  if ([450, 550, 553].includes(error?.code) && /\.(?:d64|d71|d81|dnp)(?:\/|$)/i.test(remotePath)) {
    return 'If this disk image is mounted, eject it before editing its contents. Check its write protection as well.';
  }
  return '';
}

function abortError(signal) {
  if (signal?.reason?.name === 'TimeoutError') return signal.reason;
  const error = new Error('Request cancelled.');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError(signal);
}

// Closing a socket also rejects its pending operation. Race cancellation so a
// stuck DNS lookup / third-party client cannot keep a cancelled IPC call alive.
function abortable(promise, signal) {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const cancel = () => {
      cleanup();
      reject(abortError(signal));
    };
    const cleanup = () => signal?.removeEventListener('abort', cancel);
    signal?.addEventListener('abort', cancel, { once: true });
    Promise.resolve(promise).then(
      value => {
        cleanup();
        resolve(value);
      },
      error => {
        cleanup();
        reject(error);
      }
    );
  });
}

function checkedString(value, label, { max = 4096, empty = false } = {}) {
  if (
    typeof value !== 'string' ||
    (!empty && !value.length) ||
    value.length > max ||
    CONTROL_CHARACTERS.test(value)
  ) {
    throw new RequestError(`${label} is invalid.`);
  }
  return value;
}

function bodyBytes(value, limit) {
  if (value == null) return Buffer.alloc(0);
  if (!(value instanceof Uint8Array)) throw new RequestError('Request body must be binary data.');
  if (value.byteLength > limit)
    throw new RequestError('This transfer exceeds the desktop safety limit.', 413);
  return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
}

function headersFor(value, allowed) {
  if (value == null) return Object.create(null);
  if (typeof value !== 'object' || Array.isArray(value)) throw new RequestError('Invalid request headers.');
  const headers = Object.create(null);
  let length = 0;
  for (const [name, content] of Object.entries(value)) {
    const key = name.toLowerCase();
    if (!allowed.has(key) || Object.hasOwn(headers, key))
      throw new RequestError(`Unsupported request header: ${name}.`);
    headers[key] = checkedString(content, 'Header value', { max: 16384, empty: true });
    length += key.length + content.length;
    if (length > 32768) throw new RequestError('Request headers are too large.');
  }
  return headers;
}

function jsonResponse(status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  return {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'content-length': String(body.length) },
    body,
  };
}

function cleanPath(value = '/', directory = false) {
  const raw = checkedString(value, 'Remote path', { empty: true }).replace(/\\/g, '/');
  const cleaned = path.normalize('/' + raw.replace(/^\/+/, ''));
  return directory && !cleaned.endsWith('/') ? cleaned + '/' : cleaned;
}

function fileName(value) {
  const name = checkedString(value, 'File or folder name', { max: 255 });
  if (name === '.' || name === '..' || /[/\\]/.test(name))
    throw new RequestError('Enter a name without folder separators.');
  return name;
}

function nonRoot(value) {
  const cleaned = cleanPath(value);
  if (cleaned === '/') throw new RequestError('The root directory cannot be changed or deleted.');
  return cleaned;
}

function parseJSON(bytes) {
  if (bytes.length > 16384) throw new RequestError('The request description is too large.', 413);
  let value;
  try {
    value = JSON.parse(bytes.length ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : '{}');
  } catch {
    throw new RequestError('Invalid JSON request.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new RequestError('Invalid JSON request.');
  return value;
}

function ipv6Words(address) {
  let raw = address.toLowerCase();
  if (raw.includes('.')) {
    const lastColon = raw.lastIndexOf(':');
    const bytes = raw
      .slice(lastColon + 1)
      .split('.')
      .map(Number);
    raw =
      raw.slice(0, lastColon + 1) +
      ((bytes[0] << 8) | bytes[1]).toString(16) +
      ':' +
      ((bytes[2] << 8) | bytes[3]).toString(16);
  }
  const halves = raw.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves[1] ? halves[1].split(':') : [];
  return halves.length === 1
    ? left.map(v => parseInt(v, 16))
    : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right].map(v => parseInt(v, 16));
}

function isLocalAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    const [a, b] = address.split('.').map(Number);
    return (
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254)
    );
  }
  if (family !== 6) return false;
  const words = ipv6Words(address);
  if (words.slice(0, 5).every(n => n === 0) && words[5] === 0xffff) {
    return isLocalAddress(`${words[6] >> 8}.${words[6] & 255}.${words[7] >> 8}.${words[7] & 255}`);
  }
  return (
    (words.slice(0, 7).every(n => n === 0) && words[7] === 1) ||
    (words[0] & 0xfe00) === 0xfc00 ||
    (words[0] & 0xffc0) === 0xfe80
  );
}

function normalizedHost(raw) {
  let host = checkedString(raw, 'Ultimate host', { max: 253 }).trim();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  if (!net.isIP(host) && !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.?$/i.test(host)) {
    throw new RequestError('Enter an Ultimate IP address or local host name.');
  }
  return host;
}

function ftpHostFromConfig(raw) {
  const host = checkedString(raw, 'Ultimate host', { max: 1024 }).trim();
  if (!/^https?:\/\//i.test(host)) return normalizedHost(host);
  let origin;
  try {
    origin = new URL(host);
  } catch {
    throw new RequestError('Invalid Ultimate host.');
  }
  if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') {
    throw new RequestError(
      'The Ultimate connection accepts a host or bare HTTP(S) origin, not a path or embedded credentials.'
    );
  }
  // The shared UI setting may use an HTTP port. FTP still uses config.port,
  // normally 21; an HTTP origin's port must not accidentally become the FTP port.
  return normalizedHost(origin.hostname);
}

async function resolveLocalHost(raw, lookup, signal) {
  const host = normalizedHost(raw);
  if (net.isIP(host)) {
    if (!isLocalAddress(host))
      throw new RequestError('Only local-network Ultimate addresses are allowed.', 403);
    return { host, address: host, family: net.isIP(host) };
  }
  const results = await abortable(lookup(host, { all: true, verbatim: true }), signal);
  if (!Array.isArray(results) || !results.length || results.some(result => !isLocalAddress(result.address))) {
    throw new RequestError('The Ultimate host must resolve only to local-network addresses.', 403);
  }
  const chosen = results.find(result => net.isIP(result.address) === 4) || results[0];
  return { host, address: chosen.address, family: net.isIP(chosen.address) };
}

function pinnedLookup(target) {
  return (_host, options, callback) => {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    if (options?.all) callback(null, [{ address: target.address, family: target.family }]);
    else callback(null, target.address, target.family);
  };
}

function safeResponseHeaders(headers) {
  const result = Object.create(null);
  for (const [name, value] of Object.entries(headers || {})) {
    const key = name.toLowerCase();
    if (RESPONSE_HEADERS.has(key) && value != null)
      result[key] = Array.isArray(value) ? value.join(', ') : String(value);
  }
  return result;
}

// Native HTTP does not follow redirects, use system proxies, or store cookies.
// A pinned lookup prevents a second DNS resolution after destination validation.
function nativeHttpRequest(url, options) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const request = transport.request(
      url,
      {
        method: options.method,
        headers: {
          ...options.headers,
          'accept-encoding': 'identity',
          'content-length': String(options.body.length),
        },
        lookup: options.lookup,
        family: options.family,
        signal: options.signal,
        agent: false,
        rejectUnauthorized: true,
      },
      response => {
        let total = 0;
        const chunks = [];
        const declared = Number(response.headers['content-length']);
        if (Number.isFinite(declared) && declared > options.maxBodyBytes) {
          response.destroy(new RequestError('The response exceeds the desktop safety limit.', 413));
        }
        response.on('data', chunk => {
          total += chunk.length;
          if (total > options.maxBodyBytes)
            response.destroy(new RequestError('The response exceeds the desktop safety limit.', 413));
          else chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            headers: safeResponseHeaders(response.headers),
            body: Buffer.concat(chunks, total),
          })
        );
        response.on('error', reject);
        response.on('aborted', () =>
          reject(new Error('The Ultimate ended the response before the transfer completed.'))
        );
      }
    );
    request.on('error', reject);
    request.end(options.body);
  });
}

function defaultFtpFactory(timeoutMs) {
  const { Client } = require('basic-ftp');
  return new Client(timeoutMs, { allowSeparateTransferHost: false, maxListingBytes: 16 * 1024 * 1024 });
}

/**
 * Main IPC boundary: request = {url, method, headers, body: Uint8Array|null}.
 * Returns HTTP-shaped binary data. Only cancellation/timeout rejects; request
 * and device errors are JSON HTTP responses understood by both existing readers.
 * Injected transports are for offline unit tests, not renderer-supplied options.
 */
function createServices({
  ftpFactory = defaultFtpFactory,
  httpRequest = nativeHttpRequest,
  lookup = lookupUltimateHost,
  timeoutMs = 120000,
  pauseGraceMs = 1500,
  maxBodyBytes = MAX_BODY_BYTES,
} = {}) {
  if (
    !Number.isSafeInteger(maxBodyBytes) ||
    maxBodyBytes < 1 ||
    !Number.isFinite(timeoutMs) ||
    timeoutMs < 1
  ) {
    throw new TypeError('Invalid service limits.');
  }

  const controls = new WeakMap();
  function setTransferPaused(signal, paused) {
    return typeof paused === 'boolean' && (controls.get(signal)?.(paused) ?? false);
  }

  async function bridgeRequest(url, method, headers, body, signal, transfer, onProgress, register, activity) {
    if (!BRIDGE_ROUTES.has(url.pathname)) throw new RequestError('Unknown endpoint.', 404);
    if (method === 'OPTIONS') return { status: 204, headers: {}, body: Buffer.alloc(0) };
    if (BRIDGE_ROUTES.get(url.pathname) !== method) throw new RequestError('Method not allowed.', 405);
    if (url.pathname === '/health')
      return jsonResponse(200, { ok: true, service: 'U64 File Bridge', transport: 'electron' });

    const config = parseJSON(Buffer.from(headers['x-u64-config'] || '{}'));
    const host = ftpHostFromConfig(config.host);
    const port = config.port == null || config.port === '' ? 21 : Number(config.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new RequestError('Invalid FTP port.');
    const user = checkedString(config.username || 'anonymous', 'FTP user', { max: 1024 });
    const password = checkedString(config.password || '', 'FTP password', { max: 4096, empty: true });
    const data = method !== 'GET' && url.pathname !== '/upload' ? parseJSON(body) : {};

    // Validate remote paths before connecting; these never name local files.
    let remotePath;
    let secondPath;
    switch (url.pathname) {
      case '/list':
        remotePath = cleanPath(data.path ?? '/', true);
        break;
      case '/mkdir':
        remotePath = nonRoot(path.join(cleanPath(data.path ?? '/'), fileName(data.name)));
        break;
      case '/rename':
        remotePath = nonRoot(data.from);
        secondPath = nonRoot(data.to);
        break;
      case '/delete':
        remotePath = nonRoot(data.path);
        fileName(path.basename(remotePath));
        if (data.directory !== undefined && typeof data.directory !== 'boolean')
          throw new RequestError('Invalid file or folder type.');
        break;
      case '/upload':
        remotePath = nonRoot(
          path.join(cleanPath(headers['x-u64-path'] ?? '/'), fileName(headers['x-u64-name'] || 'upload.bin'))
        );
        break;
      case '/download':
        remotePath = nonRoot(url.searchParams.get('path') ?? '/');
        break;
    }
    const target = await resolveLocalHost(host, lookup, signal);
    throwIfAborted(signal);
    let ftp,
      closed = true;
    const close = () => {
      if (closed) return;
      closed = true;
      try {
        ftp.close();
      } catch {
        /* Cancellation must still release the IPC caller. */
      }
    };
    async function connect() {
      throwIfAborted(signal);
      ftp = ftpFactory(Math.min(timeoutMs, 30000));
      closed = false;
      await abortable(ftp.access({ host: target.address, port, user, password, secure: false }), signal);
      throwIfAborted(signal);
      return ftp;
    }
    const controlled = (local, upload, reopen) =>
      abortable(
        pipeTransfer({
          local,
          upload,
          reopen,
          ftp,
          remotePath,
          close,
          connect,
          register,
          signal,
          progress: onProgress,
          activity,
          pauseGraceMs,
        }),
        signal
      );
    signal.addEventListener('abort', close, { once: true });
    let connected = false;
    try {
      await connect();
      connected = true;
      if (url.pathname === '/list') {
        const files = await abortable(ftp.list(remotePath), signal);
        const entries = files
          .filter(file => file.name !== '.' && file.name !== '..')
          .map(file => ({
            ...entryData(file),
            name: fileName(file.name),
          }));
        entries.sort(
          (a, b) =>
            Number(b.directory) - Number(a.directory) ||
            (a.name.toLowerCase() < b.name.toLowerCase()
              ? -1
              : a.name.toLowerCase() > b.name.toLowerCase()
                ? 1
                : 0)
        );
        return jsonResponse(200, { path: remotePath, entries });
      }
      if (url.pathname === '/download') {
        if (transfer?.kind === 'download' && register) {
          await controlled(transfer.stream, false);
          return jsonResponse(200, { ok: true });
        }
        let lastProgress = 0;
        ftp.trackProgress?.(info => {
          const bytes = Number(info.bytes);
          if (!signal.aborted && Number.isFinite(bytes) && bytes >= lastProgress) {
            lastProgress = bytes;
            onProgress?.(bytes);
          }
        });
        if (transfer?.kind === 'download') {
          await abortable(ftp.downloadTo(transfer.stream, remotePath), signal);
          return jsonResponse(200, { ok: true });
        }
        const chunks = [];
        let total = 0;
        const sink = new Writable({
          write(chunk, _encoding, callback) {
            total += chunk.length;
            if (total > maxBodyBytes)
              callback(new RequestError('This transfer exceeds the desktop safety limit.', 413));
            else {
              chunks.push(Buffer.from(chunk));
              callback();
            }
          },
        });
        // A real basic-ftp pipeline handles stream errors. Keep an error listener
        // too so aborted clients/mocks cannot produce an unhandled stream error.
        sink.on('error', () => {});
        try {
          await abortable(ftp.downloadTo(sink, remotePath), signal);
          const payload = Buffer.concat(chunks, total);
          const name = path.basename(remotePath);
          // The renderer recreates a Fetch Response. Its headers require a
          // ByteString, so put non-ASCII filenames in RFC 5987's UTF-8 parameter.
          const asciiName = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
          const encodedName = encodeURIComponent(name).replace(
            /['()*]/g,
            character => '%' + character.charCodeAt(0).toString(16).toUpperCase()
          );
          return {
            status: 200,
            headers: {
              'content-type': 'application/octet-stream',
              'content-length': String(payload.length),
              'content-disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${encodedName}`,
            },
            body: payload,
          };
        } finally {
          sink.destroy();
        }
      }
      if (url.pathname === '/upload') {
        const policy = headers['x-u64-overwrite'] || 'reject';
        if (!['reject', 'replace'].includes(policy)) throw new RequestError('Invalid overwrite choice.');
        const files = await abortable(ftp.list(path.dirname(remotePath)), signal);
        const existing = files.find(
          file => file.name.toLowerCase() === path.basename(remotePath).toLowerCase()
        );
        if (existing?.isDirectory) throw new RequestError('A folder cannot be replaced by a file.', 409);
        if (existing && policy !== 'replace')
          throw new RequestError('This file already exists. Choose Skip, Rename or Replace.', 409);
        throwIfAborted(signal);
        let lastProgress = 0;
        if (!register)
          ftp.trackProgress?.(info => {
            const bytes = Number(info.bytes);
            if (!signal.aborted && Number.isFinite(bytes) && bytes >= lastProgress) {
              lastProgress = bytes;
              onProgress?.(bytes);
            }
          });
        // Files dropped from archives can arrive as one large IPC buffer.
        function* chunks() {
          for (let offset = 0; offset < body.length; offset += 65536)
            yield body.subarray(offset, offset + 65536);
        }
        const source = transfer?.kind === 'upload' ? transfer.stream : Readable.from(chunks());
        try {
          if (register)
            await controlled(source, true, transfer ? transfer.reopen : () => Readable.from(chunks()));
          else await abortable(ftp.uploadFrom(source, remotePath), signal);
        } finally {
          source.destroy();
        }
      } else if (url.pathname === '/mkdir') {
        await abortable(ftp.send(`MKD ${remotePath}`), signal);
      } else if (url.pathname === '/rename') {
        await abortable(ftp.rename(remotePath, secondPath), signal);
      } else if (url.pathname === '/delete') {
        const name = path.basename(remotePath);
        let command = 'CWD';
        try {
          // Ultimate's VFS receives the current directory and the entry name
          // separately. Avoid absolute DELE/RMD arguments for compatibility.
          await abortable(ftp.send(`CWD ${path.dirname(remotePath)}`), signal);
          throwIfAborted(signal);
          let directory = data.directory;
          if (directory === undefined) {
            // Legacy callers without a type must resolve it, never guess by
            // trying a second destructive command after a permission error.
            command = 'LIST';
            const files = await abortable(ftp.list(), signal);
            const entry = files.find(file => file.name === name);
            if (!entry) throw new RequestError('File or folder no longer exists.', 404);
            directory = Boolean(entry.isDirectory);
          }
          throwIfAborted(signal);
          command = directory ? 'RMD' : 'DELE';
          // Only remove empty directories. Do not use recursive removeDir().
          // send preserves leading spaces; basic-ftp.remove rewrites such names
          // to absolute paths. fileName/cleanPath already reject CR/LF.
          await abortable(ftp.send(`${command} ${name}`), signal);
        } catch (error) {
          throwIfAborted(signal);
          throw new RequestError(
            `${command} ${remotePath}: ${error.message || 'FTP operation failed.'}`,
            error.status || 400,
            { cause: error }
          );
        }
      }
      return jsonResponse(200, { ok: true });
    } catch (error) {
      if (signal.aborted) throw abortError(signal);
      // Do not expose an FTP server's echoed login password in UI errors.
      const message = String(error.message || 'FTP operation failed.');
      const failure = new RequestError(
        password ? message.split(password).join('[redacted]') : message,
        error.status || 400
      );
      if (connected && FTP_WRITE_ROUTES.has(url.pathname)) {
        failure.hint = ftpWriteHint(error.cause || error, remotePath);
      }
      throw failure;
    } finally {
      signal.removeEventListener('abort', close);
      close();
    }
  }

  async function restRequest(url, method, headers, body, signal) {
    if (!['GET', 'HEAD', 'PUT', 'POST', 'DELETE'].includes(method))
      throw new RequestError('Unsupported REST method.', 405);
    if (url.pathname !== '/v1' && !url.pathname.startsWith('/v1/'))
      throw new RequestError('Only Ultimate /v1 API requests are allowed.', 403);
    if ((method === 'GET' || method === 'HEAD') && body.length)
      throw new RequestError('A read request cannot contain a body.');
    const resolve =
      url.pathname === '/v1/machine:input' && (method === 'GET' || method === 'POST')
        ? (host, options) => lookup(host, { ...options, liveInput: true })
        : lookup;
    const target = await resolveLocalHost(url.hostname, resolve, signal);
    throwIfAborted(signal);
    const response = await abortable(
      httpRequest(url, {
        method,
        headers,
        body,
        signal,
        lookup: pinnedLookup(target),
        family: target.family,
        maxBodyBytes,
        timeoutMs,
      }),
      signal
    );
    if (!response || !Number.isInteger(response.status) || response.status < 200 || response.status > 599)
      throw new RequestError('Invalid Ultimate response.', 502);
    const resultBody = bodyBytes(response.body, maxBodyBytes);
    return { status: response.status, headers: safeResponseHeaders(response.headers), body: resultBody };
  }

  async function processRequest(request, externalSignal, transfer = null, onProgress = null) {
    throwIfAborted(externalSignal);
    const controller = new AbortController();
    const cancel = () => controller.abort(externalSignal?.reason);
    externalSignal?.addEventListener('abort', cancel, { once: true });
    let transferError = null;
    const closeTransfer = () => {
      transfer?.stream.unpipe?.();
      transfer?.stream.destroy();
    };
    const failTransfer = error => {
      if (controller.signal.aborted) return;
      transferError = error;
      // A local disk/source failure must also stop FTP immediately. Remember
      // the actual error so it is not mislabeled as a user cancellation below.
      controller.abort(error);
    };
    if (transfer) {
      transfer.stream.on('error', failTransfer);
      controller.signal.addEventListener('abort', closeTransfer, { once: true });
    }
    let timer,
      paused = false;
    const expire = () => {
      const error = new Error('Request timed out. Check the Ultimate connection before trying again.');
      error.name = 'TimeoutError';
      controller.abort(error);
    };
    const arm = () => {
      timer = setTimeout(expire, timeoutMs);
      timer.unref?.();
    };
    arm();
    const register =
      externalSignal && onProgress
        ? control => {
            if (!control) {
              controls.delete(externalSignal);
              return;
            }
            controls.set(externalSignal, value => {
              if (value === paused || !control(value)) return false;
              paused = value;
              if (paused) clearTimeout(timer);
              else arm();
              return true;
            });
          }
        : null;
    let isBridge = false;
    try {
      if (!request || typeof request !== 'object') throw new RequestError('Invalid request.');
      const rawURL = checkedString(request.url, 'Request URL', { max: 16384 });
      let url;
      try {
        url = new URL(rawURL);
      } catch {
        throw new RequestError('Invalid Ultimate URL.');
      }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash)
        throw new RequestError('Only HTTP(S) Ultimate URLs without embedded credentials are allowed.', 403);
      try {
        checkedString(decodeURIComponent(url.pathname + url.search), 'Request path', { max: 16384 });
      } catch {
        throw new RequestError('Invalid characters in request path.');
      }
      isBridge = url.origin === BRIDGE_ORIGIN;
      const method =
        request.method == null
          ? 'GET'
          : checkedString(request.method, 'Request method', { max: 12 }).toUpperCase();
      if (transfer) {
        const expectedRoute = transfer.kind === 'upload' ? '/upload' : '/download';
        const expectedMethod = transfer.kind === 'upload' ? 'POST' : 'GET';
        if (!isBridge || url.pathname !== expectedRoute || method !== expectedMethod) {
          throw new RequestError('A native file transfer may only use its matching File Manager route.', 403);
        }
        if (request.body != null)
          throw new RequestError('Native file transfers must use the supplied stream, not an IPC body.');
      }
      const headers = headersFor(request.headers, isBridge ? BRIDGE_HEADERS : REST_HEADERS);
      const body = bodyBytes(request.body, maxBodyBytes);
      if (!isBridge) return await restRequest(url, method, headers, body, controller.signal);
      // basic-ftp also reports unchanged byte counts while a socket is stuck.
      // Only actual progress extends the active transfer deadline.
      let transferred = 0;
      const progress =
        url.pathname === '/upload' || transfer
          ? bytes => {
              if (paused) return;
              if (bytes > transferred) {
                transferred = bytes;
                timer.refresh();
              }
              onProgress?.(bytes);
            }
          : onProgress;
      const activity = () => {
        if (!paused && !controller.signal.aborted) timer.refresh();
      };
      return await bridgeRequest(
        url,
        method,
        headers,
        body,
        controller.signal,
        transfer,
        progress,
        register,
        activity
      );
    } catch (error) {
      if (transferError) {
        let message = String(transferError.message || 'The local file transfer failed.');
        // A pipeline can forward an FTP error to its local stream. Apply the
        // same password redaction as the ordinary FTP error path above.
        try {
          const configHeader = Object.entries(request.headers || {}).find(
            ([name]) => name.toLowerCase() === 'x-u64-config'
          )?.[1];
          const password = JSON.parse(configHeader || '{}').password;
          if (typeof password === 'string' && password) message = message.split(password).join('[redacted]');
        } catch {
          /* Invalid headers are already rejected by normal validation. */
        }
        return jsonResponse(400, { error: message, errors: [message] });
      }
      if (controller.signal.aborted) throw abortError(controller.signal);
      const status = error.status || (isBridge ? 400 : 502);
      const message = error.message || 'Ultimate request failed.';
      const payload = { error: message, errors: [message] };
      if (error.hint) payload.hint = error.hint;
      return jsonResponse(status, payload);
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', cancel);
      if (transfer) {
        controller.signal.removeEventListener('abort', closeTransfer);
        transfer.stream.removeListener('error', failTransfer);
        // A pending filesystem callback may still emit its final error while
        // destroy closes the handle. It must not become an uncaught exception.
        transfer.stream.once('error', () => {});
        closeTransfer();
      }
    }
  }

  function handleRequest(request, signal, onProgress) {
    return processRequest(request, signal, null, onProgress);
  }

  async function streamFile(kind, request, stream, signal, onProgress, reopen) {
    const expectedType = kind === 'upload' ? Readable : Writable;
    if (
      !(stream instanceof expectedType) ||
      stream.destroyed ||
      (kind === 'upload' ? stream.readableEnded : stream.writableEnded)
    ) {
      return jsonResponse(400, {
        error: 'A fresh native file stream is required.',
        errors: ['A fresh native file stream is required.'],
      });
    }
    // This API is only called by main after it opens a user-selected file. Never
    // expose a stream/path argument over renderer IPC. Explicit file transfers
    // stream directly to/from FTP and are not subject to the buffer/preview cap.
    try {
      return await processRequest(request, signal, { kind, stream, reopen }, onProgress);
    } finally {
      stream.once('error', () => {});
      stream.unpipe?.();
      stream.destroy();
    }
  }

  return {
    setTransferPaused,
    handleRequest,
    uploadFile: (request, readable, signal, onProgress, reopen) =>
      streamFile('upload', request, readable, signal, onProgress, reopen),
    downloadFile: (request, writable, signal, onProgress) =>
      streamFile('download', request, writable, signal, onProgress),
  };
}

module.exports = {
  createServices,
  isLocalAddress,
  ftpHostFromConfig,
  resolveLocalHost,
  defaultFtpFactory,
  lookupUltimateHost,
  useUltimateLookup,
  MAX_BODY_BYTES,
};
