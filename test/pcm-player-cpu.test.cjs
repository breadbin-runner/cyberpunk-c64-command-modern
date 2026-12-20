'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const runtime=vm.runInNewContext(fs.readFileSync('src/pcm/pcm-audio.js','utf8')+'\n'+fs.readFileSync('src/pcm/pcm-player-graphics.js','utf8')+'\n'+fs.readFileSync('src/pcm/pcm-player.js','utf8')+'\n({player:PcmPlayer,graphics:PcmGraphics});',{TextEncoder,Uint8Array,DataView});
const {player,graphics}=runtime;

// Small NMOS 6502 runner for the instructions emitted by the visual player.
// The register stubs check control flow; they do not model FPGA audio timing.
function run(prg,stopAfterTicks=135,keyEvents=[],captureAfterTicks=90,onKey=null,device={}){
 const mem=new Uint8Array(65536),tag=Buffer.from('1234567800000000');
 mem.set(prg.slice(2),0x0801);mem[0xdf21]=device.audio===false?0:0x10;
 mem[0x01fe]=0xff;mem[0x01ff]=0x01;mem[0xd418]=15;
 let pc=0x080d,sp=0xfd,a=0,x=0,y=0,c=0,z=0,n=0,steps=0,startTick=-1,starts=0,loaded=false,mid=null;
 const startOffsets=[],keys=keyEvents.slice(),sent=[],sidWrites=[],printed=[];
 const read=p=>mem[p&65535],write=(p,v)=>{
  p&=65535;v&=255;mem[p]=v;
  if(p===0xd404||p===0xd412)sidWrites.push([Math.floor(steps/100),p,v]);
  if(p===0xdf01&&v===0x91){if(device.empty!==true){mem.set(tag,0x0334);loaded=true;}}
  if(p===0xdf20&&v===1){assert.ok(loaded,'playback needs the matching REU marker');starts++;startOffsets.push([...mem.slice(0xdf24,0xdf28)]);if(startTick<0)startTick=Math.floor(steps/100);}
 };
 const word=p=>read(p)|(read(p+1)<<8),nz=v=>{v&=255;z=+(v===0);n=+(!!(v&128));return v;};
 const compare=(left,right)=>{const result=(left-right)&255;c=+(left>=right);nz(result);};
 const branch=condition=>{const displacement=read(pc+1);pc=(pc+2+(condition?(displacement<128?displacement:displacement-256):0))&65535;};
 const push=v=>{write(0x100+sp,v);sp=(sp-1)&255;},pop=()=>{sp=(sp+1)&255;return read(0x100+sp);};
 for(;steps<1000000&&pc!==0x0200;steps++){
  mem[0xd012]=(steps>>2)&255;mem[0xa2]=Math.floor(steps/100)&255;mem[0xa1]=(Math.floor(steps/100)>>8)&255;
  if(startTick>=0&&Math.floor(steps/100)-startTick>=captureAfterTicks&&!mid)mid=mem.slice();
  const op=read(pc),abs=word(pc+1);
  switch(op){
   case 0xd8:pc++;break; // CLD
   case 0x18:c=0;pc++;break;case 0x38:c=1;pc++;break;
   case 0xa9:a=nz(read(pc+1));pc+=2;break;case 0xad:a=nz(read(abs));pc+=3;break;
   case 0xbd:a=nz(read((abs+x)&65535));pc+=3;break;
   case 0xb1:a=nz(read(word(read(pc+1))+y));pc+=2;break;case 0xb9:a=nz(read(abs+y));pc+=3;break;
   case 0xa2:x=nz(read(pc+1));pc+=2;break;case 0xae:x=nz(read(abs));pc+=3;break;
   case 0xa0:y=nz(read(pc+1));pc+=2;break;
   case 0x8d:write(abs,a);pc+=3;break;case 0x9d:write(abs+x,a);pc+=3;break;
   case 0x99:write(abs+y,a);pc+=3;break;case 0x91:write(word(read(pc+1))+y,a);pc+=2;break;case 0x8e:write(abs,x);pc+=3;break;
   case 0xe8:x=nz(x+1);pc++;break;case 0xc8:y=nz(y+1);pc++;break;
   case 0xaa:x=nz(a);pc++;break;case 0x8a:a=nz(x);pc++;break;case 0xa8:y=nz(a);pc++;break;case 0x0a:c=(a>>7)&1;a=nz(a<<1);pc++;break;
   case 0xee:write(abs,nz(read(abs)+1));pc+=3;break;
   case 0xce:write(abs,nz(read(abs)-1));pc+=3;break;
   case 0xc9:compare(a,read(pc+1));pc+=2;break;case 0xcd:compare(a,read(abs));pc+=3;break;
   case 0xdd:compare(a,read(abs+x));pc+=3;break;case 0xe0:compare(x,read(pc+1));pc+=2;break;
   case 0xec:compare(x,read(abs));pc+=3;break;case 0xc0:compare(y,read(pc+1));pc+=2;break;
   case 0x69:{const sum=a+read(pc+1)+c;c=+(sum>255);a=nz(sum);pc+=2;break;}
   case 0x6d:{const sum=a+read(abs)+c;c=+(sum>255);a=nz(sum);pc+=3;break;}
   case 0xed:{const difference=a-read(abs)-(1-c);c=+(difference>=0);a=nz(difference);pc+=3;break;}
   case 0x5d:a=nz(a^read((abs+x)&65535));pc+=3;break;
   case 0x49:a=nz(a^read(pc+1));pc+=2;break;case 0x29:a=nz(a&read(pc+1));pc+=2;break;
   case 0x2d:a=nz(a&read(abs));pc+=3;break;case 0x09:a=nz(a|read(pc+1));pc+=2;break;
   case 0x4c:pc=abs;break;
   case 0xf0:branch(z===1);break;case 0xd0:branch(z===0);break;
   case 0x90:branch(c===0);break;case 0xb0:branch(c===1);break;
   case 0x20:
    if(abs>=0xff00||abs===0xe544){
      if(abs===0xffe1){z=0;}
      else if(abs===0xffe4){
       const elapsed=Math.floor(steps/100)-startTick;
       a=startTick>=0&&keys.length&&elapsed>=keys[0][0]?keys.shift()[1]:startTick>=0&&elapsed>=stopAfterTicks?81:0;
       if(a){sent.push([elapsed,a]);onKey?.(a,mem);}
       nz(a);
      }
      else if(abs===0xffd2)printed.push(String.fromCharCode(a));
      else if(abs!==0xe544)throw Error(`Unexpected Kernal call ${abs.toString(16)}`);
      pc+=3;
    }else{push((pc+2)>>8);push((pc+2)&255);pc=abs;}
    break;
   case 0x60:pc=(pop()|(pop()<<8))+1;pc&=65535;break;
   default:throw Error(`Unsupported opcode ${op.toString(16)} at ${pc.toString(16)}`);
  }
 }
 assert.equal(pc,0x0200,`player did not return to BASIC after ${steps} instructions`);
 return {mem,mid,starts,startOffsets,sent,sidWrites,steps,printed:printed.join('')};
}
const line=(mem,row)=>Array.from(mem.slice(0x0400+row*40,0x0400+(row+1)*40),v=>v>=1&&v<=26?String.fromCharCode(v+64):String.fromCharCode(v)).join('');

