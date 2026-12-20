'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {createStereoSidStorage, createStereoSidSession} = require('../src/sid/stereo-sid-session.cjs');

const first = {
  deviceId:'bb100001', origin:'http://192.0.2.64',
  previousAddress:'$D400', appliedAddress:'$D500'
};
const second = {
  deviceId:'bb100002', origin:'http://192.0.2.65',
  previousAddress:'$D400', appliedAddress:'$D420'
};

async function tempDirectory(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'stereo-sid-session-'));
  t.after(() => fs.rm(dir, {recursive:true, force:true}));
  return dir;
}

function device(origin, id) {
  const calls = [];
  return {origin, calls, async request(route) {
    calls.push(route);
    assert.equal(route, 'info');
    return {unique_id:id, product:'C64 Ultimate', firmware_version:'1.2.1'};
  }};
}

test('resuming with an empty journal makes no device request', async t => {
  const storage = createStereoSidStorage(await tempDirectory(t));
  const session = createStereoSidSession(storage, () => assert.fail('Unexpected release'));
  const target = device(first.origin, first.deviceId);
  await session.beforeRunner(target);
  assert.deepEqual(target.calls, []);
});

test('the journal survives reopening and only the matched device is released after an IP change', async t => {
  const dir = await tempDirectory(t);
  const saved = createStereoSidSession(createStereoSidStorage(dir));
  await saved.remember(first);
  await saved.remember(second);

  const storage = createStereoSidStorage(dir);
  assert.deepEqual((await storage.list()).map(r => r.deviceId).sort(), [first.deviceId, second.deviceId]);
  const moved = device('http://192.0.2.99', first.deviceId);
  const releases = [];
  const reopened = createStereoSidSession(storage, async (target, record) => {
    assert.equal(target.origin, moved.origin);
    assert.equal(record.deviceId, first.deviceId);
    assert.equal(record.previousAddress, '$D400');
    assert.equal(record.appliedAddress, '$D500');
    releases.push(record.deviceId);
    return {status:'released'};
  });
  await reopened.beforeRunner(moved);
  assert.deepEqual(releases, [first.deviceId]);
  assert.deepEqual((await storage.list()).map(r => r.deviceId), [second.deviceId]);
});

test('a different Ultimate at the original address cannot receive the former owner’s settings', async t => {
  const storage = createStereoSidStorage(await tempDirectory(t));
  const target = device(first.origin, 'bb1000ff');
  let releases = 0;
  const session = createStereoSidSession(storage, async () => { releases++; return {status:'released'}; });
  await session.remember(first);
  await session.beforeRunner(target).catch(() => {});
  assert.ok(target.calls.includes('info'));
  assert.equal(releases, 0);
  assert.deepEqual((await storage.list()).map(r => r.deviceId), [first.deviceId]);
});

test('overlapping starts cannot overwrite the address needed to restore the same Ultimate', async t => {
  const storage = createStereoSidStorage(await tempDirectory(t));
  const session = createStereoSidSession(storage);
  const next = {...first, previousAddress:'$D500', appliedAddress:'$D420'};
  const outcomes = await Promise.allSettled([session.remember(first), session.remember(next)]);
  assert.deepEqual(outcomes.map(result => result.status), ['fulfilled','rejected']);
  const [saved] = await storage.list();
  assert.equal(saved.previousAddress, '$D400');
  assert.equal(saved.appliedAddress, '$D500');
});

test('retains the original record through an unconfirmed release, then accepts a user-changed address', async t => {
  const dir = await tempDirectory(t);
  const storage = createStereoSidStorage(dir);
  const target = device(first.origin, first.deviceId);
  const outcomes = [
    {status:'error', reason:'address-readback'},
    {status:'skipped', reason:'unsupported-firmware'},
    {status:'skipped', reason:'user-changed-address'}
  ];
  const session = createStereoSidSession(storage, async () => outcomes.shift());
  await session.remember(first);
  for (let i = 0; i < 2; i++) {
    await assert.rejects(session.beforeRunner(target));
    const records = await createStereoSidStorage(dir).list();
    assert.equal(records.length, 1);
    assert.equal(records[0].previousAddress, first.previousAddress);
    assert.equal(records[0].appliedAddress, first.appliedAddress);
  }
  await session.beforeRunner(target);
  assert.deepEqual(await storage.list(), []);
  assert.equal(outcomes.length, 0);
});
