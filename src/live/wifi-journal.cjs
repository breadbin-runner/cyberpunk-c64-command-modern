'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { radioProfileStorage } = require('../radio/world-radio-profile.cjs');
const invalid = () => Error('VIC_JOURNAL');

function alive(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
  }
}

// One record per paired device. No password, host, menu contents or SD paths.
// The independent worker may still be restoring after an Electron restart.
function wifiJournal(
  dir,
  deviceId,
  { running = alive, bootTime = Math.round(Date.now() / 1000 - os.uptime()) } = {}
) {
  if (!Number.isSafeInteger(bootTime) || bootTime <= 0) throw invalid();
  if (typeof deviceId !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(deviceId) || !path.isAbsolute(dir))
    throw invalid();
  const id = deviceId.toLowerCase(),
    file = path.join(dir, 'live-wifi-' + id + '.json');
  const storage = radioProfileStorage(file);
  const owner = { version: 2, bootTime, pid: process.pid, session: randomUUID() };
  function ownerActive(row) {
    // v1 cannot distinguish boots. Protect a possibly active legacy worker.
    // Allow a few seconds for clock and uptime sampling across processes.
    return (row.version === 1 || Math.abs(row.bootTime - bootTime) <= 3) && running(row.pid);
  }
  let active;
  async function read() {
    const value = await storage.read();
    if (
      value &&
      (value.deviceId !== id ||
        ![1, 2].includes(value.version) ||
        typeof value.session !== 'string' ||
        (value.version === 2 && (!Number.isSafeInteger(value.bootTime) || value.bootTime <= 0)) ||
        !['inspect', 'pause'].includes(value.step))
    )
      throw invalid();
    return value;
  }
  async function pending() {
    const row = await read();
    if (!row || row.step !== 'pause' || row.wifiBefore !== true) return null;
    return ownerActive(row) ? { busy: true } : { session: row.session };
  }
  async function begin(menuBefore, expected) {
    const previous = await read();
    if (previous && ownerActive(previous)) throw invalid();
    if (expected) {
      if (previous?.session !== expected || previous.step !== 'pause' || previous.wifiBefore !== true)
        throw invalid();
      active = { ...previous, ...owner };
      await storage.write(active);
      return;
    }
    // A crash during inspection cannot have sent Disable. A confirmed pause
    // must never be overwritten by another attempt, including after Later.
    if (previous?.step === 'pause') throw invalid();
    if (previous) await storage.write(null);
    const record = {
      ...owner,
      deviceId: id,
      time: new Date().toISOString(),
      menuBefore,
      step: 'inspect',
      wifiBefore: null,
    };
    const tmp = file + '.' + owner.session + '.tmp';
    try {
      await fs.writeFile(tmp, JSON.stringify(record), { flag: 'wx', mode: 0o600, flush: true });
      await fs.link(tmp, file); // exclusive publication of a complete record
      active = record;
    } finally {
      await fs.rm(tmp, { force: true });
    }
  }
  async function arm(original) {
    if (!active || active.step !== 'inspect' || (await read())?.session !== owner.session) throw invalid();
    const next = {
      ...active,
      step: 'pause',
      wifiBefore: true,
      page: original.kind,
      cursor: original.current,
    };
    await storage.write(next);
    active = next;
  }
  async function finish(confirmed) {
    if (!active || (active.step === 'pause' && !confirmed)) return;
    if ((await read())?.session !== owner.session) throw invalid();
    await storage.write(null);
    active = null;
  }
  return { pending, begin, arm, finish };
}
// The renderer cannot approve recovery. Only a native confirmation for this
// exact, still pending record permits the main process to launch the worker.
async function offerRecovery(journal, ask, run) {
  const first = await journal.pending();
  if (!first || first.busy) return first;
  if (!(await ask())) return null;
  const current = await journal.pending();
  if (current?.session !== first.session) return null;
  return run(first.session);
}
module.exports = { wifiJournal, offerRecovery };
