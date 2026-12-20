'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {sidLightHeader, restoreSidLightRouting, releaseStereoSidRouting} = require('../src/sid/sid-light-routing.cjs');

function header(format = 'PSID', version = 2) {
  const dataOffset = version === 1 ? 0x76 : 0x7c;
  const data = Buffer.alloc(dataOffset);
  data.write(format);
  data.writeUInt16BE(version, 4);
  data.writeUInt16BE(dataOffset, 6);
  data.writeUInt16BE(3, 0x0e);
  data.writeUInt16BE(1, 0x10);
  return data;
}

test('identifies PSID v1 and v2–v4, and RSID v2–v4 including BASIC', () => {
  for (const format of ['PSID', 'RSID']) {
    for (let version = format === 'PSID' ? 1 : 2; version <= 4; version++) {
      const data = header(format, version);
      if (format === 'RSID') data[0x77] = 2;
      assert.deepEqual(sidLightHeader(data), {format, version, sidCount: 1});
      assert.deepEqual(sidLightHeader(Buffer.concat([data, Buffer.alloc(20, 0xe0)])), {format, version, sidCount: 1});
    }
  }
});

test('rejects unknown, incomplete, three-chip, MUS/STR, and malformed headers', () => {
  for (const data of [null, [], Buffer.alloc(0x7c), header('RSID', 1), header('PSID', 5), header().subarray(0, 0x7b)]) {
    assert.equal(sidLightHeader(data), null);
  }
  for (const [format, version, offset, byte] of [
    ['PSID', 2, 0x07, 0x76], ['PSID', 2, 0x0f, 0], ['PSID', 2, 0x0e, 2],
    ['PSID', 2, 0x11, 0], ['PSID', 2, 0x11, 4], ['PSID', 2, 0x77, 1],
    ['PSID', 2, 0x77, 2], ['PSID', 3, 0x77, 0x40], ['PSID', 2, 0x7a, 0x42],
    ['PSID', 3, 0x7a, 0x43], ['PSID', 4, 0x7b, 0xe0], ['RSID', 4, 0x7b, 0xe0],
    ['RSID', 2, 9, 1], ['RSID', 2, 0x0d, 1], ['RSID', 2, 0x13, 1]
  ]) {
    const data = header(format, version);
    data[offset] = byte;
    assert.equal(sidLightHeader(data), null, JSON.stringify([format, version, offset, byte]));
  }
});

test('uses the second chip address from the v3/v4 file header, including the I/O ranges', () => {
  for (const format of ['PSID','RSID']) {
    for (const version of [3,4]) {
      const data = header(format, version);
      data[0x77] = 0x54; // PAL, two 6581 chips, as in Stereotest.
      for (const [offset,address] of [[0x42,'$D420'],[0x50,'$D500'],[0x7e,'$D7E0'],[0xe0,'$DE00'],[0xfe,'$DFE0']]) {
        data[0x7a] = offset;
        assert.deepEqual(sidLightHeader(data), {format, version, sidCount:2, secondAddress:address});
      }
      for (const offset of [0x40,0x41,0x43,0x80,0xde,0xff]) {
        data[0x7a] = offset;
        assert.equal(sidLightHeader(data), null);
      }
    }
  }
});

