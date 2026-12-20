'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {parseArchiveDrop,MAX_FILES,MAX_BYTES}=require('../src/windows/native-archive-drop.cjs');

test('Windows Shell copy payload carries the real disk bytes and disk filename',()=>{
  const sample=Buffer.alloc(174848);sample[0]=0x43;sample[1]=0x36;
  const result=parseArchiveDrop(JSON.stringify({type:'files',files:[{name:'DUMMY-B.d64',data:sample.toString('base64')}]}));
  assert.equal(result.files[0].name,'DUMMY-B.d64');
  const bytes=Buffer.from(result.files[0].data,'base64');
  assert.equal(bytes.length,174848);
  assert.deepEqual([...bytes.slice(0,2)],[0x43,0x36]);
});

test('Windows Shell copy rejects unsafe names, malformed bytes and oversized batches',()=>{
  const file={name:'test.d64',data:Buffer.from('a').toString('base64')};
  for(const name of ['../bad.d64','C:\\bad.d64','evil.txt','bad\nname.d64'])
    assert.throws(()=>parseArchiveDrop(JSON.stringify({type:'files',files:[{...file,name}]})));
  for(const data of ['!!!','YQ','YQ==junk',''])
    assert.throws(()=>parseArchiveDrop(JSON.stringify({type:'files',files:[{...file,data}]})));
  assert.throws(()=>parseArchiveDrop(JSON.stringify({type:'files',files:Array(MAX_FILES+1).fill(file)})));
  assert.throws(()=>parseArchiveDrop(JSON.stringify({type:'files',files:[{...file,data:Buffer.alloc(MAX_BYTES+1).toString('base64')}]})));
});
