'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs');
const PcmAudio = vm.runInNewContext(fs.readFileSync('src/pcm/pcm-audio.js', 'utf8') + '\nPcmAudio;', {ArrayBuffer, Uint8Array, Float32Array, DataView});
function wave(kind, bits, channels, frames) {
 const block = bits / 8 * channels, data = new Uint8Array(44 + block * frames.length), v = new DataView(data.buffer);
 for (const [at, text] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']]) [...text].forEach((c,i)=>data[at+i]=c.charCodeAt(0));
 v.setUint32(4,data.length-8,true);v.setUint32(16,16,true);v.setUint16(20,kind,true);v.setUint16(22,channels,true);v.setUint32(24,8000,true);v.setUint32(28,8000*block,true);v.setUint16(32,block,true);v.setUint16(34,bits,true);v.setUint32(40,data.length-44,true);
 frames.flat().forEach((sample,i)=>{const at=44+i*bits/8;if(kind===3)v.setFloat32(at,sample,true);else if(bits===8)v.setUint8(at,sample);else if(bits===16)v.setInt16(at,sample,true);else if(bits===24){data[at]=sample;data[at+1]=sample>>8;data[at+2]=sample>>16;}else v.setInt32(at,sample,true);});
 return data.buffer;
}
test('imports signed PCM depths, mixes stereo and handles float',()=>{
 for(const bits of [16,24,32]){const max=2**(bits-1);const result=PcmAudio.readWav(wave(1,bits,2,[[-max,max/2],[0,0]]));assert.deepEqual([...result.samples],[-.25,0]);assert.equal(result.rate,8000);}
 assert.deepEqual([...PcmAudio.readWav(wave(3,32,1,[[-.5],[.25]])).samples],[-.5,.25]);
 assert.deepEqual([...PcmAudio.readWav(wave(1,8,1,[[0],[128],[255],[128]])).samples],[-1,0,127/128,0]);
});
test('8-bit silence and saturation; normalized quiet samples',()=>{
 assert.deepEqual([...PcmAudio.quantize(new Float32Array([-2,-1,0,1,2]),false)],[0,0,128,255,255]);
 assert.deepEqual([...PcmAudio.quantize(new Float32Array([0,0]),true)],[128,128]);
 assert.deepEqual([...PcmAudio.quantize(new Float32Array([-.25,0,.25]),true)],[3,128,253]);
});
test('WAV exports odd-sized data with padding and round trips exactly',()=>{
 const bytes=new Uint8Array([0,128,255]);const output=PcmAudio.wav(bytes,11025);assert.equal(output.length,48);assert.equal(new DataView(output.buffer).getUint32(40,true),3);
 const decoded=PcmAudio.readWav(output.buffer);assert.equal(decoded.rate,11025);assert.deepEqual([...PcmAudio.quantize(decoded.samples,false)],[...bytes]);
});
test('REU exports byte zero sample data and unsigned silence; rejects overflow',()=>{
 const output=PcmAudio.reu(new Uint8Array([1,2,3]),128*1024);assert.equal(output.length,128*1024);assert.deepEqual([...output.slice(0,5)],[1,2,3,128,128]);assert.equal(output.at(-1),128);
 assert.throws(()=>PcmAudio.reu(new Uint8Array(128*1024+1),128*1024));assert.throws(()=>PcmAudio.reu(new Uint8Array(1),123));
});
test('rejects truncated files, compressed WAV, misalignment and nonfinite float',()=>{
 const base=wave(1,16,1,[[0],[1]]);assert.throws(()=>PcmAudio.readWav(base.slice(0,-1)));
 const compressed=base.slice(0);new DataView(compressed).setUint16(20,6,true);assert.throws(()=>PcmAudio.readWav(compressed));
 const broken=base.slice(0);new DataView(broken).setUint32(40,3,true);assert.throws(()=>PcmAudio.readWav(broken));
 assert.throws(()=>PcmAudio.readWav(wave(3,32,1,[[NaN]])));
});
test('reads WAV with ancillary chunks before data',()=>{
 const base=new Uint8Array(wave(1,8,1,[[0],[128]]));const extra=new Uint8Array(base.length+10);extra.set(base.slice(0,36));extra.set([74,85,78,75,1,0,0,0,65,0],36);extra.set(base.slice(36),46);new DataView(extra.buffer).setUint32(4,extra.length-8,true);
 assert.deepEqual([...PcmAudio.readWav(extra.buffer).samples],[-1,0]);
});
