'use strict';
const FirmwareSupport = require('../device/firmware-support.cjs');
// The launcher owns the complete session. Losing Electron aborts the video,
// but does not interrupt the finally block that restores Wi-Fi and the menu.
const { directTest } = require('./direct.cjs');
const { receive } = require('./vic-stream.cjs');
const { aliasKey } = require('../device/ultimate-hostnames.cjs');
const { setTimeout: pause } = require('node:timers/promises');
const { isIPv4 } = require('node:net');

async function monitor({
  host,
  deviceId,
  signal,
  emit,
  open,
  restore,
  journal,
  recoverSession,
  video = receive,
  wait = pause,
  preferLan = true,
}) {
  const report = {},
    stream = {};
  let code = 'VIC_DEVICE',
    failure,
    detail,
    address;
  try {
    if (recoverSession && (!journal || preferLan)) throw Error('VIC_JOURNAL');
    const dev = await open({ signal });
    const target = dev.target;
    if (signal.aborted) return { cancelled: true };
    const selected =
      host === target.ip ||
      !!target.interfaces?.includes(host) ||
      (!!aliasKey(host) && aliasKey(host) === aliasKey(target.hostname));
    if (
      !target.deviceId ||
      !deviceId ||
      deviceId.toLowerCase() !== target.deviceId ||
      (!selected && !isIPv4(host)) ||
      !FirmwareSupport.supports('live', target.firmware)
    )
      throw Error();
    code = 'VIC_WIRE';
    // Accept a literal Ethernet address only after verifying that it belongs
    // to the very same Ultimate as the authenticated wireless address.
    const adapter = {
      ...dev,
      get target() {
        return dev.target;
      },
      async useVerifiedWire() {
        const wire = await dev.useVerifiedWire();
        if (!wire.ethernetVerified || (!selected && host !== wire.ip)) throw Error();
        code = 'VIC_SETUP';
        return wire;
      },
    };
    await directTest(
      adapter,
      report,
      () => signal.aborted,
      async wired => {
        code = 'VIC_LAN';
        emit({
          state: report.untouched ? 'direct' : report.wifiBefore ? 'paused' : 'off',
          wireAddress: wired.target.ip,
        });
        if (signal.aborted) return;
        // A healthy stream runs until the user stops it. A stalled stream
        // still unwinds receive() and the surrounding Wi-Fi recovery guard.
        await video(
          wired,
          stream,
          async latest => {
            let last = latest(),
              changed = performance.now();
            while (!signal.aborted) {
              const frame = latest();
              if (last !== frame) {
                changed = performance.now();
                last = frame;
              }
              if (performance.now() - changed > 5000) throw Error('VIC_TIMEOUT');
              await pause(80);
            }
          },
          signal,
          {
            onAudio: (pcm, skippedPairs) => {
              if (!signal.aborted) emit({ pcm, skippedPairs });
            },
            onFrame(frame, stats) {
              if (!signal.aborted)
                emit({
                  frame: {
                    bytes: frame.bytes,
                    height: frame.height,
                    number: frame.number,
                    count: stats.complete,
                    incomplete: stats.incomplete,
                    late: stats.late,
                  },
                });
            },
          }
        );
      },
      async (out, previous) => {
        const current = await restore(out, previous);
        if (out.wifiResponds && host === previous && current !== previous && isIPv4(current))
          address = current;
      },
      {
        acceptOpenSetup: true,
        automatic: true,
        preferLan,
        journal,
        recoverSession,
        wait,
        onRestore: () => emit({ state: 'restoring' }),
      }
    );
  } catch (error) {
    if (!signal.aborted) {
      detail = error.message;
      failure = ['VIC_TIMEOUT', 'VIC_STATUS', 'VIC_WIRE', 'VIC_AUTH', 'VIC_JOURNAL'].includes(detail)
        ? detail
        : code;
    }
  }
  const restored = !!(report.reenabled && report.wifiResponds);
  if (stream.stopped === false || stream.audio?.stopped === false) failure = 'VIC_STOP';
  if (report.menuRestored === false) failure = 'VIC_MENU';
  if (report.wifiAttempted && !restored) failure = 'VIC_RESTORE';
  return {
    restored,
    untouched: !!report.untouched,
    audio: stream.audio,
    wifiBefore: report.wifiBefore,
    menuStart: report.menuStart,
    menuRestored: report.menuRestored,
    stopped: stream.stopped === true,
    ...(address && restored ? { address } : {}),
    ...(failure ? { wifiError: failure, detail } : {}),
    cancelled: signal.aborted,
  };
}

module.exports = { monitor };
