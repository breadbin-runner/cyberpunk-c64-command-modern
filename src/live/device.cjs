'use strict';
const FirmwareSupport = require('../device/firmware-support.cjs');
const os = require('node:os');
const { createDiscovery } = require('../device/ultimate-discovery.cjs');
const { aliasKey } = require('../device/ultimate-hostnames.cjs');
const { createServices, isLocalAddress } = require('../services.cjs');
const { matchAddress, matchesWifiReply, wiredPeer } = require('./video.cjs');
async function locate(identity, probeIp, signal) {
  const found = await createDiscovery({
    probeIp,
    signal,
    listenMs: probeIp ? 800 : 1650,
    resolveName: async () => [],
  })();
  const matches = found.filter(
    d =>
      d.deviceId === identity.id &&
      (!identity.name || aliasKey(d.hostname) === identity.name) &&
      /C64 Ultimate/i.test(d.product)
  );
  if (found.some(d => d.deviceId === identity.id && !matches.includes(d))) throw Error('VIC_DEVICE');
  // One machine can answer from both Ethernet and Wi-Fi with its saved ID.
  if (
    matches.length === 2 &&
    !probeIp &&
    matches[0].hostname === matches[1].hostname &&
    matches[0].product === matches[1].product &&
    matches[0].firmware === matches[1].firmware
  ) {
    return { ...matches[0], interfaces: matches.map(m => m.ip) };
  }
  if (matches.length !== 1) throw Error('Kein eindeutiger, bestätigter C64 Ultimate im lokalen Netzwerk.');
  return matches[0];
}
function parse(result) {
  if (result.status === 401 || result.status === 403) throw Error('VIC_AUTH');
  if (
    result.status === 500 &&
    Buffer.from(result.body).toString().includes('No Operational Network Interface')
  ) {
    throw Error(
      'Der Ultimate meldet keine aktive LAN-Verbindung für den Videostream. WLAN-Textspiegel verwenden.'
    );
  }
  if (result.status === 404 && Buffer.from(result.body).toString().includes('Network Host Resolve Error')) {
    throw Object.assign(
      Error('Der Ultimate konnte die Zieladresse im LAN nicht auflösen (Network Host Resolve Error).'),
      { code: 'VIC_RESOLVE' }
    );
  }
  if (result.status !== 200) throw Error('Ultimate HTTP ' + result.status);
  const data = JSON.parse(Buffer.from(result.body).toString('utf8'));
  if (data.errors?.length) throw Error('Der Ultimate meldet einen Fehler.');
  return data;
}
// The unicast Ident query goes to the verified LAN address. Firmware 1.2.1
// may send its nonce reply over the same device's Wi-Fi interface. Never
// change the stream destination or the authenticated REST target to that IP.
function matchesStreamReply(target, info, replies, matches) {
  if (
    !target.deviceId ||
    !target.firmware ||
    !target.hostname ||
    !target.product ||
    typeof info?.unique_id !== 'string' ||
    info.unique_id.toLowerCase() !== target.deviceId ||
    !info.ethernet_mac ||
    !matches(info.ethernet_mac, target.ip) ||
    replies.length !== 1
  )
    return false;
  const [reply] = replies;
  return (
    reply.deviceId === target.deviceId &&
    reply.hostname === target.hostname &&
    reply.product === target.product &&
    reply.firmware === target.firmware &&
    (reply.ip === target.ip || (!!info.wifi_mac && matches(info.wifi_mac, reply.ip)))
  );
}

// The firmware leaves out wifi_mac while Wi-Fi has been off since power-on.
const changedField = (before, after) =>
  ['product', 'hostname', 'ethernet_mac', 'wifi_mac', 'unique_id'].find(
    field => (!before[field] && field !== 'wifi_mac') || before[field] !== after[field]
  );

