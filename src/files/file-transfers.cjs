'use strict';

// Main-process only. The isolated preload derives upload paths from an actual
// user-selected File; renderer JavaScript must never supply arbitrary paths.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { finished } = require('node:stream/promises');

function abortError(signal) {
  if (signal?.reason?.name === 'TimeoutError') return signal.reason;
  const error = new Error('File transfer cancelled.');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortError(signal);
}

function validPath(value) {
  return typeof value === 'string' && path.isAbsolute(value) && !value.includes('\0');
}

function errorResponse(error) {
  const message = error.message || 'The local file could not be read.';
  const body = Buffer.from(JSON.stringify({ error: message, errors: [message] }));
  return {
    status: 400,
    headers: { 'content-type': 'application/json; charset=utf-8', 'content-length': String(body.length) },
    body,
  };
}

function safeName(value) {
  const name = path
    .basename(typeof value === 'string' ? value.replace(/\\/g, '/') : '')
    .replace(/[\u0000-\u001f\u007f]/g, '_');
  return !name || name === '.' || name === '..' ? 'download.bin' : name;
}

function watchStream(stream, signal) {
  // Install both listeners immediately, before disk-open callbacks can fail.
  // Keep failures handled even when the service returns an HTTP error first.
  const completion = finished(stream, { cleanup: true }).then(
    () => null,
    error => error
  );
  const closed = stream.closed ? Promise.resolve() : new Promise(resolve => stream.once('close', resolve));
  const onError = () => {};
  const cancel = () => stream.destroy(abortError(signal));
  stream.on('error', onError);
  signal?.addEventListener('abort', cancel, { once: true });
  if (signal?.aborted) cancel();
  return {
    completion,
    async close() {
      signal?.removeEventListener('abort', cancel);
      stream.destroy();
      await closed;
      stream.removeListener('error', onError);
    },
  };
}

async function targetState(filePath) {
  let state;
  try {
    state = await fsp.lstat(filePath, { bigint: true });
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  if (!state.isFile())
    throw new Error('The chosen destination must be a regular file, not a folder or symbolic link.');
  return state;
}

function sameTarget(before, after) {
  if (!before || !after) return before === after;
  return ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'mode'].every(key => before[key] === after[key]);
}

function checkDownloadResponse(response) {
  let payload;
  try {
    payload = JSON.parse(Buffer.from(response?.body || []).toString('utf8'));
  } catch {
    throw new Error('The Ultimate returned an invalid download result.');
  }
  if (
    !Number.isInteger(response?.status) ||
    response.status < 200 ||
    response.status >= 300 ||
    payload?.ok !== true
  ) {
    const message = payload?.error || (Array.isArray(payload?.errors) && payload.errors.join('; '));
    throw new Error(typeof message === 'string' && message ? message : 'The Ultimate file download failed.');
  }
}

