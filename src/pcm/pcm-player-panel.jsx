function pcmLightError(error){
  if(typeof error==='string')return CommandI18n.error(error);
  const known={
    PCM_LIGHT_BUSY:['Beende zuerst das aktive Lichtprofil oder den Weltradio-Empfang.','End the active lighting profile or World Radio playback first.'],
    PCM_LIGHT_RESTORE:['Die Einstellungen konnten noch nicht wiederhergestellt werden. Verbinde denselben Ultimate und versuche es erneut.','The settings could not be restored yet. Reconnect the same Ultimate and try again.'],
    PCM_LIGHT_DEVICE:['Prüfe die Verbindung zum ausgewählten Ultimate.','Check the connection to the selected Ultimate.'],
    PCM_LIGHT_APPROVAL:['Die Geräteeinstellungen haben sich geändert. Starte die Prüfung erneut.','The device settings have changed. Start again to review them.'],
    PCM_LIGHT_SESSION:['Die PCM-Sitzung ist nicht mehr aktiv. Prüfe den aktuellen Status.','The PCM session has ended. Check the current status.'],
    PCM_LIGHT_PLAYER:['Der gestartete PCM-Player wurde am C64 nicht erkannt.','The new PCM player could not be identified on the C64.'],
  };
  return known[error?.code]?modernText(...known[error.code]):CommandI18n.error(error?.message||error?.error||CommandI18n.message('pair.a1b473dbc9e8'));
}

