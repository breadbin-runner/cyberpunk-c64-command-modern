'use strict';
const FirmwareSupport = require('./firmware-support.cjs');
const { createHash } = require('node:crypto');
const { identifyJiffyRom, parseJiffyRoms } = require('./jiffy-roms.cjs');

const MACHINE = 'C64 and Cartridge Settings',
  KERNAL = 'Kernal ROM',
  DOS = 'ROM for 1541 mode';
const builtIn = '83c60d47047d7beab8e5b7bf6f67f80daa088b7a6a27de0d7e016f6484042721';
const stockDrive = 'd1d45afb46fd4e2b48d93ca367b889d75654a3b7acf73044e51f6d880c09369e';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const errorText = {
  'unsupported-device': 'This machine does not report a supported Ultimate identity.',
  'unsupported-config': 'The Ultimate does not report the required ROM settings.',
  'device-changed': 'The connected Ultimate has changed. Refresh its status.',
  'stale-selection': 'The ROM selection has changed. Refresh its status.',
  'missing-kernal': 'Import the original JiffyDOS C64 KERNAL.',
  'missing-drive': 'Import the JiffyDOS ROM for the emulated 1541.',
  'unknown-kernal': 'The running C64 KERNAL could not be matched to its setting.',
  'unknown-drive': 'The running drive ROM could not be matched to its setting.',
  'no-restore': 'The previous ROM selection could not be verified.',
  'verify-failed': 'The Ultimate did not confirm the requested ROM selection.',
  'rollback-pending': 'The interrupted ROM change needs to be restored. Reconnect to the same Ultimate.',
  'transfer-failed': 'The copied ROM did not match the original file.',
};
function fail(code) {
  return Object.assign(Error(errorText[code] || code), { code });
}
const selectable = (f, role) => f.role === role && f.name.length <= (role === 'kernal' ? 30 : 32);
const safeName = name =>
  typeof name === 'string' &&
  name !== '.' &&
  name !== '..' &&
  name.length > 0 &&
  name.length <= 255 &&
  !/[\\/\x00-\x1f\x7f]/.test(name);
const driveGroup = id => 'Drive ' + id.toUpperCase() + ' Settings';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function deviceInfo(device) {
  const data = await device.request('info');
  if (
    !/(?:C64 Ultimate|Ultimate 64)/i.test(data?.product || '') ||
    typeof data.unique_id !== 'string' ||
    !data.unique_id.trim()
  )
    throw fail('unsupported-device');
  // A file-based ROM match alone must not authorize a write on untested firmware.
  if (!FirmwareSupport.supports('jiffy', data.firmware_version))
    throw Object.assign(
      Error(FirmwareSupport.message('jiffy', data.firmware_version, require('../i18n/runtime.cjs').text)),
      { code: 'unsupported-firmware' }
    );
  return data;
}
const identity = async device => (await deviceInfo(device)).unique_id;
async function field(device, category, key) {
  const data = await device.request(
    'configs/' + encodeURIComponent(category) + '/' + encodeURIComponent(key)
  );
  const item = data?.[category]?.[key];
  if (typeof item?.current !== 'string' || typeof item?.default !== 'string')
    throw fail('unsupported-config');
  return item;
}
function validKernal(bytes) {
  if (bytes.length !== 8192) return false;
  // KERNAL jump table and RESET vector distinguish a ROM from the underlying RAM.
  for (const i of [0x1f81, 0x1f84, 0x1f87, 0x1f8a]) if (bytes[i] !== 0x4c) return false;
  return bytes.readUInt16LE(0x1ffc) >= 0xe000;
}
function sameFile(a, b) {
  return typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
}
function ref(name, digest) {
  return { name, digest };
}