test('visual PRG animates waveform, pulse and long-title ticker while playing',()=>{
 const count=11025*10,levels=Array.from({length:68},(_,i)=>i%5),pulse=Array.from({length:48},(_,i)=>i%2?8:1);
 const prg=player.program(count,11025,null,player.marker('1234567800000000'),{
  name:'AVRIL LAVIGNE - COMPLICATED LIVE EXTENDED.wav',waveform:levels,pulse
 });
 const {mem,mid,starts}=run(prg,135);
 assert.equal(starts,1);
 assert.equal(mid[0xd011],0x3b,'hi-res bitmap mode should be active');
 assert.equal(mid[0xd018],0x18,'screen and bitmap addresses should be selected');
 const titleAt=0x2000+(8*40+3)*8;
 const initialAt=2+titleAt-0x0801;
 assert.notDeepEqual([...mid.slice(titleAt,titleAt+34*8)],[...prg.slice(initialAt,initialAt+34*8)],'long title must scroll in bitmap RAM');
 const statusAt=0x2000+(19*40+29)*8;
 const expected=graphics.create('CONTROL TEST',11025,10,levels).status[1];
 assert.deepEqual([...mid.slice(statusAt,statusAt+80)],[...expected]);
 const colors=mid.slice(0x0400+14*40+3,0x0400+14*40+37);
 assert.ok(colors.includes(0xa0),'played waveform should be pink');
 assert.ok(colors.some(color=>color===0x70||color===0x10||color===0x40),'current column should glow');
 assert.ok(colors.includes(0x30),'future waveform should be cyan');
 assert.equal(mem[0xd011],0x1b,'Q must restore text mode');
 assert.equal(mem[0xdf20],0,'Q must stop audio before returning to BASIC');
});

