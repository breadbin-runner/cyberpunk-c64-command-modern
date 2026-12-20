'use strict';

const { createHash } = require('node:crypto');
const { Readable, Writable } = require('node:stream');
const { finished } = require('node:stream/promises');

// The Ultimate times out idle data sockets within seconds. A brief pause only
// blocks the next chunk. For a longer pause, finish STOR at a known boundary
// or stop RETR, release the connection, and wait without an open FTP session.
// Its FTP server has neither REST nor APPE. Never append blindly to a prefix.
async function pipeTransfer({
  local,
  upload,
  reopen,
  ftp,
  remotePath,
  close,
  connect,
  register,
  signal,
  progress,
  activity,
  pauseGraceMs = 1500,
}) {
  let paused = false,
    parked = false,
    ready = true,
    timer,
    wake,
    transport;
  let bytes = 0,
    hash = createHash('sha256'),
    reported = 0;
  const notify = () => {
    const resolve = wake;
    wake = undefined;
    resolve?.();
  };
  const wait = () =>
    signal.aborted
      ? Promise.resolve()
      : new Promise(resolve => {
          wake = resolve;
        });
  const abort = () => {
    clearTimeout(timer);
    notify();
    transport?.destroy();
  };
  signal.addEventListener('abort', abort, { once: true });
  register(value => {
    if (signal.aborted || value === paused || (value && !ready)) return false;
    // A restartable STOR needs a nonempty prefix to identify its own file.
    if (value && upload && reopen && !bytes) return false;
    paused = value;
    if (paused) {
      // Only a repeatable, user-selected file or an immutable IPC buffer can
      // start a new STOR. Other native streams keep simple backpressure.
      if (!upload || reopen)
        timer = setTimeout(() => {
          parked = true;
          ready = false;
          if (!upload) {
            close();
            transport?.destroy();
          }
          notify();
        }, pauseGraceMs);
    } else {
      clearTimeout(timer);
      notify();
    }
    return true;
  });

  function track(client, offset) {
    let last = 0;
    client.trackProgress?.(({ bytes: count }) => {
      if (signal.aborted || paused || parked || !Number.isSafeInteger(count) || count < last) return;
      if (count > last) activity();
      last = count;
      // Do not count the replay as new file bytes or time it as useful work.
      if (count < offset || count < reported) return;
      ready = true;
      reported = count;
      progress(count);
    });
  }

  async function send(source) {
    async function* chunks() {
      for await (const chunk of source.iterator({ destroyOnReturn: false })) {
        if (paused && !parked) await wait();
        signal.throwIfAborted();
        if (parked) return;
        hash.update(chunk);
        bytes += chunk.length;
        yield chunk;
      }
      ready = false;
      if (paused && !parked) await wait();
    }
    transport = Readable.from(chunks(), { objectMode: false, highWaterMark: 1 });
    try {
      await ftp.uploadFrom(transport, remotePath);
    } finally {
      transport.destroy();
      source.destroy();
    }
  }

  // Verify a remote upload checkpoint before replacing it. On a download the
  // same verification runs inline, leaving the local prefix untouched.
  async function receive(checkOnly) {
    const offset = bytes;
    const digest = hash.copy().digest('hex');
    const prefix = createHash('sha256');
    let remaining = offset;
    const changed = () => new Error('The remote file changed during the pause. Transfer stopped.');
    async function write(chunk) {
      if (paused && !parked) await wait();
      signal.throwIfAborted();
      if (parked) return;
      if (remaining) {
        const take = Math.min(remaining, chunk.length);
        prefix.update(chunk.subarray(0, take));
        remaining -= take;
        activity();
        if (!remaining && prefix.digest('hex') !== digest) throw changed();
        chunk = chunk.subarray(take);
      }
      if (!chunk.length) return;
      if (checkOnly) throw changed();
      hash.update(chunk);
      bytes += chunk.length;
      await new Promise((resolve, reject) =>
        local.write(chunk, error => (error ? reject(error) : resolve()))
      );
    }
    transport = new Writable({
      highWaterMark: 1,
      write(chunk, _encoding, done) {
        write(chunk).then(() => done(), done);
      },
      final(done) {
        if (!checkOnly) ready = false;
        if (paused && !parked) wait().then(() => done());
        else done();
      },
    });
    try {
      await ftp.downloadTo(transport, remotePath);
      if (!parked && remaining) throw changed();
    } catch (error) {
      // We close only RETR ourselves. Never hide a failed STOR or local I/O.
      if (!parked || checkOnly || signal.aborted) throw error;
    } finally {
      transport.destroy();
    }
  }

  try {
    let source = local;
    for (;;) {
      signal.throwIfAborted();
      const offset = bytes;
      if (upload && parked) {
        parked = false;
        await receive(true);
        signal.throwIfAborted();
        source = await reopen();
        bytes = 0;
        hash = createHash('sha256');
      }
      parked = false;
      track(ftp, offset);
      if (upload) await send(source);
      else await receive(false);
      signal.throwIfAborted();
      if (!parked) break;
      close();
      if (paused) await wait();
      signal.throwIfAborted();
      ftp = await connect();
    }
    if (!upload) {
      const completed = finished(local, { cleanup: true });
      local.end();
      await completed;
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    register(null);
    notify();
  }
}

module.exports = { pipeTransfer };
