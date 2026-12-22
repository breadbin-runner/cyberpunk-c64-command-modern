'use strict';
const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { isIPv4 } = require('node:net');
const { setTimeout: pause } = require('node:timers/promises');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const ctl = '/bin/launchctl';
const options = { timeout: 2500, maxBuffer: 16384 };
const invalid = () => Error('VIC_WIRE');

function normalize(mac) {
  if (typeof mac !== 'string' || !/^([a-f0-9]{1,2}[:-]){5}[a-f0-9]{1,2}$/i.test(mac)) return '';
  const value = mac
    .toLowerCase()
    .split(/[:-]/)
    .map(o => o.padStart(2, '0'))
    .join(':');
  return value === '00:00:00:00:00:00' || value === 'ff:ff:ff:ff:ff:ff' ? '' : value;
}

// Only the authenticated device's two adapters can leave this module.
// Preserve duplicate matches so matchAddress can reject ambiguous routes.
function selected(allowed, table) {
  const rows = [];
  for (const line of table.split('\n')) {
    const m = line.match(/\(([0-9.]+)\) at ([0-9a-f:]+)\s/i);
    if (!m || !isIPv4(m[1])) continue;
    const mac = normalize(m[2]);
    if (mac && allowed.has(mac)) rows.push('(' + m[1] + ') at ' + mac + ' on LAN\n');
  }
  return rows.join('');
}

// A reader opened before launch can see EOF until the first writer arrives.
// Wait for a complete response including final EOF, never accept a prefix.
async function receive(reader, timeout) {
  const buf = Buffer.alloc(16384);
  const end = performance.now() + timeout;
  let data = '';
  while (performance.now() < end) {
    try {
      const { bytesRead } = await reader.read(buf, 0, buf.length, null);
      if (bytesRead) {
        data += buf.toString('latin1', 0, bytesRead);
        if (data.length > 1024 * 1024) throw invalid();
        continue;
      }
      if (data) {
        if (!data.endsWith('\n')) throw invalid();
        return data;
      }
    } catch (error) {
      if (error.code !== 'EAGAIN' && error.code !== 'EWOULDBLOCK') throw error;
    }
    await pause(20);
  }
  throw invalid();
}

// macOS 27.0.1 (26A434), packaged arm64 Electron 44.3.0 worker: direct
// execFile('/usr/sbin/arp', ['-an']) exited 0 with EMPTY stdout in 3/3 runs.
// launchd saw both verified adapters in 3/3. REST exposes MACs, not DHCP leases.
// Run the system tool once under the current user's launchd. Its stdout
// goes through a private FIFO. No address table is stored on disk, no login
// item is installed and neither credentials nor device data are arguments.
async function query({ run = exec, timeout = 3000 } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'c64-live-'));
  const pipe = path.join(dir, 'reply');
  const label = 'local.c64.command.lan.' + randomUUID().toLowerCase();
  let reader,
    submitted = false;
  try {
    await run('/usr/bin/mkfifo', ['-m', '600', pipe], options);
    reader = await fs.open(pipe, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    if (!(await reader.stat()).isFIFO()) throw invalid();
    submitted = true;
    await run(ctl, ['submit', '-l', label, '-o', pipe, '--', '/usr/sbin/arp', '-an'], options);
    return await receive(reader, timeout);
  } finally {
    // One-shot jobs can already have unregistered on successful exit.
    if (submitted) await run(ctl, ['remove', label], options).catch(() => {});
    try {
      await reader?.close();
    } finally {
      await fs.rm(dir, { force: true, recursive: true });
    }
  }
}

// Windows uses localized headers and status words. Read only the IPv4/MAC
// columns of the local cache. selected() removes all other devices.
async function queryWindows({ run = exec, signal, systemRoot = process.env.SystemRoot } = {}) {
  if (typeof systemRoot !== 'string' || !/^[a-z]:\\/i.test(systemRoot)) throw invalid();
  const arp = path.win32.join(systemRoot, 'System32', 'arp.exe');
  const { stdout } = await run(arp, ['-a'], {
    timeout: 2500,
    maxBuffer: 1024 * 1024,
    windowsHide: true,
    ...(signal ? { signal } : {}),
  });
  const rows = [];
  for (const line of stdout.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    const mac = normalize(parts[1]);
    if (isIPv4(parts[0]) && mac) rows.push('(' + parts[0] + ') at ' + mac + ' on LAN\n');
  }
  return rows.join('');
}

// Linux lists a neighbour once per adapter of this computer and never forgets an old
// address. Merge equal rows, and prefer the address in use over a stale one.
async function queryLinux({ run = exec, signal } = {}) {
  const { stdout } = await run('ip', ['-j', '-4', 'neigh'], {
    timeout: 2500,
    maxBuffer: 1024 * 1024,
    ...(signal ? { signal } : {}),
  });
  const rows = JSON.parse(stdout || '[]')
    .map(({ dst, lladdr, state }) => ({ ip: dst, mac: normalize(lladdr), stale: !!state?.includes('STALE') }))
    .filter(({ ip, mac }) => mac && isIPv4(ip));
  const used = new Set(rows.filter(row => !row.stale).map(row => row.mac));
  const lines = rows
    .filter(row => !row.stale || !used.has(row.mac))
    .map(row => '(' + row.ip + ') at ' + row.mac + ' on LAN\n');
  return [...new Set(lines)].join('');
}

// The C64 only streams to a computer that asked for its wired address in the last five
// minutes. Linux keeps using its cached entry while TCP works and would not ask again.
// A silent device or a missing tool is no reason to stop: the stream start reports it.
async function askLinux(ip, source, signal, { run = exec, interfaces = os.networkInterfaces } = {}) {
  const adapter = Object.entries(interfaces()).find(([, rows]) => rows.some(row => row.address === source));
  if (!adapter) return;
  await run('arping', ['-q', '-c', '1', '-w', '2', '-I', adapter[0], '-s', source, ip], {
    timeout: 2500,
    signal,
  }).catch(() => {});
}
const systemQuery = { win32: queryWindows, linux: queryLinux }[process.platform] || query;
function localNeighbors({ local = systemQuery } = {}) {
  let identity,
    closed = false;
  async function read(info, signal) {
    const data = info?.info || info;
    const ethernet = normalize(data?.ethernet_mac),
      wifi = normalize(data?.wifi_mac);
    if (closed || !ethernet || wifi === ethernet) throw invalid();
    const key = ethernet + ' ' + wifi;
    if (identity && key !== identity) throw invalid();
    identity = key;
    try {
      const table = await local({ signal });
      if (closed) throw invalid();
      return selected(new Set([ethernet, wifi]), table);
    } catch {
      throw invalid();
    }
  }
  return {
    read,
    close() {
      closed = true;
    },
  };
}
module.exports = { normalize, localNeighbors, query, queryWindows, queryLinux, askLinux };
