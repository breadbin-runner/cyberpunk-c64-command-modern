'use strict';
const {app}=require('electron'),assert=require('node:assert/strict'),path=require('node:path'),os=require('node:os'),fs=require('node:fs'),http=require('node:http');
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'command-nano-qa-'));app.setPath('userData',directory);app.setPath('sessionData',directory);
const {createDesktopWindow}=require('../src/main.cjs');
const bytes=fs.readFileSync(path.join(__dirname,'fixtures','sid-test-tone.sid'));
let win;const events=[];
app.whenReady().then(async()=>{
 const {createServices}=require('../src/services.cjs');
 const server=http.createServer((req,res)=>{
   assert.equal(req.url,'/v1/machine:input');assert.equal(req.headers['x-password'],'test-secret');
   if(req.method==='GET'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({keyboard:{inputs:[]},errors:[]}));return;}
   const chunks=[];req.on('data',chunk=>chunks.push(chunk));req.on('end',()=>{
     assert.equal(req.headers['content-type'],'application/json');events.push(...JSON.parse(Buffer.concat(chunks).toString('utf8')).events);
     res.writeHead(204);res.end();
   });
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=server.address().port,services=createServices();
 win=createDesktopWindow({show:false,persistBounds:false,services,partition:'nano-qa-'+Date.now()});
 await new Promise((resolve,reject)=>{win.webContents.once('did-finish-load',resolve);win.webContents.once('did-fail-load',reject);});
 const result=await win.webContents.executeJavaScript(`(async()=>{
   const id=await c64Desktop.liveKeyboard('start',{host:'http://127.0.0.1:${port}',password:'test-secret'});
   await c64Desktop.liveKeyboard('input',{id,source:'key:KeyA',keys:['a']});
   await c64Desktop.liveKeyboard('stop',{id});
   const worker=new Worker('./sid/sid-worker.mjs',{type:'module'});
   const send=data=>new Promise((resolve,reject)=>{worker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data);worker.onerror=e=>reject(Error(e.message));worker.postMessage(data);});
   await send({action:'load',bytes:new Uint8Array(${JSON.stringify([...bytes])}),song:1,sampleRate:44100});
   const result=await send({action:'render'});worker.terminate();return {length:result.pcm.length,channels:result.channels,peak:Math.max(...result.pcm.map(Math.abs))};
 })()`);
 assert.deepEqual(events.map(x=>x.transition),['press','release']);assert.deepEqual(events.map(x=>x.inputs),[['a'],['a']]);assert.ok(result.length>0&&result.channels>0);assert.ok(result.peak>0);console.log('PASS Electron keyboard IPC and SID worker render',JSON.stringify(result));
 win.destroy();server.close();app.quit();
}).catch(error=>{console.error(error);if(win&&!win.isDestroyed())win.destroy();app.exit(1);});
