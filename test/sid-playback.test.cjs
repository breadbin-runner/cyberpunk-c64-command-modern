'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createSidPlayback} = require('../src/sid/sid-playback.cjs');
const {createStereoSidSession} = require('../src/sid/stereo-sid-session.cjs');

const request = {url:'http://ultimate.local/v1/runners:sidplay', method:'POST', studioLightZones:3};
const reply = {status:200, body:Buffer.from('{"errors":[]}')};

test('a SID runner completes immediately, the next runner waits for the first lighting job', async () => {
  const sent = [], results = [];
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const handle = createSidPlayback(async (origin, task) => {
    assert.equal(origin, 'http://ultimate.local');
    await hold;
    return task();
  }, result => results.push(result));
  const services = {async handleRequest(req) { sent.push(req.url); return reply; }};
  assert.equal(await handle(services, request), reply);
  const next = {...request, url:'http://ultimate.local/v1/runners:run_prg'};
  const starting = handle(services, next);
  await handle(services, {...next, url:'http://other.local/v1/runners:run_prg'});
  assert.equal(sent.includes(next.url), false);
  release();
  assert.equal(await starting, reply);
  assert.equal(sent.at(-1), next.url);
  assert.deepEqual(results, [{status:'skipped',reason:'unsupported-sid-header'}]);
});

test('failed runners, malformed replies and no opt-in bypass lighting entirely', async () => {
  let tasks = 0, calls = 0;
  const handle = createSidPlayback(() => { tasks++; }, () => {});
  for (const [result, zones] of [[{...reply, status:500}, 3], [{...reply, body:Buffer.from('{"errors":["failed"]}')}, 3],
      [{...reply, body:Buffer.from('html')}, 3], [reply, 0]]) {
    const services = {async handleRequest() { calls++; return result; }};
    assert.equal(await handle(services, {...request, studioLightZones:zones}), result);
  }
  assert.equal(tasks, 0);
  assert.equal(calls, 4);
});

function sidFixture(twoArmsids) {
  const mono = Buffer.alloc(126);
  mono.write('PSID');
  mono.writeUInt16BE(2, 4);
  mono.writeUInt16BE(124, 6);
  mono.writeUInt16BE(1, 14);
  mono.writeUInt16BE(1, 16);
  const stereo = Buffer.from(mono);
  stereo.writeUInt16BE(3, 4);
  stereo[0x7a] = 0x50;
  const light = {'LedStrip Mode':'SID Music', 'LedStrip SID Select':'UltiSID1-A'};
  const config = {
    'U64 Specific Settings':{'SID Player Autoconfig':'Enabled'},
    'LED Strip Settings':{...light}, 'Keyboard Lighting':{...light},
    'SID Sockets Configuration':{'SID Socket 1':'Enabled', 'SID Detected Socket 1':'ARMSID',
      'SID Socket 2':twoArmsids ? 'Enabled' : 'Disabled', 'SID Detected Socket 2':twoArmsids ? 'ARMSID' : 'None'},
    'SID Addressing':{'SID Socket 1 Address':'$D400','SID Socket 2 Address':'$D400','UltiSID 1 Address':'$D400',
      'UltiSID 2 Address':'$D400','Ext DualSID Range Split':'Off','UltiSID Range Split':'Off','Auto Address Mirroring':'Enabled'}
  };
  const events = [];
  const services = {async handleRequest(req) {
    const url = new URL(req.url);
    assert.equal(req.headers['x-password'], 'fixture');
    if (url.pathname === '/v1/runners:sidplay') {
      events.push(req.body === mono ? 'mono' : 'stereo');
      return reply;
    }
    if (url.pathname === '/v1/runners:run_prg') {
      events.push('prg');
      return reply;
    }
    let response;
    const [,,route,category,field] = decodeURIComponent(url.pathname).split('/');
    if (route === 'info') response = {product:'C64 Ultimate', firmware_version:'1.2.1', unique_id:'actual-device'};
    else if (req.method === 'POST' && route === 'configs') {
      const patch=JSON.parse(Buffer.from(req.body).toString());
      for (const [key, fields] of Object.entries(patch)) Object.assign(config[key], fields);
      events.push('split=' + config['SID Addressing']['UltiSID 2 Address'] + '/' + config['Keyboard Lighting']['LedStrip SID Select']);
      response={};
    } else if (req.method === 'PUT') {
      assert.equal(category, 'SID Addressing');
      const value = url.searchParams.get('value');
      events.push(field + '=' + value);
      config[category][field] = value;
      response = {};
    } else response = {[category]:field ? {[field]:{current:config[category][field], values:field === 'LedStrip SID Select' ? ['UltiSID1-A','UltiSID2-A'] : ['$D400','$D500']}} : config[category]};
    return {status:200, body:Buffer.from(JSON.stringify(response))};
  }};
  return {services, events, mono, stereo, config, base:{...request, headers:{'x-password':'fixture'}}};
}

