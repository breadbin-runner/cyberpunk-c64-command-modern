'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');

test('preload requests and main-process IPC handlers have matching channels',()=>{
 const preload=fs.readFileSync(require.resolve('../src/preload.cjs'),'utf8'),main=fs.readFileSync(require.resolve('../src/main.cjs'),'utf8');
 const names=(source,pattern)=>new Set([...source.matchAll(pattern)].map(match=>match[1]));
 const requests=names(preload,/ipcRenderer\.(?:send|invoke|sendSync)\(\s*['"]([^'"]+)['"]/g);
 const handlers=names(main,/ipcMain\.(?:on|handle)\(\s*['"]([^'"]+)['"]/g);
 assert.deepEqual([...requests].filter(name=>!handlers.has(name)),[]);
 assert.deepEqual([...handlers].filter(name=>!requests.has(name)),[]);
});