test('pause, resume, stop, restart and loop retain playback controls',()=>{
 const prg=player.program(11025*10,11025,null,player.marker('1234567800000000'),{
  name:'CONTROL TEST',waveform:new Array(68).fill(2),pulse:new Array(48).fill(4)
 });
 const {mem,mid,starts,startOffsets,sent}=run(prg,230,[[20,32],[30,32],[40,83],[50,82],[60,76]],190);
 assert.equal(starts,3);
 assert.deepEqual(startOffsets[0],[1,0,0,0]);
 assert.notDeepEqual(startOffsets[1],[1,0,0,0]);
 assert.deepEqual(startOffsets[2],[1,0,0,0]);
 const loopAt=0x2000+(10*40+35)*8;
 assert.deepEqual([...mid.slice(loopAt,loopAt+24)],[...graphics.create('CONTROL TEST',11025,10,new Array(68).fill(2)).loop[1]],JSON.stringify({sent}));
 const artwork=graphics.create('CONTROL TEST',11025,10,new Array(68).fill(2));
 const badgeAt=0x2000+(6*40+32)*8;
 assert.deepEqual([...mid.slice(badgeAt,badgeAt+5*8)],[...artwork.bitmap.slice((6*40+32)*8,(6*40+37)*8)],
  'the 8-BIT badge must remain complete when LOOP changes');
 const rateAt=0x2000+(11*40+29)*8;
 assert.deepEqual([...mid.slice(rateAt,rateAt+9*8)],[...artwork.bitmap.slice((11*40+29)*8,(11*40+38)*8)],
  'the sample-rate label must not share bitmap cells with LOOP');
 assert.equal(mem[0xd011],0x1b);
 assert.equal(mem[0xdf20],0);
});

test('Music-reactive player gates UltiSID voices on detected music beats and releases them on exit',()=>{
 const samples=Uint8Array.from({length:11025*8},(_,i)=>128+Math.round(Math.sin(i/7)*(i%(11025/2)<2500?90:18)));
 const beats=player.ledEvents(samples,11025);
 assert.ok(beats.reduce((sum,value)=>sum+value,0)>=8,'test music should have detectable transients');
 const prepared=player.direct(samples,11025,'1234567800000000','LIGHT TEST',{ledTest:true});
 const {mem,starts,sidWrites}=run(prepared.prg,200,[[25,32],[35,32]],120);
 assert.equal(starts,2,'resume restarts the PCM channel');
 assert.ok(sidWrites.some(([,address,value])=>address===0xd404&&value===0x11),'red voice must pulse');
 assert.ok(sidWrites.some(([,address,value])=>address===0xd412&&value===0x11),'blue voice must pulse');
 assert.equal(mem[0xd418],0,'the SID supplying the light envelopes is inaudible');
 assert.equal(mem[0xd404],0x10,'red gate is released on exit');
 assert.equal(mem[0xd412],0x10,'blue gate is released on exit');
 const plain=player.direct(samples,11025,'1234567800000000','NORMAL').prg;
 const noLight=run(plain,20);
 assert.equal(noLight.sidWrites.length,0,'player without lighting must leave SID gates alone');
 assert.equal(noLight.mem[0xd418],15,'player without lighting must leave SID volume alone');
});

