'use strict';
const { createHash } = require('node:crypto');

const machine = 'C64 and Cartridge Settings';
const network = 'Network Settings';
const mixer = 'Audio Mixer';
const output = 'Audio Output Settings';
const sid = 'SID Addressing';
const lighting = ['LED Strip Settings', 'Keyboard Lighting'];
const required = [
  [machine, 'RAM Expansion Unit', 'Enabled'],
  [machine, 'REU Size', '16 MB'],
  [machine, 'Map Ultimate Audio $DF20-DFFF', 'Enabled'],
  [machine, 'Command Interface', 'Enabled'],
  [network, 'Ultimate DMA Service', 'Enabled'],
];
const sampler = ['Vol Sampler L', 'Vol Sampler R'];
const analogSid = [
  ['UltiSID 1 Address', 'Vol UltiSid 1'],
  ['UltiSID 2 Address', 'Vol UltiSid 2'],
  ['SID Socket 1 Address', 'Vol Socket 1'],
  ['SID Socket 2 Address', 'Vol Socket 2'],
];
const lightFields = ['LedStrip Mode', 'LedStrip Auto SID Mode', 'LedStrip SID Select'];
const selectorFields = new Map([
  [machine, required.filter(([category]) => category === machine).map(([, key]) => key)],
  [network, ['Ultimate DMA Service']],
  [mixer, ['Vol Master', ...sampler, ...analogSid.map(([, key]) => key)]],
  [output, ['Left Channel Output', 'Right Channel Output']],
  [sid, analogSid.map(([key]) => key)],
  ...lighting.map(category => [category, lightFields]),
]);

const pcmCategories = [mixer, sid, ...lighting];

async function readProfile(ultimate, onlyCategories) {
  const { categories } = await ultimate.request('configs');
  const config = {};
  for (const [category, keys] of selectorFields) {
    if (onlyCategories && !onlyCategories.includes(category)) continue;
    if (!Array.isArray(categories) || !categories.includes(category)) continue;
    const route = 'configs/' + encodeURIComponent(category);
    if (category === network) {
      const field = keys[0];
      const data = await ultimate.request(route + '/' + encodeURIComponent(field)).catch(() => null);
      config[category] = { [field]: data?.[category]?.[field]?.current };
      continue;
    }
    const data = await ultimate.request(route);
    config[category] = Object.fromEntries(keys.map(key => [key, data?.[category]?.[key]]));
  }
  config.lightChoices = {};
  for (const category of lighting) {
    if (!config[category]) continue;
    const field = 'LedStrip SID Select';
    const data = await ultimate
      .request('configs/' + encodeURIComponent(category) + '/' + encodeURIComponent(field))
      .catch(() => null);
    config.lightChoices[category] = data?.[category]?.[field]?.values || [];
  }
  return config;
}

function valueAt(config, category, key) {
  return config[category]?.[key];
}
const volume = /^(?:OFF|\s*[+-]?\d+\s*dB)$/i;
const samplerOutput = new Set([
  'Sampler Left',
  'Sampler Right',
  'SID + Samp L',
  'SID + Samp R',
  'Sampler Mono',
]);
const address = /^\$(?:[0-9a-f]{4})$/i;

