'use strict';
const net = require('node:net');
const dns = require('node:dns/promises');
const os = require('node:os');
const path = require('node:path');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const { aliasKey } = require('../device/ultimate-hostnames.cjs');
const { isLocalAddress } = require('../services.cjs');
const { normalize } = require('./neighbors.cjs');

const invalid = () => Error('VIC_WIRE');
const localIP = ip => net.isIPv4(ip) && !ip.startsWith('127.') && isLocalAddress(ip);
const number = ip => ip.split('.').reduce((value, byte) => (value << 8) | Number(byte), 0);
function onLink(interfaces, peers, source) {
  const rows = Object.values(interfaces())
    .flat()
    .filter(row => row && net.isIPv4(row.address));
  if (!peers.every(ip => localIP(ip) && !rows.some(row => row.address === ip))) return false;
  return rows.some(({ address, netmask, internal }) => {
    if (internal || !localIP(address) || (source && source !== address) || !net.isIPv4(netmask)) return false;
    const mask = number(netmask),
      host = ~mask;
    if (host < 3 || (host & (host + 1)) !== 0) return false;
    return peers.every(ip => {
      const value = number(ip);
      return (value & mask) === (number(address) & mask) && (value & host) !== 0 && (value & host) !== host;
    });
  });
}

// The OS name service can return either order. Contact a single sibling
// only if the answer includes the already identified endpoint.
function touch(ip, signal) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host: ip, port: 80, family: 4, signal });
    const done = () => {
      socket.destroy();
      resolve();
    };
    socket.once('connect', done).once('error', done).setTimeout(1800, done);
  });
}
async function refresh(
  { hostname, ip },
  { lookup = dns.lookup, interfaces = os.networkInterfaces, probe = touch, signal } = {}
) {
  const name = aliasKey(hostname);
  if (!name || name.includes('.') || !onLink(interfaces, [ip])) return;
  signal?.throwIfAborted();
  let timer, cancel;
  try {
    const deadline = new Promise(resolve => {
      cancel = () => resolve([]);
      timer = setTimeout(cancel, 1800);
      signal?.addEventListener('abort', cancel, { once: true });
    });
    const records = await Promise.race([lookup(name, { family: 4, all: true }), deadline]);
    const addresses = [...new Set(records.map(r => r.address))];
    if (addresses.length !== 2 || !addresses.includes(ip) || !onLink(interfaces, addresses)) return;
    if (!signal?.aborted)
      await probe(
        addresses.find(a => a !== ip),
        signal
      );
  } catch {
    // DNS can fail while a valid neighbour entry is being learned.
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
    signal?.throwIfAborted();
  }
}
function helperPath(root = path.resolve(__dirname, '..', '..')) {
  const dir =
    path.basename(root) === 'app.asar' ? path.dirname(root) : path.join(root, 'native', 'build', 'Release');
  return path.join(dir, 'c64-windows-lan.exe');
}
async function resolveWire(ip, mac, source, signal, { run = exec, interfaces = os.networkInterfaces } = {}) {
  const expected = normalize(mac);
  if (!expected || !localIP(source) || !onLink(interfaces, [ip], source)) throw invalid();
  signal?.throwIfAborted();
  try {
    const { stdout } = await run(helperPath(), [source, ip], {
      signal,
      timeout: 2200,
      maxBuffer: 128,
      windowsHide: true,
    });
    if (normalize(stdout.trim()) !== expected) throw invalid();
  } catch {
    throw invalid();
  } finally {
    signal?.throwIfAborted();
  }
}

// One mandatory resolution just before HTTP start, then at most one
// in flight until the first decoded frame. Do not retry the HTTP start.
async function startRefresh(resolve, source, signal, onError, { interval = 750, limit = 5500 } = {}) {
  const active = new AbortController();
  let tick,
    deadline,
    busy = false;
  function stop() {
    clearInterval(tick);
    clearTimeout(deadline);
    signal?.removeEventListener('abort', stop);
    active.abort();
  }
  signal?.throwIfAborted();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    await resolve(source, active.signal);
    active.signal.throwIfAborted();
    deadline = setTimeout(stop, limit);
    tick = setInterval(async () => {
      if (busy || active.signal.aborted) return;
      busy = true;
      try {
        await resolve(source, active.signal);
      } catch {
        if (!active.signal.aborted) {
          stop();
          onError(invalid());
        }
      } finally {
        busy = false;
      }
    }, interval);
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
module.exports = { refresh, touch, onLink, resolveWire, helperPath, startRefresh };
