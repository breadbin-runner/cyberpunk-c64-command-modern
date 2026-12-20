'use strict';
const fs = require('node:fs');
const net = require('node:net');
const dns = require('node:dns/promises');
const { randomUUID } = require('node:crypto');
const { ftpHostFromConfig, isLocalAddress } = require('../services.cjs');
const { createDiscovery, discoverUltimate } = require('./ultimate-discovery.cjs');

function aliasKey(raw) {
  const host = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/\.local$/, '');
  if (
    !host ||
    net.isIP(host) ||
    host.length > 253 ||
    !host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
  )
    return '';
  return host;
}

function identityStore(file) {
  let entries = null;
  function load() {
    if (entries) return entries;
    try {
      const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (stored?.version !== 1 || !Array.isArray(stored.aliases)) throw Error('Ungültige Gerätezuordnung.');
      entries = new Map(stored.aliases);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      entries = new Map();
    }
    return entries;
  }
  return {
    get: key => load().get(key),
    set(key, id) {
      const current = load();
      if (current.get(key) === id) return;
      const updated = new Map(current);
      updated.set(key, id);
      const temporary = file + '.' + randomUUID() + '.tmp';
      try {
        fs.writeFileSync(temporary, JSON.stringify({ version: 1, aliases: [...updated] }), {
          flag: 'wx',
          mode: 0o600,
          flush: true,
        });
        fs.renameSync(temporary, file);
      } finally {
        fs.rmSync(temporary, { force: true });
      }
      entries = updated;
    },
  };
}

function createUltimateHostnames({
  storage,
  scan = discoverUltimate,
  systemLookup = dns.lookup,
  probe = async ip => (await createDiscovery({ probeIp: ip, listenMs: 350 })())[0],
  cacheMs = 5000,
}) {
  let found = null,
    stamp = 0,
    search = null;
  const pending = new Map();
  async function discover() {
    if (!search)
      search = scan()
        .then(result => {
          found = result;
          stamp = Date.now();
          return result;
        })
        .finally(() => {
          search = null;
        });
    return search;
  }
  function matching(devices, key) {
    return devices.filter(d => aliasKey(d.hostname) === key);
  }
  function unique(choices) {
    if (choices.length > 1)
      throw Error(
        'Mehrere Ultimate-Geräte melden denselben Hostnamen. Bitte die IP-Adresse des gewünschten Geräts wählen.'
      );
    return choices[0];
  }
  function checkIdentity(device, expected) {
    if (!device?.deviceId || !isLocalAddress(device.ip) || (expected && device.deviceId !== expected)) {
      throw Error(
        'Der Hostname lässt sich keinem bestätigten Ultimate zuordnen. Bitte das Gerät erneut suchen oder seine IP-Adresse wählen.'
      );
    }
    return device;
  }
  async function verify(key, expected, { allowMissing = false, liveInput = false } = {}) {
    // For paired input, even an expired address is a useful probe target.
    // Only a fresh Ident reply can authorize sending the password and key.
    const known = found ? matching(found, key) : [];
    const cached = found && Date.now() - stamp < cacheMs;
    const paired = liveInput && known.length === 1 && known[0].deviceId === expected;
    const hint = (cached || paired) && unique(known);
    if (hint) {
      checkIdentity(hint, expected);
      const direct = await probe(hint.ip).catch(() => null);
      if (direct?.ip === hint.ip && aliasKey(direct.hostname) === key && direct.deviceId === hint.deviceId)
        return checkIdentity(direct, expected);
    }
    // A missing address or a DHCP change still needs a fresh broadcast.
    let devices;
    try {
      devices = await discover();
    } catch (error) {
      if (allowMissing && !cached) return null;
      throw error;
    }
    const candidate = unique(matching(devices, key));
    if (!candidate && allowMissing) return null;
    return checkIdentity(candidate, expected);
  }
  async function choices() {
    const devices = await discover();
    return devices.map(device => {
      const key = aliasKey(device.hostname);
      const unique = key && devices.filter(d => aliasKey(d.hostname) === key).length === 1;
      const choice = unique && device.deviceId ? device.hostname : device.ip;
      return { ...device, host: choice };
    });
  }
  async function confirm(raw, expected) {
    const address = String(raw).trim();
    if (net.isIP(address)) return;
    const host = ftpHostFromConfig(address.includes('://') ? address : 'http://' + address),
      key = aliasKey(host);
    if (!key) return;
    const bound = storage.get(key);
    if (bound && expected && bound !== expected)
      throw Error(
        'Für diesen Hostnamen wurde ein anderes Gerät gespeichert. Wähle die IP-Adresse des gewünschten Ultimate.'
      );
    const device = await verify(key, bound || expected || null, { allowMissing: !bound && !expected });
    if (device) storage.set(key, device.deviceId);
    // No Ident response for a manually entered name: retain normal system
    // DNS for other firmware and offline setup. Never adopt a later Ident
    // reply under unbound credentials without a new explicit confirmation.
  }
  async function lookup(host, { liveInput = false, ...options } = {}) {
    const key = aliasKey(host),
      id = key && storage.get(key);
    if (!id) return systemLookup(host, options);
    // A background status request may already be waiting for a full scan.
    const slot = liveInput ? 'input:' + key : key;
    if (!pending.has(slot)) {
      const verification = verify(key, id, { liveInput }).finally(() => pending.delete(slot));
      pending.set(slot, verification);
    }
    const target = await pending.get(slot),
      record = { address: target.ip, family: 4 };
    return options.all ? [record] : record;
  }
  return { choices, confirm, lookup };
}

module.exports = { aliasKey, identityStore, createUltimateHostnames };