test('rhythm LED mode follows bass accents, sensitivity and selected pulse length',()=>{
 const rate=11025,samples=Uint8Array.from({length:rate*6},(_,i)=>{
  const time=i/rate,phase=time%0.5;
  const bed=Math.sin(2*Math.PI*250*time)*8;
  const kick=phase<0.08?Math.sin(2*Math.PI*70*time)*10*Math.exp(-phase*20):0;
  return Math.round(128+bed+kick);
 });
 const counts=['low','normal','high'].map(sensitivity=>player.ledEvents(samples,rate,{mode:'rhythm',sensitivity}).reduce((sum,value)=>sum+value,0));
 assert.ok(counts[0]<counts[1]&&counts[1]<=counts[2],`sensitivity must admit more quiet kicks: ${counts}`);
 assert.ok(counts[1]>=8,'rhythm detector should find repeated bass accents');
 const steady=Uint8Array.from({length:rate*4},(_,i)=>Math.round(128+Math.sin(2*Math.PI*220*i/rate)*65));
 assert.equal(player.ledEvents(steady,rate,{mode:'rhythm'}).reduce((sum,value)=>sum+value,0),0,'a sustained tone is not a beat');
 const prepare=hold=>player.direct(samples,rate,'1234567800000000','RHYTHM TEST',{
  ledTest:true,ledMode:'rhythm',ledSensitivity:'normal',ledHold:hold
 });
 const short=run(prepare(1).prg,170).sidWrites;
 const long=run(prepare(4).prg,170).sidWrites;
 const firstPulse=writes=>{
  const index=writes.findIndex(([,address,value])=>address===0xd404&&value===0x11);
  return writes.slice(index+1).find(([tick,address,value])=>address===0xd404&&value===0x10)[0]-writes[index][0];
 };
 assert.ok(firstPulse(long)>firstPulse(short),'long pulse must hold the SID gate longer');
 assert.throws(()=>player.direct(samples,rate,'1234567800000000','BAD',{ledTest:true,ledHold:7}),/duration/);
});

// Decode the bitmap actually written by the executing C64, independently of
// the state/action tables. Captures are taken when GETIN accepts the next key.
function caption(memory,glyphs,row,column,width) {
 const symbols=' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:-/';
 const at=0x2000+(row*40+column)*8;
 let text='';
 for(let cell=0;cell<width;cell++){
   const pixels=memory.slice(at+cell*8,at+cell*8+8);
   const char=[...symbols].find(c=>{
     const offset=(c.charCodeAt(0)-32)*8;
     return pixels.every((v,line)=>v===glyphs[offset+line]);
   });
   text+=char??'?';
 }
 return text.trim();
}