function createJiffyController({
  readRecord,
  writeRecord,
  verifyDelayMs = 250,
  identify = identifyJiffyRom,
  parse = parseJiffyRoms,
}) {
  let queue = Promise.resolve();
  async function inspect(device, deviceId) {
    const unit = await deviceInfo(device);
    if (unit.unique_id !== deviceId) throw fail('device-changed');
    const testedBuiltin =
      unit.product === 'C64 Ultimate' &&
      FirmwareSupport.supports('jiffy', unit.firmware_version) &&
      String(unit.core_version) === '1.50';
    const record = (await readRecord(deviceId)) || {};
    const k = await field(device, MACHINE, KERNAL);
    const list = await device.listRoms();
    const files = [];
    for (const entry of list) {
      if (entry.directory || !safeName(entry.name) || ![8192, 16384, 32768].includes(Number(entry.size)))
        continue;
      const bytes = Buffer.from(await device.readRom(entry.name));
      if (bytes.length !== Number(entry.size)) throw fail('transfer-failed');
      files.push({ name: entry.name, size: bytes.length, digest: hash(bytes), role: identify(bytes) });
    }
    const lookup = name => files.find(f => sameFile(f.name, name));
    const runtime = Buffer.from(await device.readMemory('e000', 8192));
    const runtimeHash = hash(runtime),
      currentFile = lookup(k.current);
    const kernelVerified = k.current
      ? currentFile?.size === 8192 && currentFile.digest === runtimeHash
      : runtimeHash === builtIn || (validKernal(runtime) && runtimeHash === record.off?.kernal?.digest);
    const kernal = {
      setting: k.current,
      current: ref(k.current, runtimeHash),
      on: identify(runtime) === 'kernal',
      verified: kernelVerified,
    };
    // An explicitly selected, already running custom ROM is the user's off-profile.
    // A factory blank name on the C64 Ultimate selects its built-in KERNAL.
    const restoredKernel = record.off?.kernal;
    const canRestoreKernel = r =>
      r &&
      ((r.name === '' && r.digest === builtIn && testedBuiltin) ||
        (lookup(r.name)?.size === 8192 && lookup(r.name).digest === r.digest && !lookup(r.name).role));
    const factoryKernel = lookup(k.default);
    let defaultKernel = k.default === '' && testedBuiltin ? ref('', builtIn) : null;
    if (factoryKernel?.size === 8192 && !factoryKernel.role)
      defaultKernel = ref(factoryKernel.name, factoryKernel.digest);
    kernal.off =
      !kernal.on && kernelVerified
        ? kernal.current
        : restoredKernel
          ? canRestoreKernel(restoredKernel)
            ? restoredKernel
            : null
          : defaultKernel;
    const targetKernel =
      files.find(f => selectable(f, 'kernal') && sameFile(f.name, k.current)) ||
      files.find(f => selectable(f, 'kernal'));
    kernal.target = targetKernel && ref(targetKernel.name, targetKernel.digest);

    const response = await device.request('drives');
    if (!Array.isArray(response?.drives)) throw fail('unsupported-config');
    const drives = [];
    for (const entry of response.drives) {
      for (const id of ['a', 'b']) {
        const live = entry[id];
        if (!live?.enabled || !/^1541(?:\s*[- ]?II)?$/i.test(live.type)) continue;
        const setting = await field(device, driveGroup(id), DOS);
        const file = lookup(setting.current);
        const config = (await device.request('configs/' + encodeURIComponent(driveGroup(id))))?.[
          driveGroup(id)
        ];
        const sameMode = config?.['Drive Type'] === live.type && config?.Drive === 'Enabled';
        const verified =
          sameMode && !!file && [16384, 32768].includes(file.size) && sameFile(file.name, live.rom);
        const current = ref(setting.current, file?.digest);
        const on = file?.role === 'drive';
        const saved = record.off?.drives?.[id];
        const savedFile = lookup(saved?.name);
        const factory = lookup(setting.default);
        const previous =
          saved &&
          savedFile &&
          [16384, 32768].includes(savedFile.size) &&
          !savedFile.role &&
          savedFile.digest === saved.digest
            ? saved
            : null;
        const fallback = factory?.digest === stockDrive ? ref(factory.name, factory.digest) : null;
        const target =
          files.find(f => selectable(f, 'drive') && sameFile(f.name, setting.current)) ||
          files.find(f => selectable(f, 'drive'));
        drives.push({
          id,
          bus: live.bus_id,
          current,
          on,
          verified,
          off: !on && verified ? current : saved ? previous : fallback,
          target: target && ref(target.name, target.digest),
          image: live.image_file || '',
          path: live.image_path || '',
        });
      }
    }
    const components = [kernal, ...drives];
    const on = components.filter(c => c.on).length;
    let reason = null;
    if (!kernal.verified) reason = 'unknown-kernal';
    else if (drives.some(d => !d.verified)) reason = 'unknown-drive';
    else if (components.some(c => !c.off)) reason = 'no-restore';
    const missing = !kernal.target ? 'missing-kernal' : drives.some(d => !d.target) ? 'missing-drive' : null;
    const valid = !reason;
    const state = !valid
      ? 'unknown'
      : on === components.length
        ? 'on'
        : on
          ? 'partial'
          : missing
            ? 'unconfigured'
            : 'off';
    const canEnable = valid && !missing && on < components.length;
    const canDisable = valid && on > 0;
    const nextAction = record.pending
      ? 'disable'
      : canEnable
        ? 'enable'
        : canDisable
          ? 'disable'
          : valid && missing
            ? 'import'
            : null;
    const summary = prop => ({
      kernal: kernal[prop]?.name,
      drives: drives.map(d => ({ id: d.id, bus: d.bus, rom: d[prop]?.name })),
    });
    const prior = record.pending?.before;
    const recovery = prior
      ? {
          kernal: prior.kernal.name,
          drives: Object.entries(prior.drives).map(([id, r]) => ({
            id,
            rom: r.name,
            bus: prior.participants?.[id]?.bus,
          })),
        }
      : null;
    const revision = hash(
      JSON.stringify([
        deviceId,
        kernal.current,
        kernal.target,
        kernal.off,
        drives.map(d => [d.id, d.current, d.target, d.off, d.bus, d.image, d.path]),
        state,
        record.pending,
      ])
    );
    return {
      record,
      files,
      kernal,
      drives,
      view: {
        deviceId,
        state,
        revision,
        nextAction,
        canEnable: !record.pending && canEnable,
        canDisable: !!record.pending || canDisable,
        canImport: !record.pending,
        kernal: k.current,
        drives: drives.map(d => ({ id: d.id, bus: d.bus, rom: d.current.name })),
        targets: summary('target'),
        originals: summary('off'),
        recovery,
        reason: record.pending ? 'rollback-pending' : reason || missing,
      },
    };
  }
  function snapshot(info, prop) {
    return {
      kernal: info.kernal[prop],
      drives: Object.fromEntries(info.drives.map(d => [d.id, d[prop]])),
      participants: Object.fromEntries(
        info.drives.map(d => [d.id, { bus: d.bus, image: d.image, path: d.path }])
      ),
    };
  }
  async function writeAndVerify(device, id, before, after, { rollback = false, onMutation = () => {} } = {}) {
    if ((await identity(device)) !== id) throw fail('device-changed');
    if (
      !after?.kernal ||
      typeof after.kernal.name !== 'string' ||
      (after.kernal.name && !safeName(after.kernal.name))
    )
      throw fail('no-restore');
    const patch = {};
    const live = await device.request('drives');
    const participants = before.participants || {};
    for (const [key, old] of Object.entries(participants)) {
      const drive = live.drives?.find(entry => entry[key])?.[key];
      if (
        !drive?.enabled ||
        !/^1541(?:\s*[- ]?II)?$/i.test(drive.type) ||
        drive.bus_id !== old.bus ||
        (drive.image_file || '') !== old.image ||
        (drive.image_path || '') !== old.path
      )
        throw fail('stale-selection');
    }
    const k = await field(device, MACHINE, KERNAL);
    if (!rollback && !sameFile(k.current, before.kernal.name)) throw fail('stale-selection');
    if (rollback && !sameFile(k.current, before.kernal.name) && !sameFile(k.current, after.kernal.name))
      throw fail('stale-selection');
    if (!sameFile(k.current, after.kernal.name)) patch[MACHINE] = { [KERNAL]: after.kernal.name };
    for (const [key, expected] of Object.entries(after.drives)) {
      if (!['a', 'b'].includes(key) || !expected || !safeName(expected.name)) throw fail('no-restore');
      const group = driveGroup(key),
        d = await field(device, group, DOS);
      if (!sameFile(d.current, before.drives[key]?.name) && !(rollback && sameFile(d.current, expected.name)))
        throw fail('stale-selection');
      if (!sameFile(d.current, expected.name)) patch[group] = { [DOS]: expected.name };
    }
    // A saved journal is a record of bytes, not permission to boot another file
    // later placed under the same name. Validate every target before changing anything.
    const candidates = [after.kernal, ...Object.values(after.drives)];
    if (!rollback) candidates.push(before.kernal, ...Object.values(before.drives));
    const verified = new Map();
    for (const item of candidates) {
      if (item.name === '') {
        if (item.digest !== builtIn) throw fail('no-restore');
        continue;
      }
      if (!safeName(item.name)) throw fail('no-restore');
      if (!verified.has(item.name))
        verified.set(item.name, hash(Buffer.from(await device.readRom(item.name))));
      if (verified.get(item.name) !== item.digest) throw fail('no-restore');
    }
    if ((await identity(device)) !== id) throw fail('device-changed');
    if (Object.keys(patch).length) {
      onMutation();
      await device.request('configs', { method: 'POST', body: JSON.stringify(patch) });
    }
    // A reset alone leaves the previous KERNAL mapped on the C64 Ultimate.
    const activeHash = hash(Buffer.from(await device.readMemory('e000', 8192)));
    if (Object.keys(patch).length || activeHash !== after.kernal.digest) {
      onMutation();
      await device.request('machine:reboot', { method: 'PUT' });
    }
    for (let i = 0; i < 12; i++) {
      if (i) await pause(verifyDelayMs);
      if ((await identity(device)) !== id) throw fail('device-changed');
      const live = await device.request('drives');
      const driveOK = Object.entries(after.drives).every(([key, r]) =>
        live.drives?.some(e => e[key]?.enabled && sameFile(e[key]?.rom, r.name))
      );
      if (!driveOK) continue;
      if (hash(Buffer.from(await device.readMemory('e000', 8192))) !== after.kernal.digest) continue;
      if (!sameFile((await field(device, MACHINE, KERNAL)).current, after.kernal.name)) continue;
      let configOK = true;
      for (const [key, r] of Object.entries(after.drives))
        if (!sameFile((await field(device, driveGroup(key), DOS)).current, r.name)) configOK = false;
      if (configOK) return;
    }
    throw fail('verify-failed');
  }
  async function run(action, device, options = {}) {
    const id = await identity(device);
    if (action !== 'status' && options.deviceId !== id) throw fail('device-changed');
    const info = await inspect(device, id);
    if (action === 'status') return info.view;
    const pending = info.record.pending;
    if (pending) {
      if (action !== 'disable') throw fail('rollback-pending');
      if (options.revision !== info.view.revision) throw fail('stale-selection');
      await writeAndVerify(device, id, pending.after, pending.before, { rollback: true });
      await writeRecord(id, { off: info.record.off });
      return (await inspect(device, id)).view;
    }
    if (action === 'import') {
      const imported = await parse(options.files);
      for (const role of ['kernal', 'drive']) {
        const file = imported[role];
        if (!file || info.files.some(f => selectable(f, role) && f.digest === file.sha256)) continue;
        if ((await identity(device)) !== id) throw fail('device-changed');
        const name = 'jd-' + role + '-' + file.sha256.slice(0, 12) + '.bin';
        if (info.files.some(f => sameFile(f.name, name))) throw fail('transfer-failed');
        await device.putRom(name, file.bytes);
        if (hash(Buffer.from(await device.readRom(name))) !== file.sha256) throw fail('transfer-failed');
      }
      return (await inspect(device, id)).view;
    }
    if (action !== 'enable' && action !== 'disable') throw fail('unsupported-config');
    const enabling = action === 'enable';
    if (info.view.state === (enabling ? 'on' : 'off') || (!enabling && info.view.state === 'unconfigured'))
      return info.view;
    if (options.revision !== info.view.revision) throw fail('stale-selection');
    if (!(enabling ? info.view.canEnable : info.view.canDisable))
      throw fail(info.view.reason || 'unsupported-config');
    const before = snapshot(info, 'current'),
      after = snapshot(info, enabling ? 'target' : 'off'),
      off = snapshot(info, 'off');
    off.drives = { ...info.record.off?.drives, ...off.drives };
    await writeRecord(id, { off, pending: { before, after } });
    let mutated = false;
    try {
      await writeAndVerify(device, id, before, after, {
        onMutation() {
          mutated = true;
        },
      });
      await writeRecord(id, { off });
    } catch (error) {
      if (!mutated) {
        await writeRecord(id, info.record);
        throw error;
      }
      try {
        await writeAndVerify(device, id, after, before, { rollback: true });
        await writeRecord(id, { off: info.record.off });
      } catch {
        throw fail('rollback-pending');
      }
      throw error;
    }
    return (await inspect(device, id)).view;
  }
  return {
    run(action, device, options) {
      const task = queue.then(() => run(action, device, options));
      queue = task.catch(() => {});
      return task;
    },
  };
}
module.exports = { createJiffyController };
