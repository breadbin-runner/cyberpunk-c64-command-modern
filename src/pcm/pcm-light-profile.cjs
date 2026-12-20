'use strict';
const { randomUUID } = require('node:crypto');
const {
  readProfile,
  pcmCategories,
  pcmLightPlan,
  fingerprint,
  applyChanges,
  restoreChanges,
} = require('../radio/radio-profile.cjs');

const stateNames = ['stopped', 'playing', 'paused', 'finished', 'exit', 'starting', 'failed'];
const errorMessages = {
  PCM_LIGHT_BUSY: 'Another audio or lighting profile is active.',
  PCM_LIGHT_APPROVAL: 'The light settings have changed. Check them again in PCM/REU.',
  PCM_LIGHT_RESTORE: 'Restore the previous PCM light settings first.',
  PCM_LIGHT_DEVICE: 'The selected Ultimate has changed.',
  PCM_LIGHT_SESSION: 'The PCM light session is no longer active.',
  PCM_LIGHT_PLAYER: 'The PCM player could not start.',
};
function problem(code) {
  return Object.assign(Error(errorMessages[code]), { code });
}

async function preview(device, source = 'UltiSID1-A') {
  const info = await device.request('info');
  if (!info?.unique_id || !/(?:C64 Ultimate|Ultimate 64)/i.test(info.product || ''))
    throw problem('PCM_LIGHT_DEVICE');
  const config = await readProfile(device, pcmCategories),
    choices = Object.values(config.lightChoices);
  const sources = ['UltiSID1-A', 'UltiSID2-A'].filter(
    candidate => choices.length && choices.every(c => c.includes(candidate))
  );
  const chosen = sources.includes(source) ? source : sources[0];
  const plan = pcmLightPlan(config, chosen || 'UltiSID1-A');
  if (!chosen) plan.missing.push({ category: 'LED', key: 'UltiSID' });
  return {
    ...plan,
    deviceId: info.unique_id,
    origin: device.origin,
    source: chosen || null,
    sources,
    approval: fingerprint(device.origin, info.unique_id, true, { ...plan, source: chosen }),
  };
}

