function PcmPreviewCursor({player,start,duration}){
  const cursor=useRef(null);
  useEffect(()=>{
    const element=cursor.current;
    let frame=0;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    function move(){
      cancelAnimationFrame(frame);
      const current=player.current;
      if(!current||document.hidden||reduced.matches||document.documentElement.dataset.reducedMotion==='true'){
        element.style.display='none';return;
      }
      const position=(start+Math.max(0,current.context.currentTime-current.startedAt))/duration;
      element.style.display='';
      element.setAttribute('transform','translate('+Math.min(700,position*700)+' 0)');
      frame=requestAnimationFrame(move);
    }
    const observer=new MutationObserver(move);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-reduced-motion']});
    document.addEventListener('visibilitychange',move);reduced.addEventListener('change',move);move();
    return ()=>{cancelAnimationFrame(frame);observer.disconnect();document.removeEventListener('visibilitychange',move);reduced.removeEventListener('change',move);};
  },[player,start,duration]);
  return <line ref={cursor} x1="0" x2="0" y1="0" y2="120" className="pcm-playhead" vectorEffect="non-scaling-stroke"/>;
}

function CommandPcmStart({osLink,prepared,playerProps,active}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState(null);
  const pending=useRef(null);
  const available=!!(active&&prepared&&playerProps.enabled&&playerProps.host);
  React.useLayoutEffect(()=>{
    setConfirm(null);setError('');
    return ()=>pending.current?.abort();
  },[active,prepared,playerProps.host,playerProps.password,playerProps.enabled]);
  async function launch(confirmed,opener){
    if(!available||pending.current)return;
    const job=new AbortController();
    pending.current=job;setBusy(true);setError('');setConfirm(null);
    try{
      const result=await osLink.startPcm(confirmed,job.signal);
      if(result==='confirm'&&!job.signal.aborted)setConfirm({opener,buttonLabel:CommandI18n.message('pair.cc63d3b3a80f'),message:CommandI18n.message('pair.1e5b5d366a13')});
    }catch(err){if(!job.signal.aborted)setError(CommandI18n.error(err.message));}
    finally{pending.current=null;setBusy(false);}
  }
  const eligible=osLink.state!=='linked'||[0,1,4].includes(osLink.studioView);
  return <div className="pcm-controls studio-play">
    {eligible&&<WorkspaceButton primary icon="play" disabled={!available||busy} onClick={e=>launch(false,e.currentTarget)}>{CommandI18n.message('pair.cc63d3b3a80f')}</WorkspaceButton>}
    {busy&&<p role="status">{CommandI18n.message('pair.2967599a76e3')}</p>}
    {error&&<p role="alert" className="pcm-error">{error}</p>}
    {confirm&&<DeviceConfirmation action={confirm} available={available} onCancel={()=>setConfirm(null)} onConfirm={()=>launch(true,confirm.opener)}/>}
  </div>;
}

