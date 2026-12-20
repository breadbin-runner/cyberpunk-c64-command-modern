'use strict';
const FirmwareSupport = require('../device/firmware-support.cjs');
const { setTimeout: pause } = require('node:timers/promises');
const { resolveLocalHost, lookupUltimateHost, isLocalAddress } = require('../services.cjs');
const { isIPv4 } = require('node:net');
const { receive } = require('./vic-stream.cjs');

// The main process selects the local interface. The renderer cannot supply
// a UDP destination, port, multicast group, or a REST route.
async function device(services, base, password, signal) {
  const url = new URL(base);
  if (
    url.protocol !== 'http:' ||
    url.port ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw Error('VIC_HOST');
  const { address: ip, family } = await resolveLocalHost(url.hostname, lookupUltimateHost, signal);
  if (family !== 4 || ip.startsWith('127.')) throw Error('VIC_HOST');
  const headers = password ? { 'x-password': password } : {};
  async function request(route, method = 'GET') {
    const response = await services.handleRequest(
      { method, url: 'http://' + ip + '/v1/' + route, headers },
      AbortSignal.timeout(4800)
    );
    if ([401, 403].includes(response.status)) throw Object.assign(Error('VIC_AUTH'), { refused: true });
    const data = JSON.parse(Buffer.from(response.body).toString());
    if (response.status !== 200 || data.errors?.length)
      throw Object.assign(Error('VIC_LAN'), {
        refused: response.status < 500 || (response.status === 500 && !!data.errors?.length),
      });
    return data;
  }
  return {
    target: { ip },
    async verify() {
      const info = await request('info');
      if (!/ultimate/i.test(info.product || info.info?.product || '')) throw Error('VIC_HOST');
      // The generic path (without the Mac worker) must not bypass the allowlist.
      if (!FirmwareSupport.supports('live', (info.info || info).firmware_version)) throw Error('VIC_DEVICE');
    },
    stream: endpoint =>
      request(
        endpoint ? 'streams/video:start?ip=' + endpoint.address + ':' + endpoint.port : 'streams/video:stop',
        'PUT'
      ),
    audio: endpoint =>
      request(
        endpoint ? 'streams/audio:start?ip=' + endpoint.address + ':11001' : 'streams/audio:stop',
        'PUT'
      ),
  };
}
let active;
// Keep the configured origin as the identity of the device. Only change the
// transport for the window that verified both interfaces of that Ultimate.
function liveHost(owner, base) {
  if (!active?.wireAddress || active.owner !== owner || !base || typeof base !== 'string') return base;
  let url;
  try {
    url = new URL(base.includes('://') ? base : 'http://' + base);
  } catch {
    return base;
  }
  if (
    url.origin !== active.origin ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    return base;
  url.hostname = active.wireAddress;
  return url.origin;
}
const pcmChecks = new Set([
  '/v1/configs',
  ...['C64 and Cartridge Settings', 'Audio Mixer', 'Audio Output Settings', 'Network Settings'].map(
    name => '/v1/configs/' + encodeURIComponent(name)
  ),
]);
function studioRequest(url, method, body) {
  if (method === 'GET')
    return (
      (!url.search && pcmChecks.has(url.pathname)) ||
      (url.pathname === '/v1/machine:readmem' && url.search === '?address=c000&length=14')
    );
  if (method !== 'POST' || url.pathname !== '/v1/machine:writemem') return false;
  const field = /^\?address=([a-f0-9]{4})$/.exec(url.search);
  const n = body?.byteLength;
  if (!field || !Number.isInteger(n) || n < 1) return false;
  const address = parseInt(field[1], 16);
  // CMOS replies, status, light controls, station colours, catalogue and
  // player segments. Leave generic memory transfers on the original host.
  switch (address) {
    case 0xc007:
    case 0xc00c:
    case 0xc00d:
    case 0xc010:
    case 0xc09e:
      return n === 1;
    case 0xc009:
      return n <= 2;
    case 0xc013:
      return n === 2;
    case 0xc020:
      return n <= 16;
    case 0xc040:
      return n === 18 || n === 94;
    case 0x8400:
      return n === 0x3b40 || (n >= 1088 && n <= 5120 && n % 64 === 0);
    case 0xc200:
      return n >= 1000 && n <= 0xe00;
    case 0xc0a0:
      return n <= 256 && n % 4 === 0;
    default:
      return address > 0xc0a0 && address <= 0xc19c && address % 4 === 0 && n === 4;
  }
}
// Keep the disk set bound to its original host. Only this window's verified
// live session may use the paired Ethernet interface.
function liveRequest(owner, request) {
  if (!active?.wireAddress || active.owner !== owner || typeof request?.url !== 'string') return request;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return request;
  }
  if (url.origin !== active.origin || url.username || url.password || url.hash) return request;
  const method = request.method || 'GET';
  const allowed =
    studioRequest(url, method, request.body) ||
    (['/v1/drives', '/v1/info', '/v1/machine:menu_screen'].includes(url.pathname) &&
      method === 'GET' &&
      !url.search) ||
    (url.pathname === '/v1/machine:input' && ['GET', 'POST'].includes(method) && !url.search) ||
    (/^\/v1\/drives\/[ab]:mount$/.test(url.pathname) &&
      ['PUT', 'POST'].includes(method) &&
      url.searchParams.getAll('mode').length === 1 &&
      url.searchParams.get('mode') === 'readonly');
  if (!allowed) return request;
  url.hostname = active.wireAddress;
  return { ...request, url: url.href };
}
function next(owner, id, previous) {
  if (!active || active.owner !== owner || active.id !== id) return null;
  if (active.update) {
    const status = active.update;
    active.update = null;
    return status;
  }
  const { frame, pcm, capture } = active;
  const fresh = frame && previous !== frame.count;
  if (!fresh && !pcm.length) return null;
  return {
    ...(fresh ? frame : {}),
    ...(pcm.length ? { pcm: Buffer.concat(pcm.splice(0)), pcmAt: active.pcmAt } : {}),
    ...(capture?.failed ? { captureFailed: true } : {}),
  };
}
async function capture(owner, id, action, data) {
  if (!active || active.owner !== owner || active.id !== id || !active.capture) return { ok: false };
  try {
    return { ok: true, ...(await active.capture.command(action, data)) };
  } catch {
    return { ok: false };
  }
}
async function run(owner, signal, id, base, password, wifi, recoverSession) {
  if (active) throw Error('VIC_BUSY');
  const session = (active = { owner, id, pcm: [], capture: owner.createCapture?.() });
  const finish = () => session.capture?.finish();
  signal.addEventListener('abort', finish, { once: true });
  const update = message => {
    if (message.state) {
      if (
        wifi &&
        ['direct', 'paused', 'off'].includes(message.state) &&
        isIPv4(message.wireAddress) &&
        isLocalAddress(message.wireAddress)
      ) {
        session.origin = new URL(base).origin;
        session.wireAddress = message.wireAddress;
      } else session.wireAddress = null;
      session.update = { wifi: message.state };
      if (message.state === 'restoring') {
        session.frame = null;
        session.pcm = [];
        finish();
      }
    } else if (message.pcm) {
      // Stamp both streams on the same monotonic clock before renderer batching.
      session.pcmAt = performance.now();
      session.capture?.pcm(message.pcm, message.skippedPairs);
      session.pcm.push(message.pcm);
      // A repaired 50-packet burst can deliver eleven 20 ms blocks at once.
      // Keep that batch intact below the worklet's 250 ms stale-audio limit.
      if (session.pcm.length > 12) session.pcm.shift();
    } else if (message.frame) {
      session.frame = { ...message.frame, videoAt: performance.now(), receivedAt: Date.now() };
      session.capture?.frame(message.frame);
    }
  };
  const report = {};
  try {
    if (wifi !== undefined) {
      if (!owner.vicWifi || typeof wifi?.pause !== 'boolean' || typeof wifi.deviceId !== 'string')
        throw Error('VIC_DEVICE');
      const status = await owner.vicWifi({
        base,
        password,
        deviceId: wifi.deviceId,
        signal,
        update,
        pauseWifi: wifi.pause,
        journalDir: owner.journalDir,
        recoverSession,
      });
      return { ...status, captured: await finish() };
    }
    const dev = await device(owner.services, base, password, signal);
    await receive(
      dev,
      report,
      async latest => {
        let last = latest(),
          changed = performance.now();
        while (!signal.aborted) {
          const current = latest();
          if (current !== last) {
            last = current;
            changed = performance.now();
          }
          if (performance.now() - changed > 5000) throw Error('VIC_TIMEOUT');
          await pause(80);
        }
      },
      signal,
      {
        onFrame(frame, stats) {
          update({
            frame: { ...frame, count: stats.complete, incomplete: stats.incomplete, late: stats.late },
          });
        },
        onAudio: (pcm, skippedPairs) => update({ pcm, skippedPairs }),
      }
    );
  } catch (e) {
    if (report.stopped === false || report.audio?.stopped === false) throw Error('VIC_STOP');
    if (!signal.aborted) throw Error(/^VIC_[A-Z]+$/.test(e.message) ? e.message : 'VIC_LAN');
  } finally {
    signal.removeEventListener('abort', finish);
    await finish();
    active = null;
  }
  if (report.audio?.stopped === false) throw Error('VIC_STOP');
  return { stopped: report.stopped === true, captured: await finish() };
}
async function shutdown() {
  const session = active;
  if (!session) return;
  session.owner.pending.get(session.id)?.abort();
  while (active === session) await pause(50);
}
module.exports = {
  run,
  next,
  shutdown,
  device,
  capture,
  liveRequest,
  liveHost,
  isActive: owner => !!owner && active?.owner === owner,
};