function createPcmLightProfiles(
  storage,
  {
    pollMs = 400,
    staleMs = 2500,
    startupMs = 5000,
    launchTimeoutMs = 30 * 60 * 1000,
    retryMs = 4000,
    coordinate = fn => fn(),
    canApply = () => true,
    onError = () => {},
    now = Date.now,
  } = {}
) {
  let queue = Promise.resolve(),
    session = null,
    timer = null,
    lastOutcome = null,
    lastError = null,
    closing = false,
    reserving = false;
  function enqueue(fn) {
    const next = queue.then(() => coordinate(fn));
    queue = next.catch(() => {});
    return next;
  }
  function stopTimer() {
    clearTimeout(timer);
    timer = null;
  }
  function forget() {
    stopTimer();
    session = null;
  }
  function note(error) {
    const detail = { code: error.code || 'PCM_LIGHT_RESTORE', message: String(error.message || error) };
    if (lastError?.code !== detail.code || lastError.message !== detail.message) onError(error);
    lastError = detail;
  }
  function schedule(delay = pollMs) {
    stopTimer();
    const current = session;
    if (!current || closing) return;
    timer = setTimeout(() => {
      enqueue(async () => {
        if (session !== current || closing) return;
        try {
          await poll(current);
        } catch (error) {
          note(error);
        } finally {
          if (session === current) schedule(current.phase === 'recovering' ? retryMs : pollMs);
        }
      }).catch(onError);
    }, delay);
    timer.unref?.();
  }

  async function unwind(s, keep) {
    if (!s.applied) {
      if (!keep) forget();
      return {};
    }
    s.phase = 'recovering';
    try {
      const saved = await storage.read();
      if (!saved || saved.sessionId !== s.id) throw problem('PCM_LIGHT_SESSION');
      const result =
        Array.isArray(saved.changes) && !saved.changes.length
          ? { restored: 0, preserved: 0 }
          : await restoreChanges(s.device, saved, pcmCategories);
      await storage.write(null);
      s.applied = false;
      lastOutcome = result;
      lastError = null;
      if (!keep) forget();
      return result;
    } catch (error) {
      // The journal survives failed writes and process exit. Retry when the device returns.
      if (!closing) schedule(retryMs);
      throw error;
    }
  }
  async function apply(s, plan) {
    if ((await s.device.request('info')).unique_id !== plan.deviceId) throw problem('PCM_LIGHT_DEVICE');
    const backup = {
      origin: s.device.origin,
      deviceId: plan.deviceId,
      sessionId: s.id,
      changes: plan.changes,
    };
    await storage.write(backup);
    s.applied = true;
    try {
      await applyChanges(s.device, plan.changes, pcmCategories);
    } catch (error) {
      await unwind(s, false);
      throw error;
    }
  }
  async function checkAvailability(device) {
    if ((await canApply(device)) === false) throw problem('PCM_LIGHT_BUSY');
  }
  async function player(s) {
    const block = Buffer.from(await s.device.readMemory('0810', 23));
    if (block.length !== 23 || !block.subarray(0, 20).equals(s.marker) || block[20] >= stateNames.length)
      return null;
    return { phase: stateNames[block[20]], beat: block.readUInt16LE(21) };
  }
  async function reapply(s, previousBeat) {
    try {
      await checkAvailability(s.device);
      const plan = await preview(s.device, s.source);
      const approved = change =>
        s.changes.some(
          c =>
            c.category === change.category &&
            c.key === change.key &&
            c.before === change.before &&
            c.after === change.after
        );
      if (
        plan.deviceId !== s.deviceId ||
        plan.source !== s.source ||
        plan.missing.length ||
        !plan.changes.every(approved)
      )
        throw problem('PCM_LIGHT_APPROVAL');
      // Preview requires several device reads. The C64 must still be the same running
      // player when the light profile is re-armed after a stop or natural finish.
      const latest = await player(s);
      if (!latest || latest.phase === 'exit' || latest.phase === 'failed') {
        forget();
        return;
      }
      if (latest.phase !== 'playing' || latest.beat === previousBeat) return;
      await apply(s, plan);
    } catch (error) {
      if (!s.applied) forget();
      throw error;
    }
  }
  async function poll(s) {
    if (s.phase === 'recovering') {
      await unwind(s, false);
      return;
    }
    if (s.phase === 'preparing') {
      if (now() >= s.deadline) {
        await unwind(s, false);
        throw problem('PCM_LIGHT_PLAYER');
      }
      return;
    }
    let live;
    try {
      live = await player(s);
      s.readErrorAt = null;
    } catch {
      const time = now();
      s.readErrorAt ??= time;
      if (time - s.readErrorAt >= staleMs) await unwind(s, false);
      return;
    }
    const time = now();
    if (!live) {
      if (s.seen || time >= s.deadline) {
        await unwind(s, false);
        if (!s.started) throw problem('PCM_LIGHT_PLAYER');
      }
      return;
    }
    s.seen = true;
    const { beat, phase } = live,
      previousBeat = s.heartbeat;
    if (beat !== s.heartbeat) {
      s.heartbeat = beat;
      s.lastTick = time;
    }
    if (phase === 'failed') {
      await unwind(s, false);
      throw problem('PCM_LIGHT_PLAYER');
    }
    if (phase === 'exit' || time - s.lastTick >= staleMs) {
      await unwind(s, false);
      if (!s.started && phase !== 'exit') throw problem('PCM_LIGHT_PLAYER');
      return;
    }
    if (phase === 'starting' && time >= s.deadline) {
      await unwind(s, false);
      throw problem('PCM_LIGHT_PLAYER');
    }
    if (phase !== 'starting') s.started = true;
    if (phase === 'stopped' || phase === 'finished') {
      await unwind(s, true);
    } else if (phase === 'playing' && !s.applied) {
      await reapply(s, previousBeat);
    }
    s.phase = phase;
  }
  async function status(device) {
    const saved = await storage.read();
    const local = !device || session?.device.origin === device.origin;
    const pending = !!saved && (!session || session.phase === 'recovering');
    return {
      autoActive: !!(local && session?.applied && session.phase !== 'recovering'),
      autoPending: pending,
      monitoring: !!(local && session && session.phase !== 'recovering'),
      phase: local ? session?.phase || 'idle' : 'idle',
      origin: session?.device.origin || saved?.origin || '',
      sessionId: local ? session?.id || null : null,
      lastOutcome,
      error: lastError,
    };
  }
  async function recover(device, explicit) {
    const saved = await storage.read();
    if (!saved) return {};
    const info = await device.request('info');
    if (info.unique_id !== saved.deviceId) {
      if (explicit) throw problem('PCM_LIGHT_DEVICE');
      return {};
    }
    if (session && session.phase !== 'recovering') return {};
    const result = await restoreChanges(device, saved, pcmCategories);
    await storage.write(null);
    forget();
    lastError = null;
    lastOutcome = result;
    return result;
  }
  async function run(action, device, options = {}) {
    const { sessionId, tag, source, approval } = options;
    if (action === 'status') return status(device);
    if (action === 'recover' || action === 'restore') return recover(device, action === 'restore');
    if (action === 'abort' || action === 'stop') {
      if (!session || session.id !== sessionId || (device && device.origin !== session.device.origin))
        return {};
      return unwind(session, false);
    }
    if (action === 'launched') {
      if (!session || session.id !== sessionId || session.device.origin !== device.origin)
        throw problem('PCM_LIGHT_SESSION');
      if (session.phase === 'preparing') {
        session.phase = 'starting';
        session.deadline = now() + startupMs;
        schedule(0);
      }
      return { sessionId };
    }
    if (!['inspect-start', 'begin'].includes(action)) throw problem('PCM_LIGHT_SESSION');
    if (closing || session?.applied || (await storage.read())) throw problem('PCM_LIGHT_RESTORE');
    await checkAvailability(device);
    const plan = await preview(device, source);
    if (action === 'inspect-start') return plan;
    if (!/^[a-f0-9]{16}$/.test(tag) || plan.missing.length || !approval || approval !== plan.approval)
      throw problem('PCM_LIGHT_APPROVAL');
    forget();
    lastError = null;
    lastOutcome = null;
    const s = {
      id: randomUUID(),
      device,
      deviceId: plan.deviceId,
      marker: Buffer.from('PCML' + tag, 'ascii'),
      source: plan.source,
      changes: plan.changes,
      applied: false,
      seen: false,
      phase: 'preparing',
      deadline: now() + launchTimeoutMs,
    };
    session = s;
    try {
      reserving = true;
      await apply(s, plan);
    } catch (error) {
      if (!s.applied) forget();
      throw error;
    } finally {
      reserving = false;
    }
    schedule(launchTimeoutMs);
    return { sessionId: s.id };
  }
  return {
    run: (action, device, options) => enqueue(() => run(action, device, options)),
    isReserved: () => reserving || !!session?.applied,
    shutdown() {
      closing = true;
      stopTimer();
      return enqueue(async () => (session ? unwind(session, false) : {}));
    },
  };
}
module.exports = { createPcmLightProfiles };
