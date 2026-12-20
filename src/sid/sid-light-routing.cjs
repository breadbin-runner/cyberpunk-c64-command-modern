'use strict';
const FirmwareSupport = require('../device/firmware-support.cjs');

const { parseHvscSidHeader } = require('./hvsc.js');
const { configPatch } = require('../radio/radio-profile.cjs');

const zones = [
  [1, 'LED Strip Settings'],
  [2, 'Keyboard Lighting'],
];
const sidCategory = 'SID Addressing';
const addresses = ['SID Socket 1 Address', 'SID Socket 2 Address', 'UltiSID 1 Address', 'UltiSID 2 Address'];
const primary = '$D400';
const socket2 = 'SID Socket 2 Address';

function secondSidAddress(offset) {
  // Both the PSID specification and the Ultimate address selector use 32-byte blocks.
  if (offset & 1 || !((offset >= 0x42 && offset <= 0x7e) || (offset >= 0xe0 && offset <= 0xfe))) return null;
  return '$D' + offset.toString(16).toUpperCase() + '0';
}

/** Classify the full header of the actual file sent to the runner (118 or 124 bytes).
 *  For a two-chip tune, read the address from the v3/v4 header.
 *  PSID v1 predates the extension; its payload at 0x7a is not an SID field.
 */
function sidLightHeader(bytes) {
  const header = parseHvscSidHeader(bytes);
  if (!header) return null;
  const { magic: format, version, dataOffset } = header;
  if (version < 1 || version > 4 || dataOffset !== (version === 1 ? 0x76 : 0x7c) || bytes.length < dataOffset)
    return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const songs = view.getUint16(0x0e);
  const start = view.getUint16(0x10);
  if (!songs || songs > 256 || !start || start > songs) return null;
  let secondAddress = null;
  if (version >= 2) {
    const flags = view.getUint16(0x76);
    if (bytes[0x7b]) return null;
    if (bytes[0x7a]) {
      secondAddress = secondSidAddress(bytes[0x7a]);
      if (version < 3 || !secondAddress) return null;
    }
    // Exclude MUS/STR, flags for non-existent chips, and reserved bits.
    if (flags & (secondAddress ? 0xff01 : 0xffc1)) return null;
    if (flags & 2 && (format === 'PSID' || header.initAddress !== 0)) return null;
  }
  if (
    format === 'RSID' &&
    (version === 1 || header.loadAddress || header.playAddress || view.getUint32(0x12))
  )
    return null;
  return secondAddress ? { format, version, sidCount: 2, secondAddress } : { format, version, sidCount: 1 };
}

function validSecondAddress(address) {
  return (
    typeof address === 'string' &&
    /^\$D[0-9A-F]{2}0$/.test(address) &&
    secondSidAddress(parseInt(address.slice(2, 4), 16)) === address
  );
}

function validMetadata(metadata) {
  if (
    !metadata ||
    !Number.isInteger(metadata.version) ||
    metadata.version > 4 ||
    !(
      (metadata.format === 'PSID' && metadata.version >= 1) ||
      (metadata.format === 'RSID' && metadata.version >= 2)
    )
  )
    return false;
  return (
    metadata.sidCount === 1 ||
    (metadata.sidCount === 2 && metadata.version >= 3 && validSecondAddress(metadata.secondAddress))
  );
}

function skipped(reason) {
  return { status: 'skipped', reason };
}

async function categoryValues(device, category) {
  const response = await device.request('configs/' + encodeURIComponent(category));
  return response?.[category];
}

function supported(info) {
  return (
    ['C64 Ultimate', 'Commodore 64 Ultimate'].includes(info?.product) &&
    FirmwareSupport.supports('sidLight', info.firmware_version)
  );
}

const selector = 'LedStrip SID Select';
const settingPath = (category, key) =>
  'configs/' + encodeURIComponent(category) + '/' + encodeURIComponent(key);
const readItem = async (device, category, key) =>
  (await device.request(settingPath(category, key)))?.[category]?.[key];
const writeItem = (device, category, key, value) =>
  device.request(settingPath(category, key) + '?value=' + encodeURIComponent(value), { method: 'PUT' });

