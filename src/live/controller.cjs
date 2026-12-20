'use strict';
const { fork } = require('node:child_process');
const path = require('node:path');
const { isIPv4 } = require('node:net');
const { aliasKey } = require('../device/ultimate-hostnames.cjs');
const { isLocalAddress } = require('../services.cjs');

// The worker owns both stream shutdown and recovery. No credentials in argv,
// the environment, the one-shot LAN service, or the renderer's status.
function start({ base, deviceId, password = '', signal, update, pauseWifi, journalDir, recoverSession }) {
  const url = new URL(base),
    host = url.hostname;
  if (
    url.protocol !== 'http:' ||
    url.port ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    typeof deviceId !== 'string' ||
    !/^[a-z0-9-]{1,64}$/i.test(deviceId) ||
    typeof password !== 'string' ||
    password.length > 4096 ||
    /[\0\r\n]/.test(password) ||
    (!aliasKey(host) && !(isIPv4(host) && isLocalAddress(host) && !host.startsWith('127.')))
  )
    throw Error('VIC_DEVICE');
  if (signal.aborted) return Promise.resolve({ cancelled: true });
  return new Promise(resolve => {
    const child = fork(path.join(__dirname, 'worker.cjs'), [], {
      execPath: process.execPath,
      windowsHide: true,
      execArgv: [],
      serialization: 'advanced',
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    let done = false;
    const finish = result => {
      if (done) return;
      done = true;
      signal.removeEventListener('abort', cancel);
      resolve(result);
    };
    const lost = () => finish({ wifiError: 'VIC_RESTORE' });
    const send = message => {
      if (child.connected)
        child.send(message, error => {
          if (error) lost();
        });
    };
    const cancel = () => send({ type: 'cancel' });
    child.once('error', lost);
    child.once('disconnect', lost);
    child.once('exit', lost);
    child.on('message', message => {
      if (done) return;
      if (message.result) finish(message.result);
      else if (message.state || message.frame || message.pcm) update(message);
    });
    signal.addEventListener('abort', cancel, { once: true });
    send({
      type: 'begin',
      host,
      deviceId,
      password,
      journalDir,
      recoverSession,
      pauseWifi: pauseWifi === true,
    });
  });
}
module.exports = { start };
