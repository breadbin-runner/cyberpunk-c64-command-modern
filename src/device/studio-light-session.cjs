'use strict';
const FirmwareSupport = require('./firmware-support.cjs');

const { randomUUID } = require('node:crypto');
const { profileDevice } = require('../radio/world-radio-profile.cjs');

const zones = [
  { bit: 1, category: 'LED Strip Settings', intensity: 'caseIntensity' },
  { bit: 2, category: 'Keyboard Lighting', intensity: 'keyboardIntensity' },
];
const modeKey = 'LedStrip Mode';
const programmatic = 'Programmatic';

function problem(code, message) {
  return Object.assign(Error(message), { code });
}
function unsupported() {
  return problem(
    'STUDIO_LIGHT_UNSUPPORTED',
    'Programmatic wird für diese Lichtzone oder Firmware nicht unterstützt.'
  );
}
function identityChanged() {
  return problem('STUDIO_LIGHT_DEVICE', 'Die Lichtsicherung gehört zu einem anderen Ultimate.');
}

function studioLightDevice(services, host, password = '') {
  if (
    typeof host !== 'string' ||
    !host ||
    host.length > 512 ||
    typeof password !== 'string' ||
    password.length > 4096
  )
    throw Error('Ungültige Ultimate-Verbindung.');
  const device = profileDevice(services, host, password);
  const headers = password ? { 'x-password': password } : {};
  // This is the single writable byte of the v4 studio lighting handshake.
  // Never write to another running PRG after an application crash or C64 reset.
  device.disarm = async () => {
    const read = await services.handleRequest(
      { url: device.origin + '/v1/machine:readmem?address=C000&length=17', method: 'GET', headers },
      AbortSignal.timeout(6000)
    );
    if (read.status !== 200 || read.body?.length !== 17) throw Error('Musikstudio am Ultimate nicht lesbar.');
    const mail = Buffer.from(read.body);
    if (mail.toString('ascii', 0, 4) === 'CMOS' && mail[4] === 4 && mail[16] !== 0) {
      await device.request('machine:writemem?address=C010&data=00', { method: 'PUT' });
    }
  };
  return device;
}

async function identify(device) {
  const info = await device.request('info');
  if (
    !['C64 Ultimate', 'Commodore 64 Ultimate'].includes(info.product) ||
    typeof info.unique_id !== 'string' ||
    !info.unique_id.trim()
  )
    throw unsupported();
  if (!FirmwareSupport.supports('studioLight', info.firmware_version))
    throw problem(
      'STUDIO_LIGHT_UNSUPPORTED',
      FirmwareSupport.message('studioLight', info.firmware_version, require('../i18n/runtime.cjs').text)
    );
  return info.unique_id;
}

async function field(device, category, name) {
  const data = await device.request(
    'configs/' + encodeURIComponent(category) + '/' + encodeURIComponent(name)
  );
  return data?.[category]?.[name];
}

async function inspect(device, requested) {
  const { categories } = await device.request('configs');
  if (!Array.isArray(categories)) throw unsupported();
  const result = { mask: 0, caseIntensity: 0, keyboardIntensity: 0, original: {} };
  for (const zone of zones) {
    if (!(requested & zone.bit) || !categories.includes(zone.category)) continue;
    const mode = await field(device, zone.category, modeKey);
    if (
      typeof mode?.current !== 'string' ||
      !Array.isArray(mode.values) ||
      !mode.values.includes(programmatic) ||
      !mode.values.includes(mode.current)
    )
      continue;
    const brightness = (await field(device, zone.category, 'Strip Intensity'))?.current;
    if (!/^\d{1,2}$/.test(String(brightness)) || Number(brightness) > 31) continue;
    result.mask |= zone.bit;
    result[zone.intensity] = Number(brightness) * 4;
    result.original[zone.category] = mode.current;
  }
  if (!result.mask) throw unsupported();
  return result;
}

async function change(device, settings) {
  if (!Object.keys(settings).length) return;
  const body = Object.fromEntries(
    Object.entries(settings).map(([category, mode]) => [category, { [modeKey]: mode }])
  );
  await device.request('configs', { method: 'POST', body: JSON.stringify(body) });
  for (const [category, mode] of Object.entries(settings)) {
    if ((await field(device, category, modeKey))?.current !== mode)
      throw Error('Der Ultimate hat den Lichtmodus noch nicht bestätigt.');
  }
}