test('a queued stereo tune with only one ARMSID keeps its firmware routing after mono playback', async () => {
  const {services, events, mono, stereo, base} = sidFixture(false);
  let resolveStereo;
  const skipped = new Promise(resolve => { resolveStereo = resolve; });
  const handle = createSidPlayback((_origin, task) => task(), result => {
    if (result.status === 'skipped') resolveStereo(result.reason);
  });
  await Promise.all([handle(services, {...base, body:mono}), handle(services, {...base, body:stereo})]);
  assert.equal(await skipped, 'stereo-requires-two-armsids');
  assert.deepEqual(events, ['mono','UltiSID 1 Address=$D400','stereo']);
});

test('a rejected replacement resumes both ARMSIDs before a queued PRG releases socket 2', async () => {
  const {services, events, stereo, base, config} = sidFixture(true);
  let record = null;
  const session = createStereoSidSession({
    async list() { return record ? [record] : []; },
    async put(value) { assert.equal(record,null); record = value; events.push('journal saved'); },
    async remove(value) { assert.deepEqual(value,record); record = null; events.push('journal cleared'); }
  });
  let notified;
  const result = new Promise(resolve => { notified = resolve; });
  const handle = createSidPlayback((_origin, task) => task(), notified, session);
  assert.equal(await handle(services, {...base, body:stereo}),reply);
  assert.deepEqual(await result, {status:'restored', sources:{'LED Strip Settings':'UltiSID1-A','Keyboard Lighting':'UltiSID2-A'}, zones:3, secondAddress:'$D500'});
  assert.equal(config['SID Addressing']['SID Socket 1 Address'],'$D400');
  assert.equal(config['SID Addressing']['SID Socket 2 Address'],'$D500');
  assert.equal(record.changes.length,3);
  assert.equal(record.deviceId,'actual-device');
  const missing = {...base,method:'PUT',url:'http://ultimate.local/v1/runners:run_prg?file=%2Fmissing.prg'};
  const rejected = {status:404,body:Buffer.from('{"errors":["File not found"]}')};
  const send = services.handleRequest;
  services.handleRequest = async req => {
    if (req.url !== missing.url) return send(req);
    assert.equal(record,null);
    assert.equal(config['SID Addressing']['SID Socket 2 Address'],'$D400');
    events.push('missing PRG refused');
    return rejected;
  };
  const failing = handle(services,missing);
  const queued = handle(services,{...base,url:'http://ultimate.local/v1/runners:run_prg',body:Buffer.from([1,8])});
  assert.equal(await failing,rejected);
  assert.equal(await queued,reply);
  assert.equal(record,null);
  assert.equal(config['SID Addressing']['SID Socket 2 Address'],'$D400');
  assert.deepEqual(events,[
    'stereo','journal saved','split=$D500/UltiSID2-A',
    'split=$D400/UltiSID1-A','journal cleared','missing PRG refused',
    'journal saved','split=$D500/UltiSID2-A','split=$D400/UltiSID1-A','journal cleared','prg'
  ]);
});
