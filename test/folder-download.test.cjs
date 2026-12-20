'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {downloadFolder}=require('../src/files/folder-download.cjs');
test('folder download preserves nested files and never overwrites an existing folder',async t=>{
 const base=await fs.mkdtemp(path.join(os.tmpdir(),'c64-tree-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));await fs.mkdir(path.join(base,'GAMES'));await fs.writeFile(path.join(base,'GAMES','keep'),'safe');
 const services={handleRequest:async request=>{const folder=JSON.parse(Buffer.from(request.body)).path;return {status:200,body:Buffer.from(JSON.stringify({entries:folder==='/GAMES'?[{name:'Disks',directory:true}]:[{name:'game.d64',size:3}]}))};},downloadFile:async(request,sink)=>{sink.end('abc');return {status:200};}};
 await downloadFolder({services,chooseDirectory:async()=>({filePaths:[base]}),request:{headers:{}},remotePath:'/GAMES',name:'GAMES',signal:new AbortController().signal});
 assert.equal(await fs.readFile(path.join(base,'GAMES','keep'),'utf8'),'safe');assert.equal(await fs.readFile(path.join(base,'GAMES (2)','Disks','game.d64'),'utf8'),'abc');
});
test('folder download rejects unsafe remote entry names',async t=>{const base=await fs.mkdtemp(path.join(os.tmpdir(),'c64-tree-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));const services={handleRequest:async()=>({status:200,body:Buffer.from(JSON.stringify({entries:[{name:'../outside'}]}))})};await assert.rejects(downloadFolder({services,chooseDirectory:async()=>({filePaths:[base]}),request:{headers:{}},remotePath:'/GAMES',name:'GAMES',signal:new AbortController().signal}),/unsupported name/);});
