'use strict';
// Ultimate DMA service, TCP port 64. Its FF07 command writes directly to REU
// RAM; FF0E is used as a completion fence before the player is started.
const net = require('node:net');
const { ftpHostFromConfig, resolveLocalHost, lookupUltimateHost } = require('./services.cjs');
const CHUNK = 32768,
  MAX = 0xfffff0;

function frame(command, payload) {
  const packet = Buffer.allocUnsafe(4 + payload.length);
  packet.writeUInt16LE(command, 0);
  packet.writeUInt16LE(payload.length, 2);
  payload.copy(packet, 4);
  return packet;
}
async function loadReu(
  host,
  password,
  sample,
  marker,
  signal,
  onProgress = () => {},
  { port = 64, connect = net.createConnection, lookup = lookupUltimateHost } = {}
) {
  if (!(sample instanceof Uint8Array) || sample.length < 1 || sample.length > MAX)
    throw Error('Invalid PCM sample size.');
  if (!(marker instanceof Uint8Array) || marker.length !== 16) throw Error('Invalid REU sample marker.');
  if (typeof password !== 'string' || Buffer.byteLength(password) > 4096)
    throw Error('Invalid Ultimate password.');
  const target = await resolveLocalHost(ftpHostFromConfig(host), lookup, signal);
  if (signal?.aborted) throw Error('REU transfer cancelled.');
  const socket = connect({ host: target.address, family: target.family, port });
  let incoming = Buffer.alloc(0),
    waiting = null,
    closedError = null;
  const fail = error => {
    closedError = error;
    if (waiting) {
      const pending = waiting;
      waiting = null;
      pending.reject(error);
    }
  };
  socket.on('data', data => {
    incoming = Buffer.concat([incoming, data]);
    if (waiting && incoming.length >= waiting.length) {
      const pending = waiting;
      waiting = null;
      const bytes = incoming.subarray(0, pending.length);
      incoming = incoming.subarray(pending.length);
      pending.resolve(bytes);
    }
  });
  socket.on('error', fail);
  socket.on('close', () => fail(closedError || Error('Ultimate DMA connection closed.')));
  socket.setTimeout(20000, () => socket.destroy(Error('Ultimate DMA service did not respond.')));
  const cancel = () => socket.destroy(Error('REU transfer cancelled.'));
  signal?.addEventListener('abort', cancel, { once: true });
  const read = length =>
    new Promise((resolve, reject) => {
      if (incoming.length >= length) {
        const bytes = incoming.subarray(0, length);
        incoming = incoming.subarray(length);
        resolve(bytes);
      } else if (closedError) reject(closedError);
      else waiting = { length, resolve, reject };
    });
  const write = packet =>
    new Promise((resolve, reject) => socket.write(packet, error => (error ? reject(error) : resolve())));
  try {
    await new Promise((resolve, reject) => {
      if (socket.readyState === 'open') resolve();
      else {
        socket.once('connect', resolve);
        socket.once('error', reject);
      }
    });
    if (password) {
      await write(frame(0xff1f, Buffer.from(password)));
      if ((await read(1))[0] !== 1) throw Error('Ultimate DMA password rejected.');
    }
    for (let offset = 0; offset < sample.length; offset += CHUNK) {
      const count = Math.min(CHUNK, sample.length - offset),
        payload = Buffer.allocUnsafe(count + 3);
      payload[0] = offset & 255;
      payload[1] = (offset >>> 8) & 255;
      payload[2] = (offset >>> 16) & 255;
      for (let i = 0; i < count; i++) payload[i + 3] = sample[offset + i] ^ 128;
      await write(frame(0xff07, payload));
      onProgress(offset + count, sample.length);
      if (signal?.aborted) throw Error('REU transfer cancelled.');
    }
    const footer = Buffer.allocUnsafe(19);
    footer[0] = 0xf0;
    footer[1] = 0xff;
    footer[2] = 0xff;
    Buffer.from(marker).copy(footer, 3);
    await write(frame(0xff07, footer));
    await write(frame(0xff0e, Buffer.alloc(0)));
    const length = (await read(1))[0];
    if (length < 1 || length > 80) throw Error('Ultimate DMA completion response is invalid.');
    await read(length);
    return { bytes: sample.length };
  } finally {
    signal?.removeEventListener('abort', cancel);
    socket.destroy();
  }
}
module.exports = { loadReu, frame, CHUNK, MAX };
