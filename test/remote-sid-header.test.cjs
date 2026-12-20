'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {Readable} = require('node:stream');
const {pipeline} = require('node:stream/promises');
const {createServices} = require('../src/services.cjs');
const {readRemoteSidHeader} = require('../src/sid/remote-sid-header.cjs');

const file = '/Usb0/Music/Space + Beat #1.SID';
const request = {
  method:'PUT', url:'http://ultimate.local/v1/runners:sidplay?file=' + encodeURIComponent(file),
  sidFtp:JSON.stringify({host:'ULTIMATE.local', port:21, username:'guest', password:'ftp-only'}),
};

test('reads only a SID prefix through the FTP service and keeps stereo metadata', async () => {
  const contents = Buffer.alloc(65536);
  contents.write('PSID');
  contents.writeUInt16BE(3, 4);
  contents.writeUInt16BE(124, 6);
  contents[122] = 0x42;
  let closed = false, downloaded = '';
  const services = createServices({
    lookup:async () => [{address:'192.168.1.12', family:4}],
    ftpFactory:() => ({
      access:async options => { assert.equal(options.password, 'ftp-only'); },
      async downloadTo(sink, path) {
        downloaded = path;
        await pipeline(Readable.from([contents.subarray(0, 7), contents.subarray(7)]), sink);
      },
      close() { closed = true; },
    }),
  });
  const header = await readRemoteSidHeader(services, request);
  assert.equal(downloaded, file);
  assert.deepEqual(header, contents.subarray(0,124));
  assert.equal(closed, true);
});

test('uses no FTP connection for a different host, route, missing snapshot or ambiguous file', async () => {
  let calls = 0;
  const services = {downloadFile() { calls++; }};
  for (const changes of [
    {method:'POST'}, {sidFtp:undefined}, {sidFtp:'{'}, {sidFtp:'{"host":"another.local"}'},
    {url:request.url.replace('sidplay','run_prg')}, {url:request.url.replace('.SID','.prg')},
    {url:request.url + '&file=%2FUsb0%2Fsecond.sid'},
  ]) {
    assert.equal(await readRemoteSidHeader(services, {...request, ...changes}), null);
  }
  assert.equal(calls, 0);
});

test('ignores a failed or incomplete download and propagates caller cancellation to FTP', async () => {
  const partial = {async downloadFile(_request, sink) {
    sink.end(Buffer.from('PSID'));
    return {status:200};
  }};
  assert.equal(await readRemoteSidHeader(partial, request), null);
  assert.equal(await readRemoteSidHeader({downloadFile:async () => ({status:403})}, request), null);
  const caller = new AbortController();
  const cancelled = {downloadFile(_request, sink, signal) {
    const stopped = new Promise(resolve => signal.addEventListener('abort', () => resolve({status:499})));
    caller.abort();
    return stopped;
  }};
  assert.equal(await readRemoteSidHeader(cancelled, request, caller.signal), null);
});
