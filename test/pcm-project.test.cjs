'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {PcmAudio,PcmPlayer,PcmProject}=vm.runInNewContext(['pcm/pcm-audio.js','pcm/pcm-player.js','pcm/pcm-project.js'].map(file=>fs.readFileSync('src/'+file,'utf8')).join('\n')+'\n({PcmAudio,PcmPlayer,PcmProject});',{ArrayBuffer,Uint8Array,Float32Array,DataView,TextEncoder,TextDecoder});
const source=()=>({name:'Überleitung 🎶.wav',rate:48000,bits:24,channels:2,samples:Float32Array.from({length:4800},(_,i)=>Math.sin(i/19)*.7),shape:'do not store cached waveform',host:'do not store device address'});
const settings=()=>({rate:11025,capacity:128*1024,start:.01,end:.08,normalize:false,directory:'/Usb0/My Music',password:'do not store password',ticket:{id:'do not restore transfers'}});
const checksum=bytes=>new DataView(bytes.buffer).setUint32(16,PcmPlayer.crc32(bytes.subarray(24)),true);
function rewrite(bytes,change){const v=new DataView(bytes.buffer),n=v.getUint32(8,true),manifest=JSON.parse(new TextDecoder().decode(bytes.subarray(24,24+n)));change(manifest);const metadata=new TextEncoder().encode(JSON.stringify(manifest)),out=new Uint8Array(24+metadata.length+bytes.length-24-n);out.set(bytes.subarray(0,24));out.set(metadata,24);out.set(bytes.subarray(24+n),24+metadata.length);new DataView(out.buffer).setUint32(8,metadata.length,true);checksum(out);return out;}
test('project restores full float source and editing settings without quantizing',()=>{
 const original=source();original.samples[0]=-0;original.samples[1]=1e-40;
 const bytes=PcmProject.encode(original,settings()),restored=PcmProject.decode(bytes.buffer);
 assert.equal(restored.source.name,original.name);assert.equal(restored.source.duration,.1);assert.equal(restored.source.channels,2);assert.equal(restored.source.bits,24);
 assert.ok(Buffer.from(restored.source.samples.buffer).equals(Buffer.from(original.samples.buffer)));
 for(const key of ['rate','capacity','start','end','normalize','directory'])assert.equal(restored.settings[key],settings()[key]);
 assert.deepEqual([...PcmAudio.quantize(restored.source.samples,false)],[...PcmAudio.quantize(original.samples,false)]);
 const text=Buffer.from(bytes).toString();assert.equal(text.includes('do not'),false);assert.equal(Object.hasOwn(restored.source,'shape'),false);
});
test('project bounds reject truncation, extra bytes, header damage and payload bit flips',()=>{
 const bytes=PcmProject.encode(source(),settings());
 for(const data of [new ArrayBuffer(0),bytes.buffer.slice(0,-1),new Uint8Array([...bytes,0]).buffer])assert.throws(()=>PcmProject.decode(data));
 for(const offset of [0,8,12,16,20,24,bytes.length-1]){const b=bytes.slice();b[offset]^=1;assert.throws(()=>PcmProject.decode(b.buffer),String(offset));}
 const huge=bytes.slice();new DataView(huge.buffer).setUint32(12,16000001,true);assert.throws(()=>PcmProject.decode(huge.buffer));
});
test('project rejects unsupported version, malformed JSON and invalid UTF-8 even with valid checksum',()=>{
 const bytes=PcmProject.encode(source(),settings());
 assert.throws(()=>PcmProject.decode(rewrite(bytes,m=>m.version=3).buffer),/version is not supported/);
 for(const value of [0x7b,0xff]){const b=bytes.slice();b[25]=value;checksum(b);assert.throws(()=>PcmProject.decode(b.buffer));}
});
test('project validates restored settings before exposing a new session',()=>{
 const bytes=PcmProject.encode(source(),settings());
 for(const [key,value] of [['rate',123],['capacity',-1],['start',-.1],['start',.08],['end',1],['normalize','false'],['directory','/Usb0/../Bad'],['directory','/']])assert.throws(()=>PcmProject.decode(rewrite(bytes,m=>m.settings[key]=value).buffer),key);
 for(const [key,value] of [['rate',192001],['rate',8000.5],['name','../secret'],['name',''],['channels',3],['bits',12]])assert.throws(()=>PcmProject.decode(rewrite(bytes,m=>m.source[key]=value).buffer),key);
});
test('project rejects nonfinite and out-of-range samples on save and restore',()=>{
 const bytes=PcmProject.encode(source(),settings());
 for(const value of [NaN,Infinity,-Infinity,1.01,-1.01]){const s=source();s.samples[0]=value;assert.throws(()=>PcmProject.encode(s,settings()));const b=bytes.slice(),v=new DataView(b.buffer);v.setFloat32(24+v.getUint32(8,true),value,true);checksum(b);assert.throws(()=>PcmProject.decode(b.buffer));}
});
test('stereo project preserves channel separation and restores a mono preview',()=>{
 const original=source();
 original.planes=[new Float32Array(4800).fill(.25),new Float32Array(4800).fill(-.75)];
 const bytes=PcmProject.encode(original,settings()),restored=PcmProject.decode(bytes.buffer).source;
 assert.equal(restored.planes[0][2300],.25);assert.equal(restored.planes[1][2300],-.75);
 assert.equal(restored.samples[2300],-.25);
 assert.throws(()=>PcmProject.decode(rewrite(bytes,m=>m.version=1).buffer));
});
