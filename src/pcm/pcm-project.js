/* Portable editing state. Audio is the imported mono or stereo Float32 source, before
   trimming, resampling or quantization; no host, password or transfer ticket. */
const PcmProject = (() => {
  const MAGIC='PCMSTUD1', HEADER=24, MAX_MANIFEST=16384, MAX_FRAMES=16000000;
  const MAX_BYTES=HEADER+MAX_MANIFEST+MAX_FRAMES*8;
  const invalid=()=>Error('Invalid or damaged audio project.');
  function validate(manifest,count) {
    if(!manifest||manifest.format!=='c64-command-pcm-studio')throw invalid();
    if(![1,2].includes(manifest.version))throw Error('This audio project version is not supported.');
    const source=manifest.source,settings=manifest.settings;
    if(!source||!settings||!Number.isInteger(count)||count<1||count>MAX_FRAMES)throw invalid();
    if(typeof source.name!=='string'||!source.name.length||source.name.length>1024||/[\x00-\x1f\\/]/.test(source.name))throw invalid();
    if(!Number.isInteger(source.rate)||source.rate<8000||source.rate>192000||![1,2].includes(source.channels)||![8,16,24,32].includes(source.bits))throw invalid();
    if(!PcmAudio.RATES.includes(settings.rate)||!PcmAudio.CAPACITIES.includes(settings.capacity)||typeof settings.normalize!=='boolean')throw invalid();
    if(!Number.isFinite(settings.start)||!Number.isFinite(settings.end)||settings.start<0||settings.start>=count/source.rate||settings.end<=settings.start||settings.end>count/source.rate+1e-9)throw invalid();
    if(typeof settings.directory!=='string')throw invalid();
    let directory;try{directory=PcmPlayer.folder(settings.directory);}catch{throw invalid();}
    // Copy only the supported fields from the untrusted manifest.
    return {source:{name:source.name,rate:source.rate,channels:source.channels,bits:source.bits},settings:{rate:settings.rate,capacity:settings.capacity,normalize:settings.normalize,start:settings.start,end:settings.end,directory}};
  }
  function encode(source,settings) {
    if(!(source?.samples instanceof Float32Array))throw invalid();
    const count=source.samples.length;
    const planes=source.planes || [source.samples];
    if(planes.length!==1 && !(planes.length===2 && source.channels===2))throw invalid();
    const version=planes.length;
    const checked=validate({format:'c64-command-pcm-studio',version,source,settings},count);
    const manifest=new TextEncoder().encode(JSON.stringify({format:'c64-command-pcm-studio',version,...checked}));
    if(manifest.length>MAX_MANIFEST)throw invalid();
    const output=new Uint8Array(HEADER+manifest.length+count*4*planes.length),view=new DataView(output.buffer);
    output.set(new TextEncoder().encode(MAGIC));view.setUint32(8,manifest.length,true);view.setUint32(12,count,true);
    output.set(manifest,HEADER);
    planes.forEach((plane,channel)=>{
      if(!(plane instanceof Float32Array)||plane.length!==count)throw invalid();
      for(let i=0;i<count;i++){
        const value=plane[i];if(!Number.isFinite(value)||Math.abs(value)>1)throw invalid();
        view.setFloat32(HEADER+manifest.length+(channel*count+i)*4,value,true);
      }
    });
    view.setUint32(16,PcmPlayer.crc32(output.subarray(HEADER)),true);
    return output;
  }
  function decode(buffer) {
    if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<HEADER||buffer.byteLength>MAX_BYTES)throw invalid();
    const bytes=new Uint8Array(buffer),view=new DataView(buffer);
    if(String.fromCharCode(...bytes.subarray(0,8))!==MAGIC)throw invalid();
    const length=view.getUint32(8,true),count=view.getUint32(12,true);
    if(length<1||length>MAX_MANIFEST||count<1||count>MAX_FRAMES||view.getUint32(20,true)!==0||HEADER+length>bytes.length)throw invalid();
    if(PcmPlayer.crc32(bytes.subarray(HEADER))!==view.getUint32(16,true))throw invalid();
    let manifest;try{manifest=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(HEADER,HEADER+length)));}catch{throw invalid();}
    const checked=validate(manifest,count);
    const stereo=manifest.version===2;
    if((stereo&&checked.source.channels!==2)||HEADER+length+count*(stereo?8:4)!==bytes.length)throw invalid();
    const samples=new Float32Array(count);
    const planes=stereo?[new Float32Array(count),new Float32Array(count)]:null;
    for(const [channel,plane] of (planes||[samples]).entries()){
      for(let i=0;i<count;i++){
        const value=view.getFloat32(HEADER+length+(channel*count+i)*4,true);
        if(!Number.isFinite(value)||Math.abs(value)>1)throw invalid();
        plane[i]=value;
      }
    }
    if(planes)for(let i=0;i<count;i++)samples[i]=(planes[0][i]+planes[1][i])/2;
    return {source:{...checked.source,samples,planes,duration:count/checked.source.rate},settings:checked.settings};
  }
  return {MAX_BYTES,encode,decode};
})();
