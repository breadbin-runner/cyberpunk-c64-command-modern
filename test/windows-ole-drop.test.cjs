'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {createWindowsOleDrop,nativeFiles,validateBounds}=require('../src/windows/windows-ole-drop.cjs');
const bounds={x:40,y:100,width:500,height:300,viewportWidth:900,viewportHeight:700};
function fixture(){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'c64-ole-integration-'));
  let callback,clears=0,shutdowns=0,configured=0;
  const native={
    install(fn){callback=fn;return {patches:1,livePatches:1,registrations:0};},
    setTarget(){configured++;return {livePatches:1,coveredWindows:1};},
    clearTarget(){clears++;},shutdown(){shutdowns++;},
  };
  const controller=createWindowsOleDrop({addonPath:'not-loaded-in-node-test',outputRoot:root,loadAddon:()=>native});
  const win={getNativeWindowHandle:()=>{const value=Buffer.alloc(8);value.writeBigUInt64LE(0x1234n);return value;},isDestroyed:()=>false};
  return {root,win,native,controller,emit:event=>callback(event),get clears(){return clears;},get shutdowns(){return shutdowns;},get configured(){return configured;},
    close(){controller.shutdown();fs.rmSync(root,{recursive:true,force:true});}};
}
test('native ZIP bytes reach the upload payload once and acknowledgements belong to their window',()=>{
  const f=fixture();try{
    const sent=[];f.controller.setBounds(f.win,bounds,value=>sent.push(value));
    f.controller.setBounds(f.win,bounds,value=>sent.push(value));
    assert.equal(f.configured,1);
    const bytes=Buffer.alloc(174848,0x41);
    f.emit({type:'files',hwnd:'0x1234',files:[{name:'DUMMY-A.d64',bytes}]});
    assert.deepEqual(sent.map(item=>item.type),['ready','files']);
    const batch=sent[1];assert.deepEqual(Buffer.from(batch.files[0].data,'base64'),bytes);
    assert.equal(f.controller.report({}, {batchId:batch.batchId,stage:'queued'}),false);
    assert.equal(f.controller.report(f.win,{batchId:batch.batchId,stage:'queued',path:'/SD/GAMES'}),true);
    assert.equal(f.controller.report(f.win,{batchId:batch.batchId,stage:'queued'}),false);
    const log=fs.readFileSync(f.controller.logPath,'utf8').trim().split('\n').map(JSON.parse);
    assert.equal(log.find(item=>item.type==='files-confirmed').detail.bytes,bytes.length);
    assert.equal(log.find(item=>item.type==='upload-queued').detail.batchId,batch.batchId);
    assert.doesNotMatch(JSON.stringify(log),/DUMMY-A|GAMES|sha256/);
    assert.ok(!JSON.stringify(log).includes(crypto.createHash('sha256').update(bytes).digest('hex')));
  }finally{f.close();}
});
test('inactive or closed lists do not receive a pending native batch',()=>{
  const f=fixture();try{
    const sent=[];f.controller.setBounds(f.win,bounds,value=>sent.push(value));
    f.controller.setBounds(f.win,null,value=>sent.push(value));
    f.emit({type:'files',files:[{name:'DUMMY-A.d64',bytes:Buffer.alloc(174848)}]});
    assert.equal(sent.filter(item=>item.type==='files').length,0);
    assert.equal(f.clears,1);f.controller.shutdown();f.controller.shutdown();assert.equal(f.shutdowns,1);
  }finally{f.close();}
});
test('a hook without a captured window is not announced as ready',()=>{
  const f=fixture();try{
    const sent=[];f.native.setTarget=()=>({livePatches:1,coveredWindows:0});
    assert.equal(f.controller.setBounds(f.win,bounds,value=>sent.push(value)),false);
    assert.deepEqual(sent.map(item=>item.type),['error']);
  }finally{f.close();}
});
test('invalid native data and geometry cannot bypass the upload boundary',()=>{
  assert.throws(()=>nativeFiles([{name:'../bad.d64',bytes:Buffer.alloc(100)}]));
  assert.throws(()=>nativeFiles([{name:'bad.exe',bytes:Buffer.alloc(100)}]));
  assert.throws(()=>nativeFiles([{name:'empty.d64',bytes:Buffer.alloc(0)}]));
  assert.throws(()=>nativeFiles([{name:'large.d64',bytes:Buffer.alloc(1200001)}]));
  assert.throws(()=>nativeFiles(Array(5).fill({name:'a.d64',bytes:Buffer.alloc(100)})));
  assert.throws(()=>validateBounds({...bounds,x:800}));
  assert.throws(()=>validateBounds({...bounds,width:NaN}));
});

test('firmware files are accepted by native upload with their own size limit',()=>{
  const bytes=Buffer.alloc(2*1024*1024,0x5a);
  assert.deepEqual(Buffer.from(nativeFiles([{name:'update_1.2.1.ue2',bytes}])[0].data,'base64'),bytes);
  assert.throws(()=>nativeFiles([{name:'update.ue2',bytes:Buffer.alloc(32*1024*1024+1)}]));
});