async function writeSettings(device, fields, direction) {
  if (fields.length === 1) {
    const [field] = fields;
    await writeItem(device, field.category, field.key, field[direction]);
  } else {
    // All changed bases belong to one firmware store. Apply them together before switching the LED inputs.
    await device.request('configs', { method: 'POST', body: configPatch(fields, direction) });
  }
  for (const category of new Set(fields.map(f => f.category))) {
    const actual = await categoryValues(device, category);
    if (fields.some(f => f.category === category && actual?.[f.key] !== f[direction]))
      throw Error('Der Ultimate hat die Stereo-Zuordnung noch nicht bestätigt.');
  }
}

async function applyStereoRouting(device, info, secondAddress, layout, selected, mask, remember) {
  const targets = [{ category: sidCategory, key: socket2, before: layout[socket2], after: secondAddress }];
  const sources = {};
  for (const [bit, category] of zones) {
    if (!(mask & bit)) continue;
    const chip = bit === 1 ? 1 : 2;
    const key = 'UltiSID ' + chip + ' Address';
    const source = 'UltiSID' + chip + '-A';
    targets.push({
      category: sidCategory,
      key,
      before: layout[key],
      after: chip === 1 ? primary : secondAddress,
    });
    targets.push({ category, key: selector, before: selected[category], after: source });
    sources[category] = source;
  }
  for (const { category, key, before, after } of targets) {
    const item = await readItem(device, category, key);
    if (item?.current !== before) return skipped('setting-changed');
    if (!Array.isArray(item.values) || !item.values.includes(before) || !item.values.includes(after))
      return skipped('unsupported-setting');
  }
  const changes = targets.filter(f => f.before !== f.after);
  if (changes.length) {
    if (
      typeof remember !== 'function' ||
      typeof info.unique_id !== 'string' ||
      !info.unique_id.trim() ||
      !device.origin
    )
      return skipped('no-routing-backup');
    await remember({ origin: device.origin, deviceId: info.unique_id, secondAddress, changes });
  }
  // sidplay unmaps both emulated chips even when the saved bases already match this tune.
  const updates = changes.some(f => f.category === sidCategory) ? changes : [targets[0], ...changes];
  await writeSettings(device, updates, 'after');
  return { status: 'restored', sources, zones: mask, secondAddress };
}

/** Invoke once, after a successful SID start. A lighting failure is separate
 *  from the playback result; this function never starts or retries a tune.
 *  zoneMask selects the Studio zones (1 = case, 2 = keyboard).
 */
async function restoreSidLightRouting(device, metadata, zoneMask, remember) {
  if (!validMetadata(metadata)) return skipped('unknown-or-multiple-sids');
  if (!Number.isInteger(zoneMask) || zoneMask < 1 || zoneMask > 3) return skipped('no-studio-zones');
  try {
    const info = await device.request('info');
    if (!supported(info)) return skipped('unsupported-firmware');
    const settings = await categoryValues(device, 'U64 Specific Settings');
    if (settings?.['SID Player Autoconfig'] !== 'Enabled') return skipped('autoconfig-inactive');

    const stereo = metadata.sidCount === 2;
    const selectedSources = {};
    let activeZones = 0;
    let source;
    for (const [bit, category] of zones) {
      if (!(zoneMask & bit)) continue;
      const lighting = await categoryValues(device, category);
      const selected = lighting?.['LedStrip SID Select'];
      if (
        lighting?.['LedStrip Mode'] === 'SID Music' &&
        (stereo ? /^UltiSID[12]-[ABCD]$/.test(selected) : ['UltiSID1-A', 'UltiSID2-A'].includes(selected))
      ) {
        selectedSources[category] = selected;
        activeZones |= bit;
        source ??= selected;
      }
    }
    if (!activeZones) return skipped('no-sid-music-zone');

    const sockets = await categoryValues(device, 'SID Sockets Configuration');
    if (
      stereo &&
      ![1, 2].every(
        n => sockets?.['SID Socket ' + n] === 'Enabled' && sockets['SID Detected Socket ' + n] === 'ARMSID'
      )
    )
      return skipped('stereo-requires-two-armsids');
    if (
      !stereo &&
      ![1, 2].some(
        n =>
          sockets?.['SID Socket ' + n] === 'Enabled' &&
          typeof sockets['SID Detected Socket ' + n] === 'string' &&
          !['None', ''].includes(sockets['SID Detected Socket ' + n])
      )
    )
      return skipped('no-hardware-sid');

    const layout = await categoryValues(device, sidCategory);
    if (
      layout?.['Ext DualSID Range Split'] !== 'Off' ||
      layout['UltiSID Range Split'] !== 'Off' ||
      !(stereo ? ['Disabled', 'Enabled'] : ['Enabled']).includes(layout['Auto Address Mirroring']) ||
      !addresses.every(
        key =>
          layout[key] === primary ||
          (stereo && key !== 'SID Socket 1 Address' && validSecondAddress(layout[key]))
      )
    )
      return skipped('incompatible-address-layout');
    if (stereo)
      return await applyStereoRouting(
        device,
        info,
        metadata.secondAddress,
        layout,
        selectedSources,
        activeZones,
        remember
      );

    const field = source === 'UltiSID1-A' ? 'UltiSID 1 Address' : 'UltiSID 2 Address';
    if ((await readItem(device, sidCategory, field))?.current !== primary) return skipped('address-changed');
    await writeItem(device, sidCategory, field, primary);
    if ((await readItem(device, sidCategory, field))?.current !== primary)
      return { status: 'error', reason: 'address-readback' };
    return { status: 'restored', source, zones: activeZones };
  } catch (error) {
    return { status: 'error', reason: 'device-request', message: error.message };
  }
}

