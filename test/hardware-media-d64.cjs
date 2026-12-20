'use strict';
// Explicit hardware QA. Run only with the user's requested D64 and host.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const [host,imagePath,manifestPath]=process.argv.slice(2);
if(!host||!imagePath||!manifestPath)throw Error('host, D64 path and parser manifest are required');
const origin='http://'+host;
const bytes=new Uint8Array(fs.readFileSync(imagePath)),manifest=JSON.parse(fs.readFileSync(manifestPath));
const diskInfo={diskName:manifest.diskName,diskId:manifest.diskId,files:manifest.entries};
const program=new Uint8Array(manifest.program),entry=diskInfo.files.find(file=>file.name===manifest.first);
if(!entry||entry.sizeBlocks===0||manifest.address!=='$0801')throw Error('The selected loader is not a valid BASIC PRG');
globalThis.diskSetHost=value=>new URL(/^https?:\/\//.test(value)?value:'http://'+value).origin;
globalThis.readRestResponse=response=>response;
globalThis.diskFileType=name=>/\.(d64|d71|d81)$/i.exec(name)?.[1].toLowerCase()||null;
const {autostartFromDisk,startViaLoad,firstStartableEntry,loadPattern}=require('../src/disks/disk-autostart.js');
if(firstStartableEntry(diskInfo)!==entry||loadPattern(entry,diskInfo)!==entry.name)throw Error('The real loader or LOAD pattern is wrong');
const calls=[];
async function request(url,options={}){
 const target=new URL(url);if(target.origin!==origin||!target.pathname.startsWith('/v1/'))throw Error('Unexpected REST target');
 const method=options.method||'GET', body=options.body;
 calls.push({method,path:target.pathname+target.search,bytes:body?.length||0});
 const response=await fetch(url,{method,headers:options.headers,body,signal:options.signal||AbortSignal.timeout(30000)});
 const raw=new Uint8Array(await response.arrayBuffer());
 if(!response.ok)throw Error(`${method} ${target.pathname}: HTTP ${response.status} ${new TextDecoder().decode(raw).slice(0,200)}`);
 if(target.pathname.endsWith(':readmem'))return raw;
 const data=raw.length?JSON.parse(new TextDecoder().decode(raw)):{errors:[]};
 if(data.errors?.length)throw Error(data.errors.join('; '));
 return data;
}
const driveA=data=>data.drives?.find(item=>item.a)?.a;
async function mount({item,drive}){
 const before=driveA(await request(origin+'/v1/drives'));
 if(!before?.enabled||drive!=='a')throw Error('Drive A is not enabled');
 const url=origin+`/v1/drives/${drive}:mount?type=d64&mode=readonly`;
 await request(url,{method:'POST',headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="disk-flip-autostart.d64"'},body:item.bytes});
 return {drive:driveA(await request(origin+'/v1/drives')),warning:''};
}
const convert=c=>c>=1&&c<=26?String.fromCharCode(c+64):c>=32&&c<=90?String.fromCharCode(c):'·';
async function screen(){
 const raw=await request(origin+'/v1/machine:readmem?address=0400&length=1000');
 const vic=await request(origin+'/v1/machine:readmem?address=d011&length=8');
 const video=await request(origin+'/v1/machine:readmem?address=d018&length=1');
 return {sha256:crypto.createHash('sha256').update(raw).digest('hex'),lines:Array.from({length:25},(_,i)=>Array.from(raw.subarray(i*40,i*40+40),convert).join('').trim()).filter(Boolean).slice(0,12),vicD011:vic[0],vicD018:video[0],bitmapMode:!!(vic[0]&0x20)};
}
async function runMethod(name,fn){
 const start=calls.length,phases=[];
 try{
  const result=await fn({bytes,format:'d64',diskInfo,entry,drive:'a',host,password:'',request,mount,extract:()=>program,onStatus:status=>phases.push(status.phase)});
  await new Promise(resolve=>setTimeout(resolve,12000));
  return {name,ok:true,result,phases,calls:calls.slice(start),screen:await screen(),drive:driveA(await request(origin+'/v1/drives'))};
 }catch(error){return {name,ok:false,error:error.message,phases,calls:calls.slice(start),screen:await screen().catch(e=>({error:e.message}))};}
}
(async()=>{
 const before=driveA(await request(origin+'/v1/drives'));
 if(before?.image_file!=='/Temp/temp000D')throw Error(`Drive A changed before test (${before?.image_file}); no start was sent`);
 const report={host,diskName:diskInfo.diskName,loader:entry.name,bytes:bytes.length,sourceSha256:crypto.createHash('sha256').update(bytes).digest('hex'),before,screenBefore:await screen(),tests:[]};
 try{
  report.tests.push(await runMethod('LOAD',startViaLoad));
  report.tests.push(await runMethod('RUN',autostartFromDisk));
 }finally{
  try{
   await request(origin+'/v1/drives/a:mount?type=d64&mode=readonly&image='+encodeURIComponent(before.image_file),{method:'PUT'});
   report.restoredBy='original path';
  }catch(error){
   report.restorePathError=error.message;
   try{await mount({item:{bytes},drive:'a'});report.restoredBy='original bytes';}catch(failure){report.restoreError=failure.message;}
  }
  report.after=driveA(await request(origin+'/v1/drives').catch(()=>({drives:[]})));
  report.screenAfter=await screen().catch(error=>({error:error.message}));
  const output=path.resolve('test/results/hardware-media-d64-2026-10-04.json');
  fs.writeFileSync(output,JSON.stringify(report,null,2));
  console.log(JSON.stringify({diskName:report.diskName,loader:report.loader,tests:report.tests.map(({name,ok,error,result,calls,screen})=>({name,ok,error,command:result?.command,pattern:result?.pattern,calls:calls.filter(call=>/drives\/a:mount|machine:reset|machine:writemem|runners:run_prg/.test(call.path)),screen:screen?.lines,bitmapMode:screen?.bitmapMode,vicD011:screen?.vicD011})),restoredBy:report.restoredBy,after:report.after?.image_file,report:output},null,2));
 }
})().catch(error=>{console.error(error);process.exitCode=1});
