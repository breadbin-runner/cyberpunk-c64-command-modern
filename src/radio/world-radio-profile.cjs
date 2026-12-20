'use strict';
const fs = require('node:fs/promises');
const { randomUUID, randomBytes } = require('node:crypto');
const { readProfile, radioPlan, fingerprint, applyChanges, restoreChanges } = require('./radio-profile.cjs');

function radioProfileStorage(file) {
  return {
    async read() {
      try {
        return JSON.parse(await fs.readFile(file, 'utf8'));
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },
    async write(record) {
      if (!record) {
        await fs.rm(file, { force: true });
        return;
      }
      const temporary = file + '.' + randomUUID() + '.tmp';
      try {
        await fs.writeFile(temporary, JSON.stringify(record), { flag: 'wx', mode: 0o600, flush: true });
        await fs.rename(temporary, file);
      } finally {
        await fs.rm(temporary, { force: true });
      }
    },
  };
}

function profileDevice(services, host, password, signal) {
  const url = new URL(host.includes('://') ? host : 'http://' + host);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw Error('Ungültige Ultimate-Adresse.');
  const origin = url.origin;
  return {
    origin,
    async request(route, { method = 'GET', body } = {}) {
      const headers = password ? { 'x-password': password } : {};
      if (body !== undefined) headers['content-type'] = 'application/json';
      const timeout = AbortSignal.timeout(10000);
      const response = await services.handleRequest(
        {
          url: origin + '/v1/' + route,
          method,
          headers,
          body: body === undefined ? undefined : Buffer.from(body),
        },
        signal ? AbortSignal.any([signal, timeout]) : timeout
      );
      const data = JSON.parse(Buffer.from(response.body).toString() || '{}');
      if (response.status < 200 || response.status >= 300 || data.errors?.length)
        throw Error(data.errors?.join(' · ') || data.error || 'Ultimate HTTP ' + response.status);
      return data;
    },
  };
}

function createRadioProfiles(
  storage,
  {
    launchTimeoutMs = 90000,
    reconnectMs = 12000,
    onError = () => {},
    coordinate = fn => fn(),
    canUseRadio = () => {},
  } = {}
) {
  let queue = Promise.resolve(),
    active = null,
    timer = null,
    lastOutcome = null,
    grant = null;
  let generation = 0,
    stopping = false,
    stopGeneration = 0,
    lastStartError = null;
  function stoppedError() {
    return Object.assign(Error('Die Radiositzung wurde beendet.'), { code: 'RADIO_STOPPED' });
  }
  function enqueue(fn) {
    const next = queue.then(() => coordinate(fn));
    queue = next.catch(() => {});
    return next;
  }
  function clearDeadline() {
    generation++;
    clearTimeout(timer);
    timer = null;
  }
  function deadline(ms) {
    clearDeadline();
    const sessionId = active.sessionId,
      deadlineGeneration = generation;
    timer = setTimeout(() => {
      enqueue(() => {
        if (generation === deadlineGeneration && active?.sessionId === sessionId && !active.client)
          return endSession(sessionId);
      }).catch(onError);
    }, ms);
    timer.unref?.();
  }
  async function unwind(device, saved) {
    const outcome = await restoreChanges(device, saved);
    await storage.write(saved.manual || null);
    return outcome;
  }
  async function endSession(sessionId) {
    if (!active || active.sessionId !== sessionId) return {};
    clearDeadline();
    const session = active;
    active = null;
    try {
      const saved = await storage.read();
      if (!saved || saved.sessionId !== sessionId) throw Error('Die Sicherung der Radiositzung fehlt.');
      lastOutcome = await unwind(session.device, saved);
    } catch (error) {
      lastOutcome = { error: String(error.message || error) };
      throw error;
    }
    return lastOutcome;
  }
  function assertSession(sessionId, device) {
    if (!active || active.sessionId !== sessionId || (device && active.device.origin !== device.origin)) {
      throw Error('Die Radiositzung oder die Ultimate-Adresse hat sich geändert.');
    }
    return active;
  }

  async function preview(device, light, source) {
    const info = await device.request('info');
    if (typeof info?.core_version !== 'string' && !/(?:C64 Ultimate|Ultimate 64)/i.test(info?.product || ''))
      throw Error('Weltradio benötigt einen C64 Ultimate mit Ultimate Audio.');
    const id = info.unique_id,
      config = await readProfile(device);
    const choices = Object.values(config.lightChoices);
    const sources = ['UltiSID1-A', 'UltiSID2-A'].filter(
      s => choices.length && choices.every(values => values.includes(s))
    );
    const chosen = light ? (sources.includes(source) ? source : sources[0]) : null;
    const plan = radioPlan(config, light, chosen || 'UltiSID1-A');
    if (light && !chosen) plan.missing.push({ category: 'LED', key: 'UltiSID' });
    if (!id && plan.changes.length) plan.missing.push({ category: 'Ultimate', key: 'unique_id' });
    return {
      deviceId: id,
      origin: device.origin,
      source: chosen,
      sources,
      ...plan,
      approval: fingerprint(device.origin, id, light, { ...plan, source: chosen }),
    };
  }
  async function run(action, device, { light = false, source = 'UltiSID1-A', approval, sessionId } = {}) {
    const saved = await storage.read();
    if (action === 'status')
      return {
        pending: !!saved,
        origin: saved?.origin || '',
        changes: saved?.changes || [],
        autoActive: !!active,
        studioActive: !!active?.studio,
        autoPending: !!saved?.sessionId && !active,
        sessionId: active?.sessionId || null,
        lastOutcome,
        lastStartError,
      };
    if (action === 'verify-studio') {
      const owner = assertSession(sessionId, device);
      if (!owner.studio) throw Error('Ungültige Radioprofil-Aktion.');
      const current = await preview(owner.device, false, source);
      return {
        ready: current.deviceId === owner.deviceId && !current.changes.length && !current.missing.length,
      };
    }
    if (action === 'abort') {
      if (active?.sessionId === sessionId) grant = null;
      return endSession(sessionId);
    }
    if (action === 'program' || action === 'launched') {
      const session = assertSession(sessionId, device);
      if (session.studio) throw Error('Das laufende Command OS hat bereits eine Senderwahl.');
      if (action === 'program') {
        const info = await device.request('info');
        if (!grant.deviceId || info.unique_id !== grant.deviceId)
          throw Error('Die Ultimate-Gerätekennung hat sich geändert.');
        session.armed = true;
      }
      return { ticket: grant.ticket };
    }
    if (action === 'recover') {
      if (!saved?.sessionId || active) return {};
      if (saved.origin !== device.origin && (await device.request('info')).unique_id !== saved.deviceId)
        return {};
      try {
        lastOutcome = await unwind(device, saved);
        return lastOutcome;
      } catch (error) {
        lastOutcome = { error: String(error.message || error) };
        throw error;
      }
    }
    if (action === 'restore') {
      await canUseRadio(saved?.changes?.some(change => change.key === 'LedStrip Mode'));
      if (active) throw Error('Beende zuerst die laufende Radiositzung.');
      if (!saved) throw Error('Kein Radioprofil zur Wiederherstellung vorhanden.');
      grant = null;
      const outcome = await unwind(device, saved);
      if (saved.sessionId) lastOutcome = outcome;
      return { pending: !!saved.manual, ...outcome };
    }
    // The resident Command OS sends an unticketed request after the user
    // picks a station. Keep its temporary profile until the radio view exits.
    const studio = action === 'inspect-studio' || action === 'begin-studio';
    if (studio && light) throw Error('Command OS verwaltet sein Licht separat.');
    const auto = studio || action === 'inspect-start' || action === 'begin';
    if (active || (saved && (!auto || saved.sessionId)))
      throw Error('Stelle zuerst das gespeicherte Radioprofil wieder her.');
    if (
      (!auto && !['inspect', 'apply'].includes(action)) ||
      typeof light !== 'boolean' ||
      !['UltiSID1-A', 'UltiSID2-A'].includes(source)
    )
      throw Error('Ungültige Radioprofil-Aktion.');
    await canUseRadio(light);
    const plan = await preview(device, light, source);
    if (auto && !plan.deviceId && !plan.missing.some(item => item.key === 'unique_id'))
      plan.missing.push({ category: 'Ultimate', key: 'unique_id' });
    if (auto && saved && saved.deviceId !== plan.deviceId)
      throw Error('Die manuelle Radioprofilsicherung gehört zu einem anderen Gerät.');
    if (auto) {
      plan.reuseManual = !!saved;
      plan.manualChanges = saved?.changes || [];
      // Bind approval to this temporary plan and to the manual baseline shown at review.
      plan.approval = fingerprint(plan.origin, plan.deviceId, light, {
        start: plan.approval,
        manual: saved || null,
        studio,
      });
    }
    if (action === 'inspect' || action === 'inspect-start' || action === 'inspect-studio') return plan;
    if (plan.approval !== approval || plan.missing.length)
      throw Error('Die Werte haben sich geändert oder werden nicht unterstützt. Bitte erneut prüfen.');
    if (!auto && !plan.changes.length) return { pending: false };
    grant = null;
    const backup = { origin: device.origin, deviceId: plan.deviceId, changes: plan.changes };
    if (auto) {
      backup.sessionId = randomUUID();
      if (saved) backup.manual = saved;
    }
    await storage.write(backup);
    try {
      await applyChanges(device, plan.changes);
    } catch (error) {
      try {
        await unwind(device, backup);
      } catch {
        throw Error(error.message + ' Die Sicherung bleibt zur Wiederherstellung erhalten.');
      }
      throw error;
    }
    if (studio) {
      active = { sessionId: backup.sessionId, studio: true, device, deviceId: plan.deviceId, client: null };
      lastOutcome = null;
      lastStartError = null;
    } else if (auto) {
      grant = {
        ticket: '1' + randomBytes(8).toString('hex').slice(0, 15),
        device,
        deviceId: plan.deviceId,
        light,
        source: plan.source || source,
        changes: plan.changes,
        manual: JSON.stringify(saved),
        used: false,
      };
      active = { sessionId: backup.sessionId, device, armed: false, client: null };
      lastOutcome = null;
      lastStartError = null;
      deadline(launchTimeoutMs);
    }
    return { pending: true, origin: backup.origin, changes: backup.changes, sessionId: backup.sessionId };
  }
  return {
    run(action, device, options) {
      return enqueue(() => run(action, device, options));
    },
    // The relay calls this only after the configured Ultimate passed its peer check.
    connected(origin, ticket, light) {
      const whenRequested = stopGeneration;
      if (stopping) return Promise.reject(stoppedError());
      return enqueue(async () => {
        if (whenRequested !== stopGeneration) throw stoppedError();
        await canUseRadio(!!ticket && light);
        if (!ticket) {
          if (active?.studio && active.device.origin === origin && !active.client) {
            if ((await active.device.request('info')).unique_id !== active.deviceId)
              throw Error('Die Ultimate-Gerätekennung hat sich geändert.');
            active.client = { sessionId: active.sessionId };
            return active.client;
          }
          if (active) throw Error('Eine bestätigte Radiositzung läuft bereits.');
          return null; // Standalone and older C64 programs keep their original playback path.
        }
        const prior = grant;
        if (!prior || prior.ticket !== ticket || prior.device.origin !== origin)
          throw Error('Starte Weltradio erneut in Command Modern.');
        if (light && !prior.light)
          throw Object.assign(Error('Das Gehäuselicht muss zuerst in Command Modern bestätigt werden.'), {
            code: 'RADIO_LIGHT',
          });
        if (!active) {
          if (!prior.used) throw stoppedError();
          const saved = await storage.read();
          if (JSON.stringify(saved) !== prior.manual)
            throw Error('Das manuelle Radioprofil hat sich geändert.');
          const options = { light, source: prior.source };
          const plan = await run('inspect-start', prior.device, options);
          const approved = change =>
            prior.changes.some(
              c =>
                c.category === change.category &&
                c.key === change.key &&
                c.before === change.before &&
                c.after === change.after
            );
          if (
            plan.deviceId !== prior.deviceId ||
            plan.missing.length ||
            (light && plan.source !== prior.source) ||
            !plan.changes.every(approved)
          ) {
            throw Error('Die Einstellungen haben sich geändert. Bitte erneut in Command Modern prüfen.');
          }
          await run('begin', prior.device, { ...options, approval: plan.approval });
          grant = prior;
          active.armed = true;
        } else if ((await prior.device.request('info')).unique_id !== prior.deviceId) {
          throw Error(
            'Die Ultimate-Gerätekennung hat sich geändert. Bitte den C64 in Command Modern prüfen.'
          );
        }
        if (active.client) throw Error('Der Ultimate spielt bereits Weltradio.');
        if (!active.armed) throw Error('Das C64-Radioprogramm wurde noch nicht gestartet.');
        clearDeadline();
        const client = { sessionId: active.sessionId };
        active.client = client;
        prior.used = true;
        lastStartError = null;
        return client;
      }).catch(error => {
        if (ticket && error.code !== 'RADIO_STOPPED')
          lastStartError = {
            id: randomUUID(),
            kind: error.code === 'RADIO_LIGHT' ? 'light' : 'profile',
            message: error.message,
          };
        throw error;
      });
    },
    earlyStop(origin, ticket) {
      return enqueue(() => {
        if (active && !active.client && grant?.ticket === ticket && grant.device.origin === origin) {
          grant.used = true;
          return endSession(active.sessionId);
        }
      });
    },
    disconnected(client, reason) {
      if (!client || active?.client !== client) return;
      active.client = null;
      if (active.studio) return; // STOP returns to station selection, F7/P leaves it.
      if (reason === 'stop') {
        enqueue(() => endSession(client.sessionId)).catch(onError);
      } else {
        // A switching C64, an older client, and a retry after a failed prefill all reconnect.
        deadline(reconnectMs);
      }
    },
    stop(sessionId, closeClients, abort = false) {
      return enqueue(async () => {
        if (!active || (sessionId && active.sessionId !== sessionId)) return {};
        const id = active.sessionId,
          ticket = grant?.ticket;
        stopping = true;
        stopGeneration++;
        try {
          if (abort) grant = null;
          let outcome;
          try {
            await closeClients?.(id, ticket);
          } finally {
            outcome = await endSession(id);
          }
          return outcome;
        } finally {
          stopping = false;
        }
      });
    },
  };
}

module.exports = { createRadioProfiles, profileDevice, radioProfileStorage };
