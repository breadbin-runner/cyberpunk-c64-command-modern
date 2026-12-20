'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../dist/app.js'),'utf8');
const body=src.slice(src.indexOf('function sectorsPerTrack('),src.indexOf('// eine Datei anhand ihrer Start-Spur'));
const api=vm.runInNewContext(`${body}\n({readDisk,readBamGrid})`,{d64ExtendedSummary:()=>null,d64ExtendedTracks:()=>[]});
const dir=path.resolve(__dirname,'fixtures');
const read=name=>new Uint8Array(fs.readFileSync(path.join(dir,name)));
test('VICE D71 fixture reads both BAM sides and free blocks correctly',()=>{
 const bytes=read('vice-1571-authentic.d71'), disk=api.readDisk(bytes,'d71'), rows=api.readBamGrid(bytes,'d71');
 assert.equal(disk.freeBlocks,657); assert.equal(rows.length,70);
 assert.equal(rows.filter(x=>x.track!==18).flatMap(x=>x.sectors).filter(x=>x==='free').length,657);
 assert.deepEqual(Array.from(disk.files,x=>x.name),['HELLO','CROSSSIDE']);
});
test('VICE D81 excludes directory track and recognises CBM partition',()=>{
 const bytes=read('vice-1581-authentic.d81'),disk=api.readDisk(bytes,'d81'),rows=api.readBamGrid(bytes,'d81');
 assert.equal(disk.freeBlocks,1534); assert.equal(rows.length,80);
 assert.equal(rows.filter(x=>x.track!==40).flatMap(x=>x.sectors).filter(x=>x==='free').length,1534);
 assert.deepEqual(Array.from(disk.files,x=>x.type),['PRG','PRG','CBM']);
});
