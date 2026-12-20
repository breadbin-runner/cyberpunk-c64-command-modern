'use strict';
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { finished } = require('node:stream/promises');
const safeName = name =>
  typeof name === 'string' &&
  name.length > 0 &&
  name.length <= 255 &&
  !['.', '..'].includes(name) &&
  !/[\\/\x00-\x1f\x7f]/.test(name) &&
  !(
    process.platform === 'win32' &&
    (/[<>:"|?*]/.test(name) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name))
  );
async function downloadFolder({
  services,
  chooseDirectory,
  request,
  remotePath,
  name,
  signal,
  onProgress = () => {},
}) {
  if (
    !safeName(name) ||
    typeof remotePath !== 'string' ||
    !remotePath.startsWith('/') ||
    remotePath.split('/').at(-1) !== name
  )
    throw Error('Invalid folder name.');
  const selected = await chooseDirectory();
  if (signal.aborted) throw Object.assign(Error('Cancelled'), { name: 'AbortError' });
  if (selected.canceled) return { cancelled: true };
  const base = selected.filePaths?.[0];
  if (!path.isAbsolute(base || '')) throw Error('Invalid destination.');
  let root;
  for (let n = 1; n < 10000; n++) {
    root = path.join(base, n === 1 ? name : `${name} (${n})`);
    try {
      await fsp.mkdir(root);
      break;
    } catch (e) {
      if (e.code !== 'EEXIST' || n === 9999) throw e;
    }
  }
  let total = 0,
    count = 0;
  const queue = [{ remote: remotePath, local: root, depth: 0 }];
  while (queue.length) {
    if (signal.aborted) throw Object.assign(Error('Cancelled'), { name: 'AbortError' });
    const current = queue.shift();
    if (current.depth > 64 || count > 100000) throw Error('Folder limit reached.');
    const listing = await services.handleRequest(
      {
        url: 'http://127.0.0.1:6464/list',
        method: 'POST',
        headers: request.headers,
        body: Buffer.from(JSON.stringify({ path: current.remote })),
      },
      signal
    );
    if (listing.status !== 200) throw Error('Could not list remote folder.');
    const entries = JSON.parse(Buffer.from(listing.body).toString()).entries;
    if (!Array.isArray(entries)) throw Error('Invalid folder listing.');
    for (const entry of entries) {
      if (signal.aborted) throw Object.assign(Error('Cancelled'), { name: 'AbortError' });
      if (!safeName(entry.name)) throw Error('Folder contains an unsupported name.');
      if (++count > 100000) throw Error('Folder limit reached.');
      const remote = current.remote.replace(/\/$/, '') + '/' + entry.name,
        local = path.join(current.local, entry.name);
      if (entry.directory) {
        await fsp.mkdir(local);
        queue.push({ remote, local, depth: current.depth + 1 });
        continue;
      }
      const sink = fs.createWriteStream(local, { flags: 'wx', mode: 0o600 });
      const done = finished(sink).catch(e => e);
      const stop = () => sink.destroy(Object.assign(Error('Cancelled'), { name: 'AbortError' }));
      signal.addEventListener('abort', stop, { once: true });
      try {
        const response = await services.downloadFile(
          {
            url: `http://127.0.0.1:6464/download?path=${encodeURIComponent(remote)}`,
            method: 'GET',
            headers: request.headers,
            body: null,
          },
          sink,
          signal,
          bytes => onProgress(total + bytes)
        );
        if (response.status !== 200) throw Error('File download failed.');
        if (!sink.writableEnded && !sink.destroyed) sink.end();
        const error = await done;
        if (error) throw error;
        total += Number(entry.size) || 0;
        onProgress(total);
      } catch (error) {
        sink.destroy();
        await done;
        await fsp.unlink(local).catch(() => {});
        throw error;
      } finally {
        signal.removeEventListener('abort', stop);
      }
    }
  }
  return { cancelled: false, files: count };
}
module.exports = { downloadFolder };