async function removeOwnFile(filePath) {
  if (!filePath) return;
  try {
    await fsp.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function chooseWithCancellation(chooseSave, options, signal) {
  throwIfAborted(signal);
  if (!signal) return chooseSave(options);
  return new Promise((resolve, reject) => {
    const cancel = () => {
      cleanup();
      reject(abortError(signal));
    };
    const cleanup = () => signal.removeEventListener('abort', cancel);
    signal.addEventListener('abort', cancel, { once: true });
    Promise.resolve()
      .then(() => {
        throwIfAborted(signal);
        return chooseSave(options);
      })
      .then(
        result => {
          cleanup();
          resolve(result);
        },
        error => {
          cleanup();
          reject(error);
        }
      );
  });
}

function createFileTransfers({ services, chooseSave, downloadsDirectory }) {
  if (
    typeof services?.uploadFile !== 'function' ||
    typeof services?.downloadFile !== 'function' ||
    typeof chooseSave !== 'function' ||
    !validPath(downloadsDirectory)
  ) {
    throw new TypeError(
      'Native file transfers require services, a save chooser and an absolute Downloads directory.'
    );
  }

  async function upload(request, filePath, signal, onProgress) {
    throwIfAborted(signal);
    let handle;
    let watcher;
    try {
      if (!validPath(filePath)) throw new Error('Choose a local file before uploading.');
      // Non-blocking open prevents an accidentally selected FIFO/device from
      // blocking the process; fstat checks the opened descriptor, not its path.
      const flags = fs.constants.O_RDONLY | fs.constants.O_NONBLOCK;
      handle = await fsp.open(filePath, flags);
      const original = await handle.stat({ bigint: true });
      if (!original.isFile()) throw new Error('Only regular files can be uploaded.');
      const reopen = async () => {
        throwIfAborted(signal);
        const next = await fsp.open(filePath, flags);
        try {
          if (!sameTarget(original, await next.stat({ bigint: true }))) {
            throw new Error('The local file changed during the pause. Transfer stopped.');
          }
          throwIfAborted(signal);
          return next.createReadStream({ autoClose: true });
        } catch (error) {
          await next.close();
          throw error;
        }
      };
      throwIfAborted(signal);
      const source = handle.createReadStream({ autoClose: true });
      watcher = watchStream(source, signal);
      const response = await services.uploadFile(request, source, signal, onProgress, reopen);
      throwIfAborted(signal);
      return response;
    } catch (error) {
      if (signal?.aborted) throw abortError(signal);
      if (error.name === 'AbortError' || error.name === 'TimeoutError') throw error;
      return errorResponse(error);
    } finally {
      if (watcher) await watcher.close();
      if (handle) await handle.close();
    }
  }

  async function download(request, suggestedName, signal, onProgress) {
    const chosen = await chooseWithCancellation(
      chooseSave,
      {
        title: 'Download Ultimate file',
        defaultPath: path.join(downloadsDirectory, safeName(suggestedName)),
        buttonLabel: 'Download',
      },
      signal
    );
    throwIfAborted(signal);
    if (chosen?.canceled) return { cancelled: true };
    if (!validPath(chosen?.filePath)) throw new Error('Choose a valid local destination for the download.');

    const destination = chosen.filePath;
    const bytesWritten = await writeCompleteFile(destination, signal, async temporaryFile => {
      const sink = fs.createWriteStream(temporaryFile, { flags: 'wx', mode: 0o600 });
      const watcher = watchStream(sink, signal);
      try {
        const response = await services.downloadFile(request, sink, signal, onProgress);
        throwIfAborted(signal);
        checkDownloadResponse(response);
        // Real FTP pipelines finish the sink before returning. Accommodate an
        // injected service that leaves a healthy sink open, never a destroyed one.
        if (!sink.writableEnded && !sink.destroyed) sink.end();
        const streamError = await watcher.completion;
        if (streamError) throw streamError;
        if (!sink.writableFinished)
          throw new Error('The download ended before all bytes reached the local file.');
        return sink.bytesWritten;
      } finally {
        await watcher.close();
      }
    });
    return { cancelled: false, bytesWritten };
  }

  async function saveDiskImage(filename, bytes) {
    if (
      !(bytes instanceof Uint8Array) ||
      !bytes.length ||
      bytes.length > 1024 * 1024 ||
      typeof filename !== 'string' ||
      filename !== safeName(filename) ||
      !/\.(d64|d71|d81)$/i.test(filename)
    ) {
      throw new Error('Invalid disk image.');
    }
    const chosen = await chooseSave({
      title: 'Save C64 file',
      buttonLabel: 'Save',
      defaultPath: path.join(downloadsDirectory, filename),
    });
    if (chosen?.canceled) return 'cancelled';
    if (!validPath(chosen?.filePath)) throw new Error('Invalid save destination.');
    await writeCompleteFile(chosen.filePath, undefined, temporaryFile =>
      fsp.writeFile(temporaryFile, bytes, { flag: 'wx', mode: 0o600 })
    );
    return 'saved';
  }

  return { upload, download, saveDiskImage };
}

async function writeCompleteFile(destination, signal, write) {
  const before = await targetState(destination);
  throwIfAborted(signal);
  const temporaryDirectory = await fsp.mkdtemp(path.join(path.dirname(destination), '.c64-download-'));
  const temporaryFile = path.join(temporaryDirectory, 'payload');
  try {
    const result = await write(temporaryFile);
    throwIfAborted(signal);
    if (!sameTarget(before, await targetState(destination))) {
      throw new Error(
        'The destination changed during the download. Your existing file was kept; choose a different name and try again.'
      );
    }
    throwIfAborted(signal);
    await fsp.rename(temporaryFile, destination);
    return result;
  } finally {
    await removeOwnFile(temporaryFile);
    await fsp.rmdir(temporaryDirectory);
  }
}

module.exports = { createFileTransfers };
