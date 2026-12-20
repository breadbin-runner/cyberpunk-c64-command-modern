'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const art = require('../native/command-os/banner-art.cjs');

const read = file => fs.readFileSync(path.resolve(__dirname,'..',file));

test('Neonhafen boot graphics are present in both PRGs and leave space for the radio catalogue',()=>{
  const os=read('assets/command-os/command-os.prg');
  const radio=read('weltradio/WELTRADIO-TEST.prg');
  assert.equal(art.length,0x1a00);
  assert.deepEqual([...art.subarray(0xff8,0xffb)],[7,253,254]);
  for(const image of [os,radio]){
    const offset=image.indexOf(art);
    assert.ok(offset>2,'Rebuild the PRG after changing the artwork');
    const start=image.readUInt16LE()+offset-2;
    assert.ok(start+art.length<=0xa000,'Boot art must be below BASIC ROM');
    if(image===os)assert.ok(start>=0x8000,'Keep art out of the OS stack and BSS');
    else assert.ok(image.readUInt16LE()+image.length-2<=0x8400);
  }
  for(const field of ['9907\0','9908\0']){
    assert.ok(os.indexOf(field)>0);
    assert.equal(os.indexOf(field),os.lastIndexOf(field),'Boot flags must stay unambiguous');
  }
});

test('each 3-page patch selects its own title and motif, with shared colour RAM',()=>{
  const patches = new Set();
  for(let i=0;i<4;i++){
    const patch=art.subarray(i*768,(i+1)*768);
    const name=['os','studio','radio','pcm'][i];
    const image=read('assets/neonhafen/'+name+'.bin');
    let offset=0;
    for(const [x,y,w,h] of [[0,1,24,3],[29,1,6,4]]){
      for(let j=0;j<h;j++){
        const cell=(y+j)*40+x;
        assert.deepEqual(art.subarray(3072+cell,3072+cell+w),image.subarray(cell,cell+w));
        const first=320+cell*8;
        assert.deepEqual(patch.subarray(offset,offset+w*8),image.subarray(first,first+w*8));
        offset+=w*8;
      }
    }
    assert.equal(offset,patch.length);
    patches.add(patch.toString('hex'));
  }
  assert.equal(patches.size,4);
  assert.equal(read('assets/neonhafen/icons.bin').length,6*32);
});