function createStudioLighting(storage, { coordinate, canAcquire = () => true } = {}) {
  let active = null,
    queue = Promise.resolve();
  function enqueue(task) {
    const next = queue.then(() => (coordinate ? coordinate(task) : task()));
    queue = next.catch(() => {});
    return next;
  }
  async function restore(device, saved, { studioReplaced = false } = {}) {
    if ((await identify(device)) !== saved.deviceId) throw identityChanged();
    if (
      !saved.original ||
      !Object.keys(saved.original).length ||
      !Object.entries(saved.original).every(
        ([key, value]) =>
          zones.some(zone => zone.category === key) && typeof value === 'string' && value.length <= 64
      )
    )
      throw Error('Ungültige Lichtsicherung.');
    if (!studioReplaced) await device.disarm();
    const settings = {};
    for (const [category, before] of Object.entries(saved.original)) {
      if (before === programmatic) continue;
      const mode = await field(device, category, modeKey);
      if (typeof mode?.current !== 'string' || !Array.isArray(mode.values) || !mode.values.includes(before))
        throw Error('Der frühere Lichtmodus konnte nicht geprüft werden.');
      if (mode.current === programmatic) settings[category] = before;
    }
    await change(device, settings);
    await storage.write(null);
    active = null;
  }
  function publicState(session) {
    const { mask, caseIntensity, keyboardIntensity, sessionId } = session;
    return { mask, caseIntensity, keyboardIntensity, sessionId };
  }
  async function releaseActive(studioReplaced = false) {
    active.releasing = true;
    const saved = await storage.read();
    if (saved?.sessionId !== active.sessionId) throw Error('Die Lichtsicherung der laufenden Sitzung fehlt.');
    await restore(active.device, saved, { studioReplaced });
  }
  return {
    async checkZones(device, requested) {
      if (!Number.isInteger(requested) || requested < 1 || requested > 3) throw unsupported();
      if (!(await canAcquire())) throw Error('Beende zuerst das andere Lichtprofil.');
      await identify(device);
      const state = await inspect(device, requested);
      if (state.mask !== requested) throw unsupported();
      return { mask: state.mask };
    },
    acquire(owner, device, requested) {
      return enqueue(async () => {
        if (!Number.isInteger(requested) || requested < 1 || requested > 3)
          throw Error('Ungültige Lichtzonen.');
        if (active?.releasing) {
          const previous = await storage.read();
          if (previous?.sessionId !== active.sessionId)
            throw Error('Die Lichtsicherung der laufenden Sitzung fehlt.');
          await restore(active.device.origin === device.origin ? device : active.device, previous);
        }
        if (
          active &&
          (active.owner !== owner || active.device.origin !== device.origin || active.requested !== requested)
        )
          throw Error('Beende zuerst die laufende Musikstudio-Lichtsitzung.');
        const id = await identify(device);
        if (active) {
          if (id !== active.deviceId) throw identityChanged();
          for (const [category] of Object.entries(active.original)) {
            if ((await field(device, category, modeKey))?.current !== programmatic)
              throw Error('Der Lichtmodus am Ultimate wurde geändert.');
          }
          return publicState(active);
        }
        const pending = await storage.read();
        if (pending) {
          if (pending.deviceId !== id) throw identityChanged();
          await restore(device, pending);
        }
        if (!(await canAcquire())) throw Error('Beende zuerst das andere Lichtprofil.');
        const state = await inspect(device, requested);
        const sessionId = randomUUID();
        const saved = { origin: device.origin, deviceId: id, original: state.original, sessionId };
        await storage.write(saved);
        const settings = Object.fromEntries(
          Object.entries(state.original)
            .filter(([, mode]) => mode !== programmatic)
            .map(([category]) => [category, programmatic])
        );
        try {
          await change(device, settings);
        } catch (error) {
          try {
            await restore(device, saved);
          } catch {
            throw Error(error.message + ' Die Lichtsicherung bleibt zur Wiederherstellung erhalten.');
          }
          throw error;
        }
        active = { ...state, sessionId, deviceId: id, owner, device, requested };
        return publicState(active);
      });
    },
    release(owner, sessionId) {
      return enqueue(async () => {
        if (!active || active.owner !== owner || (sessionId && active.sessionId !== sessionId)) return {};
        await releaseActive();
        return {};
      });
    },
    afterSidStart(origin, task) {
      return enqueue(async () => {
        // The runner has already replaced the studio. Its old mailbox may now belong to the tune.
        if (active?.device.origin === origin) await releaseActive(true);
        return task();
      });
    },
    recover(device) {
      return enqueue(async () => {
        if (active && !active.releasing) return;
        const saved = await storage.read();
        if (!saved) return;
        if (saved.origin !== device.origin) {
          const info = await device.request('info');
          if (info?.unique_id !== saved.deviceId) return;
        }
        await restore(device, saved);
      });
    },
    shutdown() {
      return enqueue(async () => {
        if (!active) return;
        await releaseActive();
      });
    },
    status(owner) {
      return enqueue(async () => ({
        active: !!active && active.owner === owner,
        pending: !!(await storage.read()),
      }));
    },
  };
}

module.exports = { createStudioLighting, studioLightDevice };
