'use strict';
const FirmwareSupport = require('../device/firmware-support.cjs');
const { parse } = require('./device.cjs');
const { matchesWifiReply } = require('./video.cjs');
const { setTimeout: pause } = require('node:timers/promises');
const buffer = result => Buffer.from(result.body);
async function menuState(dev) {
  const result = await dev.read('machine:menu_screen');
  if (result.status === 200 && buffer(result).length === 2000) return 'offen';
  if (
    result.status === 404 &&
    /menu screen unavailable|no (?:readable|active) menu/i.test(buffer(result).toString())
  )
    return 'geschlossen';
  throw Error('Menüzustand unklar. HTTP ' + result.status + ' (' + buffer(result).length + ' Bytes).');
}
async function waitMenu(dev, expected) {
  for (let i = 0; i < 10; i++) {
    await pause(120);
    if ((await menuState(dev)) === expected) return;
  }
  throw Error('Menü ist nicht wie erwartet ' + expected + '.');
}
const { snapshot, move, toWifi, restorePage, same } = require('./wifi-navigation.cjs');

async function open(d) {
  if ((await menuState(d)) === 'geschlossen') {
    await d.toggle();
    await waitMenu(d, 'offen');
  }
  await pause(250);
}
async function close(d) {
  if ((await menuState(d)) === 'offen') {
    await d.toggle();
    await waitMenu(d, 'geschlossen');
  }
}
async function choose(d, what, stopped) {
  const s = await snapshot(d);
  if (!s.verified || !['enabled', 'disabled'].includes(what)) throw Error('Unerwartete WLAN-Ansicht.');
  await move(d, 'wifi', s[what], stopped);
}
async function directTest(
  d,
  out,
  stopped,
  capture,
  verifyRestore,
  {
    acceptOpenSetup = false,
    automatic = false,
    preferLan = false,
    journal,
    recoverSession,
    onRestore = () => {},
    wait = pause,
  } = {}
) {
  const first = d.target.ip;
  if (
    !FirmwareSupport.supports('live', d.target.firmware) ||
    (!preferLan && !FirmwareSupport.supports('wifiMenu', d.target.firmware))
  )
    throw Error('Firmware gewechselt.');
  const wired = await d.useVerifiedWire();
  if (first === wired.ip && !(automatic && wired.ethernetVerified))
    throw Error('Kein bestätigter LAN-Zugriff.');
  const wifi = first !== wired.ip ? first : undefined;
  if (stopped()) throw Error('Abbruch');
  // Never interrupt a running demo just to inspect the wireless settings.
  // A failed direct stream must not silently open the Freeze menu either.
  if (automatic && preferLan) {
    if (!wired.ethernetVerified || wired.ip !== d.target.ip) throw Error('VIC_WIRE');
    if (stopped()) throw Error('Abbruch');
    out.untouched = true;
    const verify = d.verifyStream || d.verify;
    await capture({
      ...d,
      verify,
      async stream(endpoint, multicast, guard) {
        try {
          return await d.stream(endpoint, multicast, guard);
        } catch (error) {
          // Retry only a refused direct start. A lost acknowledgement could
          // mean the sender is already active. Leave that to normal cleanup.
          if (!endpoint || multicast || !error.refused || error.code !== 'VIC_RESOLVE') throw error;
          await wait(400);
          if (stopped()) throw error;
          try {
            await verify(guard?.signal);
            await guard?.prepare();
          } catch (e) {
            e.refused = true;
            throw e;
          }
          if (stopped()) throw error;
          return d.stream(endpoint, multicast, guard);
        }
      },
    });
    out.direct = true;
    return;
  }
  out.menuBefore = await menuState(d);
  const wasOpen = out.menuBefore === 'offen';
  if (wasOpen && !acceptOpenSetup) throw Error('Menü wird verwendet.');
  let restore = false,
    original,
    parked = false,
    openedHere = false;
  // Reserve the device before the very first menu input. The original
  // page and Wi-Fi state are only knowable after reading that menu.
  if (journal) {
    try {
      await journal.begin(out.menuBefore, recoverSession);
    } catch {
      throw Error('VIC_JOURNAL');
    }
  }
  try {
    if (stopped()) throw Error('Abbruch');
    if (recoverSession) {
      if (!journal) throw Error('VIC_JOURNAL');
      // A power cycle may already have restored Wi-Fi. Prove it over the
      // paired Wi-Fi adapter before interrupting the machine at all.
      try {
        await verifyRestore(out, wifi);
      } catch {}
      if (out.wifiResponds) {
        out.reenabled = true;
        out.menuRestored = true;
        return;
      }
      await d.verify();
      if (stopped()) throw Error('Abbruch');
    }
    if (!wasOpen) {
      openedHere = true;
      await open(d);
    }
    original = await snapshot(d);
    out.menuStart = original.kind;
    if (stopped()) throw Error('Abbruch');
    const initial = await toWifi(d, stopped);
    if (stopped()) throw Error('Abbruch');
    if (recoverSession) {
      // Recovery uses the same guarded Enable and readback as normal stop.
      // Preserve the menu found NOW. Never navigate to an old stored path.
      if (!initial.link && !initial.off) throw Error('VIC_STATUS');
      restore = true;
      out.wifiAttempted = true;
      return;
    }
    if (automatic && initial.off) {
      // The radio was already disabled. Return to the original screen now.
      // Do not touch either Wi-Fi action, even on cancellation or stream loss.
      out.wifiBefore = false;
      await restorePage(d, original);
      parked = true;
      await close(d);
      await d.verify();
      if (stopped()) throw Error('Abbruch');
      await capture(d);
      out.direct = true;
      return;
    }
    if (!initial.link) throw Error('VIC_STATUS');
    out.wifiBefore = true;
    if (journal) {
      try {
        await journal.arm(original);
      } catch {
        throw Error('VIC_JOURNAL');
      }
    }
    await choose(d, 'disabled', stopped);
    if (stopped()) throw Error('Abbruch');
    const current = await snapshot(d);
    if (stopped() || !current.verified || current.current !== current.disabled || !current.link)
      throw Error('Markierung verändert.');
    restore = true;
    out.wifiAttempted = true;
    await d.key('ok').catch(() => {});
    await wait(1650);
    const lower = await snapshot(d);
    out.disabled = lower.off;
    console.log('Funk vorübergehend aus', out.disabled, lower.status);
    if (!out.disabled || stopped()) throw Error('Funkstatus unbestätigt.');
    await close(d);
    await wait(750);
    await d.verify();
    if (stopped()) throw Error('Abbruch');
    await capture(d);
    out.direct = true;
  } finally {
    if (restore) {
      try {
        onRestore();
      } catch {}
      for (let tryNo = 0; tryNo < 3 && !out.reenabled; tryNo++) {
        try {
          // Check the bound LAN endpoint before sending any recovery keys.
          await d.verify();
          await open(d);
          await toWifi(d);
          await choose(d, 'enabled');
          const ready = await snapshot(d);
          if (!ready.verified || ready.current !== ready.enabled) throw Error('Markierung verändert.');
          if (!ready.link && !ready.off) throw Error('WLAN-Zustand unbekannt.');
          if (!ready.link) {
            await d.key('ok').catch(() => {});
            await pause(500);
          }
          let end = Date.now() + 14000;
          while (Date.now() < end) {
            const state = await snapshot(d);
            if (state.verified && state.link) {
              out.reenabled = true;
              break;
            }
            await pause(800);
          }
        } catch (e) {
          console.error('Wiederherstellung', e.message);
          await wait(1700);
        }
      }
    }
    // Put back the page and cursor that were visible before opening the
    // stream. Never confirm dialogs or open files to reconstruct a view.
    let pageOk = true;
    if (parked && wasOpen) {
      try {
        await open(d);
        pageOk = same(await snapshot(d), original);
      } catch {
        pageOk = false;
      }
    } else if (!parked && original && original.kind !== 'unknown' && (!restore || out.reenabled)) {
      try {
        await restorePage(d, original);
      } catch {
        pageOk = false;
      }
    }
    try {
      if (openedHere && !parked) await close(d);
      const endMenu = await menuState(d);
      out.menuClosed = endMenu === 'geschlossen';
      out.menuRestored = pageOk && endMenu === out.menuBefore;
    } catch {
      out.menuRestored = false;
    }
    if (restore) {
      await wait(1100);
      for (let i = 0; i < 3 && !out.wifiResponds; i++) {
        try {
          await verifyRestore(out, wifi);
        } catch (error) {
          if (i === 2) throw error;
        }
        if (!out.wifiResponds) await wait(750);
      }
      console.log('WLAN wieder eingeschaltet', out.reenabled, 'Antwort über WLAN', out.wifiResponds);
      if (!out.reenabled || !out.wifiResponds) throw Error('Wiederherstellung prüfen');
    }
    if (journal) {
      // A cancelled selection before OK is known not to have changed Wi-Fi.
      // Never discard an interrupted recovery on an unverified device.
      try {
        await journal.finish((!restore && !recoverSession) || !!(out.reenabled && out.wifiResponds));
      } catch {
        throw Error('VIC_JOURNAL');
      }
    }
    if (!out.menuRestored) throw Error('Die ursprüngliche Menüansicht konnte nicht bestätigt werden.');
  }
}
async function verifyRestore(out, wifi, connect, neighbors) {
  const other = await connect({ preferWifi: true });
  const data = parse(await other.read('info'));
  const current = other.target.ip;
  // A renewed address still has to belong to the paired device.
  if (!data.unique_id || data.unique_id.toLowerCase() !== other.target.deviceId) throw Error('VIC_DEVICE');
  const entry = await neighbors.read(data);
  out.newDhcpAddress = !!wifi && current !== wifi;
  out.wifiResponds =
    matchesWifiReply(data, current, entry) && FirmwareSupport.supports('wifiMenu', data.firmware_version);
  if (out.wifiResponds) return current;
}
module.exports = { directTest, verifyRestore };