function buildPlan(config, withLight, source, lightOnly) {
  const changes = [];
  const missing = [];
  function add(category, key, after, acceptable = before => before === after, supported = () => true) {
    const before = valueAt(config, category, key);
    if (typeof before !== 'string' || !supported(before)) {
      missing.push({ category, key });
      return;
    }
    if (!acceptable(before)) changes.push({ category, key, before, after });
  }
  if (!lightOnly) {
    for (const [category, key, target] of required) {
      add(category, key, target, undefined, before =>
        key === 'REU Size' ? /^\d+\s*(?:KB|MB|MiB)$/i.test(before) : /^(Enabled|Disabled)$/i.test(before)
      );
    }

    const audible = before => Number.parseInt(before, 10) >= -30;
    if (config[mixer]) {
      for (const key of sampler) add(mixer, key, '-12 dB', audible, before => volume.test(before));
      if (valueAt(config, mixer, 'Vol Master') !== undefined) {
        add(mixer, 'Vol Master', '-12 dB', audible, before => volume.test(before));
      }
    } else {
      add(output, 'Left Channel Output', 'SID + Samp L', before => samplerOutput.has(before));
      add(output, 'Right Channel Output', 'SID + Samp R', before => samplerOutput.has(before));
    }
  }

  if (withLight) {
    const selected = source === 'UltiSID2-A' ? 1 : 0;
    const [sidAddress, sidVolume] = analogSid[selected];
    add(
      sid,
      sidAddress,
      '$D400',
      undefined,
      before => address.test(before) || /^(?:off|unmapped|disabled)$/i.test(before)
    );
    add(mixer, sidVolume, 'OFF', undefined, before => volume.test(before));
    for (const [index, [key, level]] of analogSid.entries()) {
      if (index !== selected && valueAt(config, sid, key) === '$D400')
        add(mixer, level, 'OFF', undefined, before => volume.test(before));
    }
    const available = lighting.filter(category => config[category]);
    if (!available.length) missing.push({ category: lighting[0], key: 'LedStrip Mode' });
    for (const category of available) {
      add(category, 'LedStrip Mode', 'SID Music');
      if (valueAt(config, category, 'LedStrip Auto SID Mode') !== undefined)
        add(category, 'LedStrip Auto SID Mode', 'Disabled');
      add(category, 'LedStrip SID Select', source);
    }
  }
  return { changes, missing };
}

function radioPlan(config, withLight, source = 'UltiSID1-A') {
  return buildPlan(config, withLight, source, false);
}

function pcmLightPlan(config, source) {
  return buildPlan(config, true, source, true);
}

function fingerprint(origin, deviceId, light, plan) {
  return createHash('sha256')
    .update(JSON.stringify({ origin, deviceId, light, ...plan }))
    .digest('hex');
}

function configPatch(changes, key) {
  const body = {};
  for (const change of changes) (body[change.category] ??= {})[change.key] = change[key];
  return JSON.stringify(body);
}

function eligibleChange(change) {
  return (
    selectorFields.get(change?.category)?.includes(change.key) &&
    [change.before, change.after].every(value => typeof value === 'string' && value.length <= 64)
  );
}

async function applyChanges(ultimate, changes, onlyCategories) {
  if (!changes.length) return;
  await ultimate.request('configs', { method: 'POST', body: configPatch(changes, 'after') });
  const current = await readProfile(ultimate, onlyCategories);
  if (changes.some(change => valueAt(current, change.category, change.key) !== change.after)) {
    throw Error('Der Ultimate hat das Radioprofil nicht vollständig übernommen.');
  }
}

async function restoreChanges(ultimate, backup, onlyCategories) {
  const info = await ultimate.request('info');
  if (
    !backup.deviceId ||
    backup.deviceId !== info?.unique_id ||
    !Array.isArray(backup.changes) ||
    !backup.changes.every(
      change => eligibleChange(change) && (!onlyCategories || onlyCategories.includes(change.category))
    )
  ) {
    throw Error('Das gesicherte Radioprofil gehört zu einem anderen Gerät.');
  }
  const current = await readProfile(ultimate, onlyCategories);
  for (const change of backup.changes) {
    if (typeof valueAt(current, change.category, change.key) !== 'string') {
      throw Error('Die gesicherten Einstellungen konnten noch nicht geprüft werden.');
    }
  }
  const unchanged = backup.changes.filter(
    ({ category, key, after }) => valueAt(current, category, key) === after
  );
  const preserved = backup.changes.filter(({ category, key, before, after }) => {
    const now = valueAt(current, category, key);
    return now !== before && now !== after;
  }).length;
  if (unchanged.length) {
    await ultimate.request('configs', { method: 'POST', body: configPatch(unchanged, 'before') });
    const restored = await readProfile(ultimate, onlyCategories);
    if (unchanged.some(change => valueAt(restored, change.category, change.key) !== change.before)) {
      throw Error('Das Radioprofil konnte noch nicht vollständig wiederhergestellt werden.');
    }
  }
  return { restored: unchanged.length, preserved };
}

module.exports = {
  configPatch,
  readProfile,
  radioPlan,
  pcmCategories,
  pcmLightPlan,
  fingerprint,
  applyChanges,
  restoreChanges,
};