function device() {
  const mode = {'LedStrip Mode': 'SID Music', 'LedStrip SID Select': 'UltiSID1-A'};
  const info = {product: 'C64 Ultimate', firmware_version: '1.2.1', unique_id:'actual-device'};
  const values = {
    'U64 Specific Settings': {'SID Player Autoconfig': 'Enabled'},
    'SID Sockets Configuration': {
      'SID Socket 1': 'Enabled', 'SID Socket 2': 'Enabled',
      'SID Detected Socket 1': 'ARMSID', 'SID Detected Socket 2': 'ARMSID'
    },
    'LED Strip Settings': {...mode},
    'Keyboard Lighting': {...mode},
    'SID Addressing': {
      'SID Socket 1 Address': '$D400', 'SID Socket 2 Address': '$D400',
      'UltiSID 1 Address': '$D400', 'UltiSID 2 Address': '$D400',
      'Ext DualSID Range Split': 'Off', 'UltiSID Range Split': 'Off', 'Auto Address Mirroring': 'Enabled'
    }
  };
  const calls = [];
  return {
    origin:'http://ultimate', info, values, calls,
    writes() {return calls.filter(call => call.method !== 'GET');},
    async request(path, {method = 'GET', body} = {}) {
      calls.push({path, method});
      if (path === 'info') return info;
      const url = new URL(path, 'http://ultimate/');
      const [, endpoint, cat, item] = url.pathname.split('/').map(decodeURIComponent);
      assert.equal(endpoint, 'configs');
      if (method === 'POST' && path === 'configs') {
        for (const [section,fields] of Object.entries(JSON.parse(body))) Object.assign(values[section],fields);
        return {};
      }
      assert.ok(Object.hasOwn(values, cat));
      if (method === 'PUT') {
        values[cat][item] = url.searchParams.get('value');
        return {};
      }
      if (item) return {[cat]: {[item]: {current: values[cat][item], values:item === 'LedStrip SID Select' ? ['UltiSID1-A','UltiSID1-B','UltiSID2-A','UltiSID2-C'] : ['$D400','$D420','$D500','$DE00','$DFE0']}}};
      return {[cat]: {...values[cat]}};
    }
  };
}

const mono = sidLightHeader(header());
const stereo = {format:'PSID', version:3, sidCount:2, secondAddress:'$D500'};

test('reapplies the existing address only once for both SID Music zones, then reads it back', async () => {
  const c64 = device();
  const before = structuredClone(c64.values);
  const result = await restoreSidLightRouting(c64, mono, 3);
  assert.deepEqual(result, {status: 'restored', source: 'UltiSID1-A', zones: 3});
  const item = 'configs/SID%20Addressing/UltiSID%201%20Address';
  assert.deepEqual(c64.writes(), [{method: 'PUT', path: item + '?value=%24D400'}]);
  assert.deepEqual(c64.calls.slice(-3).map(call => call.path), [item, item + '?value=%24D400', item]);
  assert.deepEqual(c64.values, before);
});

test('honors Studio zone selection and uses the selected UltiSID address', async () => {
  const c64 = device();
  c64.values['Keyboard Lighting']['LedStrip SID Select'] = 'UltiSID2-A';
  const result = await restoreSidLightRouting(c64, mono, 2);
  assert.deepEqual(result, {status: 'restored', source: 'UltiSID2-A', zones: 2});
  assert.doesNotMatch(c64.calls.map(call => call.path).join(' '), /LED%20Strip%20Settings/);
  assert.match(c64.writes()[0].path, /UltiSID%202%20Address/);
  const second = device();
  second.values['LED Strip Settings']['LedStrip Mode'] = 'Programmatic';
  assert.equal((await restoreSidLightRouting(second, mono, 3)).zones, 2);
});

test('skips missing channel evidence or empty zones without contacting the device', async () => {
  const c64 = device();
  for (const [meta, mask] of [[mono, 0], [mono, 4], [null, 3], [{...mono, sidCount: 2}, 3], [{format: 'RSID', version: 1, sidCount: 1}, 3]]) {
    assert.equal((await restoreSidLightRouting(c64, meta, mask)).status, 'skipped');
  }
  assert.deepEqual(c64.calls, []);
});

test('preserves unknown firmware, user light modes, split or alternative chip layouts', async () => {
  for (const mutate of [
    c => {c.info.product = 'Ultimate 64';},
    c => {c.info.firmware_version = '1.2.2';},
    c => {c.values['U64 Specific Settings']['SID Player Autoconfig'] = 'Disabled';},
    c => {c.values['LED Strip Settings']['LedStrip Mode'] = 'Rainbow';},
    c => {c.values['LED Strip Settings']['LedStrip SID Select'] = 'UltiSID1-B';},
    c => {c.values['SID Sockets Configuration']['SID Socket 1'] = 'Disabled'; c.values['SID Sockets Configuration']['SID Detected Socket 2'] = 'None';},
    c => {c.values['SID Addressing']['Ext DualSID Range Split'] = 'A5';},
    c => {c.values['SID Addressing']['UltiSID Range Split'] = '1/2 (A5)';},
    c => {c.values['SID Addressing']['Auto Address Mirroring'] = 'Disabled';},
    ...['SID Socket 1 Address', 'SID Socket 2 Address', 'UltiSID 1 Address', 'UltiSID 2 Address'].map(key =>
      c => {c.values['SID Addressing'][key] = '$D420';}),
    c => {delete c.values['SID Addressing']['SID Socket 1 Address'];}
  ]) {
    const c64 = device();
    mutate(c64);
    assert.equal((await restoreSidLightRouting(c64, mono, 1)).status, 'skipped');
    assert.deepEqual(c64.writes(), []);
  }
});

