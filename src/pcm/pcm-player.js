/* Ultimate Audio player, generated locally. Sources and register contract:
   docs/PCM-REU-PLAYER.md. No firmware or third-party player code is embedded. */
const PcmPlayer = (() => {
  const MAX_SAMPLES = 0xffffff;
  const DIRECT_MAX_SAMPLES = 0xfffff0; // Reserve the last 16 REU bytes for the matching player marker.
  function folder(value) {
    const clean = String(value).trim().replace(/\/$/, '');
    if (!/^\/[\x20-\x7e]+$/.test(clean) || clean.length > 140 || /[\\"<>:*?|]/.test(clean) || clean.slice(1).split('/').some(part => !part || part === '.' || part === '..')) throw Error('Choose an absolute Ultimate folder using plain ASCII characters, without dot segments.');
    return clean;
  }
  function timing(rate) {
    if (!PcmAudio.RATES.includes(rate)) throw Error('Unsupported sample rate.');
    // The FPGA down-counter includes zero: period = register + 1.
    const period = Math.round(6250000 / rate);
    return {divider: period - 1, actualRate: 6250000 / period};
  }
  function basicProgram(sampleCount, rate, samplePath, marker=null, language='en') {
    if (!Number.isInteger(sampleCount) || sampleCount < 1 || sampleCount > MAX_SAMPLES) throw Error('The Ultimate player supports 1 to 16777215 samples.');
    const preloaded=marker!==null;
    if(preloaded){if(!(marker instanceof Uint8Array)||marker.length!==16||sampleCount>DIRECT_MAX_SAMPLES)throw Error('Invalid direct REU player data.');}
    else {const slash = samplePath.lastIndexOf('/'); folder(samplePath.slice(0, slash));
      if (!/^[a-z0-9-]+\.pcm$/.test(samplePath.slice(slash + 1))) throw Error('Invalid player sample filename.');}
    const {divider,actualRate} = timing(rate);
    const playTicks = Math.ceil(sampleCount / actualRate * 60) + 1;
    const code = [], labels = {}, fixes = [];
    const pc = () => 0x080d + code.length;
    const emit = (...bytes) => code.push(...bytes);
    const label = name => { if (labels[name] !== undefined) throw Error('Duplicate player label'); labels[name] = pc(); };
    const abs = (opcode, target) => { emit(opcode); if (typeof target === 'string') { fixes.push({at:code.length,target});emit(0,0); } else emit(target & 255, target >> 8); };
    const branch = (opcode, target) => { emit(opcode);fixes.push({at:code.length,target,relative:true});emit(0); };
    const jump = target => abs(0x4c,target), call = target => abs(0x20,target);
    const store = (address, value) => {emit(0xa9,value);abs(0x8d,address);};
    const failIfCarry = () => {emit(0x90,3);jump('failed');};
    const print = name => call('print-' + name);
    const strings = language==='de'?{
      title: '\x93\x8eCYBERPUNK PCM/REU PLAYER\r\r',
      loading: preloaded?'PRUEFE REU-SAMPLE...\r':'LADE SAMPLE IN DIE REU...\r',
      controls: 'WIEDERGABE - LEERTASTE: STOPP\rR: NEUSTART  Q ODER RUN/STOP: ENDE\r',
      failed: 'LADEN FEHLGESCHLAGEN ODER ABGEBROCHEN.\rSAMPLE-PFAD UND 16-MB-REU PRUEFEN.\r',
      missing: preloaded?'ULTIMATE AUDIO EINSCHALTEN.\rDANN DEN PLAYER ERNEUT STARTEN.\r':'COMMAND INTERFACE UND ULTIMATE AUDIO\rEINSCHALTEN. PLAYER ERNEUT STARTEN.\r',
      noData: 'KEIN PASSENDES REU-SAMPLE.\rSAMPLE VOR DEM START UEBERTRAGEN.\r',
      stopped: 'GESTOPPT. R: NEUSTART  Q: ENDE\r'
    }:{
      title: '\x93\x8eCYBERPUNK PCM/REU PLAYER\r\r',
      loading: preloaded?'CHECKING REU SAMPLE...\r':'LOADING SAMPLE INTO REU...\r',
      controls: 'PLAYING - SPACE: STOP  R: REPLAY\rQ OR RUN/STOP: EXIT\r',
      failed: 'LOAD FAILED OR CANCELLED.\rCHECK SAMPLE PATH AND 16 MB REU.\r',
      missing: preloaded?'ENABLE ULTIMATE AUDIO, THEN RUN AGAIN.\r':'ENABLE COMMAND INTERFACE AND\rULTIMATE AUDIO, THEN RUN AGAIN.\r',
      noData: 'NO MATCHING REU SAMPLE FOUND.\rTRANSFER SAMPLE BEFORE START.\r',
      stopped: 'STOPPED. R: REPLAY  Q: EXIT\r'
    };
    const commands = {
      open: [1,2,1,...Array.from(preloaded?'/Temp/unused.pcm':samplePath,c=>c.charCodeAt(0))],
      info: [1,7], load: [1,0x21,0,0,0,0,sampleCount&255,(sampleCount>>8)&255,(sampleCount>>16)&255,0], close: [1,3]
    };
    emit(0xd8); // CLD; BASIC SYS already has I/O mapped and interrupts enabled.
    store('opened',0);store('audio',0);print('title');
    if(!preloaded){abs(0xad,0xdf1d);emit(0xc9,0xc9,0xf0,3);jump('missing');}
    abs(0xad,0xdf21);emit(0xc9,0x10,0xf0,3);jump('missing');
    store('audio',1);call('mute');print('loading');
    if(preloaded){
      // The desktop transfer and the manual REU image write the same nonce at
      // the end of a 16 MiB REU. Read it through the ordinary 17xx DMA port.
      store(0xdf0a,0);store(0xdf02,0x34);store(0xdf03,0x03);
      store(0xdf04,0xf0);store(0xdf05,0xff);store(0xdf06,0xff);
      store(0xdf07,16);store(0xdf08,0);store(0xdf09,0);store(0xdf01,0x91);
      for(let i=0;i<16;i++){abs(0xad,0x0334+i);emit(0xc9,marker[i],0xf0,3);jump('no-data');}
    } else {
    call('cmd-open');failIfCarry();store('opened',1);call('accept');failIfCarry();
    call('cmd-info');failIfCarry();
    // Verify all four size bytes, before writing any sample data to REU.
    for (let i=0;i<4;i++) {
      abs(0xad,0xdf1c);emit(0x29,0x80,0xd0,3);jump('failed');
      abs(0xad,0xdf1e);emit(0xc9,(sampleCount >>> (8*i))&255,0xf0,3);jump('failed');
    }
    call('accept');failIfCarry();call('cmd-load');failIfCarry();call('accept');failIfCarry();
    call('cmd-close');failIfCarry();store('opened',0);call('accept');failIfCarry();
    }
    store(0xdf22,7); // center pan
    store(0xdf24,1);store(0xdf25,0);store(0xdf26,0);store(0xdf27,0); // REU SDRAM base
    store(0xdf29,(sampleCount>>16)&255);store(0xdf2a,(sampleCount>>8)&255);store(0xdf2b,sampleCount&255);
    store(0xdf2e,divider>>8);store(0xdf2f,divider&255);store(0xdf3f,1);
    label('replay');call('mute');store(0xdf21,48);store(0xdf20,1);store('is-playing',1);
    store('play-low',playTicks&255);store('play-mid',(playTicks>>8)&255);store('play-high',(playTicks>>16)&255);abs(0xad,0x00a2);abs(0x8d,'play-tick');print('controls');
    label('keys');call('play-clock');call(0xffe1);branch(0xf0,'quit');call(0xffe4);emit(0xc9,81);branch(0xf0,'quit');emit(0xc9,82);branch(0xf0,'replay');emit(0xc9,32);branch(0xd0,'keys');call('mute');print('stopped');jump('keys');
    label('quit');call('mute');emit(0x60);
    label('missing');print('missing');emit(0x60);
    label('no-data');call('mute');print('noData');emit(0x60);
    label('failed');
    // Abort any outstanding UCI reply. Close our file only after idle is restored.
    store(0xdf1c,12);call('idle');branch(0xb0,'failed-message');
    abs(0xad,'opened');branch(0xf0,'failed-message');call('cmd-close');branch(0xb0,'failed-message');call('accept');
    label('failed-message');call('mute');print('failed');emit(0x60);
    label('mute');store('is-playing',0);abs(0xad,'audio');branch(0xf0,'mute-done');store(0xdf20,0);store(0xdf21,0);label('mute-done');emit(0x60);
    label('play-clock');abs(0xad,'is-playing');branch(0xf0,'play-return');abs(0xad,0x00a2);abs(0xcd,'play-tick');branch(0xf0,'play-return');abs(0x8d,'play-tick');
    abs(0xad,'play-low');branch(0xd0,'play-dec');abs(0xad,'play-mid');branch(0xd0,'play-dec-mid');abs(0xce,'play-high');label('play-dec-mid');abs(0xce,'play-mid');label('play-dec');abs(0xce,'play-low');abs(0xad,'play-low');abs(0x0d,'play-mid');abs(0x0d,'play-high');branch(0xd0,'play-return');call('mute');print('stopped');label('play-return');emit(0x60);
    label('accept');store(0xdf1c,2); // DATA_ACC
    label('idle');store('wanted',0);jump('wait');
    label('reply');store('wanted',0x20);
    label('wait');store('timeout-low',0x10);store('timeout-high',0x0e);abs(0xad,0x00a2);abs(0x8d,'tick');
    label('wait-loop');abs(0xad,0xdf1c);emit(0x29,8);branch(0xd0,'wait-fail');abs(0xad,0xdf1c);emit(0x29,0x30);abs(0xcd,'wanted');branch(0xf0,'wait-ok');
    call(0xffe1);branch(0xf0,'wait-fail');abs(0xad,0x00a2);abs(0xcd,'tick');branch(0xf0,'wait-loop');abs(0x8d,'tick');
    abs(0xad,'timeout-low');branch(0xd0,'dec-low');abs(0xce,'timeout-high');label('dec-low');abs(0xce,'timeout-low');abs(0xad,'timeout-low');abs(0x0d,'timeout-high');branch(0xd0,'wait-loop');
    label('wait-fail');emit(0x38,0x60);label('wait-ok');emit(0x18,0x60);
    label('status');
    for (let i=0;i<2;i++) {abs(0xad,0xdf1c);emit(0x29,0x40);branch(0xf0,'status-fail');abs(0xad,0xdf1f);emit(0xc9,48);branch(0xd0,'status-fail');}
    emit(0x18,0x60);label('status-fail');emit(0x38,0x60);
    for (const [name,data] of Object.entries(commands)) {
      label('cmd-'+name);call('idle');branch(0xb0,'return-'+name);store(0xdf1c,8);emit(0xa2,0);
      label('send-'+name);abs(0xbd,'data-'+name);abs(0x8d,0xdf1d);emit(0xe8,0xe0,data.length);branch(0xd0,'send-'+name);store(0xdf1c,1);call('reply');branch(0xb0,'return-'+name);call('status');label('return-'+name);emit(0x60);
    }
    for (const name of Object.keys(strings)) {
      label('print-'+name);store('print-index',0);label('char-'+name);abs(0xae,'print-index');abs(0xbd,'text-'+name);branch(0xf0,'printed-'+name);call(0xffd2);abs(0xee,'print-index');jump('char-'+name);label('printed-'+name);emit(0x60);
    }
    for (const [name,data] of Object.entries(commands)){label('data-'+name);emit(...data);}
    for (const [name,text] of Object.entries(strings)){label('text-'+name);emit(...Array.from(text,c=>c.charCodeAt(0)),0);}
    for (const name of ['opened','audio','wanted','tick','timeout-low','timeout-high','print-index','is-playing','play-tick','play-low','play-mid','play-high']){label(name);emit(0);}
    for (const fix of fixes) {
      const address=labels[fix.target];if(address===undefined)throw Error('Missing player label: '+fix.target);
      if(fix.relative){const offset=address-(0x080d+fix.at+1);if(offset < -128 || offset > 127)throw Error('Player branch out of range: '+fix.target);code[fix.at]=offset&255;}
      else{code[fix.at]=address&255;code[fix.at+1]=address>>8;}
    }
    // BASIC line 10 SYS2061, followed by the machine code and its data.
    return new Uint8Array([1,8,11,8,10,0,0x9e,50,48,54,49,0,0,0,...code]);
  }
  
  function displayName(value) {
    const name=String(value||'SAMPLE').replace(/\.[^.]+$/,'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
      .replace(/ß/g,'SS').toUpperCase().replace(/[^A-Z0-9 ._+-]/g,' ').replace(/\s+/g,' ').trim();
    return (name||'SAMPLE').slice(0,100);
  }
  function envelope(bytes,columns,height) {
    // A peak over a several-second interval is almost always 127 for mastered
    // music. Sample mean energy instead, then retain contrast across the song.
    const energy=[];
    for(let column=0;column<columns;column++){
      const first=Math.floor(column*bytes.length/columns);
      const last=Math.max(first+1,Math.floor((column+1)*bytes.length/columns));
      const stride=Math.max(1,Math.floor((last-first)/512));
      let total=0,count=0;
      for(let index=first;index<last&&index<bytes.length;index+=stride){
        total+=Math.abs(bytes[index]-128);count++;
      }
      energy.push(count?total/count:0);
    }
    const audible=energy.filter(value=>value>=2);
    const low=audible.length?Math.min(...audible):0;
    const high=audible.length?Math.max(...audible):0;
    return energy.map(value=>value<2?0:Math.max(1,Math.min(height,
      Math.round(1+(height-1)*(high>low?(value-low)/(high-low):0.5)))));
  }
  function ledEvents(bytes, rate, options={}) {
    const frames=Math.ceil(bytes.length/timing(rate).actualRate*60);
    const mode=options.mode||'classic';
    if(!['classic','rhythm'].includes(mode))throw Error('Invalid LED detection mode.');
    const sensitivity=options.sensitivity||'normal';
    if(!['low','normal','high'].includes(sensitivity))throw Error('Invalid LED sensitivity.');
    if(mode==='rhythm'){
      // One-pole low pass tracks bass energy without an FFT or extra PRG work.
      // The desktop analyzes the sample once; C64 playback only reads events.
      const bass=new Float32Array(frames),presence=new Float32Array(frames);
      const alpha=1-Math.exp(-2*Math.PI*165/rate);
      let filtered=0;
      for(let frame=0;frame<frames;frame++){
        const first=Math.floor(frame*bytes.length/frames),last=Math.min(bytes.length,Math.floor((frame+1)*bytes.length/frames));
        let low=0,high=0;
        for(let index=first;index<last;index++){
          const sample=bytes[index]-128;
          filtered+=alpha*(sample-filtered);
          low+=Math.abs(filtered);high+=Math.abs(sample-filtered);
        }
        const count=Math.max(1,last-first);
        bass[frame]=low/count;presence[frame]=high/count;
      }
      const score=new Float32Array(frames),result=new Uint8Array(frames+2);
      const factor={low:1.45,normal:1,high:0.7}[sensitivity];
      for(let frame=2;frame<frames-1;frame++){
        const first=Math.max(0,frame-15);
        let baseBass=0,baseHigh=0;
        for(let i=first;i<frame;i++){baseBass+=bass[i];baseHigh+=presence[i];}
        baseBass/=frame-first;baseHigh/=frame-first;
        const bassRise=Math.max(0,bass[frame]-baseBass);
        const highRise=Math.max(0,presence[frame]-baseHigh);
        const impulse=Math.max(bassRise*1.55,bassRise+highRise*0.25,highRise*0.42);
        const threshold=factor*Math.max(2.6,baseBass*0.12+baseHigh*0.025);
        score[frame]=bass[frame]>=3.5&&impulse>=threshold?impulse/threshold:0;
      }
      let lastBeat=-8;
      for(let frame=2;frame<frames-2;frame++){
        if(frame-lastBeat>=6&&score[frame]>=1&&score[frame]>=score[frame-1]&&score[frame]>score[frame+1]){
          result[frame]=1;lastBeat=frame;
        }
      }
      return result;
    }
    const energy=new Float32Array(frames);
    for(let frame=0;frame<frames;frame++){
      const first=Math.floor(frame*bytes.length/frames),last=Math.min(bytes.length,Math.floor((frame+1)*bytes.length/frames));
      const stride=Math.max(1,Math.floor((last-first)/256));
      let sum=0,count=0;
      for(let index=first;index<last;index+=stride){sum+=Math.abs(bytes[index]-128);count++;}
      energy[frame]=count?sum/count:0;
    }
    const result=new Uint8Array(frames+2);
    let lastBeat=-12;
    for(let frame=2;frame<frames-1;frame++){
      const left=Math.max(0,frame-12),right=Math.min(frames,frame+12);
      let floor=Infinity;
      for(let i=left;i<right;i++)floor=Math.min(floor,energy[i]);
      const value=energy[frame];
      if(frame-lastBeat>=6&&value>=8&&value>=energy[frame-1]&&value>energy[frame+1]&&value-floor>=Math.max(3,floor*0.075)){
        result[frame]=1;lastBeat=frame;
      }
    }
    return result;
  }
  
  function visualProgram(sampleCount,rate,tag,display={}) {
    if(!Number.isInteger(sampleCount)||sampleCount<1||sampleCount>DIRECT_MAX_SAMPLES||!(tag instanceof Uint8Array)||tag.length!==16)throw Error('Invalid direct REU player data.');
    // Command OS reserves VIC bank 2 for the same player and keeps its stack below $8000.
    const studio=!!display.studio;
    const stereo=studio && !!display.stereo;
    const entry=studio?0x8400:0x080d, bitmap=studio?0xa000:0x2000, screenRam=studio?0x8000:0x0400;
    const {divider,actualRate}=timing(rate),seconds=Math.max(1,Math.round(sampleCount/actualRate));
    const name=displayName(display.name);
    const graphicName=name.replace(/_/g,'-');
    const de=display.language==='de';
    const levels=display.waveform||new Array(68).fill(0);
    const image=PcmGraphics.create(graphicName,rate,seconds,levels,display.language,!!display.ledEvents,studio);
    const alternate=PcmGraphics.create(graphicName,rate,seconds,levels,de?'en':'de',!!display.ledEvents,studio);
    // The PRG contains one artwork. XOR masks switch its captions and transport
    // labels in place in either direction while the Ultimate keeps playing.
    const languageMasks=[];
    function addMask(target,current,other) {
      languageMasks.push({target,bytes:current.map((value,i)=>value^other[i])});
    }
    for(const {offset,length} of image.languageFields){
      addMask(bitmap+offset,image.bitmap.subarray(offset,offset+length),alternate.bitmap.subarray(offset,offset+length));
    }
    for(const group of ['status','action','loop']){
      image[group].forEach((value,i)=>addMask(group+'-bitmap-'+i,value,alternate[group][i]));
    }
    const tickerSpan=graphicName.length>34?graphicName.length+5:0;
    const tickerData=tickerSpan?[...graphicName+'     '+graphicName.slice(0,33)].map(PcmGraphics.glyph):[];
    const pulse=display.pulse||new Array(Math.ceil(seconds*4)+8).fill(0);
    const pulseInterval=display.pulseInterval??15;
    if(!(studio?[15,30,60]:[15,30]).includes(pulseInterval))throw Error('Invalid pulse display interval.');
    const led=display.ledEvents||null;
    const ledHold=display.ledHold??2;
    if(led&&(!Number.isInteger(ledHold)||ledHold<1||ledHold>6))throw Error('Invalid LED pulse duration.');
    if(led&&(!(led instanceof Uint8Array)||led.length<Math.ceil(sampleCount/actualRate*60)))throw Error('Invalid LED beat data.');
    const packedLed=led?new Uint8Array(Math.ceil(led.length/8)):null;
    if(led)for(let frame=0;frame<led.length;frame++)if(led[frame])packedLed[frame>>3]|=1<<(frame&7);
    const step=actualRate/60,whole=Math.floor(step),fraction=Math.round((step-whole)*65536);
    const stepWhole=whole+(fraction===65536?1:0),stepFraction=fraction&65535;
    const thresholds=Array.from({length:34},(_,i)=>Math.ceil(sampleCount*(i+1)/34));
    const code=[],labels={},fixes=[];
    let origin=entry;
    const pc=()=>origin+code.length;
    const emit=(...bytes)=>code.push(...bytes);
    const label=name=>{if(labels[name]!==undefined)throw Error('Duplicate visual player label: '+name);labels[name]=pc();};
    const abs=(opcode,target)=>{emit(opcode);if(typeof target==='string'){fixes.push({at:code.length,target});emit(0,0);}else emit(target&255,target>>8);};
    const immediate=(target,part)=>{emit(0xa9);fixes.push({at:code.length,target,part});emit(0);};
    const byteRef=(target,part,add=0)=>{fixes.push({at:code.length,target,part,add});emit(0);};
    const branch=(opcode,target)=>{emit(opcode);fixes.push({at:code.length,target,relative:true});emit(0);};
    const jump=target=>abs(0x4c,target),call=target=>abs(0x20,target);
    const store=(address,value)=>{emit(0xa9,value);abs(0x8d,address);};
    const load=address=>abs(0xad,address);
    // CMOS v4 mailbox. Update after the sampler changes, independently of
    // screen redraws, language changes and the W confirmation dialog.
    function studioLightState(value) {
      emit(0xa9,value);call('studio-light-state');
    }
    function transportState(value) {
      store('state',value);
      if(studio)studioLightState([2,4,5,2][value]);  // stopped, playing, paused, finished
    }
    const text={
      title:'\x93\x8eCYBERPUNK 64 COMMAND / PCM-REU\r\r',
      loading:de?'PRUEFE REU-SAMPLE...\r':'CHECKING REU SAMPLE...\r',
      missing:de?'ULTIMATE AUDIO EINSCHALTEN.\rDANN DEN PLAYER ERNEUT STARTEN.\r':'ENABLE ULTIMATE AUDIO, THEN RUN AGAIN.\r',
      noData:de?'KEIN PASSENDES REU-SAMPLE.\rIN COMMAND ERNEUT UEBERTRAGEN ODER\rPASSENDE .REU IN DIE REU LADEN.\r':
        'NO MATCHING REU SAMPLE FOUND.\rTRANSFER AGAIN FROM COMMAND OR LOAD\rTHE MATCHING .REU INTO REU MEMORY.\r'
    };
    if(led){
      // BASIC SYS 2061 enters at $080D. Jump over the read-only status record
      // at $0810: magic, 16-byte sample ID, state, live KERNAL jiffy (lo/hi).
      // Only this exact player updates it, even when paused or stopped.
      jump('entry');emit(0x50,0x43,0x4d,0x4c,...tag);
      label('state');emit(5);label('heartbeat-low');emit(0);label('heartbeat-high');emit(0);
      label('entry');store('state',5);
    }
    emit(0xd8);if(!studio)call('print-title');load(0xdf21);emit(0xc9,0x10);branch(0xf0,'audio-ready');jump('missing');
    label('audio-ready');store(0xdf20,0);store(0xdf21,0);if(!studio)call('print-loading');
    // A matching marker is required before any playback register is enabled.
    store(0xdf0a,0);store(0xdf02,0x34);store(0xdf03,0x03);
    store(0xdf04,0xf0);store(0xdf05,0xff);store(0xdf06,0xff);
    store(0xdf07,16);store(0xdf08,0);store(0xdf09,0);store(0xdf01,0x91);
    for(let i=0;i<16;i++){load(0x0334+i);emit(0xc9,tag[i]);emit(0xf0,3);jump('no-data');}
    store(0xdf22,7);store(0xdf2e,divider>>8);store(0xdf2f,divider&255);store(0xdf3f,1);
    if(stereo){
      store(0xdf22,0);store(0xdf42,15);store(0xdf44,1);
      store(0xdf4e,divider>>8);store(0xdf4f,divider&255);store(0xdf5f,1);
    }
    if(led)call('led-init');
    if(studio){
      // Resume the language chosen in the OS, including on repeated player entries.
      load('player-english');abs(0xcd,0xc00e);branch(0xf0,'language-ready');
      call('toggle-language');label('language-ready');
    }
    store('loop-flag',0);call('replay');
    label('keys');
    if(studio){load(0x00a2);abs(0x8d,0xc008);call('studio-light-tick');}
    if(led){
      load(0x00a2);abs(0x8d,'heartbeat-low');load(0x00a1);abs(0x8d,'heartbeat-high');
    }
    call('tick');call(0xffe1);branch(0xd0,'read-key');jump('quit');
    label('read-key');call(0xffe4);
    if(studio){
      emit(0xc9,136);branch(0xd0,'studio-key');jump('quit'); // F7
      label('studio-key');abs(0xae,'confirm-radio');branch(0xf0,'radio-key');
      emit(0xc9,74);branch(0xf0,'open-radio');emit(0xc9,89);branch(0xf0,'open-radio');
      emit(0xc9,78);branch(0xd0,'studio-wait');call('radio-prompt');
      label('studio-wait');jump('keys');
      label('radio-key');emit(0xc9,87);branch(0xd0,'normal-key');
      load('state');emit(0xc9,1);branch(0xd0,'open-radio');call('radio-prompt');jump('keys');
      label('open-radio');load('confirm-radio');branch(0xf0,'radio-return');call('radio-prompt');label('radio-return');call('mute');studioLightState(6);emit(0xa9,1,0x60);
      label('radio-prompt');load('confirm-radio');emit(0x49,1);abs(0x8d,'confirm-radio');
      emit(0xa2,0);label('prompt-char');
      abs(0xbd,bitmap+(22*40+2)*8);abs(0x5d,'radio-prompt-mask');abs(0x9d,bitmap+(22*40+2)*8);
      emit(0xe8,0xe0,image.radioPromptMask.length);branch(0xd0,'prompt-char');emit(0x60);
      label('normal-key');
      emit(0xc9,66);branch(0xd0,'other-player-key');  // B, including during playback
      load(0xc01f);emit(0x29,0xfe,0xc9,0xb0);branch(0xd0,'key-next');
      load(0xc01f);emit(0x49,1);abs(0x8d,0xc01f);call('draw-light-mode');jump('keys');
      label('other-player-key');
    }
    emit(0xc9,81);branch(0xd0,'key-space');jump('quit');
    label('key-space');emit(0xc9,32);branch(0xd0,'key-stop');call('toggle-space');jump('keys');
    label('key-stop');emit(0xc9,83);branch(0xd0,'key-replay');call('stop');jump('keys');
    label('key-replay');emit(0xc9,82);branch(0xd0,'key-loop');call('replay');jump('keys');
    label('key-loop');emit(0xc9,76);branch(0xd0,'key-language');call('toggle-loop');jump('keys');
    label('key-language');emit(0xc9,71);branch(0xd0,'key-next');call('toggle-language');
    label('key-next');jump('keys');
    label('quit');call('mute');if(led)store('state',4);
    if(studio){
      load('confirm-radio');branch(0xf0,'studio-return');call('radio-prompt');
      label('studio-return');studioLightState(2);emit(0xa9,0,0x60);
      label('missing');label('no-data');studioLightState(9);emit(0xa9,2,0x60);
      // Older resident studios can load a new bitmap player too. Only v4
      // installs the JMP at $C018; preserve the v3 mailbox on other hosts.
      label('studio-light-state');abs(0xae,0xc004);emit(0xe0,4);branch(0xd0,'studio-light-return');
      abs(0x8d,0xc00f);jump(0xc018);
      label('studio-light-tick');load(0xc004);emit(0xc9,4);branch(0xd0,'studio-light-return');
      jump(0xc018);label('studio-light-return');emit(0x60);
    }else{
      store(0xd011,0x1b);store(0xd018,0x15);store(0xd020,14);store(0xd021,6);call(0xe544);emit(0x60);
      label('missing');if(led)store('state',6);call('print-missing');emit(0x60);
      label('no-data');if(led)store('state',6);call('mute');call('print-noData');emit(0x60);
    }

    label('mute');store(0xdf20,0);store(0xdf21,0);if(stereo){store(0xdf40,0);store(0xdf41,0);}if(led)call('led-off');emit(0x60);
    label('toggle-space');load('state');emit(0xc9,1);branch(0xd0,'space-not-playing');call('pause');emit(0x60);
    label('space-not-playing');emit(0xc9,2);branch(0xd0,'space-restart');call('resume');emit(0x60);
    label('space-restart');call('replay');emit(0x60);
    label('pause');call('mute');transportState(2);call('draw-status');emit(0x60);
    label('resume');call('start-at');transportState(1);load(0x00a2);abs(0x8d,'play-tick');call('draw-status');emit(0x60);
    label('stop');call('mute');transportState(0);call('reset');call('draw-status');emit(0x60);
    label('replay');call('mute');call('reset');call('start-at');transportState(1);
    load(0x00a2);abs(0x8d,'play-tick');call('draw-status');emit(0x60);
    label('toggle-loop');load('loop-flag');emit(0x49,1);abs(0x8d,'loop-flag');call('draw-loop');emit(0x60);
    label('reset');
    for(const variable of ['pos-low','pos-mid','pos-high','frac-low','frac-high','second-tick','sec-units','sec-tens','min-units','min-tens','progress-index','pulse-tick','ticker-offset'])store(variable,0);
    store('ticker-delay',60);
    // Keep this pointer outside zero page because the bitmap ticker uses $FB-$FE.
    immediate('pulse-data','low');abs(0x8d,'pulse-ptr-low');
    immediate('pulse-data','high');abs(0x8d,'pulse-ptr-high');
    if(led){immediate('led-data','low');abs(0x8d,'led-ptr-low');immediate('led-data','high');abs(0x8d,'led-ptr-high');store('led-mask',1);store('led-hold',0);}
    call('draw-screen');call('draw-time');call('draw-loop');
    if(tickerSpan)call('draw-ticker');
    emit(0xa2,0);call('mark-column');call('draw-pulse');emit(0x60);
    label('start-at');store(0xdf20,0);store(0xdf24,1);
    if(stereo){
      // Planar signed 8-bit PCM: the right voice starts one plane after the left.
      emit(0x18);
      for(const [i,position] of ['pos-low','pos-mid','pos-high'].entries()){
        load(position);emit(0x69,(sampleCount>>>(8*i))&255);abs(0x8d,0xdf47-i);
      }
    }
    for(const [variable,address] of [['pos-high',0xdf25],['pos-mid',0xdf26],['pos-low',0xdf27]]){load(variable);abs(0x8d,address);}
    emit(0x38);
    for(const [value,variable,address] of [[sampleCount&255,'pos-low',0xdf2b],[(sampleCount>>8)&255,'pos-mid',0xdf2a],[(sampleCount>>16)&255,'pos-high',0xdf29]]){
      emit(0xa9,value);abs(0xed,variable);abs(0x8d,address);
      if(stereo)abs(0x8d,address+32);
    }
    store(0xdf21,48);if(stereo)store(0xdf41,48);
    store(0xdf20,1);if(stereo)store(0xdf40,1);
    if(studio){
      store(0xc01e,stereo?2:1);
      call('publish-position');
    }
    emit(0x60);
    if(studio){
      label('publish-position');
      for(const [i,position] of ['pos-low','pos-mid','pos-high'].entries()){
        load(position);abs(0x8d,0xc01b+i);
      }
      emit(0x60);
    }
    label('tick');load('state');emit(0xc9,1);branch(0xf0,'tick-active');emit(0x60);
    label('tick-active');load(0x00a2);abs(0xcd,'play-tick');branch(0xd0,'tick-new');emit(0x60);
    label('tick-new');
    // A frequency analysis can span a jiffy. Drain elapsed ticks so the
    // visual playhead, pause/resume address and sampler stay synchronized.
    if(studio)abs(0xee,'play-tick');else abs(0x8d,'play-tick');
    call('advance');branch(0x90,'tick-progress');call('finish');emit(0x60);
    label('tick-progress');if(studio)call('publish-position');if(led)call('tick-led');call('draw-progress');call('tick-visuals');emit(0x60);
    label('advance');emit(0x18);
    for(const [variable,value] of [['frac-low',stepFraction&255],['frac-high',stepFraction>>8],['pos-low',stepWhole&255],['pos-mid',stepWhole>>8],['pos-high',0]]){
      load(variable);emit(0x69,value);abs(0x8d,variable);
    }
    branch(0xb0,'advance-end');call('at-end');branch(0xb0,'advance-end');
    abs(0xee,'second-tick');load('second-tick');emit(0xc9,60);branch(0xd0,'advance-done');
    store('second-tick',0);call('next-second');
    label('advance-done');emit(0x18,0x60);
    label('advance-end');emit(0x38,0x60);
    label('at-end');load('pos-high');emit(0xc9,(sampleCount>>16)&255);branch(0x90,'position-less');branch(0xd0,'position-greater');
    load('pos-mid');emit(0xc9,(sampleCount>>8)&255);branch(0x90,'position-less');branch(0xd0,'position-greater');
    load('pos-low');emit(0xc9,sampleCount&255);emit(0x60);
    label('position-less');emit(0x18,0x60);label('position-greater');emit(0x38,0x60);
    label('next-second');abs(0xee,'sec-units');load('sec-units');emit(0xc9,10);branch(0xd0,'second-draw');
    store('sec-units',0);abs(0xee,'sec-tens');load('sec-tens');emit(0xc9,6);branch(0xd0,'second-draw');
    store('sec-tens',0);abs(0xee,'min-units');load('min-units');emit(0xc9,10);branch(0xd0,'second-draw');
    store('min-units',0);abs(0xee,'min-tens');
    label('second-draw');call('draw-time');emit(0x60);
    label('tick-visuals');
    abs(0xee,'pulse-tick');load('pulse-tick');emit(0xc9,pulseInterval);branch(0xd0,'visual-ticker');
    store('pulse-tick',0);call('draw-pulse');
    label('visual-ticker');
    if(tickerSpan){
      load('ticker-delay');branch(0xf0,'ticker-next');abs(0xce,'ticker-delay');emit(0x60);
      label('ticker-next');store('ticker-delay',10);load('ticker-offset');emit(0x18,0x69,1,0xc9,tickerSpan);
      branch(0x90,'ticker-save');emit(0xa9,0);
      label('ticker-save');abs(0x8d,'ticker-offset');call('draw-ticker');
    }
    emit(0x60);
    label('finish');load('loop-flag');branch(0xf0,'finish-once');call('replay');emit(0x60);
    label('finish-once');call('mute');transportState(3);call('fill-progress');
    // The timer rounds the advertised duration, so snap to that exact time
    // when the final sample is consumed (also for sub-second clips).
    for(const [index,variable] of [[0,'min-tens'],[1,'min-units'],[3,'sec-tens'],[4,'sec-units']]) {
      store(variable,Number(image.duration[index]));
    }
    call('draw-time');call('draw-status');emit(0x60);
    label('draw-screen');store(0xd020,0);store(0xd021,0);
    load(0xdd00);emit(0x29,0xfc,0x09,studio?1:3);abs(0x8d,0xdd00);
    emit(0xa2,0);label('screen-copy');
    for(let page=0;page<4;page++){
      abs(0xbd,'screen-source-'+page);abs(0x9d,screenRam+page*256);
    }
    emit(0xe8);branch(0xd0,'screen-copy');
    store(0xd016,8);store(0xd018,studio?0x08:0x18);store(0xd011,0x3b);
    if(studio)call('draw-light-mode');
    emit(0x60);
    label('toggle-language');
    if(studio){load('player-english');emit(0x49,1);abs(0x8d,'player-english');abs(0x8d,0xc00e);}
    languageMasks.forEach(({target,bytes},i)=>{
      emit(0xa2,0);label('toggle-label-'+i);
      abs(0xbd,target);abs(0x5d,'language-mask-'+i);abs(0x9d,target);
      emit(0xe8,0xe0,bytes.length);branch(0xd0,'toggle-label-'+i);
    });
    if(studio)call('draw-light-mode');
    call('draw-status');jump('draw-loop');
    if(studio){
      // Earlier resident players leave this byte untagged and get no B caption.
      label('draw-light-mode');load(0xc01f);emit(0xc9,0xb0);branch(0xf0,'mode-label-0');
      emit(0xc9,0xb1);branch(0xf0,'band-language');emit(0x60);
      label('band-language');load('player-english');branch(0xf0,'mode-label-1');jump('mode-label-2');
      image.lightModes.forEach((bytes,i)=>{
        label('mode-label-'+i);emit(0xa2,0);label('mode-copy-'+i);
        abs(0xbd,'mode-bitmap-'+i);abs(0x9d,bitmap+(22*40+23)*8);
        emit(0xe8,0xe0,bytes.length);branch(0xd0,'mode-copy-'+i);emit(0x60);
      });
    }
    label('draw-status');load('state');branch(0xf0,'status-stop');
    emit(0xc9,1);branch(0xf0,'status-play');emit(0xc9,2);branch(0xf0,'status-pause');jump('status-finish');
    for(const [index,labelName] of ['stop','play','pause','finish'].entries()){
      label('status-'+labelName);emit(0xa2,0);label('status-copy-'+labelName);
      abs(0xbd,'status-bitmap-'+index);abs(0x9d,bitmap+(19*40+29)*8);
      emit(0xe8,0xe0,80);branch(0xd0,'status-copy-'+labelName);
      emit(0xa2,0,0xa9,image.stateColors[index]);label('status-color-'+labelName);
      abs(0x9d,screenRam+19*40+29);emit(0xe8,0xe0,10);branch(0xd0,'status-color-'+labelName);
      emit(0xa2,0);label('action-copy-'+labelName);
      abs(0xbd,'action-bitmap-'+index);abs(0x9d,bitmap+(21*40+12)*8);
      emit(0xe8,0xe0,64);branch(0xd0,'action-copy-'+labelName);emit(0x60);
    }
    label('draw-loop');load('loop-flag');branch(0xf0,'loop-off');
    emit(0xa2,0);label('loop-on-copy');abs(0xbd,'loop-bitmap-1');abs(0x9d,bitmap+(10*40+35)*8);
    emit(0xe8,0xe0,24);branch(0xd0,'loop-on-copy');emit(0x60);
    label('loop-off');emit(0xa2,0);label('loop-off-copy');abs(0xbd,'loop-bitmap-0');abs(0x9d,bitmap+(10*40+35)*8);
    emit(0xe8,0xe0,24);branch(0xd0,'loop-off-copy');emit(0x60);
    label('draw-time');
    for(const [variable,column] of [['min-tens',7],['min-units',8],['sec-tens',10],['sec-units',11]]){
      load(variable);emit(0x0a,0x0a,0x0a,0xaa,0xa0,0);
      label('time-cell-'+column);abs(0xbd,'digit-glyphs');abs(0x99,bitmap+(19*40+column)*8);
      emit(0xe8,0xc8,0xc0,8);branch(0xd0,'time-cell-'+column);
    }
    emit(0x60);
    // Color the time ruler and its waveform slice from the same playhead.
    label('paint-column');
    for(let row=12;row<=18;row++)abs(0x9d,screenRam+row*40+3);
    emit(0x60);
    label('mark-column');emit(0xa9,0x70);call('paint-column');emit(0x60);
    label('draw-progress');abs(0xae,'progress-index');
    label('progress-next');emit(0xe0,34);branch(0xf0,'progress-done');
    load('pos-high');abs(0xdd,'threshold-high');branch(0x90,'progress-done');branch(0xd0,'progress-fill');
    load('pos-mid');abs(0xdd,'threshold-mid');branch(0x90,'progress-done');branch(0xd0,'progress-fill');
    load('pos-low');abs(0xdd,'threshold-low');branch(0x90,'progress-done');
    label('progress-fill');emit(0xa9,0xa0);call('paint-column');emit(0xe8);abs(0x8e,'progress-index');
    emit(0xe0,34);branch(0xf0,'progress-next');call('mark-column');jump('progress-next');
    label('progress-done');emit(0x60);
    label('fill-progress');abs(0xae,'progress-index');label('fill-next');emit(0xe0,34);branch(0xf0,'fill-done');
    emit(0xa9,0xa0);call('paint-column');emit(0xe8);jump('fill-next');
    label('fill-done');abs(0x8e,'progress-index');emit(0x60);
    label('draw-pulse');load('pulse-ptr-low');abs(0x8d,0x00fb);
    load('pulse-ptr-high');abs(0x8d,0x00fc);emit(0xa0,0,0xb1,0xfb);abs(0x8d,'pulse-level');
    abs(0xee,'pulse-ptr-low');branch(0xd0,'pulse-pointer-ready');abs(0xee,'pulse-ptr-high');
    label('pulse-pointer-ready');abs(0xae,'progress-index');emit(0xe0,34);branch(0xf0,'pulse-done');
    load('pulse-level');emit(0xc9,3);branch(0x90,'pulse-low');
    emit(0xc9,6);branch(0x90,'pulse-medium');emit(0xa9,0x10);jump('pulse-paint');
    label('pulse-low');emit(0xa9,0x40);jump('pulse-paint');
    label('pulse-medium');emit(0xa9,0x70);
    label('pulse-paint');call('paint-column');label('pulse-done');emit(0x60);
    if(led){
      // SID Music mode reads the UltiSID voice envelopes. Voices 1 and 3
      // provide red/blue pulses before the SID's master volume is applied.
      label('led-init');store(0xd418,0);store(0xd400,0x00);store(0xd401,0x18);
      store(0xd40e,0x00);store(0xd40f,0x20);
      store(0xd405,0x12);store(0xd406,0x80);
      store(0xd413,0x12);store(0xd414,0x80);
      call('led-off');emit(0x60);
      label('led-off');store(0xd404,0x10);store(0xd412,0x10);store('led-hold',0);emit(0x60);
      label('tick-led');load('led-ptr-low');abs(0x8d,0x00fb);
      load('led-ptr-high');abs(0x8d,0x00fc);emit(0xa0,0,0xb1,0xfb);abs(0x2d,'led-mask');
      branch(0xf0,'led-no-beat');
      call('led-off');store(0xd404,0x11);store(0xd412,0x11);store('led-hold',ledHold);
      jump('led-next');
      label('led-no-beat');load('led-hold');branch(0xf0,'led-next');
      abs(0xce,'led-hold');branch(0xd0,'led-next');call('led-off');
      label('led-next');load('led-mask');emit(0x0a);branch(0xd0,'led-mask-ready');
      emit(0xa9,1);abs(0xee,'led-ptr-low');branch(0xd0,'led-mask-ready');abs(0xee,'led-ptr-high');
      label('led-mask-ready');abs(0x8d,'led-mask');emit(0x60);
    }
    if(tickerSpan){
      label('draw-ticker');emit(0xa2,0);
      label('ticker-cell');abs(0x8e,'ticker-column');emit(0x8a,0x18);abs(0x6d,'ticker-offset');emit(0xa8);
      abs(0xb9,'ticker-data');emit(0xaa);abs(0xbd,'glyph-low');abs(0x8d,0x00fb);
      abs(0xbd,'glyph-high');abs(0x8d,0x00fc);
      abs(0xae,'ticker-column');abs(0xbd,'ticker-dest-low');abs(0x8d,0x00fd);
      abs(0xbd,'ticker-dest-high');abs(0x8d,0x00fe);emit(0xa0,0);
      label('ticker-row');emit(0xb1,0xfb,0x91,0xfd,0xc8,0xc0,8);branch(0xd0,'ticker-row');
      emit(0xe8,0xe0,34);branch(0xd0,'ticker-cell');emit(0x60);
    }
    for(const name of studio?[]:Object.keys(text)){
      label('print-'+name);store('print-index',0);label('char-'+name);
      abs(0xae,'print-index');abs(0xbd,'text-'+name);branch(0xf0,'printed-'+name);
      call(0xffd2);abs(0xee,'print-index');jump('char-'+name);label('printed-'+name);emit(0x60);
    }
    for(const [name,value] of studio?[]:Object.entries(text)){label('text-'+name);emit(...Array.from(value,char=>char.charCodeAt(0)),0);}
    for(let i=0;i<4;i++){label('status-bitmap-'+i);emit(...image.status[i]);label('action-bitmap-'+i);emit(...image.action[i]);}
    for(let i=0;i<2;i++){label('loop-bitmap-'+i);emit(...image.loop[i]);}
    languageMasks.forEach(({bytes},i)=>{label('language-mask-'+i);emit(...bytes);});
    label('digit-glyphs');
    for(let i=0;i<10;i++){const offset=(48+i-32)*8;emit(...image.glyphs.slice(offset,offset+8));}
    if(tickerSpan){label('ticker-data');emit(...tickerData);}
    label('glyph-data');emit(...image.glyphs);
    if(tickerSpan){
      label('glyph-low');for(let i=0;i<59;i++)byteRef('glyph-data','low',i*8);
      label('glyph-high');for(let i=0;i<59;i++)byteRef('glyph-data','high',i*8);
      const destinations=Array.from({length:34},(_,i)=>bitmap+(8*40+3+i)*8);
      label('ticker-dest-low');emit(...destinations.map(value=>value&255));
      label('ticker-dest-high');emit(...destinations.map(value=>value>>8));
    }
    for(const [name,shift] of [['low',0],['mid',8],['high',16]]){label('threshold-'+name);emit(...thresholds.map(value=>(value>>shift)&255));}
    for(const name of ['loop-flag',...(led?[]:['state']),'play-tick','print-index','pos-low','pos-mid','pos-high','frac-low','frac-high','second-tick','sec-units','sec-tens','min-units','min-tens','progress-index','pulse-tick','pulse-level','pulse-ptr-low','pulse-ptr-high','ticker-delay','ticker-offset','ticker-column',...(led?['led-ptr-low','led-ptr-high','led-mask','led-hold']:[])]){label(name);emit(0);}
    if(studio){
      label('player-english');emit(de?0:1);label('confirm-radio');emit(0);
      label('radio-prompt-mask');emit(...image.radioPromptMask);
      image.lightModes.forEach((bytes,i)=>{label('mode-bitmap-'+i);emit(...bytes);});
    }
    if(pc()>bitmap)throw Error('Graphic player code exceeds VIC-II bitmap boundary.');
    while(pc()<bitmap)emit(0);
    label('bitmap');emit(...image.bitmap);
    const split=code.length;
    // Leave the mailbox at $C000 intact. The small second segment ends below I/O.
    if(studio)origin=0xc200-split;
    else while(pc()<0x4000)emit(0);
    label('screen-source');emit(...image.screen);
    for(let page=0;page<4;page++)labels['screen-source-'+page]=labels['screen-source']+page*256;
    label('pulse-data');emit(...pulse,0,0,0,0,0,0,0,0);
    if(led){label('led-data');emit(...packedLed);if(pc()>=0xa000)throw Error('The lighting data exceeds available C64 memory. Shorten the sample.');}
    if(studio && pc()>0xd000)throw Error('Studio waveform exceeds reserved memory.');
    for(const fix of fixes){
      const address=labels[fix.target]===undefined?undefined:labels[fix.target]+(fix.add||0);if(address===undefined)throw Error('Missing visual player label: '+fix.target);
      if(fix.relative){const offset=address-(entry+fix.at+1);if(offset < -128||offset > 127)throw Error('Visual player branch out of range: '+fix.target);code[fix.at]=offset&255;}
      else if(fix.part){code[fix.at]=fix.part==='low'?address&255:address>>8;}
      else{code[fix.at]=address&255;code[fix.at+1]=address>>8;}
    }
    if(studio)return [{address:'8400',data:Uint8Array.from(code.slice(0,split))},
      {address:'c200',data:Uint8Array.from(code.slice(split))}];
    return new Uint8Array([1,8,11,8,10,0,0x9e,50,48,54,49,0,0,0,...code]);
  }
  function program(sampleCount,rate,samplePath,tag=null,display={}) {
    return tag===null?basicProgram(sampleCount,rate,samplePath,null,display.language):visualProgram(sampleCount,rate,tag,display);
  }
  function marker(id){
    if(!/^[a-f0-9]{16}$/.test(id))throw Error('Invalid sample identity.');
    return Uint8Array.from(id,c=>c.charCodeAt(0));
  }
  function studioPlayer(bytes,rate,tag,name,stereo=false){
    const seconds=bytes.length/timing(rate).actualRate;
    const interval=seconds<=600?15:seconds<=1200?30:60;
    return visualProgram(bytes.length,rate,tag,{studio:true,stereo,name,language:'de',
      waveform:envelope(bytes,68,20),pulse:envelope(bytes,Math.ceil(seconds*60/interval)+8,8),pulseInterval:interval});
  }
  function direct(bytes,rate,id,name='SAMPLE',options={}){
    if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>DIRECT_MAX_SAMPLES)throw Error('The sample must fit in 16 MiB REU memory.');
    const tag=marker(id);
    const actualRate=timing(rate).actualRate;
    const beats=(options.light??options.ledTest)?ledEvents(bytes,rate,{mode:options.ledMode,sensitivity:options.ledSensitivity}):null;
    const seconds=bytes.length/actualRate;
    const packedLedBytes=beats?Math.ceil(beats.length/8):0;
    // At the longest 8 kHz REU sample, 4 Hz graphic samples plus the LED
    // bitset would exceed the C64 RAM below $A000. Use 2 Hz only then.
    const pulseInterval=beats&&1000+Math.ceil(seconds*4)+16+packedLedBytes>=0x6000?30:15;
    const pulseColumns=Math.ceil(seconds*60/pulseInterval)+8;
    return {tag,beatCount:beats?beats.reduce((sum,value)=>sum+value,0):0,prg:program(bytes.length,rate,null,tag,{name,
      language:options.language,waveform:envelope(bytes,68,20),pulse:envelope(bytes,pulseColumns,8),pulseInterval,ledEvents:beats,ledHold:options.ledHold??2}),
      signed:Uint8Array.from(bytes,byte=>byte^128)};
  }
  const crcTable=Uint32Array.from({length:256},(_,index)=>{
    let value=index;
    for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);
    return value>>>0;
  });
  function crc32(bytes) {
    let crc=0xffffffff;
    for(const byte of bytes)crc=(crc>>>8)^crcTable[(crc^byte)&255];
    return (crc^0xffffffff)>>>0;
  }
  // Standard ZIP, stored entries. No compression or asynchronous dependencies.
  function zip(files) {
    const encoder=new TextEncoder(),entries=[];let offset=0,centralLength=0;
    for(const file of files){const name=encoder.encode(file.name),data=file.bytes,crc=crc32(data);entries.push({name,data,crc,offset});offset+=30+name.length+data.length;centralLength+=46+name.length;}
    const result=new Uint8Array(offset+centralLength+22),v=new DataView(result.buffer);let at=0;
    const u16=(p,n)=>v.setUint16(p,n,true),u32=(p,n)=>v.setUint32(p,n,true);
    for(const e of entries){u32(at,0x04034b50);u16(at+4,20);u16(at+6,0x800);u16(at+12,33);u32(at+14,e.crc);u32(at+18,e.data.length);u32(at+22,e.data.length);u16(at+26,e.name.length);result.set(e.name,at+30);result.set(e.data,at+30+e.name.length);at+=30+e.name.length+e.data.length;}
    for(const e of entries){u32(at,0x02014b50);u16(at+4,20);u16(at+6,20);u16(at+8,0x800);u16(at+14,33);u32(at+16,e.crc);u32(at+20,e.data.length);u32(at+24,e.data.length);u16(at+28,e.name.length);u32(at+42,e.offset);result.set(e.name,at+46);at+=46+e.name.length;}
    u32(at,0x06054b50);u16(at+8,entries.length);u16(at+10,entries.length);u32(at+12,centralLength);u32(at+16,offset);return result;
  }
  function bundle(bytes,rate,directory,id,name='SAMPLE',language='en',options={}) {
    const target=folder(directory);if(!/^[a-f0-9]{8,32}$/.test(id))throw Error('Invalid player package id.');
    const stem='audio-'+id,playerName=stem+'-player.prg',reuName=stem+'.reu';
    const prepared=direct(bytes,rate,id.slice(0,16).padEnd(16,'0'),name,{...options,language});
    const image=new Uint8Array(0x1000000);image.set(prepared.signed);image.set(prepared.tag,0xfffff0);
    return {stem,playerName,reuName,path:target,files:[{name:reuName,bytes:image},{name:playerName,bytes:prepared.prg}]};
  }
  return {MAX_SAMPLES,DIRECT_MAX_SAMPLES,folder,timing,envelope,program,marker,direct,studioPlayer,bundle,zip,crc32,ledEvents};
})();
