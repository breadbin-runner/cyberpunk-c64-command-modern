'use strict';
const { wifiJournal } = require('./wifi-journal.cjs');
const { monitor } = require('./wifi-session.cjs');
const { connect } = require('./device.cjs');
const { verifyRestore } = require('./direct.cjs');
const { localNeighbors } = require('./neighbors.cjs');

async function serve(channel, run = monitor) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  let started = false,
    sending = false;
  channel.once('disconnect', abort);
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) channel.on(name, abort);
  const emit = message => {
    if (!channel.connected || (message.frame && sending)) return;
    if (message.frame) sending = true;
    channel.send(message, error => {
      if (message.frame) sending = false;
      if (error) abort();
    });
  };
  channel.on('message', async message => {
    if (message?.type === 'cancel') {
      abort();
      return;
    }
    if (started || message?.type !== 'begin') return;
    started = true;
    const { host, deviceId, password, pauseWifi, journalDir, recoverSession } = message;
    const neighbors = localNeighbors();
    const open = options => connect({ host, deviceId, password, neighbors, ...options });
    const restore = (out, wifi) => verifyRestore(out, wifi, open, neighbors);
    let result;
    try {
      // Only a successful private journal reservation permits menu actions.
      const journal = pauseWifi ? wifiJournal(journalDir, deviceId) : undefined;
      result = await run({
        host,
        deviceId,
        signal: controller.signal,
        emit,
        open,
        restore,
        journal,
        recoverSession,
        preferLan: !pauseWifi,
      });
    } catch {
      result = { wifiError: 'VIC_RESTORE' };
    } finally {
      neighbors.close();
      if (channel.connected)
        channel.send({ result }, () => {
          if (channel.connected) channel.disconnect();
        });
    }
  });
}
if (require.main === module && process.send) serve(process);
module.exports = { serve };
