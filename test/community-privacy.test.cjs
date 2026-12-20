'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const {readPrivateNeedles,readProvider,hasPrivateData,skipReason}=require('../scripts/private-needles.cjs');
const roots=fs.readdirSync(root).filter(n=>!['.git','.private-needles','.local','release','node_modules','.electron-cache'].includes(n));
test('publication sources and tests contain no private contact details',t=>{
 const forbidden=readPrivateNeedles();if(!forbidden.length)return t.skip(skipReason);
 const hits=[];
 function scan(p){
  const info=fs.lstatSync(p);if(info.isSymbolicLink())return;
  if(info.isDirectory()){if(['results','node_modules','__pycache__'].includes(path.basename(p)))return;for(const entry of fs.readdirSync(p))scan(path.join(p,entry));return;}
  if(!info.isFile())return;
  const bytes=fs.readFileSync(p);if(hasPrivateData(bytes,forbidden))hits.push(path.relative(root,p));
 }
 for(const name of roots)scan(path.join(root,name));assert.deepEqual([...new Set(hits)],[]);
});

test('private scan reads a local list, prefers environment and never prints tokens',t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'private-scan-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'.private-needles'),warnings=[];
  const opts={env:{},file,warn:msg=>warnings.push(msg)};
  assert.deepEqual(readPrivateNeedles(opts),[]);
  assert.equal(readProvider(opts),'');assert.ok(warnings.includes(skipReason));
  fs.writeFileSync(file,'Example-Token, TOKEN-2\nprovider:Example');
  assert.deepEqual(readPrivateNeedles(opts),['example-token','token-2']);
  assert.equal(readProvider(opts),'example');
  assert.ok(hasPrivateData(Buffer.from('...ExAmPlE-token...','utf16le'),readPrivateNeedles(opts)));
  opts.env.C64_PRIVATE_NEEDLES=' Local-Only , LOCAL-ONLY ';
  assert.deepEqual(readPrivateNeedles(opts),['local-only']);
  assert.ok(!warnings.join(' ').includes('local-only'));
});
test('no account or network is needed for startup or About without consent',async t=>{
  const vm=require('node:vm');
  const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'private-counter-'));
  t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
  const calls=[],reject=()=>{calls.push('network');throw Error('offline');};
  const app={isPackaged:true,getPath:()=>folder};
  const fake=name=>name==='electron'?{app,protocol:{registerSchemesAsPrivileged(){}},net:{fetch:reject,request:reject}}:
    /^(node:)?(net|tls|http|https|dns)$/.test(name)?{get:reject,request:reject,connect:reject,lookup:reject}:
    name.startsWith('./')?{}:require(name);
  const entry={exports:{}};
  const main=fs.readFileSync(path.join(root,'src/main.cjs'),'utf8');
  vm.runInNewContext(main,{module:entry,require:fake,__dirname:path.join(root,'src'),process,fetch:reject,AbortSignal});
  for(const state of [undefined,false]){
    if(state===false)fs.writeFileSync(path.join(folder,'install-counter-consent.json'),'{"allowed":false}');
    assert.equal(await entry.exports.readInstallCount(),null);await entry.exports.pingInstallCounterOnce();
  }
  assert.deepEqual(calls,[]);
});