test('localized bitmap keys show the next action in every transport state',()=>{
 const glyphs=graphics.create('TEST',11025,10,[]).glyphs;
 for(const lang of ['de','en']){
   const de=lang==='de',options={language:lang};
   const bytes=new Uint8Array(110250).fill(128),tag='1234567800000000';
   const prepared=player.direct(bytes,11025,tag,'Mix.wav',options);
   const manual=player.bundle(bytes,11025,'/Temp',tag,'Mix.wav',lang);
   assert.deepEqual(prepared.prg,manual.files[1].bytes,'Direct and manual paths must use the same localized player');
   function capture(key,mem){
     return [key,caption(mem,glyphs,19,29,10),caption(mem,glyphs,21,12,8),caption(mem,glyphs,10,35,3)];
   }
   const log=[];
   const result=run(prepared.prg,300,[[30,32],[60,32],[90,83],[120,76],[160,32],[220,82]],0,(key,mem)=>{
     assert.equal(caption(mem,glyphs,21,2,9),de?'LEERTASTE':'SPACE');
     assert.equal(caption(mem,glyphs,11,29,9),'11025 HZ');
     log.push(capture(key,mem));
   });
   const play=de?'SPIELT':'PLAYING',paused=de?'PAUSE':'PAUSED',stop=de?'GESTOPPT':'STOPPED';
   const start=de?'START':'PLAY',off=de?'AUS':'OFF',on=de?'AN':'ON';
   assert.deepEqual(log,[[32,play,'PAUSE',off],[32,paused,de?'WEITER':'RESUME',off],
     [83,play,'PAUSE',off],[76,stop,start,off],[32,stop,start,on],[82,play,'PAUSE',on],[81,play,'PAUSE',on]]);
   assert.equal(result.starts,4);
   const short=player.direct(bytes.slice(0,5512),11025,tag,'Short',options);
   run(short.prg,140,[],0,(key,mem)=>{
     assert.deepEqual(capture(key,mem),[81,de?'BEENDET':'FINISHED',de?'NOCHMAL':'REPLAY',off]);
     assert.equal(caption(mem,glyphs,19,7,5),'00:01','final elapsed time matches rounded duration');
     assert.equal(caption(mem,glyphs,19,15,5),'00:01');
   });
 }
});

test('G switches the direct, offline and LED player in place, keeping transport, loop and sampler position',()=>{
 const glyphs=graphics.create('TEST',11025,10,[]).glyphs;
 const bytes=new Uint8Array(11025*20).fill(128);
 for(let beat=0;beat<bytes.length;beat+=5512)bytes.fill(240,beat,beat+100);
 const tag='1234567800000000';
 for(const language of ['de','en']){
  for(const kind of ['offline','direct','led']){
   const options={language,ledTest:kind==='led'};
   const prg=kind==='offline'?player.bundle(bytes,11025,'/Temp',tag,'Concert',language).files[1].bytes:
     player.direct(bytes,11025,tag,'Concert',options).prg;
   let de=language==='de',loop=false,state='playing';
   const keys=[[20,71],[50,76],[75,32],[110,71],[200,32],[240,83],[270,71],[350,82],[410,71]];
   const {starts,startOffsets}=run(prg,540,keys.slice(),0,(key,mem)=>{
    const playing=de?'SPIELT':'PLAYING',paused=de?'PAUSE':'PAUSED',stopped=de?'GESTOPPT':'STOPPED';
    assert.equal(caption(mem,glyphs,6,22,7),'G DE/EN');
    assert.equal(caption(mem,glyphs,10,3,10),de?'WELLENFORM':'WAVEFORM');
    assert.equal(caption(mem,glyphs,21,2,9),de?'LEERTASTE':'SPACE');
    assert.equal(caption(mem,glyphs,23,4,8),de?'NEUSTART':'RESTART');
    assert.equal(caption(mem,glyphs,23,28,4),de?'ENDE':'QUIT');
    assert.equal(caption(mem,glyphs,19,29,10),state==='playing'?playing:state==='paused'?paused:stopped);
    assert.equal(caption(mem,glyphs,10,35,3),loop?(de?'AN':'ON'):(de?'AUS':'OFF'));
    if(kind==='led')assert.equal(caption(mem,glyphs,6,12,9),de?'SID-LICHT':'SID LIGHT');
    if(key===71)de=!de;
    if(key===76)loop=!loop;
    if(key===32)state=state==='playing'?'paused':'playing';
    if(key===83)state='stopped';
    if(key===82)state='playing';
   });
   assert.equal(starts,3,'Only the initial start, deliberate resume and replay start the sampler.');
   assert.notDeepEqual(startOffsets[0],startOffsets[1],'Resume continues from the paused position.');
  }
 }
});

