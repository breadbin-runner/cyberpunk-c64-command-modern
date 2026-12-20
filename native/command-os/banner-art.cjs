'use strict';
// Each original 320x64 C64 banner contains 320 colour cells then 2560 bitmap
// bytes. Keep the harbour resident, swap just the wordmark and sun silhouette.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const art = ['os','studio','radio','pcm'].map(name => {
  const data = fs.readFileSync(path.join(__dirname,'../../assets/neonhafen',name+'.bin'));
  assert.equal(data.length,2880);
  return data;
});
const tiles = art.map(image => {
  const rows = [];
  function crop(x, y, w, h) {
    for(let i=y; i<y+h; i++){
      const index = i*40+x;
      assert.deepEqual(image.subarray(index,index+w),art[0].subarray(index,index+w));
      rows.push(image.subarray(320+8*index,320+8*(index+w)));
    }
  }
  crop(0,1,24,3);
  crop(29,1,6,4);
  return Buffer.concat(rows);
});
// Boot image at $8000 is released to the catalogue and player after one copy.
const matrix = Buffer.alloc(1024);
art[0].copy(matrix,0,0,320);
matrix.set([0x07,0xfd,0xfe],1016); // Pin at $c1c0, west/east at $ff40/$ff80.
module.exports = Buffer.concat([...tiles,matrix,art[0].subarray(320)]);
