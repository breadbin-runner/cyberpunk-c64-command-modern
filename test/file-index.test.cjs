'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createFileIndex}=require('../src/files/file-index.cjs');
const CONFIG={host:'192.168.1.4',port:21,username:'anonymous',password:''};
const file=(name,modifiedAt=null)=>({name,isDirectory:false,size:100,modifiedAt});
const folder=name=>({name,isDirectory:true,size:0});
async function until(index,phase){
  const deadline=Date.now()+2000;
  while(index.status().phase!==phase){if(Date.now()>deadline)throw Error(`Timed out: ${JSON.stringify(index.status())}`);await new Promise(resolve=>setTimeout(resolve,5));}
}
test('indexes nested Ultimate folders, searches full paths, and sorts dates with unknown last',async()=>{
  const listed=[];
  const index=createFileIndex({delayMs:0,ftpFactory:()=>({async access(){},async list(path){listed.push(path);return path==='/'?[folder('SD'),folder('USB'),folder('image.d64')]:path==='/SD'?[folder('GAMES'),file('new.sid',new Date('2026-10-27T12:00:00Z'))]:path==='/SD/GAMES'?[file('old.sid',new Date('2024-01-01T12:00:00Z')),file('unknown.sid')]:[file('usb.sid')];},close(){}})});
  index.start(CONFIG);await until(index,'complete');
  assert.deepEqual(listed,['/','/SD','/USB','/SD/GAMES']);
  assert.equal(index.search('sid').total,4);
  assert.deepEqual(index.search('sid','date').results.map(result=>result.name),['new.sid','old.sid','unknown.sid','usb.sid']);
  assert.deepEqual(index.search('GAMES').results.map(result=>result.path),['/SD/GAMES','/SD/GAMES/old.sid','/SD/GAMES/unknown.sid']);
  assert.equal(index.status().entries,8);
});
test('folder refresh updates changed files and removes deleted descendants',async()=>{
  const index=createFileIndex({delayMs:0,ftpFactory:()=>({async access(){},async list(path){return path==='/'?[folder('SD')]:path==='/SD'?[folder('GAMES')]:[file('old.d64')];},close(){}})});
  index.start(CONFIG);await until(index,'complete');
  index.updateFolder('/SD',[{name:'new.d64',directory:false,size:123}]);
  assert.equal(index.search('old').total,0);
  assert.deepEqual(index.search('new').results.map(result=>result.path),['/SD/new.d64']);
});
test('pause holds the next folder until transfers finish',async()=>{
  let continueRoot;
  const listed=[];
  const index=createFileIndex({delayMs:0,ftpFactory:()=>({async access(){},async list(path){listed.push(path);if(path==='/'){await new Promise(resolve=>{continueRoot=resolve;});return [folder('SD')];}return [file('game.d64')];},close(){}})});
  index.start(CONFIG);while(!continueRoot)await new Promise(resolve=>setTimeout(resolve,5));
  index.setPaused(true);continueRoot();await new Promise(resolve=>setTimeout(resolve,30));
  assert.deepEqual(listed,['/']);index.setPaused(false);await until(index,'complete');
  assert.deepEqual(listed,['/','/SD']);
});
test('failed folder leaves partial results and an explicit error count',async()=>{
  const index=createFileIndex({delayMs:0,ftpFactory:()=>({async access(){},async list(path){if(path==='/')return [folder('SD'),folder('USB')];if(path==='/SD')throw Error('Unavailable');return [file('okay.d64')];},close(){}})});
  index.start(CONFIG);await until(index,'complete');
  assert.equal(index.status().partial,true);assert.equal(index.status().errors,1);assert.equal(index.search('okay').total,1);
});
test('changing Ultimate cancels an in-flight scan and rejects its late results',async()=>{
  let resolveOld,clients=0,closed=0;
  const index=createFileIndex({delayMs:0,ftpFactory:()=>{const number=++clients;return {async access(){},async list(){if(number===1)return new Promise(resolve=>{resolveOld=resolve;});return [file('fresh.d64')];},close(){closed++;}};}});
  index.start(CONFIG);
  const deadline=Date.now()+2000;
  while(!resolveOld){assert.ok(Date.now()<deadline);await new Promise(resolve=>setTimeout(resolve,5));}
  index.cancel();assert.equal(index.status().phase,'cancelled');
  index.start({...CONFIG,host:'192.168.1.5'});await until(index,'complete');
  resolveOld([file('stale.d64')]);await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(index.search('stale').total,0);assert.equal(index.search('fresh').total,1);
  assert.equal(index.matches(CONFIG),false);assert.ok(closed>=2);
});
test('bounded scans disclose partial results and search returns a bounded page',async()=>{
  const index=createFileIndex({delayMs:0,maxEntries:3,ftpFactory:()=>({async access(){},async list(){return Array.from({length:5},(_,i)=>file(`game${i}.d64`));},close(){}})});
  index.start(CONFIG);await until(index,'complete');assert.equal(index.status().partial,true);assert.equal(index.search('game').total,3);
  const larger=createFileIndex({delayMs:0,ftpFactory:()=>({async access(){},async list(){return Array.from({length:250},(_,i)=>file(`game${i}.d64`));},close(){}})});
  larger.start(CONFIG);await until(larger,'complete');
  assert.equal(larger.search('game').total,250);assert.equal(larger.search('game').results.length,200);
  assert.equal(larger.search('game','name',200).results.length,50);
  assert.equal(larger.search('game','name',0,'prg').total,0);
  assert.equal(larger.search('game','name',0,'disk').total,250);
  assert.throws(()=>larger.search('game','name',-1));
});
test('index errors redact FTP passwords from status and progress',async()=>{
  const progress=[],password='private-password';
  const index=createFileIndex({onProgress:status=>progress.push(status),ftpFactory:()=>({async access(){throw Error(`Login failed: ${password}`);},close(){}})});
  index.start({...CONFIG,password});await until(index,'error');
  assert.ok(!JSON.stringify(progress).includes(password));assert.match(index.status().lastError,/\[redacted\]/);
});
