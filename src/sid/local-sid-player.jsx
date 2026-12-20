// The trace and clock are sampled from the live audio graph. Stop drawing when
// the module is hidden or motion is reduced; the clock remains readable.
function MediaSignal({source,label,visible=true,traceActive=true}) {
  const trace=useRef(null),clock=useRef(null);
  useEffect(()=>{
    const line=trace.current,time=clock.current;
    const baseline='0,18 255,18';
    const reset=()=>{line.setAttribute('points',baseline);time.textContent='0:00';};
    reset();
    if(!source||!visible)return;
    const samples=new Float32Array(256);
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer=0;
    function paint(){
      clearTimeout(timer);
      if(document.hidden)return;
      const seconds=Math.max(0,Math.floor(source.playbackSeconds()||0));
      time.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      const moving=traceActive&&!reduced.matches&&document.documentElement.dataset.reducedMotion!=='true';
      if(moving&&source.readWaveform(samples)){
        const points=[];
        for(let i=0;i<samples.length;i+=2)points.push(i+','+(18-Math.max(-1,Math.min(1,samples[i]))*17).toFixed(2));
        line.setAttribute('points',points.join(' '));
      }else line.setAttribute('points',baseline);
      timer=setTimeout(paint,moving?65:1000);
    }
    const observer=new MutationObserver(paint);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-reduced-motion']});
    reduced.addEventListener('change',paint);document.addEventListener('visibilitychange',paint);paint();
    return ()=>{clearTimeout(timer);observer.disconnect();reduced.removeEventListener('change',paint);document.removeEventListener('visibilitychange',paint);reset();};
  },[source,visible,traceActive]);
  return <div className="media-signal"><div className="media-signal-caption"><span>{label}</span><span ref={clock} aria-live="off">0:00</span></div>
    <svg aria-hidden="true" viewBox="0 0 256 36" preserveAspectRatio="none"><polyline ref={trace} points="0,18 255,18"/></svg></div>;
}

// Loaded ROMs live only in memory for this application session.
let localSidSessionRoms=null;
const localSidRomListeners=new Set();
let stopActiveLocalSid=null;
function LocalSidPlayer({getBytes,song=1,label='Play on this computer',onPlayback,request=0,active=true,tuneTitle='',compact=false}) {
  const audio=useRef(null),romPicker=useRef(null),generation=useRef(0),lastSong=useRef(song);
  const [playing,setPlaying]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[volume,setVolume]=useState(.65),[romStatus,setRomStatus]=useState(()=>localSidSessionRoms?CommandI18n.text('ROMs loaded for this session.'):'');
  const stop=React.useCallback(function stopPlayback(){
    if(stopActiveLocalSid===stopPlayback)stopActiveLocalSid=null;
    generation.current++;audio.current?.stop();onPlayback?.(null);setPlaying(false);setBusy(false);
  },[onPlayback]);
  useEffect(()=>{const update=()=>setRomStatus(localSidSessionRoms?CommandI18n.text('ROMs loaded for this session.'):'');localSidRomListeners.add(update);return()=>{localSidRomListeners.delete(update);if(stopActiveLocalSid===stop)stopActiveLocalSid=null;generation.current++;audio.current?.dispose();onPlayback?.(null);};},[onPlayback,stop]);
  const handledRequest=useRef(0);
  const play=async()=>{
    if(stopActiveLocalSid!==stop)stopActiveLocalSid?.();
    stopActiveLocalSid=stop;
    const token=++generation.current;audio.current?.stop();onPlayback?.(null);setPlaying(false);setError('');setBusy(true);try{
    audio.current||=new SidAudio();const audioReady=audio.current.ready(volume);
    const [bytes]=await Promise.all([getBytes(),audioReady]);if(!bytes?.length)throw Error(CommandI18n.text('Choose a SID file first.'));
    if(token!==generation.current)return;await audio.current.play(bytes,song,volume,failure=>{if(token===generation.current){onPlayback?.(null);setPlaying(false);setError(CommandI18n.error(failure.message));}},localSidSessionRoms);
    if(token===generation.current){setPlaying(true);onPlayback?.(audio.current);}
  }catch(failure){if(token===generation.current){setPlaying(false);setError(CommandI18n.error(failure.message));}}finally{if(token===generation.current)setBusy(false);}};
  useEffect(()=>{
    if(lastSong.current!==song){lastSong.current=song;if(playing||busy)void play();}
  },[song]);
  useEffect(()=>{
    if(request && handledRequest.current!==request){handledRequest.current=request;void play();}
  },[request]);
  const chooseRoms=async event=>{try{
    const files=Array.from(event.target.files||[]),required=[['kernal.rom',8192],['basic.rom',8192],['chargen.rom',4096]],next={};
    for(const [name,size] of required){const file=files.find(item=>item.name.toLowerCase()===name);if(!file||file.size!==size)throw Error(CommandI18n.text('Choose kernal.rom, basic.rom and chargen.rom with the correct sizes.'));next[name.slice(0,-4)]=new Uint8Array(await file.arrayBuffer());}
    localSidSessionRoms=next;for(const update of localSidRomListeners)update();setError('');
  }catch(failure){setError(CommandI18n.error(failure.message));}finally{event.target.value='';}};
  const backgroundTarget=!active&&(playing||busy)&&document.getElementById('sid-background-transport');
  const stopLabel=CommandI18n.language==='de'?'SID stoppen':'Stop SID';
  return <div className="cx-local-sid">
    {backgroundTarget&&ReactDOM.createPortal(<button type="button" className="sid-background-stop" title={tuneTitle}
      aria-label={stopLabel+' · '+tuneTitle} onClick={()=>{stop();document.querySelector('.c64-main')?.focus({preventScroll:true});}}>
      <span aria-hidden="true">■</span> {stopLabel}<span className="sid-background-title">{tuneTitle}</span>
    </button>,backgroundTarget)}
    <div className="dw-toolbar">{playing||busy?<WorkspaceButton primary onClick={stop}>Stop playback</WorkspaceButton>:<WorkspaceButton primary icon="play" onClick={play}>{CommandI18n.text(label)}</WorkspaceButton>}
      {(!compact||playing)&&<label className="dw-field">{CommandI18n.text('Volume')}<input type="range" min="0" max="1" step="0.05" value={volume} onChange={e=>{const value=Number(e.target.value);setVolume(value);audio.current?.setVolume(value);}}/></label>}</div>
    {!compact&&<details className="sid-rom-settings"><summary>{CommandI18n.text('Choose C64 ROMs')}</summary><div className="dw-toolbar"><WorkspaceButton onClick={()=>romPicker.current?.click()}>Choose C64 ROMs</WorkspaceButton><span className="dw-hint">{romStatus||CommandI18n.text('Optional for some RSID files; select your own three ROM files.')}</span></div><input ref={romPicker} type="file" accept=".rom" multiple hidden onChange={chooseRoms}/></details>}
    {error&&<p role="alert" className="dw-notice is-error">{error}</p>}</div>;
}
