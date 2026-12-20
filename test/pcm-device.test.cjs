'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const Device=vm.runInNewContext(fs.readFileSync('src/pcm/pcm-device.js','utf8')+'\nPcmDevice;',{DOMException});
const core=()=>({'C64 and Cartridge Settings':{'RAM Expansion Unit':'Enabled','REU Size':'16 MB','Command Interface':'Enabled','Map Ultimate Audio $DF20-DFFF':'Enabled'}});
const config=()=>({...core(),'Audio Mixer':{'Vol Sampler L':' 0 dB','Vol Sampler R':'OFF','Vol Master':'-6 dB'}});
test('device check understands U64, U2+ and legacy sampler routing',()=>{
 assert.equal(Device.inspect(config()).ok,true);
 const plus=core();plus['Audio Output Settings']=config()['Audio Mixer'];assert.equal(Device.inspect(plus).ok,true);
 plus['Audio Output Settings']={'Left Channel Output':'SID Left','Right Channel Output':'SID + Samp R'};assert.equal(Device.inspect(plus).ok,true);
 plus['Audio Output Settings']['Right Channel Output']='SID Right';assert.equal(Device.inspect(plus).ok,false);
 delete plus['Audio Output Settings']['Right Channel Output'];assert.equal(Device.inspect(plus).rows.at(-1).ok,null);
});
test('disabled, missing, unexpected and effectively silent configuration never passes',()=>{
 for(const [key,value] of [['RAM Expansion Unit','Disabled'],['RAM Expansion Unit','GeoRAM Mode'],['REU Size','8 MB'],['Map Ultimate Audio $DF20-DFFF','Disabled']]){const c=config();c['C64 and Cartridge Settings'][key]=value;assert.equal(Device.inspect(c).ok,false,key);}
 for(const key of ['RAM Expansion Unit','REU Size','Map Ultimate Audio $DF20-DFFF']){const c=config();delete c['C64 and Cartridge Settings'][key];assert.equal(Device.inspect(c).ok,false,key);}
 const noUci=config();noUci['C64 and Cartridge Settings']['Command Interface']='Disabled';assert.equal(Device.inspect(noUci).ok,true);
 const noDma=config();noDma['Network Settings']={'Ultimate DMA Service':'Disabled'};assert.equal(Device.inspect(noDma).ok,false);
 for(const mixer of [{'Vol Sampler L':'OFF','Vol Sampler R':'OFF'},{'Vol Sampler L':'0 dB','Vol Master':'OFF'},{'Vol Sampler L':'-42 dB','Vol Sampler R':'-42 dB','Vol Master':'-42 dB'},{'Vol Sampler L':'0 dB','Vol Master':'unknown'},{'Vol Sampler L':{current:'0 dB'}}]){assert.equal(Device.inspect({...core(),'Audio Mixer':mixer}).ok,false);}
 assert.equal(Device.inspect({}).rows.every(row=>row.ok===null),true);
});
test('read uses only advertised known categories and observes abort before subsequent reads',async()=>{
 const c=config(),requests=[];
 const result=await Device.read(async path=>{requests.push(path);return path==='/v1/configs'?{categories:[...Object.keys(c),'Network settings']}:{[decodeURIComponent(path.split('/').at(-1))]:c[decodeURIComponent(path.split('/').at(-1))]};});
 assert.equal(result.ok,true);assert.equal(requests.length,3);assert.ok(requests.every(p=>!p.includes('Network')));
 assert.equal((await Device.read(async()=>({categories:['Unknown']}))).ok,false);
 const controller=new AbortController();let calls=0;
 await assert.rejects(Device.read(async()=>{calls++;controller.abort();return {categories:Object.keys(c)};},controller.signal),{name:'AbortError'});assert.equal(calls,1);
 await assert.rejects(Device.read(async()=>{throw Error('HTTP 403');}),/HTTP 403/);
});