function PcmPlayerPanel({active,ready,bytes,rate,name,enabled,host,password,onOpenConnection,attachMusicIfRunning}) {
  const [device,setDevice]=useState(null),[busy,setBusy]=useState(false),[progress,setProgress]=useState(0);
  const [notice,setNotice]=useState(''),[failure,setFailure]=useState('');
  const [light,setLight]=useState(()=>appLocalStorage.getItem('pcm-music-light')==='true');
  const playbackOptions={light,ledMode:'rhythm'};
  const [plan,setPlan]=useState(null),[snapshot,setSnapshot]=useState(null);
  const running=useRef(null),lock=useRef(false),startButton=useRef(null);
  const lightBridge=window.c64Desktop?.pcmLightProfile;
  const profile=async(action,options={})=>{
    const result=await lightBridge?.(action,{host:diskSetHost(host),password:password||'',...options});
    if(!result?.ok){
      throw Error(pcmLightError(result));
    }
    return result;
  };
  const restored=outcome=>outcome?.preserved?
    CommandI18n.message('pair.27539a3c2380'):
    CommandI18n.message('pair.001bf53bf67d');
  const connected=enabled&&!!host;
  const supported=ready&&bytes?.length<=PcmPlayer.DIRECT_MAX_SAMPLES;
  useEffect(()=>{appLocalStorage.setItem('pcm-music-light',String(light));},[light]);
  useEffect(()=>{
    setDevice(null);setPlan(null);setNotice('');setFailure('');
    return()=>{running.current?.controller.abort();if(running.current?.id)window.c64Desktop?.cancel(running.current.id);};
  },[host,password,enabled,bytes,rate,active]);
  useEffect(()=>{setSnapshot(null);},[host,password,enabled]);
  useEffect(()=>{
    if(!active||!connected||!lightBridge||busy)return;
    let cancelled=false,timer;
    async function refresh(){
      try{
        const next=await profile('status');
        if(cancelled)return;
        if(snapshot?.autoActive&&!next.autoActive&&!next.autoPending){setNotice(restored(next.lastOutcome));setFailure('');}
        if(!snapshot?.autoActive&&next.autoActive){setNotice('');setFailure('');}
        if(next.error||next.lastOutcome?.error)setFailure(pcmLightError(next.error||next.lastOutcome.error));
        setSnapshot(next);
      }catch{
        // A later status read can pick up a completed restoration after reconnect.
      }
      if(!cancelled)timer=setTimeout(refresh,snapshot?.monitoring||snapshot?.autoActive?1000:2500);
    }
    refresh();
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[active,connected,host,password,lightBridge,busy,snapshot?.autoActive,snapshot?.monitoring]);
  const readDevice=async signal=>PcmDevice.read(path=>fetchData(diskSetHost(host)+path,{
    method:'GET',headers:password?{'X-Password':password}:{},signal
  },readRestResponse,10000),signal);
  const check=async()=>{
    if(!connected||lock.current)return;
    lock.current=true;setBusy(true);setFailure('');setNotice('');
    const controller=new AbortController();running.current={controller};
    try{const result=await readDevice(controller.signal);setDevice(result);
      setNotice(result.ok?'Ultimate ready.':'Please correct the marked Ultimate settings.');
    }catch(error){if(!controller.signal.aborted)setFailure(CommandI18n.error(error.message));}
    finally{running.current=null;lock.current=false;setBusy(false);}
  };
  const cancelPlan=()=>{
    setPlan(null);setNotice('');
    requestAnimationFrame(()=>startButton.current?.querySelector('button')?.focus({preventScroll:true}));
  };
  const finishProfile=async()=>{
    if(!connected||lock.current)return;
    lock.current=true;setBusy(true);setFailure('');
    try{
      const result=await profile(snapshot?.autoPending&&!snapshot.autoActive?'restore':'stop',{sessionId:snapshot?.sessionId});
      setSnapshot(await profile('status'));setNotice(restored(result.lastOutcome||result));
    }catch(error){setFailure(CommandI18n.error(error.message));}
    finally{lock.current=false;setBusy(false);}
  };
  const start=async approved=>{
    if(!connected||!supported||lock.current)return;
    if(approved)setPlan(null);
    lock.current=true;setBusy(true);setProgress(0);setNotice('');setFailure('');
    const controller=new AbortController(),id=crypto.randomUUID();running.current={controller,id};
    const signal=controller.signal;
    let offProgress=()=>{},sessionId;
    try{
      setNotice('Checking device…');
      if(await attachMusicIfRunning?.(signal))return;
      signal.throwIfAborted();
      const checked=await readDevice(signal);setDevice(checked);
      if(!checked.ok)throw Error('Check Ultimate settings: '+checked.rows.filter(row=>row.ok!==true).map(row=>CommandI18n.text(row.label)+' → '+CommandI18n.text(row.expected)).join(', '));
      let reviewed;
      if(light){
        reviewed=approved||await profile('inspect-start');
        signal.throwIfAborted();
        if(reviewed.missing.length)throw Error(CommandI18n.message('pair.0a121a6825c6')+reviewed.missing.map(item=>item.category+' · '+item.key).join(', '));
        if(!approved&&reviewed.changes.length){setNotice('');setPlan(reviewed);return;}
      }
      const sampleId=crypto.randomUUID().replace(/-/g,'').slice(0,16);
      const prepare=language=>PcmPlayer.direct(bytes,rate,sampleId,name,{...playbackOptions,language});
      const initialLanguage=CommandI18n.language;
      let prepared=prepare(initialLanguage);
      if(light){
        const begun=await profile('begin',{approval:reviewed.approval,source:reviewed.source,tag:sampleId});
        sessionId=begun.sessionId;
      }
      signal.throwIfAborted();
      setNotice('Transferring sample directly into REU…');
      offProgress=window.c64Desktop.onPcmReuProgress(id,(sent,total)=>setProgress(Math.min(100,Math.round(sent/total*100))));
      const loaded=await window.c64Desktop.loadPcmReu(id,diskSetHost(host),password||'',bytes,prepared.tag);
      if(!loaded?.ok)throw Error(loaded?.error||'REU transfer failed. Enable Ultimate DMA Service in Network Settings.');
      signal.throwIfAborted();
      if(!light&&snapshot?.monitoring)await profile('stop',{sessionId:snapshot.sessionId});
      // The user can switch languages while a large REU transfer is in progress.
      if(initialLanguage!==CommandI18n.language)prepared=prepare(CommandI18n.language);
      signal.throwIfAborted();
      setProgress(100);setNotice('Sample transferred. Starting player…');
      await fetchData(diskSetHost(host)+'/v1/runners:run_prg',{
        method:'POST',headers:{...(password?{'X-Password':password}:{}),'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="pcm-player.prg"'},
        body:prepared.prg,signal
      },readRestResponse,30000);
      if(sessionId){
        signal.throwIfAborted();
        await profile('launched',{sessionId});
        setSnapshot({autoActive:true,sessionId,monitoring:true});
        setNotice(prepared.beatCount?'':CommandI18n.message('pair.4c9925559aad'));
      }else setNotice('Player started. The C64 checks the REU marker before playback.');
    }catch(error){
      let failureText=signal.aborted?'':error.message;
      if(sessionId){
        try{await profile('abort',{sessionId});}
        catch(restoreError){failureText=[failureText,restoreError.message].filter(Boolean).join(' ');}
      }
      setPlan(null);setFailure(failureText);setNotice('');
    }finally{offProgress();running.current=null;lock.current=false;setBusy(false);}
  };
  const saveOffline=async()=>{
    if(!supported||lock.current)return;
    lock.current=true;setBusy(true);setFailure('');setNotice('Preparing package…');
    try{await new Promise(resolve=>setTimeout(resolve,0));
      const bundle=PcmPlayer.bundle(bytes,rate,'/Temp',crypto.randomUUID().replace(/-/g,'').slice(0,16),name,CommandI18n.language,playbackOptions);
      const url=URL.createObjectURL(new Blob([PcmPlayer.zip(bundle.files)],{type:'application/zip'}));
      const link=document.createElement('a');link.href=url;link.download=bundle.stem+'-manual.zip';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
      setNotice('Package saved. Load the REU image into the Ultimate REU first, then run the matching PRG.');
    }catch(error){setFailure(CommandI18n.error(error.message));}finally{lock.current=false;setBusy(false);}
  };
  return <div className="c64-panel pcm-controls pcm-player-panel">
    <h3>{modernText('Auf dem C64 Ultimate abspielen','Play on Ultimate')}</h3>
    {plan&&<MediaProfileConfirmation plan={plan} title={CommandI18n.message('pair.9fa502c7e527')}
      subject={name} t={modernText} description={CommandI18n.message('pair.98409dbdf06a')}
      onCancel={cancelPlan} onConfirm={()=>start(plan)}/>}
    <div ref={startButton} className="pcm-toolbar pcm-play-actions">
      <label className="pcm-checkbox"><input type="checkbox" checked={light} disabled={busy||snapshot?.autoActive||snapshot?.autoPending}
        onChange={event=>setLight(event.target.checked)}/>{CommandI18n.message('pair.688a28cdca62')}</label>
      {snapshot?.autoActive||snapshot?.autoPending?
        <WorkspaceButton primary icon="stop" disabled={!connected||busy} onClick={finishProfile}>{snapshot.autoActive?
          CommandI18n.message('pair.c05d726b4282'):CommandI18n.message('pair.274e693e00a9')}</WorkspaceButton>:
        <WorkspaceButton primary icon="play" disabled={!connected||!supported||busy} onClick={()=>start(null)}>Transfer &amp; play</WorkspaceButton>}
      {busy&&running.current?.id&&<WorkspaceButton onClick={()=>{running.current.controller.abort();window.c64Desktop.cancel(running.current.id);}}>Cancel</WorkspaceButton>}
      {!connected&&<WorkspaceButton icon="settings" onClick={onOpenConnection}>{CommandI18n.message('pair.a1484188ea3b')}</WorkspaceButton>}
    </div>
    {busy&&progress>0&&<progress aria-label="REU transfer" value={progress} max="100"/>}
    {ready&&!supported&&<p className="pcm-overflow">The sample is too large for 16 MB REU.</p>}
    {snapshot?.autoActive&&<p role="status" className="pcm-hint">{CommandI18n.message('pair.2cfe72f69544')}</p>}
    {notice&&<p role="status" className="pcm-hint">{notice}</p>}{failure&&<p role="alert" className="pcm-error">{failure}</p>}
    <details className="pcm-advanced"><summary>Check device or transfer files manually</summary>
      <p className="pcm-hint">Requires 16 MB REU, Ultimate Audio, audible sampler output and Ultimate DMA Service in Network Settings. Command Interface is not needed for this method.</p>
      <WorkspaceButton disabled={!connected||busy} onClick={check}>Check device</WorkspaceButton>
      {device&&<ul className="pcm-device-results">{device.rows.map(row=><li key={row.label} data-state={row.ok===true?'ok':'attention'}><span>{row.ok===true?'✓':'!'} {row.label}</span><span>{row.value??'Not reported'}<small>{'Required: '+row.expected}</small></span></li>)}</ul>}
      <p className="pcm-hint">The C64 player starts in the current interface language. Press G on the C64 to switch between English and German.</p>
      <p className="pcm-hint">Without network access, the package contains only a signed REU image and its matching PRG. Load the image into the Ultimate REU before running the PRG. Its marker prevents playback of empty or unrelated REU data.</p>
      {light&&<p className="pcm-hint">{CommandI18n.message('pair.b927b8c70bfb')}</p>}
      <WorkspaceButton icon="save" disabled={!supported||busy} onClick={saveOffline}>Save manual REU+PRG package</WorkspaceButton>
    </details>
  </div>;
}
