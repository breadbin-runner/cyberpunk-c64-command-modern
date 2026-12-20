'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {setTimeout:pause}=require('node:timers/promises');
const {execFileSync}=require('node:child_process');
const {queryWindows,localNeighbors}=require('../src/live/neighbors.cjs');
const {movie}=require('../src/live/vic-capture.cjs');

test('Windows cache accepts localized rows and passes only the confirmed adapter',async()=>{
  const systemRoot='C:\\Windows';
  const query=()=>queryWindows({systemRoot,run:async(file,args,options)=>{
    assert.equal(file,'C:\\Windows\\System32\\arp.exe');
    assert.deepEqual(args,['-a']);
    assert.ok(options.windowsHide&&!options.shell&&options.timeout);
    return {stdout:['Schnittstelle: 192.168.10.2 --- 0x9',' Internetadresse Physische Adresse Typ',
      '  192.168.10.8    12-34-56-78-90-AB  dynamisch',
      '  192.168.10.9    12-34-56-78-90-AC  dynamic',
      '  999.168.10.1 12-34-56-78-90-AB invalid'].join('\r\n')};
  }});
  const reader=localNeighbors({local:query});
  const info={ethernet_mac:'12:34:56:78:90:ab',wifi_mac:'12:34:56:78:90:ad'};
  assert.equal(await reader.read(info),'(192.168.10.8) at 12:34:56:78:90:ab on LAN\n');
  reader.close();
  await assert.rejects(reader.read(info),/VIC_WIRE/);
  await assert.rejects(queryWindows({systemRoot:'relative'}),/VIC_WIRE/);
});

const ffmpeg=process.env.C64_TEST_FFMPEG;
for(const height of [240,272]){
  const stereo=height===272;
  test('Windows recording pipeline '+height+' lines with silent test data',{skip:!ffmpeg},async t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'c64 video '));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    const file=path.join(dir,'VIC.mp4');
    const frame={height,bytes:Buffer.alloc(192*height,0x21)};
    let failed=false;
    const take=movie(ffmpeg,file,frame,stereo,()=>{failed=true;},true);
    for(let i=0;i<11;i++){
      if(stereo)take.pcm(Buffer.alloc(3840),0);
      take.frame(frame);
      await pause(20);
    }
    const result=await take.finish();
    assert.equal(failed,false);
    assert.ok(result.count>=10);
    assert.deepEqual(fs.readdirSync(dir),['VIC.mp4']);
    assert.equal(fs.readFileSync(file).toString('ascii',4,8),'ftyp');
    if(process.env.C64_TEST_FFPROBE){
      const {streams}=JSON.parse(execFileSync(process.env.C64_TEST_FFPROBE,['-v','error','-show_streams','-of','json',file]));
      assert.equal(streams.length,stereo?2:1);
      const [v,a]=streams;
      assert.equal(v.width,768);assert.equal(v.height,height*2);
      assert.equal(v.display_aspect_ratio,'4:3');assert.equal(v.nb_frames,String(result.count));
      assert.equal(v.r_frame_rate,stereo?'50/1':'60/1');
      if(stereo){assert.equal(a.channels,2);assert.equal(a.sample_rate,'48000');}
    }
  });
}