test('does not overwrite a changed value and reports a failed write or readback without retry', async () => {
  for (const failure of ['before', 'write', 'after']) {
    const c64 = device();
    const request = c64.request;
    c64.request = async (path, options) => {
      if (failure === 'before' && path.includes('Addressing/UltiSID')) c64.values['SID Addressing']['UltiSID 1 Address'] = '$D420';
      const result = await request(path, options);
      if (options?.method === 'PUT') {
        if (failure === 'write') throw Error('HTTP 503');
        c64.values['SID Addressing']['UltiSID 1 Address'] = '$D420';
      }
      return result;
    };
    const result = await restoreSidLightRouting(c64, mono, 3);
    assert.equal(result.status, failure === 'before' ? 'skipped' : 'error');
    assert.equal(c64.writes().length, failure === 'before' ? 0 : 1);
    assert.equal(result.reason, {before: 'address-changed', write: 'device-request', after: 'address-readback'}[failure]);
  }
});

test('case shadows socket 1 and keyboard shadows socket 2, restoring all three changes after an IP change', async () => {
  const c64 = device(), before = structuredClone(c64.values);
  let saved;
  const result = await restoreSidLightRouting(c64, stereo, 3, async record => {
    assert.deepEqual(c64.writes(), []);
    saved = record;
  });
  assert.deepEqual(saved.changes, [
    {category:'SID Addressing', key:'SID Socket 2 Address', before:'$D400', after:'$D500'},
    {category:'SID Addressing', key:'UltiSID 2 Address', before:'$D400', after:'$D500'},
    {category:'Keyboard Lighting', key:'LedStrip SID Select', before:'UltiSID1-A', after:'UltiSID2-A'}
  ]);
  assert.deepEqual(result, {status:'restored', sources:{'LED Strip Settings':'UltiSID1-A','Keyboard Lighting':'UltiSID2-A'}, zones:3, secondAddress:'$D500'});
  const expected = structuredClone(before);
  expected['SID Addressing']['SID Socket 2 Address'] = '$D500';
  expected['SID Addressing']['UltiSID 2 Address'] = '$D500';
  expected['Keyboard Lighting']['LedStrip SID Select'] = 'UltiSID2-A';
  assert.deepEqual(c64.values, expected);
  assert.equal(c64.writes().length, 1);
  assert.doesNotMatch(c64.calls.map(call => call.path).join(' '), /Mixer|flash/i);
  c64.origin = 'http://ultimate-new.local';
  assert.deepEqual(await releaseStereoSidRouting(c64,saved), {status:'released', changed:true});
  assert.deepEqual(c64.values, before);
  await releaseStereoSidRouting(c64,saved);
  assert.equal(c64.writes().length, 2);
});

test('respects a statically matched second socket and an UltiSID monitoring that second SID', async () => {
  const c64 = device();
  c64.values['Keyboard Lighting']['LedStrip SID Select'] = 'UltiSID2-A';
  c64.values['SID Addressing']['UltiSID 2 Address'] = '$D500';
  c64.values['SID Addressing']['SID Socket 2 Address'] = '$D500';
  const before = structuredClone(c64.values);
  const result = await restoreSidLightRouting(c64, stereo, 2);
  assert.equal(result.status,'restored');
  assert.equal(result.sources['Keyboard Lighting'],'UltiSID2-A');
  assert.deepEqual(c64.values, before);
  assert.equal(c64.writes().length, 1);
});

