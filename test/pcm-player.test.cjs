'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const PcmPlayer=vm.runInNewContext(fs.readFileSync('src/pcm/pcm-audio.js','utf8')+'\n'+fs.readFileSync('src/pcm/pcm-player-graphics.js','utf8')+'\n'+fs.readFileSync('src/pcm/pcm-player.js','utf8')+'\nPcmPlayer;',{TextEncoder,Uint8Array,DataView});
test('manual player package has a signed REU image and matching PRG',()=>{
 const b=PcmPlayer.bundle(new Uint8Array([0,128,255]),11025,'/Usb0/Music','12345678');
 assert.equal(b.files.length,2);assert.equal(b.files[0].bytes.length,0x1000000);
 assert.deepEqual([...b.files[0].bytes.slice(0,4)],[128,0,127,0]);
 assert.equal(Buffer.from(b.files[0].bytes.slice(-16)).toString(),'1234567800000000');
 const prg=b.files.at(-1).bytes;assert.equal(prg[0]+prg[1]*256,0x0801);
 assert.equal(Buffer.from(prg).includes(Buffer.from('/Usb0/Music')),false);
 assert.equal(PcmPlayer.timing(11025).divider,566);
});
test('player rejects ambiguous REU length and unsafe or unrepresentable paths',()=>{
 for(const n of [0,16777216,-1,1.5])assert.throws(()=>PcmPlayer.program(n,8000,'/Usb0/test.pcm'));
 for(const p of ['/','relative','/Usb0/../Music','/Usb0//Music','/Usb0/Müsik','/Usb0\\Music','/Usb0/"x"'])assert.throws(()=>PcmPlayer.folder(p));
 assert.equal(PcmPlayer.folder('/Usb0/My Music/'),'/Usb0/My Music');assert.throws(()=>PcmPlayer.program(1,8000,'/Usb0/bad\n.pcm'));
});
test('rate periods minimize playback pitch error for every supported rate',()=>{
 for(const rate of [8000,11025,16000,22050,32000,44100,48000]){const t=PcmPlayer.timing(rate);assert.ok(Math.abs(t.actualRate/rate-1)<.004);assert.equal(t.actualRate,6250000/(t.divider+1));}
});
test('the generated music envelope keeps different amplitudes visible',()=>{
 const bytes=Uint8Array.from({length:32*1024},(_,i)=>{
  const section=Math.floor(i/1024),amplitude=section%5===0?0:15+section*3;
  return 128+Math.round(Math.sin(i/9)*amplitude);
 });
 const prg=PcmPlayer.direct(bytes,11025,'1234567800000000','Neon Mix.wav').prg;
 const at=address=>2+address-0x0801;
 const bitmap=prg.slice(at(0x2000),at(0x2000)+8000);
 const bit=(x,y)=>!!(bitmap[((y>>3)*40+(x>>3))*8+(y&7)]&(0x80>>(x&7)));
 const heights=Array.from({length:68},(_,x)=>{
  let count=0;for(let y=104;y<=144;y++)if(bit(24+x*4,y))count++;
  return count;
 });
 assert.ok(new Set(heights).size>=3,`waveform should not collapse to one solid rectangle: ${heights}`);
 assert.ok(heights.includes(1),'silent sections should retain only the centerline');
 assert.equal(prg[at(0x2000)+8000],0,'bitmap terminates before the reserved screen source');
});
test('LED player accepts the longest 16 MiB REU sample without an extra time limit',()=>{
 const bytes=new Uint8Array(PcmPlayer.DIRECT_MAX_SAMPLES).fill(128);
 for(let i=4000;i<4800;i++)bytes[i]=128+Math.round(90*Math.sin(2*Math.PI*70*i/8000));
 const duration=bytes.length/PcmPlayer.timing(8000).actualRate;
 assert.ok(duration>34*60);
 const prepared=PcmPlayer.direct(bytes,8000,'1234567800000000','LONG REU TEST',{
  ledTest:true,ledMode:'rhythm'
 });
 assert.ok(prepared.beatCount>=1);
 assert.ok(0x0801+prepared.prg.length-2<0xa000,'packed LED data must fit below C64 ROM');
});
test('ZIP has standard CRC-32, correct directory offsets and complete contents',()=>{
 assert.equal(PcmPlayer.crc32(new TextEncoder().encode('123456789')),0xcbf43926);
 const b=PcmPlayer.bundle(new Uint8Array([1,128,254]),8000,'/Usb0','12345678'),z=PcmPlayer.zip(b.files),v=new DataView(z.buffer);
 assert.equal(v.getUint32(z.length-22,true),0x06054b50);assert.equal(v.getUint16(z.length-12,true),2);
 const central=v.getUint32(z.length-6,true);assert.equal(v.getUint32(central,true),0x02014b50);
 let cursor=0;for(const f of b.files){assert.equal(v.getUint32(cursor,true),0x04034b50);const len=v.getUint16(cursor+26,true),size=v.getUint32(cursor+18,true);assert.equal(Buffer.from(z.slice(cursor+30,cursor+30+len)).toString(),f.name);assert.ok(Buffer.from(z.slice(cursor+30+len,cursor+30+len+size)).equals(Buffer.from(f.bytes)));cursor+=30+len+size;}assert.equal(cursor,central);
});
// Emulator fixtures use the exact runtime generator, including all dynamic patching.
const output=path.resolve('test/results/pcm-player');fs.mkdirSync(output,{recursive:true});
for(const [name,count] of [['short',11025],['banked',0x123456]])fs.writeFileSync(path.join(output,name+'.prg'),PcmPlayer.program(count,11025,'/Usb0/audio-12345678.pcm'));
fs.writeFileSync(path.join(output,'short-de.prg'),PcmPlayer.program(11025,11025,'/Usb0/audio-12345678.pcm',null,{language:'de'}));
fs.writeFileSync(path.join(output,'direct.prg'),PcmPlayer.direct(new Uint8Array([0,128,255]),11025,'1234567800000000').prg);
const shaped=Uint8Array.from({length:11025},(_,i)=>128+Math.round(Math.sin(i/17)*115*i/11025));
fs.writeFileSync(path.join(output,'direct-long.prg'),PcmPlayer.direct(shaped,11025,'1234567800000000','Überflug 01.wav').prg);
fs.writeFileSync(path.join(output,'direct-short.prg'),PcmPlayer.direct(new Uint8Array(1100).fill(128),11025,'1234567800000000','Loop.wav').prg);
const pack=PcmPlayer.bundle(new Uint8Array([0,128,255]),11025,'/Usb0','12345678');fs.writeFileSync(path.join(output,'package.zip'),PcmPlayer.zip(pack.files));
