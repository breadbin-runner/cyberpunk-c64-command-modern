// VIC data is packed left pixel first in the low nibble. Convert directly
// into the canvas buffer, reusing the lookup table and image for the stream.
function vicPainter(canvas) {
  const palette=vicPalette.map(hex=>parseInt(hex,16));
  const colors=Uint32Array.from(palette,rgb=>0xff000000|((rgb&255)<<16)|(rgb&0xff00)|(rgb>>16));
  const ctx=canvas.getContext('2d',{alpha:false});
  let image,pixels;
  return ({bytes,height})=>{
    if((height!==272 && height!==240)||bytes?.length!==height*192)return false;
    if(!image||canvas.height!==height){
      canvas.height=height;
      image=ctx.createImageData(384,height);
      pixels=new Uint32Array(image.data.buffer);
    }
    for(let i=0,k=0;i<bytes.length;i++){
      const n=bytes[i];pixels[k++]=colors[n&15];pixels[k++]=colors[n>>4];
    }
    ctx.putImageData(image,0,0);
    return true;
  };
}

function vicSpeakers(level){
  let context,gain,source,closing=false,failed=false;
  const waiting=[];
  let clock;
  function send(block){
    source.port.postMessage(block,[block.pcm.buffer]);
  }
  try{
    context=new AudioContext({latencyHint:'interactive'});
    gain=context.createGain();gain.gain.value=level;gain.connect(context.destination);
    context.resume().catch(()=>{});
    context.audioWorklet.addModule('vic-stereo.js').then(()=>{
      if(closing)return;
      source=new AudioWorkletNode(context,'vic-stereo',{numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2]});
      source.onprocessorerror=()=>{failed=true;};
      source.port.onmessage=({data})=>{clock=data;};
      source.connect(gain);
      for(const block of waiting)send(block);
      waiting.length=0;
    }).catch(()=>{failed=true;waiting.length=0;});
  }catch{context?.close().catch(()=>{});return null;}
  return {
    // Return the source time currently playing, in the main process clock.
    position(now){
      if(!clock||failed||closing||context.state!=='running')return;
      const stamp=context.getOutputTimestamp?.();
      const elapsed=stamp?now-stamp.performanceTime:Infinity;
      const time=stamp?.contextTime>0&&elapsed>=0&&elapsed<100
        ?stamp.contextTime+elapsed/1000
        :context.currentTime-(context.baseLatency||0)-(context.outputLatency||0);
      if(time-clock.time>0.25)return;
      return clock.at+(time-clock.time)*1000;
    },
    play(pcm,height,pcmAt){
      if(context.state!=='running'||closing||failed)return false;
      // Never transfer the bridge's buffer, which can be a view into a
      // larger allocation and is independent of the recording clock.
      const block={pcm:new Int16Array(pcm.buffer,pcm.byteOffset,pcm.byteLength/2).slice(),height,pcmAt};
      if(source)send(block);
      else{
        waiting.push(block);
        if(waiting.length>8)waiting.shift();
      }
      return !!source;
    },
    volume(value){
      if(context.state==='suspended')context.resume().catch(()=>{});
      gain.gain.setTargetAtTime(value,context.currentTime,.008);
    },
    close(){
      if(closing||context.state==='closed')return;
      closing=true;waiting.length=0;
      const stop=()=>{source?.port.close();context.close().catch(()=>{});};
      if(context.state!=='running'){stop();return;}
      const t=context.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setTargetAtTime(0,t,0.002);
      setTimeout(stop,16);
    }
  };
}
// Select a complete frame for the playing audio, never replay a backlog.
// Without a usable audio clock the newest video continues to display directly.
function vicPresentation(){
  const frames=[];
  return (frame,position)=>{
    if(!Number.isFinite(position)){
      const latest=frame||frames.at(-1);
      frames.length=0;
      return latest;
    }
    if(frame){
      if(frames.length&&frame.height!==frames[0].height)frames.length=0;
      frames.push(frame);
      if(frames.length>24)frames.shift();
    }
    let due;
    // Frame reception ends about half a frame past the image centre.
    // Allow a further half-frame for the next screen refresh.
    while(frames.length&&frames[0].videoAt<=position+1000/(frames[0].height===240?60:50)){
      due=frames.shift();
    }
    return due;
  };
}
function vicTime(seconds){
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}
// Run once per successful connection, even when the device panel is hidden.
// A live worker from an earlier process may still be completing its cleanup.
function WifiRecoveryCheck({info,base,password,onReconnect}){
  const deviceId=info?.unique_id,firmware=info?.firmware_version;
  useEffect(()=>{
    const api=window.c64Desktop;
    if(!deviceId||!api?.vicWifiPause||!api.checkWifiRecovery||!FirmwareSupport.supports('wifiMenu',firmware))return;
    let closed=false,timer,attempts=0;
    async function check(){
      const result=await api.checkWifiRecovery(crypto.randomUUID(),base,password,deviceId,firmware).catch(()=>null);
      if(closed)return;
      if(result?.busy&&++attempts<30)timer=setTimeout(check,3000);
      if(result?.restored)onReconnect(result.address);
    }
    check();
    return ()=>{closed=true;clearTimeout(timer);};
  },[deviceId,firmware,base,password]);
  return null;
}
function FirmwareNotice({info}){
  if(!info||!/ultimate/i.test(info.product||''))return null;
  const version=info.firmware_version;
  const blocked=Object.keys(FirmwareSupport.tested).filter(key=>!FirmwareSupport.supports(key,version));
  if(!blocked.length)return null;
  // Keep the first Tab in the workspace on the launch action.
  const groups=new Map();
  for(const key of blocked){
    const versions=FirmwareSupport.tested[key].join(',');
    if(!groups.has(versions))groups.set(versions,[]);
    groups.get(versions).push(key);
  }
  return <div className="dw-notice" role="status">{Array.from(groups,([id,keys])=>
    <p key={id}>{FirmwareSupport.message(keys,version,CommandI18n.text)}</p>)}</div>;
}
function VicMonitor({hardware,base,password,ready,deviceId,firmware,onReconnect,diskFlip,studioView,musicSample,radioProfile}) {
  const [wifi,setWifi]=useState(false),[link,setLink]=useState('');
  const [notice,setNotice]=useState(''),[seconds,setSeconds]=useState(0);
  const [volume,setVolume]=useState(65),[muted,setMuted]=useState(false),[sound,setSound]=useState('wait');
  const [folder,setFolder]=useState(''),[saved,setSaved]=useState(''),[issue,setIssue]=useState('');
  const [record,setRecord]=useState(null),[duration,setDuration]=useState(0),[busy,setBusy]=useState(false);
  const flipObserver=useRef(null);
  const dialog=useRef(),canvas=useRef(),active=useRef(),held=useRef(false);
  const [phase,setPhase]=useState('idle'),[error,setError]=useState(''),[detail,setDetail]=useState('');
  const [paused,setPaused]=useState(false),[rate,setRate]=useState({});
  const bridge=window.c64Desktop;
  const verifiedVideo=FirmwareSupport.supports('live',firmware);
  const canCheckWifi=!!(bridge?.vicWifiPause&&deviceId&&FirmwareSupport.supports('wifiMenu',firmware));
  const title=CommandI18n.message('pair.6a1a49fbd447');
  const idle=phase==='idle',live=phase==='live';
  const pending=link==='stopping'||link==='restoring';
  const captureProblem=CommandI18n.text('Could not save. Check the recording folder and free space.');
  useEffect(()=>{
    if(idle)return;
    const timer=setInterval(()=>{
      const now=performance.now(),s=active.current;
      if(s?.since)setSeconds(Math.floor((now-s.since)/1000));
      if(s?.since&&now-(s.lastSound||s.since)>1100)setSound('missing');
      if(record)setDuration(Math.floor((now-record.start)/1000));
    },200);
    return ()=>clearInterval(timer);
  },[idle,record]);
  useEffect(()=>{active.current?.speakers?.volume(muted?0:volume/100);},[muted,volume]);
  const leaveFull=()=>{if(document.fullscreenElement&&document.fullscreenElement===canvas.current?.parentElement)document.exitFullscreen().catch(()=>{});};
  const full=()=>{
    if(document.fullscreenElement&&document.fullscreenElement===canvas.current?.parentElement){leaveFull();return;}
    canvas.current?.parentElement.requestFullscreen().catch(()=>setIssue(CommandI18n.text('Full screen unavailable.')));
  };
  const close=()=>{
    if(document.fullscreenElement&&document.fullscreenElement===canvas.current?.parentElement){leaveFull();return;}
    const s=active.current;
    if(!s){dialog.current?.close();return;}
    if(s.stopping)return;
    s.stopping=true;
    s.speakers?.close();
    setLink(current=>current==='paused'?'restoring':'stopping');
    setPhase('wait');
    bridge.cancel(s.id);
  };
  useEffect(()=>{
    const element=dialog.current;
    return ()=>{
      const s=active.current;
      if(s){active.current=null;cancelAnimationFrame(s.tick);s.speakers?.close();bridge.cancel(s.id);}
      if(s||!element?.isConnected)element?.close();
    };
  },[base,password]);
  useEffect(()=>{
    if(!ready&&!active.current?.wifi&&!notice&&!error)close();
  },[ready]);
  async function capture(action){
    const s=active.current;
    if(!s||s.stopping||s.busySaving)return;
    s.busySaving=true;setBusy(true);setIssue('');
    try{
      const answer=await bridge.captureVic(s.id,action,action==='png'?s.visible:undefined);
      if(active.current!==s)return;
      if(action==='stop')setRecord(null);
      if(!answer?.ok||answer.failed)throw Error();
      if(answer.folder)setFolder(answer.folder);
      if(answer.name)setSaved(answer.name);
      if(action==='record'){
        setDuration(0);setSaved('');setRecord({start:performance.now(),stereo:answer.stereo});
      }
    }catch{setIssue(captureProblem);}
    finally{s.busySaving=false;setBusy(false);}
  }
  async function start(pauseWifi=false){
    if(!verifiedVideo){setError(FirmwareSupport.message('live',firmware,CommandI18n.text));return;}
    const auto=!!(bridge?.vicWifiPause&&deviceId);
    if(active.current||!ready)return;
    const id=crypto.randomUUID();
    const s=active.current={id,wifi:auto,speakers:vicSpeakers(muted?0:volume/100)};
    setWifi(pauseWifi);setSound('wait');setSeconds(0);setRecord(null);setBusy(false);
    setSaved('');setIssue('');setFolder('');setNotice('');setLink(auto?'checking':'');
    const data=canvas.current.dataset;
    data.displayed=data.received=data.pcm='0';
    held.current=false;setPaused(false);setError('');setDetail('');setRate({});setPhase('wait');
    const draw=vicPainter(canvas.current),present=vicPresentation();
    let received=0,displayed=0,last,at,prior=0,drawn=0;
    async function tick(){
      if(active.current!==s||s.stopping)return;
      s.tick=requestAnimationFrame(tick);
      if(s.busy)return;
      s.busy=true;
      try{
        const frame=await bridge.nextVic(id,received);
        if(active.current!==s||s.stopping)return;
        const now=performance.now();
        if(frame?.wifi){
          setLink(frame.wifi);
          if(frame.wifi==='restoring'){leaveFull();setPhase('wait');s.stopping=true;s.speakers?.close();}
          return;
        }
        if(frame?.captureFailed){setRecord(null);setIssue(captureProblem);}
        if(frame?.pcm){
          s.lastSound=now;data.pcm=String(+data.pcm+frame.pcm.byteLength/4);
          let playing=false;
          try{playing=s.speakers?.play(frame.pcm,frame.height||canvas.current.height,frame.pcmAt);}catch{}
          setSound(playing?'stereo':'blocked');
        }
        if(frame?.bytes){
          if(at===undefined){at=now;s.since=now;prior=frame.count;drawn=displayed+1;}
          received=frame.count;last=now;
          data.received=received;data.incomplete=frame.incomplete;data.late=frame.late;
          setPhase('live');
        }else if(last&&now-last>950)setPhase('lost');
        const visible=present(frame?.bytes?frame:null,s.speakers?.position(now));
        if(visible&&!held.current&&draw(visible)){
          s.visible={bytes:visible.bytes,height:visible.height};
          flipObserver.current?.(visible,s,now);
          displayed++;data.displayed=displayed;data.number=visible.number;
        }
        if(last&&now-at>=1000){
          setRate({in:Math.round((received-prior)*1000/(now-at)),out:Math.round((displayed-drawn)*1000/(now-at)),
            bad:data.incomplete,h:canvas.current.height});
          prior=received;drawn=displayed;at=now;
        }
      }catch{bridge.cancel(id);s.failed=true;}
      finally{s.busy=false;}
    }
    const running=bridge.startVic(id,base,password,auto?{pause:pauseWifi,deviceId}:undefined);
    bridge.captureVic(id,'info').then(value=>{if(active.current===s&&value.folder)setFolder(value.folder);}).catch(()=>{});
    s.tick=requestAnimationFrame(tick);
    const result=await running.catch(()=>({ok:false}));
    if(active.current!==s)return;
    leaveFull();s.speakers?.close();cancelAnimationFrame(s.tick);active.current=null;
    setPhase('idle');setLink('');setRecord(null);
    const outcome=[];
    if(result.captured?.name)outcome.push(result.captured.name);
    if(auto){
      if(result.untouched&&!result.wifiError)outcome.push(CommandI18n.pair('C64-WLAN unverändert.','C64 Wi-Fi unchanged.'));
      else if(result.wifiBefore===false)outcome.push(CommandI18n.text('C64 Wi-Fi was already off and stayed off.'));
      else if(result.restored){
        outcome.push(result.address?CommandI18n.text('C64 Wi-Fi restored. New address detected.'):
          CommandI18n.text('C64 Wi-Fi restored.'));
        onReconnect(result.address);
      }
    }
    setNotice(outcome.join(' · '));
    const reason=result.wifiError||(!result.ok?result.error||(auto?'VIC_RESTORE':'VIC_LAN'):s.failed?'VIC_LAN':'');
    if(reason){
      setWifi(false);setDetail(result.detail||'');
      const message={
        VIC_DEVICE:'Check the paired C64 Ultimate and the network password.',
        VIC_WIRE:'Ethernet connection not verified. C64 Wi-Fi is unchanged.',
        VIC_STATUS:'Cannot confirm Wi-Fi status. C64 Wi-Fi is unchanged.',
        VIC_JOURNAL:'Cannot start a new Wi-Fi pause. Check the recovery notice and the app profile.',
        VIC_SETUP:'Cannot identify the menu. Close any dialog and return to the Ultimate file browser.',
        VIC_RESTORE:'Wi-Fi could not be verified. On the C64, select Enable in WiFi Network Setup and check the connection.',
        VIC_MENU:'Check the menu on the C64. The previous view could not be verified.',
        VIC_STOP:'Stream stop was not confirmed. Check video and audio on the C64.',
        VIC_TIMEOUT:'Video signal lost. The stream was stopped.'
      }[reason];
      setError(reason==='VIC_LAN'&&result.untouched?CommandI18n.pair('Kein Livebild über LAN. Das C64-WLAN blieb unverändert.','No live video over Ethernet. C64 Wi-Fi was left unchanged.'):
        reason==='VIC_BUSY'?CommandI18n.message('pair.e367b2adaf7b'):reason==='VIC_AUTH'?
        CommandI18n.message('pair.ec31eaa33faf'):message?CommandI18n.text(message):CommandI18n.message('pair.a6d67ec906bc'));
    }else if(result.captured?.failed)setError(captureProblem);
    else dialog.current?.close();
  }
  const open=()=>{
    if(!ready||active.current||dialog.current.open)return;
    dialog.current.showModal();
    start();
  };
  const wifiStatus=link==='checking'?(wifi?CommandI18n.text('Checking Ethernet and C64 Wi-Fi …'):CommandI18n.pair('Prüfe LAN-Verbindung …','Checking Ethernet …')):
    link==='stopping'?CommandI18n.text('Stopping video …'):
    link==='restoring'?CommandI18n.text('Restoring C64 Wi-Fi …'):
    link==='direct'?CommandI18n.pair('LAN · WLAN unverändert','LAN · Wi-Fi unchanged'):
    link==='off'?CommandI18n.text('C64 Wi-Fi already off'):
    link==='paused'?CommandI18n.text('C64 Wi-Fi paused'):'LAN';
  const audioLabel=sound==='missing'?CommandI18n.text('No audio signal'):sound==='blocked'?CommandI18n.text('Playback paused'):
    sound==='stereo'?'Stereo':CommandI18n.text('Waiting for audio');
  const showControls=!idle&&phase!=='wait';
  const [sendingSpace,setSendingSpace]=useState(false);
  const canFlip=live&&!pending&&!paused&&!diskFlip?.busy&&diskFlip?.enabled&&diskFlip.items.length>=2;
  async function sendSpace(){
    const s=active.current;
    if(!s||s.stopping||s.space||!canFlip||!bridge?.liveKeyboard)return;
    s.space=true;setSendingSpace(true);setIssue('');
    let id;
    try{
      id=await bridge.liveKeyboard('start',{host:base,password:password||''});
      if(active.current!==s||s.stopping)return;
      const source='vic:space';
      await bridge.liveKeyboard('input',{id,source,keys:['space']});
      await new Promise(resolve=>setTimeout(resolve,130));
      await bridge.liveKeyboard('input',{id,source,keys:[]});
    }catch(error){if(active.current===s)setIssue(CommandI18n.error(error.message));}
    finally{
      if(id)await bridge.liveKeyboard('stop',{id}).catch(e=>{if(active.current===s)setIssue(CommandI18n.error(e.message));});
      s.space=false;setSendingSpace(false);
    }
  }
  return <>
    <PixelButton className="vic-launch" icon={<WorkspaceIcon name="device"/>} disabled={!ready} onClick={open}>{title}</PixelButton>
    {notice&&idle&&<span className="vic-return" role="status">{notice}</span>}
    <dialog className="vic-monitor" data-flip-active={canFlip&&!sendingSpace?'true':undefined} data-studio-active={live&&!pending?'true':undefined} data-wifi-active={link?'true':undefined} ref={dialog} aria-label={title} onCancel={e=>{e.preventDefault();close();}}>
      <div className="vic-heading">
        <h2>{title}</h2>
        {showControls?<div className="vic-elapsed"><span>{wifiStatus}</span>
          <time aria-label={CommandI18n.text("Elapsed time")} data-literal="">{vicTime(seconds)}</time></div>:
          <span data-literal="">VIC-II &nbsp; / &nbsp; LAN</span>}
      </div>
      {live&&!pending&&hardware?.available&&<HardwareBar model={hardware} link={link}/>}
      <div className="vic-stage" hidden={idle}>
        <canvas width="384" height="272" aria-label={title} ref={canvas} hidden={phase==='wait'} onDoubleClick={full}/>
        {showControls&&diskFlip?.enabled&&diskFlip.items.length>=2&&<IntelligentFlip
          key={active.current?.id} model={diskFlip} observer={flipObserver} session={active} canvas={canvas}
          valid={ready&&live&&!pending&&!paused&&!sendingSpace} held={held} base={base} deviceId={deviceId}
          firmware={firmware} password={password} bridge={bridge}/>}
        <span role="status" className={'vic-label '+(live&&!paused?'is-live':'')}>
          {pending||link==='checking'?wifiStatus:phase==='wait'?CommandI18n.message('pair.cf757d61ffef'):phase==='lost'?CommandI18n.message('pair.1358b069cef3'):paused?CommandI18n.message('pair.2a97d7bb8cab'):'LIVE'}
        </span>
        {record&&!pending&&<span className="vic-rec" data-literal="">● REC &nbsp;{vicTime(duration)} · {record.stereo?'Stereo':CommandI18n.text('Video only')}</span>}
      </div>
      {link==='checking'&&<p className="vic-help">{wifi?CommandI18n.text('No time limit. Please leave the C64 controls alone during the menu check.'):CommandI18n.pair('Das C64-WLAN und das Ultimate-Menü bleiben unverändert.','C64 Wi-Fi and the Ultimate menu stay unchanged.')}</p>}
      {showControls&&<>
        <div className="vic-stats">
          <strong data-literal="">{rate.h?(rate.h===272?'PAL':'NTSC')+' · 384 × '+rate.h:'VIC-II'}</strong>
          <span>{CommandI18n.message('pair.15c728c3751f')} <b data-literal="">{rate.in??'–'} fps</b></span>
          <span>{CommandI18n.message('pair.308f825b4da2')} <b data-literal="">{rate.out??'–'} fps</b></span>
          <span>{CommandI18n.message('pair.3768973ca7a8')} <b data-literal="">{rate.bad??'–'}</b></span>
        </div>
        <div className="vic-tools">
          <button type="button" className="vic-shot" onClick={()=>capture('png')} disabled={busy}>Screenshot</button>
          <button type="button" className="vic-record" aria-pressed={!!record} disabled={busy||(!record&&(!live||sound==='wait'))}
            onClick={()=>capture(record?'stop':'record')}>{record?CommandI18n.text('Stop recording'):CommandI18n.text('Record')}</button>
          <button type="button" className="vic-folder" title={folder} disabled={busy||!!record} onClick={()=>capture('pick')}>{CommandI18n.text('Capture folder')}</button>
          <button type="button" className="vic-full" onClick={full}>{CommandI18n.text('Full Screen')}</button>
        </div>
        <div className="vic-file" role="status" title={folder}>
          {issue?<span role="alert">{issue}</span>:<span data-literal=""><bdi dir="ltr">{saved||folder}</bdi></span>}
        </div>
      </>}
      {idle&&verifiedVideo&&canCheckWifi&&<div className="vic-wifi">
        <AppSwitch label={CommandI18n.pair('C64-WLAN für diesen Versuch pausieren','Pause C64 Wi-Fi for this attempt')} checked={wifi} onChange={setWifi}
          hint={CommandI18n.pair('Öffnet das Ultimate-Menü und hält laufende Programme an. Aktives WLAN wird danach wieder eingeschaltet.','Opens the Ultimate menu and pauses running programs. Active Wi-Fi is restored afterwards.')}/>
      </div>}
      {notice&&idle&&<div className="vic-copy vic-confirm" role="status">{notice}</div>}
      {error&&<div role="alert" className="vic-copy">{error}{detail&&<small data-literal="">{detail}</small>}</div>}
      {live&&!pending&&radioProfile&&<StudioRadioStatus profile={radioProfile}/>}
      {live&&!pending&&studioView===4&&musicSample&&<KeyboardSamplePicker source={musicSample}/>}
      {showControls&&<LiveDiskControls model={diskFlip} disabled={!canFlip||sendingSpace}
        space={bridge?.liveKeyboard&&<button type="button" className="vic-space" disabled={!canFlip||sendingSpace} onClick={sendSpace}>{CommandI18n.pair('Leertaste (SPACE)','SPACE')}</button>}/>}
      <div className="vic-actions">
        {showControls&&<div className="vic-audio" data-sound={sound} title={CommandI18n.text('Playback volume only. Recordings keep the original level.')}>
          <button type="button" className="vic-mute" aria-pressed={muted} onClick={()=>{if(!volume)setVolume(65);setMuted(!muted&&volume>0);}}>
            {muted||!volume?CommandI18n.text('Unmute'):CommandI18n.text('Mute')}</button>
          <input type="range" min="0" max="100" step="1" value={muted?0:volume} aria-label={CommandI18n.text('Volume')}
             onChange={e=>{setVolume(+e.target.value);setMuted(false);}}/>
          <span>{audioLabel}</span>
        </div>}
        {showControls&&<button type="button" className="vic-hold" title={CommandI18n.message('pair.838fdf2cad43')} disabled={!live} aria-pressed={paused}
          onClick={()=>{held.current=!held.current;setPaused(held.current);}}>{paused?CommandI18n.message('pair.4941fa88dffa'):CommandI18n.message('pair.2a97d7bb8cab')}</button>}
        <button type="button" className="vic-close" onClick={close} disabled={pending}>{idle?CommandI18n.message('pair.5768a264196a'):link==='paused'?CommandI18n.text('Stop and restore Wi-Fi'):CommandI18n.message('pair.eb1bbe7afab3')}</button>
        {idle&&verifiedVideo&&<button type="button" className="vic-start" onClick={()=>start(wifi)} disabled={!ready}>{CommandI18n.text('Retry')}</button>}
      </div>
    </dialog>
  </>;
}
