'use strict';
// Static hardware diagnostic. No score, timing table or periodic register changes.
const fs=require('node:fs');
const path=require('node:path');
function diagnostic(){
  const init=Buffer.from([
    0x29,0x01,             // AND #1       mode 0 or 1
    0x0a,0x18,0x69,0x01,   // ASL, CLC, ADC #1 -> volume 1 or 3 out of 15
    0x8d,0x18,0xd4,       // STA $D418
    0xa9,0x80,0x8d,0x01,0xd4, // constant noise clock, voice 1
    0xa9,0xf0,0x8d,0x06,0xd4, // sustain
    0xa9,0x81,0x8d,0x04,0xd4, // noise, gate
    0x60                   // RTS (also the entire PLAY routine)
  ]);
  const header=Buffer.alloc(124);
  header.write('PSID');
  [2,header.length,0x1000,0x1000,0x1000+init.length-1,2,1].forEach((value,i)=>header.writeUInt16BE(value,4+2*i));
  header.write('SID Check',22);
  header.write('Breadbin Runner',54);
  header.write('2026',86);
  return Buffer.concat([header,init]);
}
if(require.main===module){
  const dest=path.resolve(__dirname,'../assets/examples/SID-Check.sid');
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,diagnostic());
}
module.exports=diagnostic;
