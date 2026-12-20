'use strict';

const { profileDevice } = require('../radio/world-radio-profile.cjs');
const { readRemoteSidHeader } = require('./remote-sid-header.cjs');
const { sidLightHeader, restoreSidLightRouting } = require('./sid-light-routing.cjs');

function sidStarted(reply) {
  if (reply.status < 200 || reply.status >= 300) return false;
  try {
    const result = JSON.parse(Buffer.from(reply.body).toString('utf8'));
    return Array.isArray(result.errors) && result.errors.length === 0;
  } catch {
    return false;
  }
}

function createSidPlayback(afterSidStart, report, stereoSession) {
  const pending = new Map();
  return function handle(services, request, signal, progress) {
    const send = () => services.handleRequest(request, signal, progress);
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return send();
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.hash ||
      !['POST', 'PUT'].includes(request.method) ||
      !/^\/v1\/(?:runners:|machine:(?:reset|reboot|poweroff)$)/.test(url.pathname)
    )
      return send();

    // A previous tune must finish its decoder write before the next runner changes the mapping.
    const previous = pending.get(url.origin);
    let canApply = true;
    let released;
    const deviceFor = deadline =>
      profileDevice(services, url.origin, request.headers?.['x-password'], deadline);
    async function resume() {
      if (!released) return;
      try {
        await stereoSession.resumeAfterRejection(deviceFor(AbortSignal.timeout(6000)), released);
      } catch {
        report({ status: 'error', reason: 'stereo-address-resume' });
      }
    }
    async function start() {
      if (stereoSession) {
        signal?.throwIfAborted();
        try {
          released = await stereoSession.beforeRunner(deviceFor(signal));
        } catch {
          // Keep the journal for a retry. The native runner still selects its own SIDs.
          canApply = false;
          report({ status: 'error', reason: 'stereo-address-release' });
        }
      }
      if (signal?.aborted) {
        await resume();
        signal.throwIfAborted();
      }
      return send();
    }
    const playback = previous ? previous.then(start) : start();
    const mask = request.studioLightZones;
    const optedIn =
      url.pathname === '/v1/runners:sidplay' && Number.isInteger(mask) && mask >= 1 && mask <= 3;
    const finished = playback
      .then(
        async reply => {
          if ([400, 404, 405, 413, 415, 422].includes(reply.status)) {
            await resume();
            return;
          }
          if (!optedIn || !canApply || !sidStarted(reply)) return;
          const result = await afterSidStart(url.origin, async () => {
            const deadline = AbortSignal.timeout(6000);
            const bytes =
              request.method === 'POST'
                ? request.body
                : await readRemoteSidHeader(services, request, deadline);
            const metadata = sidLightHeader(bytes);
            if (!metadata) return { status: 'skipped', reason: 'unsupported-sid-header' };
            return restoreSidLightRouting(deviceFor(deadline), metadata, mask, stereoSession?.remember);
          });
          report(result);
        },
        () => {}
      )
      .catch(() => report({ status: 'error', reason: 'studio-restore' }));
    pending.set(url.origin, finished);
    finished.finally(() => {
      if (pending.get(url.origin) === finished) pending.delete(url.origin);
    });
    // Once the Ultimate accepts the tune, a lamp or FTP timeout must never cause a playback retry.
    return playback;
  };
}

module.exports = { createSidPlayback };
