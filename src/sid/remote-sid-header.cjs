'use strict';

const { Writable } = require('node:stream');
const { ftpHostFromConfig } = require('../services.cjs');

const HEADER_BYTES = 124;

// A by-path SID launch has no upload body. Use the same FTP connection as
// the selected file and stop the transfer once the full PSID/RSID header fits.
async function readRemoteSidHeader(services, request, signal) {
  if (
    request?.method !== 'PUT' ||
    typeof request.sidFtp !== 'string' ||
    request.sidFtp.length > 16384 ||
    signal?.aborted
  )
    return null;
  let downloadUrl;
  try {
    const url = new URL(request.url);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.hash ||
      url.pathname !== '/v1/runners:sidplay'
    )
      return null;
    const files = url.searchParams.getAll('file');
    if (
      files.length !== 1 ||
      !files[0].startsWith('/') ||
      !/\.sid$/i.test(files[0]) ||
      files[0].includes('\\') ||
      files[0].split('/').some(part => part === '.' || part === '..')
    )
      return null;
    const { host } = JSON.parse(request.sidFtp);
    if (ftpHostFromConfig(host).toLowerCase() !== ftpHostFromConfig(url.origin).toLowerCase()) return null;
    downloadUrl = 'http://127.0.0.1:6464/download?path=' + encodeURIComponent(files[0]);
  } catch {
    return null;
  }

  const header = Buffer.alloc(HEADER_BYTES);
  let size = 0;
  const enough = new AbortController();
  const deadline = AbortSignal.timeout(3000);
  const transferSignal = AbortSignal.any(
    signal ? [enough.signal, deadline, signal] : [enough.signal, deadline]
  );
  const sink = new Writable({
    write(chunk, encoding, done) {
      size += chunk.copy(header, size, 0, HEADER_BYTES - size);
      done();
      if (size === HEADER_BYTES) enough.abort();
    },
  });
  let complete = false;
  try {
    const reply = await services.downloadFile(
      {
        method: 'GET',
        url: downloadUrl,
        headers: { 'x-u64-config': request.sidFtp },
      },
      sink,
      transferSignal
    );
    complete = reply.status === 200;
  } catch {
    // The full-header case deliberately cancels the FTP download.
  } finally {
    sink.destroy();
  }
  if (signal?.aborted || deadline.aborted || (!complete && !enough.signal.aborted) || size < 118) return null;
  const magic = header.toString('latin1', 0, 4);
  const version = header.readUInt16BE(4);
  if (
    (magic !== 'PSID' && magic !== 'RSID') ||
    version < 1 ||
    version > 4 ||
    (version >= 2 && size < HEADER_BYTES)
  )
    return null;
  return header.subarray(0, size);
}

module.exports = { readRemoteSidHeader };