test('stereo requires two active ARMSIDs, supported address choices and a durable backup before changing settings', async () => {
  for (const failure of ['missing-arm','split','different-socket','unknown-id','journal','no-choices','address-not-offered','no-backup']) {
    const c64 = device();
    const layout = c64.values['SID Addressing'];
    if (failure === 'missing-arm') c64.values['SID Sockets Configuration']['SID Detected Socket 2'] = '6581';
    if (failure === 'split') layout['Ext DualSID Range Split'] = 'A5';
    if (failure === 'different-socket') layout['SID Socket 1 Address'] = '$DE00';
    if (failure === 'unknown-id') c64.info.unique_id = '';
    if (failure === 'no-choices' || failure === 'address-not-offered') {
      const request = c64.request;
      c64.request = async (path,options) => {
        const reply = await request(path,options);
        const item = reply['SID Addressing']?.['SID Socket 2 Address'];
        if (typeof item === 'object') item.values = failure === 'no-choices' ? undefined : ['$D400'];
        return reply;
      };
    }
    let remembered = 0;
    const remember = async () => { remembered++; if (failure === 'journal') throw Error('disk full'); };
    const result = await restoreSidLightRouting(c64, stereo, 3, failure === 'no-backup' ? undefined : remember);
    assert.notEqual(result.status, 'restored', failure);
    assert.equal(remembered, failure === 'journal' ? 1 : 0, failure);
    assert.deepEqual(c64.writes(), [], failure);
  }
});

test('releasing an ambiguous applied write honors changed user settings and device identity', async () => {
  const c64 = device(), config = c64.values['SID Addressing'];
  let record;
  const request = c64.request;
  c64.request = async (path,options) => {
    const result = await request(path,options);
    if (options?.method === 'POST') throw Error('timeout after write');
    return result;
  };
  assert.equal((await restoreSidLightRouting(c64, stereo, 3, r => {record = r;})).status, 'error');
  assert.equal(config['SID Socket 2 Address'], '$D500');
  c64.request = request;
  c64.info.unique_id = 'another-device';
  assert.deepEqual(await releaseStereoSidRouting(c64,record), {status:'skipped', reason:'different-device'});
  c64.info.unique_id = record.deviceId;
  config['SID Socket 2 Address'] = '$DE00';
  const outcome = await releaseStereoSidRouting(c64,record);
  assert.equal(outcome.status,'released');
  assert.equal(outcome.reapply.changes.length,2);
  assert.equal(config['SID Socket 2 Address'], '$DE00');
  assert.equal(config['UltiSID 2 Address'], '$D400');
  assert.equal(c64.values['Keyboard Lighting']['LedStrip SID Select'],'UltiSID1-A');
  await releaseStereoSidRouting(c64,outcome.reapply,{resume:true});
  assert.equal(config['SID Socket 2 Address'], '$DE00');
  assert.equal(config['UltiSID 2 Address'], '$D500');
});

test('release a 3.20.2 journal without touching either light source',async()=>{
  const c64=device();
  c64.values['SID Addressing']['SID Socket 2 Address']='$D500';
  const record={origin:c64.origin,deviceId:c64.info.unique_id,previousAddress:'$D400',appliedAddress:'$D500'};
  assert.equal((await releaseStereoSidRouting(c64,record)).status,'released');
  assert.equal(c64.values['SID Addressing']['SID Socket 2 Address'],'$D400');
  assert.equal(c64.writes().length,1);
});

test('each enabled zone selects its own chip even when its previous selection was reversed',async()=>{
  for (const bit of [1,2]) {
    const c64=device(), v=c64.values;
    v['LED Strip Settings']['LedStrip SID Select']='UltiSID2-C';
    v['Keyboard Lighting']['LedStrip SID Select']='UltiSID1-B';
    v['SID Addressing']['UltiSID 1 Address']='$D500';
    const before=structuredClone(v);
    let backup;
    const r=await restoreSidLightRouting(c64,stereo,bit,saved=>{backup=saved;});
    assert.equal(r.status,'restored');
    assert.equal(v['LED Strip Settings']['LedStrip SID Select'],bit===1?'UltiSID1-A':'UltiSID2-C');
    assert.equal(v['Keyboard Lighting']['LedStrip SID Select'],bit===2?'UltiSID2-A':'UltiSID1-B');
    assert.equal(v['SID Addressing']['UltiSID 1 Address'],bit===1?'$D400':'$D500');
    assert.equal(v['SID Addressing']['UltiSID 2 Address'],bit===2?'$D500':'$D400');
    await releaseStereoSidRouting(c64,backup);
    assert.deepEqual(v,before);
  }
});
