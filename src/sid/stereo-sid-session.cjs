'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { radioProfileStorage } = require('../radio/world-radio-profile.cjs');
const { releaseStereoSidRouting } = require('./sid-light-routing.cjs');

function createStereoSidStorage(directory) {
  const filename = id => createHash('sha256').update(id).digest('hex') + '.json';
  const entry = name => radioProfileStorage(path.join(directory, name));
  return {
    async list() {
      let names;
      try {
        names = await fs.readdir(directory);
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
      }
      const records = [];
      for (const name of names.filter(n => /^[a-f0-9]{64}\.json$/.test(n))) {
        const record = await entry(name).read();
        if (!record) continue;
        if (typeof record.deviceId !== 'string' || name !== filename(record.deviceId))
          throw Error('Die gespeicherte SID-Zuordnung ist ungültig.');
        records.push(record);
      }
      return records;
    },
    async put(record) {
      await fs.mkdir(directory, { recursive: true, mode: 0o700 });
      await entry(filename(record.deviceId)).write(record);
    },
    remove(record) {
      return entry(filename(record.deviceId)).write(null);
    },
  };
}

function createStereoSidSession(storage, release = releaseStereoSidRouting) {
  let pending = Promise.resolve();
  function serialize(operation) {
    const result = pending.then(operation);
    pending = result.catch(() => {});
    return result;
  }
  return {
    remember(record) {
      return serialize(async () => {
        if ((await storage.list()).some(existing => existing.deviceId === record.deviceId))
          throw Error('Die vorherige Stereo-SID-Zuordnung ist noch aktiv.');
        await storage.put(record);
      });
    },
    // Closing or reopening Modern does not end a tune playing independently on the C64.
    // Restore only when a new runner/reset takes ownership, even if the device has moved.
    beforeRunner(device) {
      return serialize(async () => {
        const saved = await storage.list();
        if (!saved.length) return;
        const { unique_id } = await device.request('info');
        const record = saved.find(r => r.deviceId === unique_id);
        if (!record) return;
        const outcome = await release(device, record);
        if (
          outcome.status !== 'released' &&
          !(outcome.status === 'skipped' && outcome.reason === 'user-changed-address')
        )
          throw Error('Die frühere SID-Adresse konnte nicht geprüft oder wiederhergestellt werden.');
        await storage.remove(record);
        if (outcome.changed) return outcome.reapply || record;
      });
    },
    resumeAfterRejection(device, record) {
      return serialize(async () => {
        // The C64 refused the replacement. Undo only the transition we just made.
        if ((await storage.list()).some(r => r.deviceId === record.deviceId)) return;
        const outcome = await release(device, record, {
          resume: true,
          beforeWrite: saved => storage.put(saved || record),
        });
        if (outcome.status === 'error')
          throw Error('Die Stereo-SID-Zuordnung konnte nicht erneut aktiviert werden.');
      });
    },
  };
}

module.exports = { createStereoSidStorage, createStereoSidSession };
