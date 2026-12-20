'use strict';
// Explicit opt-in: never part of npm test. Only generated QA files are written.
const {createServices}=require('../src/services.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const host=process.argv[2];if(!host)throw Error('Pass the explicitly authorized Ultimate host.');
const service=createServices({timeoutMs:20000}),checks=[];
const folder='C64-QA-'+Date.now(),remote='/Temp/'+folder;
const resultFile=path.resolve('test/results/hardware-drag-audit.json');
const config=JSON.stringify({host,port:21,username:'anonymous',password:''});
let mounted=false,created=false;const uploaded=[];
async function request(url,method='GET',body=null,headers={}){
 const response=await service.handleRequest({url,method,body,headers});
 if(response.status>=400)throw Error('HTTP '+response.status+': '+Buffer.from(response.body).toString());
 return Buffer.from(response.body);
}
async function ftp(route,method='POST',data={},headers={}){
 return request('http://127.0.0.1:6464'+route,method,Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data)),{'X-U64-Config':config,...headers});
}
async function rest(route,method='GET',body=null){const data=JSON.parse((await request('http://'+host+'/v1/'+route,method,body)).toString());if(data.errors?.length)throw Error(data.errors.join('; '));return data;}
async function check(name,fn){const detail=await fn();checks.push({name,passed:true,detail});console.log('PASS '+name);return detail;}
(async()=>{
 const before=await check('Read and preserve initial drive state',()=>rest('drives'));
 const a=before.drives.find(d=>d.a)?.a;
 // Restoring a writable user mount safely needs its original mode. Only empty A is used.
 assert.equal(a.enabled,true);assert.equal(a.image_file,'');assert.equal(a.image_path,'');
 await check('Create a dedicated QA folder in /Temp',async()=>{await ftp('/mkdir','POST',{path:'/Temp',name:folder});created=true;return remote;});
 const files=[['QA-HELLO.prg',Buffer.from([1,8,12,8,10,0,153,34,79,75,34,0,0,0])],['QA-TEXT.seq',Buffer.from('DRAG QA\r')],['QA-DISK.d64',fs.readFileSync('test/fixtures/test-disk-40t.d64')]];
 for(const [name,bytes]of files)await check('Upload and download byte-exactly: '+name,async()=>{
  await ftp('/upload','POST',bytes,{'X-U64-Path':remote,'X-U64-Name':name,'Content-Type':'application/octet-stream'});uploaded.push(name);
  const back=await ftp('/download?path='+encodeURIComponent(remote+'/'+name),'GET',null);assert.deepEqual(back,bytes);return {bytes:bytes.length};
 });
 await check('File listing exposes all uploaded files',async()=>{const list=JSON.parse((await ftp('/list','POST',{path:remote})).toString());for(const [name]of files)assert.ok(list.entries.some(e=>e.name===name));return list.entries.map(e=>({name:e.name,size:e.size}));});
 await check('Mount the uploaded disk read-only without a reset',async()=>{await rest('drives/a:mount?type=d64&mode=readonly&image='+encodeURIComponent(remote+'/QA-DISK.d64'),'PUT');mounted=true;const state=await rest('drives');const drive=state.drives.find(d=>d.a)?.a;assert.equal(path.posix.basename(drive.image_file),'QA-DISK.d64');return drive;});
 await check('Mount local D64 bytes through the Disk Workbench and Disk Flip POST route',async()=>{
  const bytes=files.find(([name])=>name==='QA-DISK.d64')[1];
  const result=JSON.parse((await request('http://'+host+'/v1/drives/a:mount?type=d64&mode=readonly','POST',bytes,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="disk-flip-qa.d64"'})).toString());
  if(result.errors?.length)throw Error(result.errors.join('; '));mounted=true;
  const state=await rest('drives');const drive=state.drives.find(d=>d.a)?.a;
  assert.equal(drive.enabled,a.enabled);assert.equal(drive.type,a.type);
  assert.ok(drive.image_file||drive.image_path,'Device did not report a mounted image');return drive;
 });
 await check('Eject the QA disk and restore the initially empty drive',async()=>{await rest('drives/a:remove','PUT');mounted=false;const state=await rest('drives');const drive=state.drives.find(d=>d.a)?.a;assert.equal(drive.image_file,'');assert.equal(drive.enabled,a.enabled);assert.equal(drive.type,a.type);return drive;});
})().catch(error=>{checks.push({name:'Hardware audit',passed:false,error:error.stack});console.error(error.message);process.exitCode=1;}).finally(async()=>{
 try{
  if(mounted){await rest('drives/a:remove','PUT');mounted=false;}
  for(const name of uploaded)await ftp('/delete','DELETE',{path:remote+'/'+name});
  if(created)await ftp('/delete','DELETE',{path:remote});
  checks.push({name:'Remove only generated QA files and empty QA folder',passed:true});
 }catch(error){checks.push({name:'QA cleanup',passed:false,error:error.message});process.exitCode=1;}
 fs.mkdirSync(path.dirname(resultFile),{recursive:true});fs.writeFileSync(resultFile,JSON.stringify({host,remote,checks},null,2));console.log('Report: '+resultFile);
});
