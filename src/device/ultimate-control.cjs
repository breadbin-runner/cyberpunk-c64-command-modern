'use strict';

// This is the complete write surface. ROMs, networking, SID voltages, flash
// and machine commands are deliberately outside the profile transaction.
const { createHash } = require('node:crypto');
const cpu = 'U64 Specific Settings',
  ram = 'C64 and Cartridge Settings',
  mix = 'Audio Mixer';
const controls = {
  turbo: [cpu, 'Turbo Control'],
  speed: [cpu, 'CPU Speed'],
  reu: [ram, 'RAM Expansion Unit'],
  size: [ram, 'REU Size'],
  command: [ram, 'Command Interface'],
  audio: [ram, 'Map Ultimate Audio $DF20-DFFF'],
  iec: ['SoftIEC Drive Settings', 'IEC Drive'],
  joy: [cpu, 'Joystick Swapper'],
  scan: [cpu, 'HDMI Scan lines'],
  socket1: [mix, 'Vol Socket 1'],
  socket2: [mix, 'Vol Socket 2'],
  ulti1: [mix, 'Vol UltiSid 1'],
  ulti2: [mix, 'Vol UltiSid 2'],
  arm1: ['SID Socket 1: ARMSID', 'Fundamental Mode'],
  arm2: ['SID Socket 2: ARMSID', 'Fundamental Mode'],
};
const armSockets = { arm1: 1, arm2: 2 };
const armModes = ['6581', '8580'];
const coupled = [
  ['speed', 'turbo'],
  ['size', 'reu'],
];
const own = (o, k) => Object.hasOwn(o, k);
function fail(code) {
  throw Object.assign(Error(code), { code });
}
function valid(value) {
  return typeof value === 'string' && value.length <= 80 && !/[\x00-\x1f]/.test(value);
}
async function identify(device, id) {
  const res = await device.request('info'),
    info = res.info || res;
  if (
    !id ||
    typeof id !== 'string' ||
    id.length > 128 ||
    info.unique_id !== id ||
    !/ultimate/i.test(info.product || '')
  )
    fail('CONTROL_DEVICE');
}
async function field(device, group, name) {
  const data = await device.request('configs/' + encodeURIComponent(group) + '/' + encodeURIComponent(name));
  return data[group]?.[name];
}
async function socketInfo(device, i) {
  const read = async name =>
    (await field(device, 'SID Sockets Configuration', name + i).catch(() => null))?.current;
  const type = await read('SID Detected Socket ');
  const active = type === 'ARMSID' && (await read('SID Socket ')) === 'Enabled';
  return { type: valid(type) ? type : '', active };
}
async function fieldsFor(device, keys, optional = false, sockets = {}) {
  const fields = {};
  for (const key of keys) {
    if (!own(controls, key)) fail('CONTROL_FIELD');
    const i = armSockets[key];
    if (i && !(sockets[i] ?? (await socketInfo(device, i))).active) {
      if (!optional) fail('CONTROL_FIELD');
      continue;
    }
    const data = await field(device, ...controls[key]).catch(() => null);
    if (
      !valid(data?.current) ||
      !Array.isArray(data.values) ||
      !data.values.every(valid) ||
      !data.values.includes(data.current) ||
      (i && (!armModes.includes(data.current) || !armModes.every(v => data.values.includes(v))))
    ) {
      if (!optional) fail('CONTROL_FIELD');
      continue;
    }
    // Some releases use space-padded numbers. Only format them for display.
    fields[key] = { current: data.current, values: i ? [...armModes] : data.values };
  }
  return fields;
}
async function describe(device) {
  const data = await device.request('configs');
  const categories = Array.isArray(data.categories) ? data.categories : [];
  const sockets = {};
  if (categories.includes('SID Sockets Configuration')) {
    for (const i of [1, 2]) sockets[i] = await socketInfo(device, i);
  }
  const keys = Object.keys(controls).filter(
    k => categories.includes(controls[k][0]) && (!armSockets[k] || sockets[armSockets[k]]?.active)
  );
  const fields = await fieldsFor(device, keys, true, sockets);
  if (!Object.keys(fields).length) fail('CONTROL_FIELD');
  const get = async (g, n) => {
    if (!categories.includes(g)) return '';
    const x = await field(device, g, n).catch(() => null);
    return valid(x?.current) ? x.current : '';
  };
  const meta = { model: await get(cpu, 'C64U Model'), kernal: await get(ram, 'Kernal ROM'), sids: [] };
  for (const i of [1, 2]) {
    const type = sockets[i]?.type || '';
    const mode = fields['arm' + i]?.current || (type === 'ARMSID' ? await get(...controls['arm' + i]) : '');
    meta.sids.push({ type, mode });
  }
  return { fields, meta };
}
function expand(keys) {
  const all = new Set(keys);
  for (const pair of coupled) if (pair.some(k => all.has(k))) for (const k of pair) all.add(k);
  return [...all];
}
function patchFor(values) {
  const body = {};
  for (const [key, value] of Object.entries(values)) {
    if (!own(controls, key)) fail('CONTROL_FIELD');
    const [group, name] = controls[key];
    (body[group] ||= {})[name] = value;
  }
  return JSON.stringify(body);
}
async function send(device, id, values) {
  await identify(device, id);
  // Recheck hardware after the journal write, including during recovery.
  for (const [key, value] of Object.entries(values)) {
    const i = armSockets[key];
    if (i && (!armModes.includes(value) || !(await socketInfo(device, i)).active)) fail('CONTROL_FIELD');
  }
  await device.request('configs', { method: 'POST', body: patchFor(values) });
  const fields = await fieldsFor(device, Object.keys(values));
  if (Object.keys(values).some(key => fields[key].current !== values[key])) fail('CONTROL_VERIFY');
}
function clean(saved, id) {
  if (!saved) return {};
  if (saved.id !== id || !saved.entries || typeof saved.entries !== 'object') fail('CONTROL_BACKUP');
  for (const [key, entry] of Object.entries(saved.entries)) {
    if (!own(controls, key) || !valid(entry?.before) || !valid(entry.after)) fail('CONTROL_BACKUP');
  }
  return saved.entries;
}
function createControl(storage, { busy = () => false } = {}) {
  const sessions = new Map();
  let active = null,
    closing = false,
    writing = false;
  async function run(action, device, request) {
    if (active || closing) fail('CONTROL_BUSY');
    try {
      writing = action !== 'read';
      active = operate(action, device, request);
      return await active;
    } finally {
      active = null;
      writing = false;
    }
  }
  async function operate(action, device, { id, values, expected }) {
    if (!['read', 'apply', 'restore'].includes(action)) fail('CONTROL_FIELD');
    await identify(device, id);
    const record = storage(createHash('sha256').update(id).digest('hex'));
    const entries = clean(await record.read(), id);
    const save = async next => {
      if (Object.keys(next).length) {
        await record.write({ id, entries: next });
        sessions.set(id, device);
      } else {
        await record.write(null);
        sessions.delete(id);
      }
    };
    if (action === 'read') {
      const state = await describe(device);
      await identify(device, id);
      if (Object.keys(entries).length && sessions.has(id)) sessions.set(id, device);
      return { ...state, entries, recovery: !!Object.keys(entries).length && !sessions.has(id) };
    }
    const restore = action === 'restore';
    const target = restore
      ? Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, v.before]))
      : values;
    if (!target || typeof target !== 'object' || Array.isArray(target) || !Object.keys(target).length)
      fail('CONTROL_FIELD');
    const keys = expand(Object.keys(target));
    if (busy(keys)) fail('CONTROL_BUSY');
    const fresh = await fieldsFor(device, keys);
    const prior = {},
      changes = {},
      next = { ...entries };
    for (const k of keys) {
      const current = fresh[k].current;
      if ((!restore || expected) && expected?.[k] !== current) fail('CONTROL_STALE');
      if (
        entries[k] &&
        current !== entries[k].after &&
        current !== entries[k].before &&
        current !== entries[k].pending
      )
        fail('CONTROL_CONFLICT');
      if (!own(target, k)) continue;
      if (!fresh[k].values.includes(target[k])) fail('CONTROL_FIELD');
      if (target[k] !== current) {
        prior[k] = current;
        changes[k] = target[k];
        next[k] = { before: entries[k]?.before ?? current, after: target[k] };
      }
    }
    if (!restore && ('speed' in changes || 'turbo' in changes)) {
      const mode = target.turbo ?? fresh.turbo.current,
        speed = Number(target.speed ?? fresh.speed.current);
      if (!((mode === 'Off' && speed === 1) || (mode === 'Manual' && speed > 1))) fail('CONTROL_FIELD');
    }
    if (Object.keys(changes).length) {
      if (busy(keys)) fail('CONTROL_BUSY');
      // Record the exact firmware strings before the first write. A timeout
      // can mean a successful write whose response never reached the Mac.
      const journal = { ...entries };
      for (const key of Object.keys(changes)) {
        journal[key] = { before: next[key].before, after: prior[key], pending: changes[key] };
      }
      await save(journal);
      try {
        await send(device, id, changes);
      } catch (error) {
        try {
          await identify(device, id);
          const actual = await fieldsFor(device, Object.keys(changes));
          const rollback = {};
          for (const k of Object.keys(changes)) {
            if (actual[k].current === changes[k]) rollback[k] = prior[k];
            else if (actual[k].current !== prior[k]) fail('CONTROL_CONFLICT');
          }
          if (Object.keys(rollback).length) await send(device, id, rollback);
          await save(entries);
        } catch {
          fail('CONTROL_RECOVER');
        }
        fail('CONTROL_ROLLBACK');
      }
    }
    for (const k of Object.keys(target)) if (next[k]?.before === target[k]) delete next[k];
    await save(next);
    return { entries: next, changes };
  }
  async function shutdown() {
    closing = true;
    await active?.catch(() => {});
    const failed = [];
    for (const [id, device] of sessions) {
      try {
        await operate('restore', device, { id });
      } catch {
        failed.push(id);
      }
    }
    return failed.length;
  }
  return {
    run,
    shutdown,
    get writing() {
      return writing;
    },
  };
}
module.exports = { createControl, controls };
