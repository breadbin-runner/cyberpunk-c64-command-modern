'use strict';
// Firmware 1.2.1 can reply via Wi-Fi but transmit VIC packets only over LAN.
// Match only the Ethernet MAC returned by this device. A password-free info
// request refreshes its wired route to the Mac before unicast starts.
function matchAddress(ethernet, table) {
  const norm = s =>
    s
      .toLowerCase()
      .split(/[:-]/)
      .map(o => o.padStart(2, '0'))
      .join('');
  if (typeof ethernet !== 'string' || !/^[0-9a-f]{12}$/.test(norm(ethernet))) return null;
  const matches = table
    .split('\n')
    .map(l => l.match(/\(([0-9.]+)\) at ([0-9a-f:]+)/i))
    .filter(
      m =>
        m &&
        norm(m[2]) === norm(ethernet) &&
        require('node:net').isIPv4(m[1]) &&
        require('../services.cjs').isLocalAddress(m[1])
    );
  return matches.length === 1 ? matches[0][1] : null;
}
// A DHCP renewal on 1.2.1 can leave two different Wi-Fi IPs in macOS ARP.
// Only validate the SOURCE of a fresh, identity-checked reply here. Never
// choose a destination from those rows. Ethernet still needs a unique route.
function matchesWifiReply(info, ip, table) {
  if (!require('node:net').isIPv4(ip) || !info.wifi_mac) return false;
  const rows = table.split('\n').filter(line => line.includes('(' + ip + ') at '));
  if (rows.length !== 1 || matchAddress(info.wifi_mac, rows[0]) !== ip) return false;
  if (matchAddress(info.ethernet_mac, rows[0])) return false;
  if (matchAddress(info.wifi_mac, table) === ip) return true;
  const wire = matchAddress(info.ethernet_mac, table);
  return !!wire && wire !== ip;
}
async function wiredPeer(
  dev,
  neighbors,
  {
    windows = process.platform === 'win32',
    signal,
    refresh = require('./windows-lan.cjs').refresh,
    interfaces = require('node:os').networkInterfaces,
  } = {}
) {
  const info = require('./device.cjs').parse(await dev.read('info'));
  const mac = (info.info || info).ethernet_mac;
  const match = async () => {
    const table = await neighbors.read(info, signal);
    const ip = matchAddress(mac, table);
    if (windows && !ip && table.split('\n').some(row => matchAddress(mac, row))) throw Error('VIC_WIRE');
    return ip;
  };
  let ip = await match();
  if (windows) {
    if (info.unique_id?.toLowerCase() !== dev.target.deviceId) throw Error('VIC_WIRE');
    if (!ip) {
      await refresh(dev.target, { signal });
      signal?.throwIfAborted();
      ip = await match();
    }
    if (!ip || !require('./windows-lan.cjs').onLink(interfaces, [ip])) throw Error('VIC_WIRE');
    // The caller must actively resolve this candidate and check the Ident
    // nonce before switching the authenticated REST destination.
    return ip;
  }
  if (!ip || ip === dev.target.ip) return dev.target.ip;
  const service = require('../services.cjs').createServices({ timeoutMs: 2000, maxBodyBytes: 16384 });
  const result = await service.handleRequest({ url: 'http://' + ip + '/v1/info', method: 'GET' });
  if (![200, 401, 403].includes(result.status) || (await match()) !== ip) return dev.target.ip;
  // The Ident reply may itself be sourced from Wi-Fi. Match the fresh
  // challenge against both the verified identity and its wired MAC entry.
  const devices = await require('../device/ultimate-discovery.cjs').createDiscovery({
    addresses: () => [ip],
    listenMs: 550,
    resolveName: async () => [],
  })();
  if (
    !devices.some(d => d.deviceId === dev.target.deviceId && d.hostname === dev.target.hostname) ||
    (await match()) !== ip
  )
    return dev.target.ip;
  return ip;
}
module.exports = { matchAddress, matchesWifiReply, wiredPeer };
