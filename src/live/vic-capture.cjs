'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const palette = require('./vic-palette.json');
const bgra = Buffer.alloc(64);
palette.forEach((rgb, i) => bgra.writeUInt32LE(0xff000000 + parseInt(rgb, 16), i * 4));
function valid(frame) {
  return (
    [240, 272].includes(frame?.height) &&
    frame.bytes instanceof Uint8Array &&
    frame.bytes.length === 192 * frame.height
  );
}
function bitmap(frame) {
  if (!valid(frame)) throw Error('VIC_FRAME');
  const bytes = Buffer.alloc(frame.bytes.length * 8);
  let i = 0;
  for (const n of frame.bytes) {
    bytes.writeUInt32LE(bgra.readUInt32LE((n & 15) * 4), i);
    bytes.writeUInt32LE(bgra.readUInt32LE((n >> 4) * 4), i + 4);
    i += 8;
  }
  return bytes;
}
let building;
async function encoder() {
  if (process.platform !== 'darwin') {
    const ffmpeg = require('../radio/world-radio.cjs').findFfmpeg();
    if (!ffmpeg) throw Error('VIC_ENCODER');
    return ffmpeg;
  }
  if (process.resourcesPath && path.basename(path.resolve(__dirname, '../..')) === 'app.asar') {
    const bundled = path.join(process.resourcesPath, 'vic-capture');
    await fs.promises.access(bundled, fs.constants.X_OK);
    return bundled;
  }
  const source = path.resolve(__dirname, '../../native/VicCapture.swift');
  const bin = path.resolve(__dirname, '../../.local/vic-capture');
  if (!building)
    building = (async () => {
      if (fs.existsSync(bin) && fs.statSync(bin).mtimeMs >= fs.statSync(source).mtimeMs) return bin;
      fs.mkdirSync(path.dirname(bin), { recursive: true, mode: 0o700 });
      const tmp = bin + '-' + randomUUID();
      try {
        await promisify(execFile)('/usr/bin/swiftc', ['-O', source, '-o', tmp], { timeout: 100000 });
        await fs.promises.rename(tmp, bin);
      } finally {
        await fs.promises.rm(tmp, { force: true });
      }
      return bin;
    })().catch(e => {
      building = null;
      throw e;
    });
  return building;
}

// The Ultimate clock is slightly below 48 kHz. Resample continuously,
// preserving the fractional position between blocks. Bound the queue on
// discontinuities, and output silence if the producer stops.
function pcmClock(height) {
  // Integer phase units prevent accumulated roundoff at block boundaries.
  const rate = height === 272 ? 47983 : 47940;
  const maxPairs = 48000 * 0.35;
  let queue = Buffer.alloc(0),
    phase = 0,
    started = false;
  let written = 0,
    step = rate,
    offsetMs = 0;
  return {
    add(chunk, skippedPairs = 0, arrivalMs) {
      // The first complete audio batch, like the first complete frame, may
      // arrive anywhere within the first 20 ms. Keep its actual start phase.
      if (!started) {
        started = true;
        phase = 0;
        skippedPairs = 0;
        if (Number.isFinite(arrivalMs)) {
          const lead = Math.round(((arrivalMs - written / 48) * rate) / 1000);
          queue = Buffer.alloc(Math.max(0, Math.min(maxPairs, lead)) * 4);
        }
      }
      if (skippedPairs) {
        // The decoder reports large gaps as a count. Only the part not yet
        // covered by the video clock still needs to be inserted as silence.
        const covered = Math.min(skippedPairs, Math.floor(phase / 48000));
        phase -= covered * 48000;
        const remaining = skippedPairs - covered;
        if (remaining > maxPairs || phase > maxPairs * 48000) {
          // A discontinuous sequence counter can indicate a new source epoch.
          queue = Buffer.alloc(0);
          phase = 0;
        } else if (remaining) queue = Buffer.concat([queue, Buffer.alloc(remaining * 4)]);
      }
      if (Number.isFinite(arrivalMs)) {
        // Compare the next batch position with the same monotonic clock as
        // video. Ignore burst arrivals, smooth jitter over ~2 s and gently
        // steer the resampler (at most 10 Hz, about 0.02% of the input rate).
        const predictedMs = written / 48 + ((queue.length / 4 - phase / 48000) * 1000) / rate;
        const errorMs = predictedMs - arrivalMs;
        if (Math.abs(errorMs) < 25) {
          offsetMs += (errorMs - offsetMs) * 0.01;
          step = rate + Math.max(-10, Math.min(10, Math.round(offsetMs * 2.4)));
        }
      }
      queue = Buffer.concat([queue, chunk]);
      if (queue.length > maxPairs * 4) {
        queue = queue.subarray(-48000 * 4 * 0.12);
        phase = 0;
      }
    },
    take(count) {
      const samples = Buffer.alloc(count * 4),
        available = queue.length >> 2;
      let i = 0;
      for (; i < count && phase < available * 48000; i++, phase += step) {
        const pos = Math.floor(phase / 48000),
          next = Math.min(pos + 1, available - 1),
          frac = (phase % 48000) / 48000;
        for (let ch = 0; ch < 4; ch += 2) {
          const a = queue.readInt16LE(pos * 4 + ch),
            b = queue.readInt16LE(next * 4 + ch);
          samples.writeInt16LE(Math.round(a + (b - a) * frac), i * 4 + ch);
        }
      }
      // A silent output sample consumes time too. Carry that position into
      // subsequent batches, skipping any late data or duplicate gap padding.
      phase += (count - i) * step;
      written += count;
      const used = Math.min(available, Math.floor(phase / 48000));
      queue = queue.subarray(used * 4);
      phase -= used * 48000;
      return samples;
    },
  };
}