function PcmStudio({active,playerProps,musicSample,osLink}) {
  const [source, setSource] = useState(null);
  const [rate, setRate] = useState(11025);
  const [capacity, setCapacity] = useState(512 * 1024);
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('0');
  const [normalize, setNormalize] = useState(true);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [directory,setDirectory]=useState('/Usb0'),[revision,setRevision]=useState(0);
  const [fileError,setFileError]=useState(''),[projectNotice,setProjectNotice]=useState(''),[savingProject,setSavingProject]=useState(false);
  const [multiDrop,setMultiDrop]=useState(null);
  const projectInput=useRef(null),savingLock=useRef(false);
  const input = useRef(null), player = useRef(null), generation = useRef(0), imported = useRef(0);
  const stop = useCallback(() => {
    const current = player.current; player.current = null;
    if (current) { current.node.onended = null; try { current.node.stop(); } catch {} current.context.close().catch(() => {}); }
    setPlaying(false);
  }, []);
  useEffect(() => { if (!active) stop(); }, [active, stop]);
  useEffect(() => () => { imported.current++; generation.current++; stop(); }, [stop]);
  const importFile = async (file,projectFile=false,dropCount=1) => {
    if (!file || savingLock.current) return;
    setMultiDrop(dropCount>1 ? {name:file.name,count:dropCount} : null);
    const token = ++imported.current; stop(); setLoading(true); setFileError(''); setProjectNotice('');
    try {
      const isProject=projectFile||/\.pcmstudio$/i.test(file.name);
      if (file.size > (isProject?PcmProject.MAX_BYTES:PcmAudio.MAX_INPUT)) throw Error(isProject?'The audio project is too large.':'Choose a WAV file up to 64 MiB.');
      const data=await file.arrayBuffer();
      if(token!==imported.current)return;
      const restored=isProject?PcmProject.decode(data):null;
      const audio=restored?restored.source:{...PcmAudio.readWav(data),name:file.name};
      const next={...audio,shape:PcmAudio.waveform(audio.samples)};
      // Replace the open session only after the complete file is validated.
      setSource(next);setRevision(value=>value+1);
      setStart(restored?restored.settings.start:0);setEnd(restored?restored.settings.end:audio.duration);
      if(restored){const settings=restored.settings;setRate(settings.rate);setCapacity(settings.capacity);setNormalize(settings.normalize);setDirectory(settings.directory);setProjectNotice('Audio project opened.');}
    } catch (failure) { if (token === imported.current) setFileError(failure.message); }
    finally { if (token === imported.current) setLoading(false); }
  };
  const valid = source && start !== '' && end !== '' && Number.isFinite(Number(start)) && Number.isFinite(Number(end)) && Number(start) >= 0 && Number(start) < source.duration && Number(end) <= source.duration + 1e-9 && Number(end) > Number(start);
  // Keep the exact cut for playback and export while showing readable seconds in the fields.
  // Typed strings stay untouched while a field is being edited.
  const fieldTime=value=>typeof value==='number'?Number(value.toFixed(6)):value;
  const selection = valid ? Math.max(1, Math.round((Number(end) - Number(start)) * rate)) : 0;
  const fits = selection > 0 && selection <= capacity;
  const validDirectory=(()=>{try{return PcmPlayer.folder(directory);}catch{return null;}})();
  const projectReady=!!source&&valid&&!loading&&!savingProject;
  const signature = `${start}/${end}/${rate}/${normalize}`;
  const ready = result && result.source === source && result.signature === signature && !loading && !busy;
  const prepared=React.useMemo(()=>ready && (!source.planes || result.studioBytes) && (result.studioBytes || result.bytes).length<=PcmPlayer.DIRECT_MAX_SAMPLES
    ? {bytes:result.bytes,studioBytes:result.studioBytes,rate,name:source.name} : null,[ready,result,rate,source]);
  React.useLayoutEffect(()=>{
    if(!musicSample)return;
    const message=fileError||error||(ready&&!prepared?'The sample is too large for 16 MB REU.':busy||loading?'Converting…':'');
    musicSample.publish(prepared,message);
    musicSample.importFile=importFile;
  });
  React.useLayoutEffect(()=>()=>{if(musicSample){musicSample.importFile=null;musicSample.publish(null);}},[musicSample]);
  useEffect(() => {
    const token = ++generation.current; stop(); setResult(null); setError(''); setBusy(false);
    if (!valid || loading) return;
    if (selection > 16 * 1024 * 1024) { setError('The selection exceeds 16 MiB. Shorten the selection or lower the sample rate.'); return; }
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const first = Math.floor(Number(start) * source.rate), last = Math.min(source.samples.length, Math.ceil(Number(end) * source.rate));
        const planes = source.planes || [source.samples];
        const context = new window.OfflineAudioContext(planes.length, selection, rate);
        const buffer = context.createBuffer(planes.length, last - first, source.rate);
        planes.forEach((plane, channel) => buffer.copyToChannel(plane.subarray(first, last), channel));
        const node = context.createBufferSource(); node.buffer = buffer; node.connect(context.destination); node.start();
        const rendered = await context.startRendering();
        if (token !== generation.current) return;
        let mono = rendered.getChannelData(0), studioBytes = null;
        if (planes.length === 2) {
          const left = mono, right = rendered.getChannelData(1);
          mono = left.map((sample, i) => (sample + right[i]) / 2);
          if (selection * 2 <= PcmPlayer.DIRECT_MAX_SAMPLES) {
            const stereo = new Float32Array(selection * 2);
            stereo.set(left); stereo.set(right, selection);
            studioBytes = PcmAudio.quantize(stereo, normalize);
          }
        }
        const bytes = PcmAudio.quantize(mono, normalize);
        setResult({bytes, studioBytes, signature, source});
      } catch (failure) { if (token === generation.current) setError(CommandI18n.error(failure.message)); }
      finally { if (token === generation.current) setBusy(false); }
    }, 180);
    return () => { clearTimeout(timer); generation.current++; };
  }, [source, start, end, rate, normalize, loading, stop]);
  const preview = async () => {
    if (!ready) return;
    stop(); setError('');
    let context,current;
    try {
      context = new window.AudioContext();
      const buffer = context.createBuffer(1, result.bytes.length, rate);
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = (result.bytes[i] - 128) / 128;
      const node = context.createBufferSource(); node.buffer = buffer; node.connect(context.destination);
      current = {node, context,startedAt:0}; player.current = current;
      await context.resume();
      if (player.current !== current) return;
      node.onended = () => { if (player.current === current) stop(); }; current.startedAt=context.currentTime;node.start();setPlaying(true);
    } catch (failure) { if(!current||player.current===current){stop();setError(CommandI18n.error(failure.message));}if(context&&context.state!=='closed')context.close().catch(()=>{}); }
  };
  const downloadFile=(data,name,type)=>{
    const url=URL.createObjectURL(new Blob([data],{type})),link=document.createElement('a');
    link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  const saveProject=async()=>{
    if(!projectReady||savingLock.current)return;
    const token=imported.current;savingLock.current=true;setSavingProject(true);setFileError('');setProjectNotice('');
    try{
      await new Promise(resolve=>setTimeout(resolve,0));
      if(token!==imported.current)return;
      const data=PcmProject.encode(source,{rate,capacity,start:Number(start),end:Number(end),normalize,directory:validDirectory||'/Usb0'});
      downloadFile(data,(source.name.replace(/\.[^.]+$/,'')||'sample')+'.pcmstudio','application/octet-stream');
      setProjectNotice('Project download prepared. Keep the file to resume editing later.');
    }catch(failure){if(token===imported.current)setFileError(failure.message);}
    finally{savingLock.current=false;setSavingProject(false);}
  };
  const save = kind => {
    if (!ready || (kind === 'reu' && !fits)) return;
    try {
      const bytes = result.bytes;
      const metadata = {format: 'unsigned-8-bit-mono', sampleRate: rate, sampleCount: bytes.length, durationSeconds: bytes.length / rate, reuOffset: 0, reuCapacityBytes: capacity, paddingByte: 128, sourceName: source.name, selectionStartSeconds: Number(start), selectionEndSeconds: Number(end), normalized: normalize, playerIncluded: false};
      const data = kind === 'wav' ? PcmAudio.wav(bytes, rate) : kind === 'reu' ? PcmAudio.reu(bytes, capacity) : kind === 'json' ? JSON.stringify(metadata, null, 2) : bytes;
      downloadFile(data,(source.name.replace(/\.[^.]+$/, '') || 'sample') + '-' + rate + 'Hz.' + kind,kind === 'wav' ? 'audio/wav' : kind === 'json' ? 'application/json' : 'application/octet-stream');
    } catch (failure) { setError(CommandI18n.error(failure.message)); }
  };
  return <section className="pcm-studio" aria-label="PCM/REU Audio Studio" onDragOver={event=>{if(workspaceDragKind(event.dataTransfer)==='files')workspaceAllowDrop(event,!savingProject);}} onDrop={event=>{
    if(workspaceDragKind(event.dataTransfer)!=='files')return;
    event.preventDefault();event.stopPropagation();
    if(!workspaceModalOpen())importFile(event.dataTransfer.files[0],false,event.dataTransfer.files.length);
  }}>
    <div className="c64-panel pcm-intro neon-hero"><div><h2>WAV → 8-Bit-PCM · Mono</h2></div><img className="neon-title" src="assets/neon-pcm.png" alt=""/></div>
    <div className="c64-panel pcm-source">
      <div className="pcm-toolbar"><WorkspaceButton primary icon="folder" disabled={savingProject} onClick={() => input.current?.click()}>Open WAV</WorkspaceButton><input ref={input} type="file" accept=".wav,audio/wav,audio/x-wav" hidden aria-label="Import WAV" onChange={event => {importFile(event.target.files[0]); event.target.value = '';}}/><span>{source ? source.name : CommandI18n.message('pair.895d34bf7acb')}</span>{source && <WorkspaceButton icon="close" onClick={() => {imported.current++; generation.current++; setSource(null); setResult(null); setLoading(false); setFileError(''); setProjectNotice(''); setMultiDrop(null); setRevision(value=>value+1); stop();}}>Clear audio</WorkspaceButton>}</div>
      {multiDrop&&<p className="pcm-hint" role="status">{CommandI18n.message('pair.ca96b31a434d')}{multiDrop.count}{CommandI18n.message('pair.b3efde8057dc')}<strong data-literal="">{multiDrop.name}</strong></p>}
      {loading ? <p role="status">Reading audio file…</p> : source ? <React.Fragment>
        <div className="pcm-source-meta"><span>{source.rate + ' Hz · ' + source.bits + '-bit · ' + source.channels + ' ch'}</span><span>{source.duration.toFixed(3) + ' s'}</span></div>
        <div className="pcm-wave-editor"><svg className="pcm-wave" viewBox="0 0 700 120" preserveAspectRatio="none" role="img" aria-label="Source waveform">
          <path d="M0,60H700" className="pcm-axis"/>
          {valid && <rect x={Number(start) / source.duration * 700} width={(Number(end) - Number(start)) / source.duration * 700} height="120" className="pcm-selection"/>}
          <path d={source.shape} className="pcm-wave-path"/>
          {valid&&<g className="pcm-boundaries">{[Number(start),Number(end)].map((seconds,i)=><line key={i} x1={seconds/source.duration*700} x2={seconds/source.duration*700} y1="0" y2="120" vectorEffect="non-scaling-stroke"/>)}</g>}
          {playing&&valid&&<PcmPreviewCursor player={player} start={Number(start)} duration={source.duration}/>}
        </svg>
        <div className="pcm-wave-handles">
          <input type="range" className="pcm-wave-start" aria-label={CommandI18n.language==='de'?'Start im Wellenbild':'Waveform selection start'} min="0" max={source.duration} step={1/source.rate} value={start} onChange={e=>setStart(Math.max(0,Math.min(Number(e.target.value),Number(end)-1/source.rate)))}/>
          <input type="range" className="pcm-wave-end" aria-label={CommandI18n.language==='de'?'Ende im Wellenbild':'Waveform selection end'} min="0" max={source.duration} step={1/source.rate} value={end} onChange={e=>setEnd(Math.min(source.duration,Math.max(Number(e.target.value),Number(start)+1/source.rate)))}/>
        </div></div><div className="pcm-time-ruler" aria-hidden="true">{[0,.25,.5,.75,1].map(part=><span key={part}>{(source.duration*part).toLocaleString(CommandI18n.language,{maximumFractionDigits:2})} s</span>)}</div>
        <div className="pcm-fields pcm-cut-times"><label>Start (seconds)<input type="number" min="0" max={source?.duration || 0} step="0.001" value={fieldTime(start)} disabled={!source||loading} onChange={event => setStart(event.target.value)}/></label><label>End (seconds)<input type="number" min="0" max={source?.duration || 0} step="0.001" value={fieldTime(end)} disabled={!source||loading} onChange={event => setEnd(event.target.value)}/></label></div>
        {!valid && <p role="alert">Choose an end after the start, within the source duration.</p>}
      </React.Fragment> : <div className="pcm-empty"><p>WAV · mono or stereo · up to 64 MiB</p><p>PCM 8/16/24/32-bit or float 32-bit</p></div>}
      <div className="pcm-toolbar pcm-transport">
        <div className="pcm-listen-actions"><WorkspaceButton icon="play" disabled={!ready || playing} onClick={preview}>Preview PCM</WorkspaceButton><WorkspaceButton icon="stop" disabled={!playing} onClick={stop}>Stop</WorkspaceButton></div>
        <fieldset className="pcm-cut-exports">
          <legend>{CommandI18n.message('pair.5130a0bec662')}</legend>
          <WorkspaceButton primary disabled={!ready} aria-label={CommandI18n.text('Export PCM')} title={CommandI18n.text('Export PCM')} onClick={()=>save('pcm')}>PCM</WorkspaceButton>
          <WorkspaceButton disabled={!ready} aria-label={CommandI18n.text('Save preview WAV')} title={CommandI18n.text('Save preview WAV')} onClick={()=>save('wav')}>WAV</WorkspaceButton>
          <WorkspaceButton disabled={!ready||!fits} aria-label={CommandI18n.text('Export REU image')} title={CommandI18n.text('Export REU image')} onClick={()=>save('reu')}>{CommandI18n.message('pair.7e99574125b7')}</WorkspaceButton>
          <WorkspaceButton disabled={!ready} aria-label={CommandI18n.text('Export sample info')} title={CommandI18n.text('Export sample info')} onClick={()=>save('json')}>Info (JSON)</WorkspaceButton>
        </fieldset>
        <div className="pcm-export-status">
          <label className="pcm-export-capacity">REU capacity<select aria-label="REU capacity" value={capacity} onChange={event => setCapacity(Number(event.target.value))}>{PcmAudio.CAPACITIES.map(value => <option key={value} value={value}>{value < 1048576 ? value / 1024 + ' KiB' : value / 1048576 + ' MiB'}</option>)}</select></label>
          <span role="status">{busy ? 'Converting…' : playing ? 'Playing PCM' : ready ? 'Sample ready' : ''}</span>
          {ready&&!fits&&<span className="pcm-overflow" role="status">{CommandI18n.message('pair.f2be7e47ef17')}</span>}
        </div>
      </div>
    </div>
    <details className="c64-panel pcm-project pcm-advanced"><summary>Open or save a project</summary>
      <div className="pcm-toolbar"><WorkspaceButton icon="folder" disabled={savingProject} onClick={()=>projectInput.current?.click()}>Open audio project</WorkspaceButton><input ref={projectInput} type="file" accept=".pcmstudio" hidden aria-label="Import audio project" onChange={event=>{importFile(event.target.files[0],true);event.target.value='';}}/><WorkspaceButton icon="save" disabled={!projectReady} onClick={saveProject}>Save audio project</WorkspaceButton>{savingProject&&<span role="status">Preparing audio project…</span>}</div>
      <p className="pcm-hint">Save source audio, selection and conversion settings together.</p>
      {source&&!projectReady&&!loading&&!savingProject&&<p className="pcm-overflow">Choose a valid selection.</p>}
      {projectNotice&&<p className="pcm-hint" role="status">{projectNotice}</p>}
    </details>
    <div className="pcm-columns">
      <div className="c64-panel pcm-controls">
        <label>Sample rate<select aria-label="Sample rate" value={rate} onChange={event => setRate(Number(event.target.value))}>{PcmAudio.RATES.map(value => <option key={value} value={value}>{value + ' Hz'}</option>)}</select></label>
        <label className="pcm-checkbox"><input type="checkbox" checked={normalize} onChange={event => setNormalize(event.target.checked)}/>Normalize peak to 98%</label>
        <p className="pcm-hint">{CommandI18n.message('pair.7f3fb874c344')}</p>

      </div>
      <details className="c64-panel pcm-controls pcm-advanced"><summary>{CommandI18n.message('pair.06cc40a28779')}</summary><p className="pcm-hint">These raw files are not the player image. For manual Ultimate playback, use the matching REU+PRG package below.</p>

        <div className="pcm-memory"><strong>{(selection / 1024).toFixed(1) + ' / ' + capacity / 1024 + ' KiB'}</strong><span>{(selection / rate).toFixed(3) + ' s · ' + (capacity / rate).toFixed(1) + ' s max'}</span></div>
        <progress aria-label="REU memory usage" value={Math.min(selection, capacity)} max={capacity}/>
        <p className={selection && !fits ? 'pcm-overflow' : 'pcm-hint'} role="status">{selection ? fits ? 'Selection fits into REU memory.' : 'REU capacity exceeded. Shorten the selection or lower the sample rate.' : 'Import audio to calculate memory usage.'}</p>

      </details>
    </div>
    {osLink&&<CommandPcmStart osLink={osLink} prepared={prepared} playerProps={playerProps} active={active}/>}
    {osLink && (['starting','waiting','lost'].includes(osLink.state)||osLink.state==='linked'&&osLink.studioView!==null) ?
      <div className="c64-panel pcm-controls pcm-player-panel" aria-label="Command OS">
        <h3>{CommandI18n.message('pair.3ff45ea2b874')}</h3>
        <p role="status">{osLink.state==='lost' ? CommandI18n.message('pair.7a637ed6312f') :
          osLink.state!=='linked' ? CommandI18n.message('pair.4676f46b94f6') :
          osLink.studioView===6 ? CommandI18n.message('pair.122fe2ab95f5') :
          osLink.studioView!==4 ? CommandI18n.message('pair.28c420b69996') :
          osLink.pcmLoaded ? CommandI18n.message('pair.bd5ff1a7f730') :
          prepared ? CommandI18n.message('pair.fa263210ed5d') :
          CommandI18n.message('pair.03cac8d8fc9f')}</p>
        {osLink.state==='linked' && osLink.studioView===4 && osLink.pcmCanLoad && <WorkspaceButton primary icon="device" disabled={!prepared} onClick={osLink.load}>{CommandI18n.message('pair.83d972c42ec4')}</WorkspaceButton>}
        {osLink.detail&&<p role="status">{osLink.detail}</p>}
        {osLink.state==='lost'&&<div className="pcm-toolbar"><WorkspaceButton onClick={()=>osLink.start(false)}>{CommandI18n.message('pair.6477020affea')}</WorkspaceButton>
          <WorkspaceButton onClick={osLink.stop}>{CommandI18n.message('pair.d7b1c495f569')}</WorkspaceButton></div>}
      </div> : <details className="pcm-advanced"><summary>{CommandI18n.message('pair.d867d4b26aaf')}</summary><PcmPlayerPanel attachMusicIfRunning={osLink?.attachMusicIfRunning} key={revision} {...playerProps} active={active} ready={ready} bytes={result?.bytes} rate={rate} name={source?.name}/></details>}
    {fileError && <div className="pcm-error" role="alert">{fileError}</div>}
    {error && <div className="pcm-error" role="alert">{error}</div>}
  </section>;
}
