'use strict';
const dgram = require('node:dgram');
const { once } = require('node:events');

const PAIRS = 192,
  REORDER = 8,
  MAX_GAP = 50;
const silence = Buffer.alloc(PAIRS * 4);
// Reflect the adjacent 4 ms of real PCM at each edge. Complementary weights
// keep the join bounded, even with full-scale or opposite-polarity channels.
// Only write missing pairs. Never filter a received packet or feed a repair
// back into the next one.
function transition(left, right) {
  const out = Buffer.allocUnsafe(PAIRS * 4);
  for (let i = 0; i < PAIRS; i++) {
    const t = i / (PAIRS - 1),
      mix = t * t * (3 - 2 * t);
    for (let ch = 0; ch < 4; ch += 2) {
      const p = (PAIRS - 1 - i) * 4 + ch;
      const a = left.readInt16LE(p),
        b = right.readInt16LE(p);
      out.writeInt16LE(Math.round(a + (b - a) * mix), i * 4 + ch);
    }
  }
  return out;
}

// Batch 20 ms for the desktop bridge. Only wait for reordering when a
// sequence number is missing. In-order delivery has no extra lookahead.
function audioDecoder(onAudio) {
  let next,
    previous,
    parts = [],
    skippedPairs = 0;
  const waiting = new Map();
  const stats = {
    received: 0,
    late: 0,
    invalid: 0,
    missing: 0,
    resync: 0,
    reordered: 0,
    bridged: 0,
    faded: 0,
    maxBurst: 0,
  };
  function append(bytes) {
    parts.push(bytes);
    if (parts.length === 5) {
      onAudio(Buffer.concat(parts), skippedPairs);
      parts = [];
      skippedPairs = 0;
    }
    next = (next + 1) & 65535;
  }
  function gap(size, following) {
    stats.missing += size;
    stats.maxBurst = Math.max(stats.maxBurst, size);
    if (size === 1) {
      stats.bridged++;
      append(transition(previous, following));
    } else {
      // Do not loop the last fragment over long losses. Keep the centre
      // quiet and return to the exact first sample of the next packet.
      stats.faded++;
      append(transition(previous, silence));
      for (let i = 2; i < size; i++) append(silence);
      append(transition(silence, following));
    }
  }
  function accept(packet) {
    if (packet.length === 2 && packet.readUInt16LE(0) === 0) {
      stats.probes = (stats.probes || 0) + 1;
      return;
    }
    if (packet.length !== 770) {
      stats.invalid++;
      return;
    }
    const seq = packet.readUInt16LE(0);
    if (next === undefined) next = seq;
    const delta = (seq - next) & 65535;
    if (delta >= 32768 || waiting.has(seq)) {
      stats.late++;
      return;
    }
    stats.received++;
    const bytes = packet.subarray(2);
    if (seq === next) {
      if (waiting.size) stats.reordered++;
      previous = bytes;
      append(bytes);
    } else {
      waiting.set(seq, bytes);
      if (delta < REORDER) return;
    }
    while (waiting.size) {
      if (!waiting.has(next)) {
        // The newest packet sets the deadline, but the nearest packet
        // supplies the right edge, including across 16-bit rollover.
        const ahead = (seq - next) & 65535;
        if (ahead < REORDER || ahead >= 32768) break;
        let size = ahead;
        for (const key of waiting.keys()) size = Math.min(size, (key - next) & 65535);
        const nearest = (next + size) & 65535;
        if (size > MAX_GAP) {
          // Check each gap separately, so a valid packet between two gaps
          // is not discarded as part of a single large discontinuity.
          // Preserve source time without flooding the bridge with silence.
          skippedPairs += (size + parts.length) * PAIRS;
          parts = [];
          next = nearest;
          stats.resync++;
        } else gap(size, waiting.get(nearest));
      }
      previous = waiting.get(next);
      waiting.delete(next);
      append(previous);
    }
  }
  return { accept, stats };
}

async function startSound(dev, address, verified, report, signal, onAudio) {
  const socket = dgram.createSocket('udp4');
  const decoder = audioDecoder(onAudio);
  const state = (report.audio = decoder.stats);
  let owned = false;
  socket.on('error', () => {
    state.error = true;
  });
  socket.on('message', (bytes, peer) => {
    if (!signal?.aborted && verified.has(peer.address)) decoder.accept(bytes);
  });
  async function stop() {
    try {
      if (owned) {
        state.stopped = false;
        try {
          await dev.audio(null);
        } catch {
          await dev.verify();
          await dev.audio(null);
        }
        state.stopped = true;
      }
    } catch {
      state.error = true;
    } finally {
      try {
        socket.close();
      } catch {}
    }
  }
  try {
    socket.bind(11001, address);
    await once(socket, 'listening');
    // Let the kernel absorb scheduling stalls. Never reduce a larger OS
    // default and keep audio available if the host rejects the request.
    try {
      if (socket.getRecvBufferSize() < 512 * 1024) socket.setRecvBufferSize(512 * 1024);
    } catch {}
    signal?.throwIfAborted();
    owned = true;
    await dev.audio({ address, port: 11001 });
  } catch (error) {
    if (error.refused) owned = false;
    state.error = true;
    await stop();
    return null;
  }
  return stop;
}
module.exports = { audioDecoder, startSound };
