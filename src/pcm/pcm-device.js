const PcmDevice = (() => {
  const C64='C64 and Cartridge Settings', MIXER='Audio Mixer', OUTPUT='Audio Output Settings', NETWORK='Network Settings';
  const CATEGORIES=[C64,MIXER,OUTPUT,NETWORK];
  const text=value=>typeof value==='string'?value.trim():null;
  function inspect(config) {
    const c64=config[C64]||{}, rows=[];
    const add=(label,expected,value,ok)=>rows.push({label,expected,value,ok});
    for(const [label,key,expected] of [['REU','RAM Expansion Unit','Enabled'],['REU size','REU Size','16 MB'],['Ultimate Audio','Map Ultimate Audio $DF20-DFFF','Enabled']]) {
      const value=text(c64[key]);add(label,expected,value,value===null?null:value===expected);
    }
    // These are the firmware's gain coefficients, including master/source rounding.
    const db=[-42,-36,-30,-27,-24,-18,-17,-16,-15,-14,-13,-12,-11,-10,-9,-8,-7,-6,-5,-4,-3,-2,-1,0,1,2,3,4,5,6];
    const coefficients=[1,2,4,6,8,16,18,20,23,26,29,32,36,40,45,51,57,64,72,81,91,102,114,128,144,161,181,203,228,255];
    const gain=value=>{const s=text(value);if(s==='OFF')return 0;const match=/^([+-]?\d+) dB$/.exec(s||'');return match?coefficients[db.indexOf(Number(match[1]))]??null:null;};
    const audio=config[MIXER]||config[OUTPUT]||{};
    let audible=null, value=null;
    if('Vol Sampler L' in audio||'Vol Sampler R' in audio){
      const master='Vol Master' in audio?gain(audio['Vol Master']):128;
      const channels=['Vol Sampler L','Vol Sampler R'].map(key=>{const source=gain(audio[key]);return master===0||source===0?false:master===null||source===null?null:((master*source+64)>>7)>0;});
      audible=channels.includes(true)?true:channels.every(v=>v===false)?false:null;
      value=['Vol Sampler L','Vol Sampler R','Vol Master'].filter(key=>key in audio).map(key=>key+': '+(text(audio[key])??'?')).join(' · ');
    }else if('Left Channel Output' in audio||'Right Channel Output' in audio){
      const known=['Drive A','Drive B','Cassette Read','Cassette Write','SID Left','SID Right','SID Mono'];
      const sampler=['Sampler Left','Sampler Right','SID + Samp L','SID + Samp R','Sampler Mono'];
      const channels=['Left Channel Output','Right Channel Output'].map(key=>{const s=text(audio[key]);return sampler.includes(s)?true:known.includes(s)?false:null;});
      audible=channels.includes(true)?true:channels.every(v=>v===false)?false:null;
      value=['Left Channel Output','Right Channel Output'].map(key=>text(audio[key])??'?').join(' / ');
    }
    add('Sampler output','Audible sampler output',value,audible);
    const dma=text(config[NETWORK]?.['Ultimate DMA Service']);
    if(dma!==null)add('Ultimate DMA Service','Enabled',dma,dma==='Enabled');
    return {ok:rows.every(row=>row.ok===true),rows};
  }
  async function read(get,signal) {
    const checkAbort=()=>{if(signal?.aborted)throw new DOMException('Aborted','AbortError');};
    checkAbort();const index=await get('/v1/configs');checkAbort();
    const categories=Array.isArray(index?.categories)?index.categories:[],config={};
    // Sequential reads avoid overloading the device; never write configuration.
    for(const category of CATEGORIES){if(!categories.includes(category))continue;checkAbort();const data=await get('/v1/configs/'+encodeURIComponent(category));checkAbort();const value=data?.[category];if(value&&typeof value==='object'&&!Array.isArray(value))config[category]=value;}
    return inspect(config);
  }
  return {inspect,read};
})();
