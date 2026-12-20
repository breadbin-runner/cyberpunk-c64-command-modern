'use strict';
const dgram = require('node:dgram');
const { once } = require('node:events');
const { setTimeout: pause } = require('node:timers/promises');
// https://1541u-documentation.readthedocs.io/en/master/data_streams.html
// 4 VIC lines, packed low nibble first. Only deliver complete PAL / NTSC frames.
function decoder(onFrame) {
  const pending = new Map();
  const stats = { packets: 0, invalid: 0, complete: 0, incomplete: 0 };
  // Keep the most recent four-line blocks for a *labelled* still fallback.
  // Never count a cross-frame reconstruction as a complete video frame.
  const blocks = new Map();
  let height = 0,
    last;
  stats.late = 0;
  function still() {
    if (!height || blocks.size !== height / 4) return null;
    const chunks = [];
    for (let n = 0; n < height; n += 4) {
      const row = blocks.get(n);
      if (!row || Date.now() - row.time > 3000) return null;
      chunks.push(row.bytes);
    }
    return { height, bytes: Buffer.concat(chunks), composite: true };
  }
  function accept(msg) {
    stats.packets++;
    if (msg.length === 2 && msg.readUInt16LE(0) === 0) {
      stats.probes = (stats.probes || 0) + 1;
      return;
    }
    if (
      msg.length !== 780 ||
      msg.readUInt16LE(6) !== 384 ||
      msg[8] !== 4 ||
      msg[9] !== 4 ||
      msg.readUInt16LE(10) !== 0
    ) {
      stats.invalid++;
      return;
    }
    const number = msg.readUInt16LE(2),
      pos = msg.readUInt16LE(4),
      line = pos & 0x7fff;
    const end = !!(pos & 0x8000);
    if (line % 4 || line > 268 || (end && ![236, 268].includes(line))) {
      stats.invalid++;
      return;
    }
    if (end) height = line + 4;
    blocks.set(line, { time: Date.now(), bytes: msg.subarray(12) });
    stats.uniqueLines = blocks.size * 4;
    stats.height = height;
    let f = pending.get(number);
    if (!f) {
      if (pending.size >= 5) {
        const first = pending.keys().next().value;
        if (!pending.get(first).done) stats.incomplete++;
        pending.delete(first);
      }
      f = { bytes: Buffer.alloc((384 * 272) / 2), lines: new Set(), height: 0 };
      pending.set(number, f);
    }
    if (f.done || f.lines.has(line)) return;
    if (end) f.height = line + 4;
    msg.copy(f.bytes, line * 192, 12);
    f.lines.add(line);
    if (!f.height || f.lines.size !== f.height / 4 || Math.max(...f.lines) >= f.height) return;
    f.done = true;
    // Packet arrival order is unrelated to presentation order. Compare
    // serials modulo 65536 so PAL frame 0 follows 65535.
    const delta = (number - last) & 0xffff;
    if (last !== undefined && (!delta || delta >= 0x8000)) {
      stats.late++;
      return;
    }
    last = number;
    stats.complete++;
    onFrame({ number, height: f.height, bytes: f.bytes.subarray(0, f.height * 192) });
  }
  return { accept, stats, still };
}
async function routeAddress(ip) {
  const route = dgram.createSocket('udp4');
  try {
    route.connect(64, ip);
    await once(route, 'connect');
    return route.address().address;
  } finally {
    route.close();
  }
}
async function receive(
  dev,
  report,
  consume,
  signal,
  { peer = dev.target.ip, multicast = '', onFrame, onAudio } = {}
) {
  report.separateInterface = peer !== dev.target.ip;
  report.transport = multicast ? 'Lokaler Multicast' : 'Direkt';
  const address = await routeAddress(peer);
  const socket = dgram.createSocket('udp4');
  let fault,
    latest,
    requested = false,
    stopSound,
    stopRefresh;
  const start = new AbortController();
  const cancel = signal ? AbortSignal.any([signal, start.signal]) : start.signal;
  function failed(error) {
    fault = error;
    stopPolling();
    start.abort();
  }
  function stopPolling() {
    stopRefresh?.();
    stopRefresh = undefined;
  }
  async function prepare() {
    stopPolling();
    if (fault) throw fault;
    signal?.throwIfAborted();
    if (dev.resolveWire && !multicast) {
      const { startRefresh } = require('./windows-lan.cjs');
      stopRefresh = await startRefresh(dev.resolveWire, address, cancel, failed);
    }
    signal?.throwIfAborted();
  }
  const { accept, stats, still } = decoder(frame => {
    stopPolling();
    latest = frame;
    onFrame?.(frame, stats);
  });
  report.packets = stats;
  socket.on('error', failed);
  const verified = new Set([dev.target.ip, peer]),
    pending = new Set();
  socket.on('message', (msg, src) => {
    if (dev.resolveWire && (!requested || fault || signal?.aborted)) return;
    if (verified.has(src.address)) {
      accept(msg);
      return;
    }
    if (!dev.isSender || msg.length !== 780 || pending.has(src.address) || pending.size >= 2) return;
    pending.add(src.address);
    void dev
      .isSender(src.address)
      .then(ok => {
        if (ok) {
          verified.add(src.address);
          report.separateInterface = true;
        }
      })
      .catch(() => {});
  });
  try {
    socket.bind(11000, multicast ? '0.0.0.0' : address);
    await once(socket, 'listening');
    try {
      socket.setRecvBufferSize(2 * 1024 * 1024);
    } catch {}
    if (multicast) {
      socket.addMembership(multicast, address);
      await pause(450, undefined, { signal });
    }
    await dev.verify(signal);
    await prepare();
    // A lost HTTP acknowledgement can leave the sender active. In that case
    // still run the stop path. Explicit device refusals do not own a stream.
    requested = true;
    try {
      await dev.stream({ address, port: socket.address().port }, !!multicast, { prepare, signal: cancel });
    } catch (e) {
      if (e.refused) requested = false;
      throw fault || e;
    }
    const began = Date.now();
    while (!latest || stats.complete < 3) {
      if (fault) throw fault;
      if (multicast && Date.now() - began > 1100 && still()) {
        latest = still();
        report.composite = true;
        break;
      }
      if (Date.now() - began > (multicast ? 3200 : 5500))
        throw Error(
          'Kein vollständiger VIC-Bildstrom über LAN (' +
            stats.packets +
            ' Pakete, ' +
            stats.complete +
            ' Bilder).'
        );
      await pause(20, undefined, { signal });
    }
    if (fault) throw fault;
    signal?.throwIfAborted();
    report.format = '384 × ' + latest.height;
    if (onAudio && dev.audio && !multicast && !signal?.aborted)
      stopSound = await require('./vic-audio.cjs').startSound(
        dev,
        address,
        verified,
        report,
        signal,
        onAudio
      );
    if (multicast && report.composite) {
      // The stop request goes out before rendering the reconstructed still.
      await dev.stream(null);
      requested = false;
      report.stopped = true;
    }
    await consume(() => {
      if (fault) throw fault;
      return latest;
    });
  } finally {
    stopPolling();
    start.abort();
    try {
      if (stopSound) await stopSound();
      if (requested) {
        report.stopped = false;
        // A failed refresh may indicate a new owner of the IP. Do not send
        // a password to it, including as part of the stop request.
        if (fault?.message === 'VIC_WIRE' && dev.resolveWire) {
          await dev.resolveWire(address, AbortSignal.timeout(2400));
          await dev.verifyStream();
        }
        try {
          await dev.stream(null);
        } catch {
          await pause(250);
          await dev.verify();
          await dev.stream(null);
        }
        report.stopped = true;
      }
    } finally {
      socket.close();
    }
  }
}
module.exports = { decoder, receive, routeAddress };
