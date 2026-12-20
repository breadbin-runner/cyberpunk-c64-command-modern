'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');

// Run the actual renderer controller and its existing queue with network and
// React effects supplied by this harness. This does not simulate Windows OLE.
function harness({online=true,modal=false}={}){
  const effects=[],reports=[],requests=[],uploads=[];
  let receive;
  const root=path.resolve(__dirname,'..');
  const source=fs.readFileSync(path.join(root,'src/files/file-manager-upload-controller.jsx'),'utf8');
  const format=fs.readFileSync(path.join(root,'source/original.html'),'utf8').match(/function detectFormat\(byteLength\) \{[\s\S]*?\n\}/)[0];
  const disk=fs.readFileSync(path.join(root,'src/disks/disk-workspace.jsx'),'utf8').match(/function diskFileType\(name\) \{[^\n]+/)[0];
  const context={crypto,File,Uint8Array,atob,DOMException,AbortController,online,
    useRef:value=>({current:value}),useState:value=>[value,()=>{}],useEffect:effect=>effects.push(effect),
    useWorkspaceDropGuide:()=>null,workspaceFileDrag:()=>'files',workspaceModalOpen:()=>modal,
    window:{addEventListener(){},c64Desktop:{platform:'win32',onArchiveDrop:fn=>{receive=fn;return()=>{};},reportArchiveDrop:value=>reports.push(value)}},
    call:async(url,options)=>{
      requests.push({url,options});
      if(url==='/upload'){uploads.push({name:options.headers['X-U64-Name'],folder:options.headers['X-U64-Path'],bytes:Buffer.from(await options.body.arrayBuffer())});return {ok:true};}
      return {entries:[]};
    },
  };
  const state=vm.runInNewContext(`(function(){
    const path='/SD/GAMES',configKey='config-at-drop',connection={state:online?'ONLINE':'OFFLINE'},active=true,busy=false,transferView=false;
    const ftpHost='192.168.1.64',fileManagerOnline=online,fileManagerMounted={current:true},latestConfigKey={current:configKey};
    const setNotice=()=>{},load=async()=>{},configHeader=()=>({}),bridgeUrl='http://desktop-adapter',remoteMutationLock={current:null};
    const join=(folder,name)=>folder.replace(/\\/$/,'')+'/'+name;
    ${format}\n${disk}\n${source}
    return {jobs:transferJobs};
  })()`,context);
  for(const effect of effects)effect();
  return {receive:value=>receive(value),reports,requests,uploads,state};
}
test('native files enter the existing upload queue byte-for-byte in the selected Ultimate folder',async()=>{
  const h=harness();
  const a=Buffer.alloc(174848,0x41),b=Buffer.alloc(174848,0x42);
  h.receive({type:'files',batchId:'native-batch',files:[{name:'DUMMY-A.d64',data:a.toString('base64')},{name:'DUMMY-B.d64',data:b.toString('base64')}]});
  for(let i=0;i<20&&h.state.jobs.current.some(job=>job.status!=='done');i++)await new Promise(setImmediate);
  assert.equal(h.uploads.length,2);
  assert.equal(h.uploads[0].folder,'/SD/GAMES');assert.equal(h.uploads[1].folder,'/SD/GAMES');
  assert.deepEqual(h.uploads[0].bytes,a);assert.deepEqual(h.uploads[1].bytes,b);
  assert.deepEqual(Array.from(h.state.jobs.current,job=>job.status),['done','done']);
  assert.equal(h.reports.length,1);assert.equal(h.reports[0].stage,'queued');assert.equal(h.reports[0].batchId,'native-batch');
});
test('offline and modal states reject a native batch before any network request',async()=>{
  for(const options of [{online:false},{modal:true}]){
    const h=harness(options);
    h.receive({type:'files',batchId:'blocked',files:[{name:'DUMMY-A.d64',data:Buffer.alloc(174848).toString('base64')}]});
    assert.equal(h.requests.length,0);assert.equal(h.reports[0].stage,'rejected');
  }
});
test('a malformed disk image cannot reach the FTP upload queue',()=>{
  const h=harness();h.receive({type:'files',batchId:'invalid',files:[{name:'DUMMY-A.d64',data:Buffer.alloc(123).toString('base64')}]});
  assert.equal(h.requests.length,0);assert.equal(h.reports[0].stage,'rejected');
});
test('firmware received from native Windows drop enters the upload queue unchanged',async()=>{
  const h=harness(), bytes=Buffer.from('firmware fixture');
  h.receive({type:'files',batchId:'firmware',files:[{name:'update_1.2.1.ue2',data:bytes.toString('base64')}]});
  for(let i=0;i<20&&h.state.jobs.current.some(job=>job.status!=='done');i++)await new Promise(setImmediate);
  assert.equal(h.uploads.length,1);assert.equal(h.uploads[0].name,'update_1.2.1.ue2');
  assert.deepEqual(h.uploads[0].bytes,bytes);assert.equal(h.reports[0].stage,'queued');
});