// About three seconds of raw frames. The FFmpeg of a Linux distribution loads more
// than 200 libraries, so its first start can take much longer than a few frames.
const BACKLOG = 64 * 1024 * 1024;

// Windows and Linux use FFmpeg. Pipe raw frames to the encoder and
// write synchronized PCM only when audio was received. Remux without
// re-encoding the video, then remove the private intermediate files.
function movie(bin, filename, frame, stereo, onError, useFfmpeg = process.platform !== 'darwin') {
  const height = frame.height,
    fps = height === 272 ? 50 : 60;
  const temp = path.join(path.dirname(filename), '.' + randomUUID() + '.mp4');
  const remix = useFfmpeg && stereo;
  const video = remix ? temp + '.video.mp4' : temp;
  const common = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n'];
  const args = useFfmpeg
    ? [
        ...common,
        '-f',
        'rawvideo',
        '-pixel_format',
        'bgra',
        '-video_size',
        '384x' + height,
        '-framerate',
        String(fps),
        '-i',
        'pipe:0',
        '-vf',
        'scale=768:' + height * 2 + ':flags=neighbor,setsar=' + height + '/288',
        '-c:v',
        'mpeg4',
        '-g',
        String(fps),
        '-q:v',
        '3',
        '-pix_fmt',
        'yuv420p',
        video,
      ]
    : [temp, String(height), stereo ? 'stereo' : 'silent'];
  const child = spawn(bin, args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  const audio = remix ? fs.createWriteStream(temp + '.pcm', { flags: 'wx', mode: 0o600 }) : null;
  const audioDone = audio
    ? require('node:stream/promises')
        .finished(audio)
        .then(
          () => true,
          () => {
            fail();
            return false;
          }
        )
    : true;
  let index = 0,
    ended,
    broken = false;
  const start = performance.now(),
    clock = pcmClock(height),
    frames = [];
  let current = frame,
    diagnosis = '';
  const done = new Promise(resolve => {
    child.once('error', () => resolve(false));
    child.once('close', code => resolve(code === 0));
  });
  child.stderr.on('data', d => {
    diagnosis = (diagnosis + d).slice(-600);
  });
  child.stdin.on('error', fail);
  done.then(ok => {
    if (!ok || !ended) fail();
  });
  if (!useFfmpeg) child.stdin.write(bgra);
  function fail() {
    if (broken) return;
    broken = true;
    clearInterval(timer);
    if (!ended) onError();
  }
  function flush(final = false) {
    const elapsed = performance.now() - start;
    const target = final
      ? Math.max(1, Math.ceil((elapsed * fps) / 1000))
      : Math.floor(((elapsed - 85) * fps) / 1000);
    if (target - index > fps * 2) fail();
    while (!broken && index < target) {
      if (child.stdin.writableLength > BACKLOG || audio?.writableLength > 512 * 1024) {
        fail();
        break;
      }
      const t = ((index + 0.5) * 1000) / fps;
      while (frames.length && frames[0].at <= t) current = frames.shift().frame;
      if (useFfmpeg) {
        child.stdin.write(bitmap(current));
        if (audio) audio.write(clock.take(48000 / fps));
      } else
        child.stdin.write(stereo ? Buffer.concat([current.bytes, clock.take(48000 / fps)]) : current.bytes);
      index++;
    }
  }
  const timer = setInterval(() => flush(), 12);
  return {
    stereo,
    frame(f) {
      if (f.height !== height || frames.length > 120) return fail();
      frames.push({ frame: f, at: performance.now() - start });
    },
    pcm(bytes, skippedPairs) {
      if (stereo) clock.add(bytes, skippedPairs, performance.now() - start);
    },
    finish() {
      if (ended) return ended;
      clearInterval(timer);
      ended = Promise.resolve().then(async () => {
        flush(true);
        child.stdin.end();
        audio?.end();
        const guard = setTimeout(() => child.kill('SIGKILL'), 15000);
        const [ok, soundOK] = await Promise.all([done, audioDone]);
        clearTimeout(guard);
        try {
          if (broken || !ok || !soundOK || !index)
            throw Error(useFfmpeg ? 'VIC_ENCODER' : diagnosis || 'Encoder failed');
          if (remix) {
            try {
              await promisify(execFile)(
                bin,
                [
                  ...common,
                  '-i',
                  video,
                  '-f',
                  's16le',
                  '-ar',
                  '48000',
                  '-ac',
                  '2',
                  '-i',
                  temp + '.pcm',
                  '-map',
                  '0:v:0',
                  '-map',
                  '1:a:0',
                  '-c:v',
                  'copy',
                  '-c:a',
                  'aac',
                  '-b:a',
                  '192k',
                  temp,
                ],
                { windowsHide: true, timeout: Math.max(30000, Math.ceil(index / fps) * 250) }
              );
            } catch {
              throw Error('VIC_MUX');
            }
          }
          // The UUID prevents overwriting an earlier take, even within a second.
          await fs.promises.rename(temp, filename);
          return { name: path.basename(filename), count: index, fps, stereo };
        } finally {
          const files = remix ? [video, temp + '.pcm', temp] : [temp];
          await Promise.all(files.map(file => fs.promises.rm(file, { force: true }).catch(() => {})));
        }
      });
      return ended;
    },
  };
}
function createCapture({ folder, choose, encodePNG }) {
  let last,
    lastAudio = -Infinity,
    recording,
    finishing,
    starting = false,
    closed = false,
    failed = false;
  let latest;
  function location(ext) {
    const dir = folder();
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const stamp = new Date().toISOString().replaceAll(':', '-').slice(0, 19);
    return path.join(dir, 'C64-' + stamp + '-' + randomUUID().slice(0, 8) + '.' + ext);
  }
  function stop() {
    if (finishing) return finishing;
    const take = recording;
    recording = null;
    if (!take) return Promise.resolve(latest);
    finishing = take
      .finish()
      .then(result => (latest = result))
      .catch(e => {
        console.warn('VIC encoder:', e.message);
        failed = true;
        return (latest = { failed: true });
      })
      .finally(() => {
        finishing = null;
      });
    return finishing;
  }
  return {
    frame(f) {
      if (valid(f)) {
        last = f;
        recording?.frame(f);
      }
    },
    pcm(bytes, skippedPairs) {
      lastAudio = performance.now();
      recording?.pcm(bytes, skippedPairs);
    },
    get failed() {
      return failed;
    },
    async command(action, data) {
      if (closed) throw Error('VIC_ENDED');
      if (action === 'info') return { folder: folder() };
      if (action === 'pick' && !recording && !starting && !finishing) {
        await choose();
        return { folder: folder() };
      }
      if (action === 'png') {
        const bytes = bitmap(data),
          file = location('png');
        const png = encodePNG(bytes, data.height);
        await fs.promises.writeFile(file, png, { flag: 'wx', mode: 0o600 });
        return { name: path.basename(file) };
      }
      if (action === 'record' && last && !recording && !starting && !finishing) {
        starting = true;
        try {
          const bin = await encoder();
          if (closed) throw Error('VIC_ENDED');
          failed = false;
          latest = null;
          const stereo = performance.now() - lastAudio < 1100;
          recording = movie(bin, location('mp4'), last, stereo, () => {
            failed = true;
            void stop();
          });
          return { stereo };
        } finally {
          starting = false;
        }
      }
      if (action === 'stop') return stop();
      throw Error('VIC_ACTION');
    },
    finish() {
      closed = true;
      return stop();
    },
  };
}
module.exports = { bitmap, encoder, pcmClock, createCapture, movie };
