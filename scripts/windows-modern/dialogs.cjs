'use strict';
// NSIS copies only these two RT_DIALOG resources. No executable code or extra
// DLL is installed. Positions use Windows dialog units, based on Segoe UI 9.
const {NtExecutable, NtExecutableResource} = require('resedit');
const layout = [
  { id:105, style:0x80ca0848, size:[400,224], items:[
    // Class 0x80 = BUTTON, 0x82 = STATIC. Keep NSIS control IDs and tab order.
    [3,0x80,0x40030000, 164,184,60,21], // unused Back
    [1,0x80,0x50010001, 294,184,86,21],
    [2,0x80,0x50010000, 164,184,73,21],
    [1018,0x82,0x40020004, 164,63,216,110], // nsDialogs + file progress
    [1028,0x82,0x48020001, 0,0,0,0], // suppress the NSIS footer
    [1200,0x82,0x5000000e, 0,0,144,224],
    [1201,0x82,0x50020000, 164,20,216,14],
    [1202,0x82,0x50020000, 164,34,216,26],
    [1203,0x82,0x50020000, 164,174,216,1],
  ]},
  { id:106, style:0x40000448, size:[216,110], items:[
    [1004,'msctls_progress32',0x50000001, 0,19,216,6],
    [1006,0x82,0x5000408c, 0,0,216,14],
    [1016,'SysListView32',0x40014005, 0,34,216,76],
    [1027,0x80,0x40010000, 0,34,92,20],
  ]},
];
function dialog({style,size,items}){
  // DLGTEMPLATEEX and aligned DLGITEMTEMPLATEEX records.
  const bytes=[];
  const word=n=>bytes.push(n & 255,(n>>>8)&255);
  const dword=n=>{word(n);word(n>>>16);};
  const text=s=>bytes.push(...Buffer.from(s+'\0','utf16le'));
  word(1);word(0xffff);dword(0);dword(0);dword(style);
  word(items.length);word(0);word(0);size.forEach(word);
  word(0);word(0);word(0); // menu, class, title
  word(9);word(400);bytes.push(0,1);text('Segoe UI');
  for(const [id,kind,flags,x,y,w,h] of items){
    while(bytes.length%4) bytes.push(0);
    dword(0);dword(0);dword(flags);[x,y,w,h].forEach(word);dword(id);
    if(typeof kind==='number'){word(0xffff);word(kind);} else text(kind);
    word(0);word(0);
  }
  return Uint8Array.from(bytes).buffer;
}
function buildDialogs(){
  const pe=NtExecutable.createEmpty(true,true);
  const resources=NtExecutableResource.from(pe);
  for(const page of layout) resources.entries.push({type:5,id:page.id,lang:1033,codepage:0,bin:dialog(page)});
  resources.outputResource(pe);
  return Buffer.from(pe.generate());
}
module.exports={layout,buildDialogs};