test('hardware and marker failures print the current language and leave the sampler stopped',()=>{
 const bytes=new Uint8Array(512),tag='1234567800000000';
 for(const lang of ['de','en']){
  const de=lang==='de';
  const legacy=player.program(512,11025,'/Usb0/test.pcm',null,{language:lang});
  const unavailable=run(legacy,0);
  assert.ok(unavailable.printed.includes(de?'COMMAND INTERFACE UND ULTIMATE AUDIO':'ENABLE COMMAND INTERFACE AND'));
  assert.equal(unavailable.starts,0);
  for(const prg of [player.direct(bytes,11025,tag,'Test',{language:lang}).prg,
    player.direct(bytes,11025,tag,'Test',{language:lang,ledTest:true}).prg,
    player.bundle(bytes,11025,'/Temp',tag,'Test',lang).files[1].bytes]){
   const audio=run(prg,0,[],0,null,{audio:false}),missing=run(prg,0,[],0,null,{empty:true});
   assert.ok(audio.printed.includes(de?'ULTIMATE AUDIO EINSCHALTEN':'ENABLE ULTIMATE AUDIO'));
   assert.ok(missing.printed.includes(de?'PRUEFE REU-SAMPLE':'CHECKING REU SAMPLE'));
   assert.ok(missing.printed.includes(de?'KEIN PASSENDES REU-SAMPLE':'NO MATCHING REU SAMPLE'));
   assert.equal(audio.starts+missing.starts,0);
  }
 }
});


test('the light player identifies its running session and reports transport, liveness, exit and failed starts',()=>{
 const id='1234567800000000',sample=new Uint8Array(11025*2).fill(128);
 const prepared=player.direct(sample,11025,id,'Quiet',{light:true});
 assert.equal(prepared.beatCount,0,'quiet material is still playable with lighting enabled');
 const header=0x0810,state=header+20;
 const tag=Buffer.from('PCML'+id);
 const offset=2+header-0x0801;
 assert.deepEqual(Buffer.from(prepared.prg.slice(offset,offset+20)),tag);
 assert.equal(prepared.prg[offset+20],5);
 const events=[[10,32],[26,32],[35,83],[55,82],[650,32],[674,76],[1390,81]];
 const snapshots=[];
 const {mem,starts}=run(prepared.prg,1450,events,0,(key,memory)=>{
   assert.deepEqual(Buffer.from(memory.slice(header,state)),tag);
   snapshots.push({state:memory[state],clock:memory[state+1]+256*memory[state+2]});
 });
 assert.deepEqual(snapshots.map(x=>x.state),[1,2,1,0,3,1,1]);
 assert.equal(new Set(snapshots.map(x=>x.clock)).size,events.length);
 assert.ok(snapshots.at(-1).clock>255,'the clock spans more than one low-byte rollover');
 assert.ok(starts>=5,'looping and replay keep the existing session alive');
 assert.equal(mem[state],4,'quitting is explicit even if the PRG remains in RAM');
 assert.equal(run(prepared.prg,0,[],0,null,{audio:false}).mem[state],6);
 assert.equal(run(prepared.prg,0,[],0,null,{empty:true}).mem[state],6);

 const bundle=player.bundle(sample,11025,'/Temp',id,'Quiet','de',{light:true});
 assert.deepEqual(Buffer.from(bundle.files[1].bytes.slice(offset,offset+20)),tag);
 const plain=player.direct(sample,11025,id,'Quiet',{light:false});
 assert.notDeepEqual(Buffer.from(plain.prg.slice(offset,offset+20)),tag);
});