async function connect({ host, deviceId, password, preferWifi = false, neighbors, signal }) {
  const identity = { name: aliasKey(host), id: deviceId.toLowerCase() };
  let target = await locate(identity, undefined, signal);
  if (!FirmwareSupport.supports('live', target.firmware)) throw Error('VIC_DEVICE');
  identity.name = aliasKey(target.hostname);
  if (
    process.platform === 'win32' &&
    (!identity.name || !require('./windows-lan.cjs').onLink(os.networkInterfaces, [target.ip]))
  )
    throw Error('VIC_WIRE');
  const interfaces = target.interfaces || [target.ip];
  // Linux only resolves a neighbour when it sends to it. Contact both adapters
  // once, or the one that has only answered a broadcast is missing from the table.
  const linux = process.platform === 'linux';
  if (linux)
    await Promise.all(interfaces.map(ip => require('./windows-lan.cjs').touch(ip, signal)));
  const service = createServices({ timeoutMs: 4000, maxBodyBytes: 128 * 1024 });
  const request = async (route, method = 'GET', body, cancel) => {
    const headers = password ? { 'x-password': password } : {};
    if (body) headers['content-type'] = 'application/json';
    return service.handleRequest(
      {
        url: 'http://' + target.ip + '/v1/' + route,
        method,
        headers,
        body: body ? Buffer.from(JSON.stringify(body)) : undefined,
      },
      cancel ? AbortSignal.any([cancel, AbortSignal.timeout(5500)]) : AbortSignal.timeout(5500)
    );
  };
  const readInfo = () => request('info', 'GET', undefined, signal);
  const details = parse(await readInfo());
  if (details.unique_id?.toLowerCase() !== identity.id) throw Error('VIC_DEVICE');
  // With Wi-Fi on, firmware 1.2.1 sends every reply from there, and nothing has revealed the
  // wired address yet. The Ident query to the addresses around it fills the neighbour table.
  if (linux && !matchAddress(details.ethernet_mac, await neighbors.read(details)))
    await createDiscovery({
      addresses: () => Array.from({ length: 254 }, (_, i) => target.ip.replace(/\d+$/, i + 1)),
      listenMs: 900,
      resolveName: async () => [],
      signal,
    })().catch(() => {});
  const matches = (mac, ip, table) => matchAddress(mac, table) === ip;
  const addressMatches = async (mac, ip) => matches(mac, ip, await neighbors.read(details));
  const version = details.firmware_version || details.info?.firmware_version;
  if (!version || version !== target.firmware)
    throw Error('Firmware-Angaben von Discovery und REST stimmen nicht überein.');
  // Discovery may sort Ethernet first even after Wi-Fi has reconnected.
  // A cached neighbour alone never authorizes a request with credentials.
  if (preferWifi && !(await addressMatches(details.wifi_mac, target.ip))) {
    const table = await neighbors.read(details);
    const ips = new Set([...interfaces, matchAddress(details.wifi_mac, table)]);
    let confirmed;
    for (const ip of ips) {
      if (!ip || !matchesWifiReply(details, ip, table)) continue;
      const found = await locate(identity, ip).catch(() => null);
      if (
        found &&
        found.firmware === version &&
        found.product === target.product &&
        found.hostname === target.hostname &&
        matchesWifiReply(details, found.ip, await neighbors.read(details))
      ) {
        if (confirmed) throw Error('VIC_WIRE');
        confirmed = found;
      }
    }
    if (!confirmed) throw Error('WLAN-Verbindung noch nicht bestätigt.');
    target = confirmed;
  }
  const verify = async cancel => {
    const found = await locate(identity, target.ip, cancel);
    if (found.firmware !== version) throw Error('VIC_DEVICE');
    return found;
  };
  let streamIdentity;
  const windows = process.platform === 'win32';
  const checkReply = async (endpoint, info, cancel) => {
    const replies = await createDiscovery({
      addresses: () => [endpoint.ip],
      listenMs: 750,
      resolveName: async () => [],
      signal: cancel,
    })();
    const table = await neighbors.read(info, cancel);
    if (
      !matchesStreamReply(endpoint, info, replies, (mac, ip) =>
        mac === info.wifi_mac ? matchesWifiReply(info, ip, table) : matches(mac, ip, table)
      )
    )
      throw Error('VIC_WIRE');
  };
  const resolveWire = windows
    ? async (source, cancel) => {
        const endpoint = target,
          info = streamIdentity;
        if (!info) throw Error('VIC_WIRE');
        await require('./windows-lan.cjs').resolveWire(endpoint.ip, info.ethernet_mac, source, cancel);
        if (endpoint !== target || info !== streamIdentity) throw Error('VIC_WIRE');
      }
    : linux
      ? (source, cancel) => require('./neighbors.cjs').askLinux(target.ip, source, cancel)
      : undefined;
  return {
    get target() {
      return Object.freeze(target);
    },
    verify,
    resolveWire,
    isSender: async ip => {
      if (!isLocalAddress(ip)) return false;
      if (interfaces.includes(ip)) return true;
      return locate(identity, ip)
        .then(() => true)
        .catch(() => false);
    },
    read: async route => {
      if (!['info', 'machine:menu_screen'].includes(route)) throw Error('Unzulässige Abfrage.');
      return request(route);
    },
    useVerifiedWire: async () => {
      const verified = await wiredPeer({ target, read: readInfo }, neighbors, { signal });
      const before = parse(await readInfo());
      // wiredPeer can fall back to the original IP. Accept that IP only
      // if this is actually the Ethernet interface of the paired machine.
      if (
        !(await addressMatches(before.ethernet_mac, verified)) ||
        before.unique_id?.toLowerCase() !== identity.id
      )
        throw Error('LAN-Anschluss nicht bestätigt.');
      const next = { ...target, ip: verified };
      if (windows) {
        if (
          ['unique_id', 'ethernet_mac', 'wifi_mac', 'product', 'hostname', 'firmware_version'].some(
            field => details[field] !== before[field]
          )
        )
          throw Error('VIC_WIRE');
        const source = await require('./vic-stream.cjs').routeAddress(verified);
        await require('./windows-lan.cjs').resolveWire(verified, before.ethernet_mac, source, signal);
        await checkReply(next, before, signal);
        signal?.throwIfAborted();
      }
      target = Object.freeze(next);
      const after = parse(await readInfo());
      if (
        (before.firmware_version || before.info?.firmware_version) !== version ||
        (after.firmware_version || after.info?.firmware_version) !== version
      )
        throw Error('VIC_DEVICE');
      const changed = changedField(before, after);
      if (changed) throw Error('Geräteabgleich fehlgeschlagen: ' + changed);
      if (!(await addressMatches(after.ethernet_mac, verified))) throw Error('LAN-Anschluss gewechselt.');
      streamIdentity = after;
      return { ...next, ethernetVerified: true };
    },
    verifyStream: async cancel => {
      const endpoint = target;
      if (!streamIdentity) throw Error('VIC_WIRE');
      try {
        await checkReply(endpoint, streamIdentity, cancel);
      } catch {
        throw Error('VIC_WIRE');
      }
      if (endpoint !== target) throw Error('VIC_WIRE');
      return endpoint;
    },
    key: async name => {
      const inputs = {
        down: ['cursor_up_down'],
        up: ['left_shift', 'cursor_up_down'],
        back: ['arrow_left'],
        ok: ['return'],
        declineFlash: ['n'],
      }[name];
      if (!Array.isArray(inputs)) throw Error('Taste ungültig');
      return parse(
        await request('machine:input', 'POST', { events: [{ kind: 'keyboard', inputs, transition: 'tap' }] })
      );
    },
    toggle: async () => parse(await request('machine:menu_button', 'PUT')),
    audio: async endpoint => {
      if (
        endpoint &&
        (endpoint.port !== 11001 ||
          !Object.values(os.networkInterfaces())
            .flat()
            .some(n => !n.internal && n.family === 'IPv4' && n.address === endpoint.address))
      )
        throw Error('Ungültiges lokales Audioziel.');
      const result = await request(
        endpoint ? 'streams/audio:start?ip=' + endpoint.address + ':11001' : 'streams/audio:stop',
        'PUT'
      );
      try {
        return parse(result);
      } catch (e) {
        if ([400, 401, 403, 404].includes(result.status)) e.refused = true;
        throw e;
      }
    },
    stream: async (endpoint, multicast = false, { signal: cancel } = {}) => {
      if (
        endpoint &&
        !Object.values(os.networkInterfaces())
          .flat()
          .some(
            n =>
              !n.internal &&
              n.family === 'IPv4' &&
              n.address === endpoint.address &&
              Number.isInteger(endpoint.port) &&
              endpoint.port > 1023 &&
              endpoint.port < 65536
          )
      )
        throw Error('Ungültiges lokales Ziel.');
      if (multicast) throw Error('Unerwarteter Gruppenport.');
      const route = endpoint
        ? 'streams/video:start?ip=' + endpoint.address + ':' + endpoint.port
        : 'streams/video:stop';
      const response = await request(route, 'PUT', undefined, endpoint ? cancel : undefined);
      try {
        return parse(response);
      } catch (e) {
        if ([400, 401, 403, 404].includes(response.status)) e.refused = true;
        throw e;
      }
    },
  };
}
module.exports = { connect, parse, matchesStreamReply, changedField };
