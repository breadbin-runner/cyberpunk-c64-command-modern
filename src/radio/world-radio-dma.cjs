'use strict';
const net = require('node:net');
const { performance } = require('node:perf_hooks');
const { frame, CHUNK } = require('../reu-dma.cjs');
const RING_BASE = 0x200000,
  RING_BYTES = 0x200000,
  BLOCK = 8192;
const identify = frame(0xff0e, Buffer.alloc(0));
const { setTimeout: pause } = require('node:timers/promises');
const transient = new Set([
  'DMA_CLOSED',
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ERR_STREAM_DESTROYED',
]);
const known = new Set([
  ...transient,
  'DMA_AUTH',
  'DMA_PROTOCOL',
  'DMA_DEADLINE',
  'DMA_PEER',
  'DMA_SOURCE',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);
const failure = (code, message) => Object.assign(Error(message), { code });
const deadline = () => failure('DMA_DEADLINE', 'Audio-Stream unterbrochen');
const reason = error => (known.has(error?.code) ? error.code : 'DMA_ERROR');
class DmaSession {
  constructor(socket) {
    this.socket = socket;
    this.queue = Buffer.alloc(0);
    this.waiter = null;
    this.error = null;
    socket.on('data', data => {
      if (this.queue.length + data.length > 81) {
        this.fail(failure('DMA_PROTOCOL', 'Ungueltige DMA-Antwort'));
        this.close();
        return;
      }
      this.queue = Buffer.concat([this.queue, data]);
      this.pump();
    });
    socket.on('error', err => this.fail(err));
    socket.on('close', () =>
      this.fail(Object.assign(Error('DMA-Verbindung beendet'), { code: 'DMA_CLOSED' }))
    );
  }
  fail(error) {
    this.error ??= error;
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w.reject(this.error);
    }
  }
  pump() {
    if (this.waiter && this.queue.length >= this.waiter.n) {
      const w = this.waiter;
      this.waiter = null;
      const result = this.queue.subarray(0, w.n);
      this.queue = this.queue.subarray(w.n);
      w.resolve(result);
    }
  }
  read(n) {
    return new Promise((resolve, reject) => {
      if (this.error) return reject(this.error);
      if (this.waiter) return reject(Error('DMA bereits belegt'));
      this.waiter = { n, resolve, reject };
      this.pump();
    });
  }
  write(packet) {
    return new Promise((resolve, reject) => {
      if (this.error) return reject(this.error);
      this.socket.write(packet, error => (error ? reject(this.error || error) : resolve()));
    });
  }
  async authenticate(password) {
    if (!password) return;
    await this.write(frame(0xff1f, Buffer.from(password)));
    if ((await this.read(1))[0] !== 1 || this.queue.length)
      throw failure('DMA_AUTH', 'DMA-Passwort wurde abgelehnt');
  }
  async writeReu(offset, data) {
    if (!data.length || offset < 0 || offset + data.length > RING_BYTES) throw Error('Ungueltiger REU-Block');
    const payload = Buffer.allocUnsafe(3 + data.length);
    payload.writeUIntLE(RING_BASE + offset, 0, 3);
    data.copy(payload, 3);
    // Both commands share a TCP write. The ordered Identify reply confirms
    // that the preceding audio is in REU RAM, including the last prefill block.
    await this.write(Buffer.concat([frame(0xff07, payload), identify]));
    const length = (await this.read(1))[0];
    if (length < 1 || length > 80) throw failure('DMA_PROTOCOL', 'Ungueltige DMA-Antwort');
    await this.read(length);
    if (this.queue.length) throw failure('DMA_PROTOCOL', 'Ungueltige DMA-Antwort');
  }
  close() {
    this.socket.destroy();
  }
}
async function connectDma(host, password, { port = 64, connect = net.createConnection, signal } = {}) {
  signal?.throwIfAborted();
  const socket = connect({ host, port, signal });
  const session = new DmaSession(socket);
  socket.setNoDelay?.(true);
  socket.setTimeout(10000, () =>
    socket.destroy(Object.assign(Error('DMA Zeitueberschreitung'), { code: 'ETIMEDOUT' }))
  );
  try {
    await new Promise((resolve, reject) => {
      const closed = () => reject(session.error || Error('DMA-Verbindung beendet'));
      socket.once('close', closed);
      socket.once('connect', () => {
        socket.removeListener('close', closed);
        resolve();
      });
    });
    await session.authenticate(password);
    return session;
  } catch (error) {
    session.close();
    throw error;
  }
}
async function streamToReu({
  source,
  control,
  device,
  password,
  bytesPerSecond,
  light = false,
  format = null,
  dmaOptions = {},
  now = () => performance.now(),
  sleep,
  authorized = () => true,
  onProgress = () => {},
}) {
  let dma = null,
    written = 0,
    startedAt = null,
    pending = Buffer.alloc(0),
    cancelled = false,
    received = false;
  // An 8 KiB stereo block lasts just 46 ms. One round trip per 32 KiB
  // gives the Ultimate four times as long to confirm the same audio.
  const transferSize = format?.channels === 2 ? CHUNK : BLOCK;
  const prefill = Math.ceil((bytesPerSecond * 2) / transferSize) * transferSize;
  const maxLead = Math.min(
    RING_BYTES - transferSize,
    Math.ceil((bytesPerSecond * 5) / transferSize) * transferSize
  );
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0 || prefill > maxLead)
    throw Error('Ungültige DMA-Datenrate.');
  const lifetime = new AbortController();
  const remaining = () => (written * 1000) / bytesPerSecond - (now() - startedAt);
  let expiry,
    expired = false;
  function check() {
    if (expired) throw deadline();
    if (cancelled) throw Error('Wiedergabe beendet');
    if (!authorized()) throw failure('DMA_PEER', 'Das ausgewählte Gerät hat sich geändert.');
  }
  async function wait(ms) {
    if (sleep) await sleep(ms);
    else
      await pause(ms, undefined, { signal: lifetime.signal }).catch(error => {
        check();
        throw error;
      });
    check();
  }
  function armDeadline() {
    clearTimeout(expiry);
    // Also cover stalls while waiting for the next chunk from FFmpeg.
    expiry = setTimeout(
      () => {
        expired = true;
        lifetime.abort();
        dma?.close();
        source.destroy(deadline());
      },
      Math.max(1, Math.floor(remaining() - 80))
    );
  }
  const open = () => {
    check();
    return connectDma(device, password, { ...dmaOptions, signal: lifetime.signal });
  };
  function report(event, details) {
    try {
      onProgress(event, details);
    } catch {}
  }
  async function sendBlock(offset, block) {
    check();
    if (startedAt === null) return dma.writeReu(offset, block);
    for (let retry = 0; ; retry++) {
      check();
      if (remaining() <= 80) throw deadline();
      try {
        if (!dma) dma = await open();
        check();
        if (remaining() <= 80) throw deadline();
        await dma.writeReu(offset, block);
        check();
        if (remaining() <= 80) throw deadline();
        if (retry)
          report('dma-restored', {
            retry,
            bufferMs: Math.round(remaining()),
            confirmedBytes: written + block.length,
          });
        return;
      } catch (error) {
        check();
        if (retry >= 2 || !transient.has(error.code) || remaining() < 350) throw error;
        dma?.close();
        dma = null;
        await wait(80 * (retry + 1));
        if (remaining() < 350) throw deadline();
        report('dma-reconnect', {
          retry: retry + 1,
          reason: error.code,
          bufferMs: Math.round(remaining()),
          confirmedBytes: written,
        });
      }
    }
  }
  let nextReport = 0;
  const lightTimers = new Set(),
    lightPending = [];
  let lastLightOffset = -bytesPerSecond,
    average = null;
  const arm = offset => {
    const ms = Math.max(0, startedAt + (offset * 1000) / bytesPerSecond - now());
    const on = setTimeout(() => {
      lightTimers.delete(on);
      if (!cancelled) control.write('1');
    }, ms);
    lightTimers.add(on);
    const off = setTimeout(() => {
      lightTimers.delete(off);
      if (!cancelled) control.write('0');
    }, ms + 75);
    lightTimers.add(off);
  };
  function analyseLight(block, offset) {
    if (!light || !format || offset - lastLightOffset < bytesPerSecond * 0.16) return;
    lastLightOffset = offset;
    let sum = 0,
      count = 0;
    if (format.bits === 16) {
      for (let i = 0; i + 1 < block.length; i += 16) {
        sum += Math.abs(block.readInt16LE(i));
        count++;
      }
    } else {
      for (let i = 0; i < block.length; i += 8) {
        sum += Math.abs(block.readInt8(i)) * 256;
        count++;
      }
    }
    const level = sum / Math.max(1, count);
    average = average === null ? level : average * 0.88 + level * 0.12;
    if (level > Math.max(700, average * 1.12)) {
      if (startedAt === null) lightPending.push(offset);
      else arm(offset);
    }
  }
  function cancelledByClient() {
    cancelled = true;
    lifetime.abort();
    dma?.close();
    source.destroy();
  }
  control.once('close', cancelledByClient);
  try {
    for await (const data of source) {
      if (!received) {
        received = true;
        try {
          onProgress('first-audio');
        } catch {}
      }
      pending = Buffer.concat([pending, data]);
      while (pending.length >= transferSize) {
        if (cancelled) throw Error('Wiedergabe beendet');
        if (!dma) {
          dma = await open();
          if (cancelled) throw Error('Wiedergabe beendet');
          try {
            onProgress('dma-connected');
          } catch {}
        }
        let played = startedAt === null ? 0 : Math.floor(((now() - startedAt) * bytesPerSecond) / 1000);
        while (startedAt !== null && written + transferSize - played > maxLead) {
          await wait(20);
          if (cancelled) throw Error('Wiedergabe beendet');
          played = Math.floor(((now() - startedAt) * bytesPerSecond) / 1000);
        }
        if (startedAt !== null && written - played < 0) throw deadline();
        const offset = written % RING_BYTES;
        const block = pending.subarray(0, transferSize);
        await sendBlock(offset, block);
        check();
        if (light)
          for (let i = 0; i < block.length; i += BLOCK)
            analyseLight(block.subarray(i, i + BLOCK), written + i);
        written += block.length;
        pending = pending.subarray(block.length);
        if (startedAt === null && written >= prefill) {
          startedAt = now();
          nextReport = startedAt + 30000;
          control.write('OK!\n');
          for (const offset of lightPending) arm(offset);
          lightPending.length = 0;
        } else if (startedAt !== null && now() >= nextReport) {
          const elapsed = now() - startedAt;
          try {
            onProgress('streaming', {
              confirmedBytes: written,
              bufferMs: Math.round((written * 1000) / bytesPerSecond - elapsed),
            });
          } catch {}
          nextReport = startedAt + elapsed + 30000;
        }
        if (startedAt !== null && !cancelled) armDeadline();
      }
    }
    if (!cancelled) throw failure('DMA_SOURCE', 'Radiosender hat den Stream beendet');
  } catch (error) {
    if (expired) error = deadline();
    if (!cancelled)
      report('dma-failed', {
        reason: reason(error),
        confirmedBytes: written,
        bufferMs: startedAt === null ? 0 : Math.max(0, Math.round(remaining())),
      });
    throw error;
  } finally {
    clearTimeout(expiry);
    cancelled = true;
    for (const timer of lightTimers) clearTimeout(timer);
    control.removeListener('close', cancelledByClient);
    dma?.close();
    lifetime.abort();
  }
}
module.exports = { reason, DmaSession, connectDma, streamToReu, RING_BASE, RING_BYTES, BLOCK };