function savedFields(record) {
  // 3.20.2 saved only the second socket, including across an application update.
  if (!Object.hasOwn(record, 'changes')) {
    if (record.previousAddress !== primary || !validSecondAddress(record.appliedAddress)) return null;
    return [{ category: sidCategory, key: socket2, before: primary, after: record.appliedAddress }];
  }
  if (
    !validSecondAddress(record.secondAddress) ||
    !Array.isArray(record.changes) ||
    !record.changes.length ||
    record.changes.length > 5
  )
    return null;
  const seen = new Set();
  for (const f of record.changes) {
    if (!f || f.before === f.after || seen.has(f.category + '/' + f.key)) return null;
    seen.add(f.category + '/' + f.key);
    if (f.category === sidCategory) {
      if (
        ![socket2, 'UltiSID 1 Address', 'UltiSID 2 Address'].includes(f.key) ||
        !(f.before === primary || validSecondAddress(f.before)) ||
        f.after !== (f.key === 'UltiSID 1 Address' ? primary : record.secondAddress)
      )
        return null;
    } else {
      const zone = zones.find(([, category]) => category === f.category);
      if (
        !zone ||
        f.key !== selector ||
        !/^UltiSID[12]-[ABCD]$/.test(f.before) ||
        f.after !== 'UltiSID' + zone[0] + '-A'
      )
        return null;
    }
  }
  return record.changes;
}

async function releaseStereoSidRouting(device, record, { resume = false, beforeWrite } = {}) {
  if (!record || typeof record.deviceId !== 'string' || !record.deviceId.trim())
    return { status: 'error', reason: 'invalid-routing-backup' };
  const fields = savedFields(record);
  try {
    const url = new URL(record.origin);
    if (!fields || !['http:', 'https:'].includes(url.protocol) || url.origin !== record.origin)
      return { status: 'error', reason: 'invalid-routing-backup' };
  } catch {
    return { status: 'error', reason: 'invalid-routing-backup' };
  }
  try {
    const info = await device.request('info');
    if (!supported(info) || !info.unique_id) return { status: 'error', reason: 'unknown-device' };
    if (info.unique_id !== record.deviceId) return skipped('different-device');
    const from = resume ? 'before' : 'after',
      to = resume ? 'after' : 'before';
    const owned = [];
    let userChanged = false;
    for (const f of fields) {
      const item = await readItem(device, f.category, f.key);
      if (!Array.isArray(item?.values) || !item.values.includes(item.current) || !item.values.includes(f[to]))
        return { status: 'error', reason: 'address-readback' };
      if (item.current === f[from]) owned.push(f);
      else if (item.current !== f[to]) userChanged = true;
    }
    const status = resume ? 'resumed' : 'released';
    if (!owned.length) return userChanged ? skipped('user-changed-address') : { status };
    const subset = owned.length === fields.length ? record : { ...record, changes: owned };
    await beforeWrite?.(subset);
    await writeSettings(device, owned, to);
    return { status, changed: true, ...(subset === record ? {} : { reapply: subset }) };
  } catch (error) {
    return { status: 'error', reason: 'device-request', message: error.message };
  }
}

module.exports = { sidLightHeader, restoreSidLightRouting, releaseStereoSidRouting };
