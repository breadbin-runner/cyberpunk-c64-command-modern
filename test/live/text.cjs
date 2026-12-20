'use strict';
const screenRoute='machine:readmem?address=0400&length=1000';
function describe(bytes) {
  if(bytes.length!==1000) throw Error('Unvollständiger C64-Textbildschirm.');
  let rows=[];
  for(let i=0;i<1000;i+=40) rows.push(Array.from(bytes.subarray(i,i+40),value=>{
    const c=value&127;
    return c<32?String.fromCharCode(c+64):c<64?String.fromCharCode(c):'·';
  }).join('').trim());
  const error=rows.find(s=>/^\?(FILE NOT FOUND|DEVICE NOT PRESENT|LOAD|SYNTAX|OUT OF MEMORY|BREAK|BAD SUBSCRIPT|TYPE MISMATCH|ILLEGAL QUANTITY|DIVISION BY ZERO) ERROR\b/.test(s));
  return {ready:rows.includes('READY.'),empty:rows.every(r=>!r),basicError:error?.split(' ERROR')[0].slice(1)||null};
}
module.exports={screenRoute,describe};
