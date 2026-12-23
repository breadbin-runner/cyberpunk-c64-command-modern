'use strict';
// Local-only radio relay for the C64 application. It never accepts arbitrary URLs.
const net = require('node:net');
const os = require('node:os');
const { lookupUltimateHost } = require('../services.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { streamToReu, reason: dmaReason } = require('./world-radio-dma.cjs');
const STATIONS = require('../../weltradio/stations.json');
async function stationAudio(id, signal, request = fetch, stations = STATIONS) {
  const station = stations.find(entry => entry.id === id);
  if (!station) return new Response('Unknown station', { status: 404 });
  const stream = await request(station.url, { signal, credentials: 'omit', headers: { Accept: 'audio/*' } });
  if (!stream.ok || !stream.body) {
    await stream.body?.cancel();
    return new Response('Station unavailable', { status: 502 });
  }
  return new Response(stream.body, {
    headers: {
      'Content-Type': stream.headers.get('content-type') || 'audio/mpeg',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
const AUDIO_FORMATS = Object.freeze({
  T: { rate: 44100, bits: 16, channels: 2, format: 's16le' },
  H: { rate: 22050, bits: 16, channels: 1, format: 's16le' },
  S: { rate: 16000, bits: 8, channels: 1, format: 's8' },
  L: { rate: 8000, bits: 8, channels: 1, format: 's8' },
});
function findFfmpeg() {
  const win = process.platform === 'win32';
  const packaged = process.resourcesPath && path.basename(path.resolve(__dirname, '../..')) === 'app.asar';
  // Das Linux-Paket setzt das FFmpeg der Distribution voraus und bringt kein eigenes mit.
  if (packaged && process.platform === 'linux') return fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : null;
  const bundled = win
    ? path.join(process.resourcesPath || '', 'ffmpeg', 'ffmpeg.exe')
    : path.resolve(__dirname, '../..', 'weltradio', 'ffmpeg').replace('app.asar/', 'app.asar.unpacked/');
  const paths = packaged
    ? [bundled]
    : [
        process.env.C64_RADIO_FFMPEG,
        win && path.resolve(__dirname, '../..', 'release', 'ffmpeg-windows', 'ffmpeg.exe'),
        !win && bundled,
        ...(win ? [] : ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg']),
      ].filter(Boolean);
  return (
    paths.find(p => {
      try {
        fs.accessSync(p, fs.constants.X_OK);
        return fs.statSync(p).isFile();
      } catch {
        return false;
      }
    }) || null
  );
}
function addresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter(x => x && x.family === 'IPv4' && !x.internal)
    .map(x => x.address);
}
async function localAddressForDevice(host, available) {
  if (!host) return available[0];
  const name = new URL(host.includes('://') ? host : 'http://' + host).hostname;
  const { address } = await lookupUltimateHost(name, { family: 4 });
  const socket = require('node:dgram').createSocket('udp4');
  try {
    return await new Promise((resolve, reject) => {
      socket.once('error', reject);
      socket.connect(64, address, () => resolve(socket.address().address));
    });
  } finally {
    socket.close();
  }
}
function configuredProgram(
  templatePath,
  address,
  {
    station = 1,
    quality = 'H',
    autoplay = false,
    light = false,
    ticket,
    language,
    stations = STATIONS,
    favorites = [],
  } = {}
) {
  if (net.isIP(address) !== 4) throw Error('Keine passende IPv4-Adresse gefunden.');
  if (!Number.isInteger(station) || station < 1 || station > stations.length || !AUDIO_FORMATS[quality])
    throw Error('Ungueltige Radio-Auswahl.');
  const bytes = fs.readFileSync(templatePath);
  function patch(marker, value) {
    const target = Buffer.from(marker + '\0');
    const pos = bytes.indexOf(target);
    if (pos < 0 || bytes.indexOf(target, pos + 1) >= 0)
      throw Error('C64-Programm hat keine eindeutige Konfigurationsmarke.');
    const out = Buffer.alloc(target.length);
    out.write(value, 'ascii');
    out.copy(bytes, pos);
  }
  patch('000.000.000.000', address);
  patch('9901', String(station).padStart(2, '0'));
  patch('9902', quality);
  patch('9903', autoplay ? '1' : '0');
  patch('9904', light ? '1' : '0');
  if (language !== undefined) {
    if (!['de', 'en'].includes(language)) throw Error('Ungültige Radiosprache.');
    patch('9906', language === 'en' ? 'E' : 'D');
  }
  if (ticket !== undefined) {
    if (typeof ticket !== 'string' || !/^1[0-9a-f]{15}$/.test(ticket))
      throw Error('Ungültiges Radio-Ticket.');
    patch('9905990599059905', ticket);
  }
  if (stations !== STATIONS && bytes.includes(Buffer.from('9909\0'))) {
    const image = require('./radio-catalog.cjs').catalogImage(stations, favorites);
    patch('9909', '1');
    const offset = 0x8400 - bytes.readUInt16LE(0) + 2;
    if (bytes.length > offset) throw Error('Katalog überschneidet das Programm.');
    return Buffer.concat([bytes, Buffer.alloc(offset - bytes.length), image]);
  }
  return bytes;
}
function makeConfiguredProgram(templatePath, outputPath, address, opts = {}) {
  const bytes = configuredProgram(templatePath, address, opts);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, bytes);
  return outputPath;
}
function createWorldRadio({
  getStations = () => STATIONS,
  ffmpeg = findFfmpeg(),
  port = 6467,
  host = '0.0.0.0',
  password = () => '',
  trustedDevice = () => '',
  routeDevice = origin => origin,
  dmaOptions = {},
  diagnostic = () => {},
  onClient = () => null,
  onDisconnect = () => {},
  onEarlyStop = () => {},
  language,
  startupTimeoutMs = 12000,
  startupAttempts = 3,
} = {}) {
  let server = null,
    playing = null,
    starting = null,
    stopping = null;
  const sockets = new Set();
  function syncLanguage(socket) {
    if (socket.radioLocale && !socket.destroyed && !socket.writableEnded && ['de', 'en'].includes(language))
      socket.write(language === 'en' ? 'e' : 'd');
  }
  function setLanguage(next) {
    if (!['de', 'en'].includes(next) || next === language) return;
    language = next;
    for (const socket of sockets) syncLanguage(socket);
  }
  function start() {
    if (stopping)
      return Promise.reject(Object.assign(Error('Der Radiodienst wird beendet.'), { code: 'RADIO_STOPPED' }));
    return (starting ||= listen().finally(() => {
      starting = null;
    }));
  }
  async function listen() {
    if (server) return { port: server.address().port, addresses: addresses() };
    if (!ffmpeg) throw Error('FFmpeg wurde nicht gefunden.');
    const next = net.createServer(socket => {
      sockets.add(socket);
      socket.setKeepAlive(true, 10000);
      let child = null,
        started = false,
        accepted = false,
        input = Buffer.alloc(0),
        replied = false;
      let client = null,
        reason = 'disconnected',
        command = null,
        controlInput = '';
      const timer = setTimeout(() => socket.destroy(), 10000);
      function close() {
        clearTimeout(timer);
        sockets.delete(socket);
        if (playing === socket) playing = null;
        if (child) {
          child.kill();
          child = null;
        }
        if (client) onDisconnect(client, reason);
      }
      socket.on('close', close);
      socket.on('error', () => {});
      function readCommand(chunk) {
        if (command) return;
        controlInput += chunk.toString('latin1');
        if (controlInput === 'STOP\n' || controlInput === 'NEXT\n') {
          command = controlInput;
          reason = command === 'STOP\n' ? 'stop' : 'next';
          if (accepted) socket.destroy();
        } else if (!['STOP\n', 'NEXT\n'].some(line => line.startsWith(controlInput))) {
          socket.destroy();
        }
      }
      socket.on('data', async chunk => {
        if (started) {
          readCommand(chunk);
          return;
        }
        input = Buffer.concat([input, chunk]);
        const newline = input.indexOf(10);
        if (newline < 0) {
          if (input.length > 21) socket.end('ERR\n');
          return;
        }
        const match = /^([0-9]{2})([THSL])(B?)(?:#(1[0-9a-f]{15})|(@))?$/.exec(
          input.subarray(0, newline).toString('latin1')
        );
        const station = match && getStations()[Number(match[1]) - 1];
        if (!station) {
          socket.end('ERR\n');
          return;
        }
        started = true;
        clearTimeout(timer);
        if (input.length > newline + 1) readCommand(input.subarray(newline + 1));
        const peer = socket.remoteAddress?.replace(/^::ffff:/, '');
        socket.radioTicket = match[4];
        const target = String(trustedDevice() || '').trim(),
          peerPassword = password();
        let origin, verifiedRoute;
        try {
          if (!target || net.isIP(peer) !== 4) throw Error('Kein C64 konfiguriert');
          const url = new URL(target.includes('://') ? target : 'http://' + target);
          origin = url.origin;
          // Check the verified transport address but retain the original
          // device origin for the profile ticket and subsequent restoration.
          const route = new URL(routeDevice(origin));
          verifiedRoute = route.origin;
          const targets =
            net.isIP(route.hostname) === 4
              ? [{ address: route.hostname }]
              : await lookupUltimateHost(route.hostname, { all: true, family: 4 });
          if (!targets.some(address => address.address === peer)) throw Error('Unbekanntes Geraet');
        } catch (error) {
          console.error('Weltradio:', dmaReason(error));
          socket.end('ERR\n');
          return;
        }
        // If the C64 sent a complete stop during hostname lookup, release only its existing session.
        if (socket.destroyed) {
          if (reason === 'stop' && match[4]) await onEarlyStop(origin, match[4]);
          return;
        }
        socket.radioLocale = !!(match[4] || match[5]);
        syncLanguage(socket);
        if (playing) {
          if (!playing.destroyed) {
            socket.end('ERR\n');
            return;
          }
          await new Promise(resolve => playing.once('close', resolve));
          if (socket.destroyed) return;
          if (playing) {
            socket.end('ERR\n');
            return;
          }
        }
        playing = socket;
        try {
          client = await onClient(origin, match[4], !!match[3]);
        } catch (error) {
          console.error('Weltradio:', dmaReason(error));
          if (!socket.destroyed)
            socket.end(error.code === 'RADIO_STOPPED' ? 'X' : socket.radioLocale ? 'P' : 'ERR\n');
          return;
        }
        if (socket.destroyed) {
          if (client) onDisconnect(client, reason);
          return;
        }
        accepted = true;
        socket.radioClient = client;
        if (command || socket.destroyed || socket.writableEnded) {
          socket.destroy();
          return;
        }
        const format = AUDIO_FORMATS[match[2]];
        const report = (event, details = {}) => {
          try {
            diagnostic({ event, station: station.name, quality: match[2], ...details });
          } catch {}
        };
        let attemptStarted = 0,
          activeAttempt = 0;
        // Pin the open control session and the IP already verified above.
        // Never follow a changed selection or re-resolve DNS on retry.
        function authorized() {
          if (socket.destroyed || socket.writableEnded || command || playing !== socket) return false;
          if (String(trustedDevice() || '').trim() !== target) return false;
          return new URL(routeDevice(origin)).origin === verifiedRoute;
        }
        const control = {
          write(bytes) {
            if (bytes === 'OK!\n') {
              replied = true;
              report('ready', { attempt: activeAttempt, elapsedMs: Date.now() - attemptStarted });
            }
            socket.write(bytes);
          },
          once: (...args) => socket.once(...args),
          removeListener: (...args) => socket.removeListener(...args),
        };
        for (let attempt = 1; attempt <= startupAttempts && !socket.destroyed; attempt++) {
          const startTime = Date.now();
          attemptStarted = startTime;
          activeAttempt = attempt;
          let timedOut = false;
          report('start', { attempt });
          const decoder = spawn(
            ffmpeg,
            [
              '-hide_banner',
              '-loglevel',
              'error',
              '-nostdin',
              '-protocol_whitelist',
              'http,https,tcp,tls,crypto',
              '-i',
              station.url,
              '-vn',
              '-ac',
              String(format.channels),
              '-ar',
              String(format.rate),
              '-f',
              format.format,
              'pipe:1',
            ],
            { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }
          );
          child = decoder;
          decoder.on('error', () => {});
          const timeout = setTimeout(() => {
            if (!replied) {
              timedOut = true;
              decoder.kill();
            }
          }, startupTimeoutMs);
          try {
            await streamToReu({
              source: decoder.stdout,
              control,
              authorized,
              device: peer,
              password: peerPassword,
              dmaOptions,
              light: !!match[3],
              format,
              bytesPerSecond: format.rate * (format.bits / 8) * format.channels,
              onProgress: (event, details) =>
                report(event, { attempt, elapsedMs: Date.now() - startTime, ...details }),
            });
          } catch (error) {
            if (!socket.destroyed)
              report(replied ? 'playback-error' : 'startup-error', {
                attempt,
                elapsedMs: Date.now() - startTime,
                reason: timedOut ? 'Zeitlimit' : dmaReason(error),
              });
            if (['DMA_AUTH', 'DMA_PROTOCOL', 'DMA_PEER'].includes(error.code)) break;
          } finally {
            clearTimeout(timeout);
            decoder.kill();
            if (child === decoder) child = null;
          }
          if (replied || socket.destroyed) break;
        }
        if (!socket.destroyed && !socket.writableEnded) {
          if (!replied) {
            replied = true;
            socket.end('ERR\n');
          } else socket.end();
        }
      });
    });
    next.maxConnections = 2;
    await new Promise((resolve, reject) => {
      next.once('error', reject);
      next.listen(port, host, () => {
        next.removeListener('error', reject);
        resolve();
      });
    });
    server = next;
    server.on('error', () => {});
    return { port: server.address().port, addresses: addresses() };
  }
  function stop() {
    return (stopping ||= closeServer().finally(() => {
      stopping = null;
    }));
  }
  async function closeServer() {
    // The listener is assigned only after the asynchronous bind completes.
    // A bind failure is reported to the start caller and leaves nothing to close.
    if (starting) await starting.catch(() => {});
    if (!server) return;
    for (const s of sockets) s.destroy();
    const old = server;
    server = null;
    await new Promise(resolve => old.close(resolve));
  }
  async function stopSession(sessionId, ticket) {
    const clients = Array.from(sockets).filter(
      socket =>
        !socket.destroyed &&
        (socket.radioClient?.sessionId === sessionId || (ticket && socket.radioTicket === ticket))
    );
    await Promise.all(
      clients.map(
        socket =>
          new Promise(resolve => {
            socket.once('close', resolve);
            if (socket.writableEnded) {
              socket.destroy();
              return;
            }
            socket.end('X', () => socket.destroy());
          })
      )
    );
  }
  return {
    start,
    stop,
    stopSession,
    setLanguage,
    get running() {
      return !!server;
    },
    get connectedClients() {
      return sockets.size;
    },
  };
}
module.exports = {
  createWorldRadio,
  findFfmpeg,
  STATIONS,
  AUDIO_FORMATS,
  addresses,
  localAddressForDevice,
  makeConfiguredProgram,
  configuredProgram,
  stationAudio,
};
