'use strict';

const dgram = require('node:dgram');
const os = require('node:os');
const net = require('node:net');
const { randomBytes } = require('node:crypto');
const { lookup } = require('node:dns').promises;
const { isLocalAddress } = require('../services.cjs');

// The Ultimate Ident service returns the configured hostname and echoes the
// bytes following "json". A scan never reads or transmits stored credentials.
function broadcastAddresses(interfaces) {
  const addresses = new Set(['255.255.255.255']);
  for (const entry of Object.values(interfaces).flat()) {
    if (!entry || entry.internal || net.isIPv4(entry.address) === false || !net.isIPv4(entry.netmask))
      continue;
    if (entry.netmask === '255.255.255.255' || entry.netmask === '255.255.255.254') continue;
    const masks = entry.netmask.split('.').map(Number);
    addresses.add(
      entry.address
        .split('.')
        .map((octet, i) => Number(octet) | (255 ^ masks[i]))
        .join('.')
    );
  }
  return [...addresses];
}

function parseDevice(message, remote, port, token) {
  if (
    remote.port !== port ||
    !net.isIPv4(remote.address) ||
    !isLocalAddress(remote.address) ||
    message.length > 2048
  )
    return null;
  try {
    const { your_string, hostname, product, firmware_version, unique_id } = JSON.parse(
      message.toString('utf8')
    );
    if (
      your_string !== token ||
      typeof hostname !== 'string' ||
      typeof product !== 'string' ||
      typeof firmware_version !== 'string' ||
      !/(?:ultimate|u64)/i.test(product)
    )
      return null;
    const clean = value =>
      value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim();
    return {
      ip: remote.address,
      hostname: clean(hostname).slice(0, 253),
      product: clean(product).slice(0, 80),
      firmware: clean(firmware_version).slice(0, 32),
      host: remote.address,
      ...(typeof unique_id === 'string' && /^[a-z0-9-]{1,64}$/i.test(unique_id)
        ? { deviceId: unique_id.toLowerCase() }
        : {}),
    };
  } catch {
    return null;
  }
}

async function resolveDeviceName(device, resolver, expired) {
  const name = device.hostname.replace(/\.$/, '');
  if (
    !name ||
    name.length > 253 ||
    net.isIP(name) ||
    !name.split('.').every(label => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label))
  )
    return device;
  const names = name.includes('.') ? [name] : [name, name + '.local'];
  const lookups = names.map(async candidate => {
    const records = await resolver(candidate, { all: true });
    const ipv4 = records.filter(record => net.isIPv4(record.address));
    // Prefer a stable name only when it unambiguously points at this
    // responding device. Links remain usable by IP with DNS/mDNS disabled.
    if (
      records.every(record => isLocalAddress(record.address)) &&
      ipv4.length &&
      ipv4.every(record => record.address === device.ip)
    )
      return candidate;
    throw Error('Hostname does not identify this Ultimate.');
  });
  const host = await Promise.race([Promise.any(lookups).catch(() => null), expired]);
  return { ...device, host: host || device.ip };
}

function createDiscovery({
  port = 64,
  addresses = () => broadcastAddresses(os.networkInterfaces()),
  createSocket = () => dgram.createSocket('udp4'),
  resolveName = lookup,
  listenMs = 1600,
  dnsMs = 650,
  probeIp = null,
  signal,
} = {}) {
  let running;
  function scan() {
    if (running) return running;
    const token = randomBytes(12).toString('hex'),
      request = Buffer.from('json' + token);
    running = new Promise((resolve, reject) => {
      const socket = createSocket(),
        devices = new Map();
      let finished = false,
        retry,
        deadline;
      function end(error) {
        if (finished) return;
        finished = true;
        signal?.removeEventListener('abort', cancel);
        clearTimeout(deadline);
        clearTimeout(retry);
        try {
          socket.close();
        } catch {
          /* A bind failure can precede socket creation. */
        }
        if (error) reject(error);
        else resolve([...devices.values()]);
      }
      const cancel = () => end(signal.reason || Error('Abbruch'));
      if (signal?.aborted) {
        cancel();
        return;
      }
      signal?.addEventListener('abort', cancel, { once: true });
      socket.on('error', end);
      socket.on('message', (message, remote) => {
        if (finished || devices.size >= 32) return;
        const device = parseDevice(message, remote, port, token);
        if (device && (!probeIp || device.ip === probeIp)) {
          const old = devices.get(device.ip);
          if (old && ['deviceId', 'hostname', 'product', 'firmware'].some(key => old[key] !== device[key])) {
            end(Error('VIC_WIRE'));
            return;
          }
          devices.set(device.ip, device);
          if (probeIp) end();
        }
      });
      deadline = setTimeout(() => end(), listenMs);
      try {
        socket.bind(0, () => {
          if (finished) return;
          try {
            if (!probeIp) socket.setBroadcast(true);
            const targets = probeIp ? [probeIp] : [...new Set(addresses())];
            if (!targets.length) {
              end();
              return;
            }
            const send = () => {
              if (finished) return;
              let pending = targets.length,
                sent = false;
              for (const destination of targets)
                socket.send(request, port, destination, error => {
                  if (!error) sent = true;
                  if (--pending === 0 && !sent) end(error);
                });
            };
            send();
            retry = setTimeout(send, Math.min(450, listenMs / 2));
          } catch (error) {
            end(error);
          }
        });
      } catch (error) {
        end(error);
      }
    })
      .then(async devices => {
        if (probeIp) return devices;
        let timer;
        const expired = new Promise(resolve => {
          timer = setTimeout(resolve, dnsMs);
        });
        try {
          const found = await Promise.all(devices.map(d => resolveDeviceName(d, resolveName, expired)));
          return found.sort((a, b) => a.ip.localeCompare(b.ip, 'en', { numeric: true }));
        } finally {
          clearTimeout(timer);
        }
      })
      .finally(() => {
        running = null;
      });
    return running;
  }
  return scan;
}

module.exports = {
  broadcastAddresses,
  createDiscovery,
  parseDevice,
  resolveDeviceName,
  discoverUltimate: createDiscovery(),
};
