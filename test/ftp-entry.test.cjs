'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {modifiedTime,entryData}=require('../src/files/ftp-entry.cjs');

test('MLSD dates are exact and usable for date sorting',()=>{
  assert.deepEqual(modifiedTime({modifiedAt:new Date('2026-10-27T11:45:00Z')}),{modifiedAt:'2026-10-27T11:45:00.000Z',datePrecision:'exact'});
});
test('LIST Unix and DOS dates are usable but marked approximate',()=>{
  const now=new Date('2026-10-28T10:00:00Z');
  assert.deepEqual(modifiedTime({rawModifiedAt:'Oct 27 12:30'},now),{modifiedAt:'2026-10-27T12:30:00.000Z',datePrecision:'approximate'});
  assert.deepEqual(modifiedTime({rawModifiedAt:'Dec 29 14:30'},now),{modifiedAt:'2025-12-29T14:30:00.000Z',datePrecision:'approximate'});
  assert.deepEqual(modifiedTime({rawModifiedAt:'10-27-26 12:30PM'},now),{modifiedAt:'2026-10-27T12:30:00.000Z',datePrecision:'approximate'});
  assert.deepEqual(modifiedTime({rawModifiedAt:'Oct 27 2024'},now),{modifiedAt:'2024-10-27T00:00:00.000Z',datePrecision:'approximate'});
});
test('invalid or unavailable FTP dates stay unknown',()=>{
  for(const raw of ['', 'Feb 31 2026', 'garbage']) assert.deepEqual(modifiedTime({rawModifiedAt:raw}),{modifiedAt:null,datePrecision:'unknown'});
  assert.deepEqual(entryData({name:'test.d64',isDirectory:false,size:123}),{name:'test.d64',directory:false,size:123,modifiedAt:null,datePrecision:'unknown'});
});
