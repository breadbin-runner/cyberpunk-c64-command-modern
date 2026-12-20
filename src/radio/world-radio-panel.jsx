const stationLightKey='world-radio-station-colors';
const stationPalette=[
  [null,'Standard','Default'],['#2070ff','Blau','Blue'],['#ab36ff','Violett','Violet'],
  ['#ff4a24','Rot','Red'],['#14db73','Grün','Green'],['#ffad18','Gold','Gold'],
  ['#00daca','Türkis','Teal'],['#ff388c','Pink','Pink']
];
function stationLights(){
  try{
    const saved=JSON.parse(appLocalStorage.getItem(stationLightKey));
    return saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{};
  }catch{return {};}
}
function stationLightValue(colors,id){
  return typeof colors[id]==='string'&&/^#[a-f0-9]{6}$/i.test(colors[id])?colors[id].toLowerCase():null;
}
function saveStationLight(id,color){
  const colors=stationLights();
  if(color)colors[id]=color;else delete colors[id];
  appLocalStorage.setItem(stationLightKey,JSON.stringify(colors));
  window.dispatchEvent(new Event('station-light-change'));
}
function stationLightTable(rows=WORLD_RADIO_STATIONS){
  const colors=stationLights(),table=new Uint8Array(rows.length*4);
  rows.forEach(({id},index)=>{
    const color=stationLightValue(colors,id);
    if(color){
      const rgb=parseInt(color.slice(1),16);
      table.set([1,rgb>>>16,(rgb>>>8)&255,rgb&255],index*4);
    }
  });
  return table;
}
function WorldRadioChanges({changes}) {
  return <ul className="wr-changes">{changes.map(c=><li key={c.category+'/'+c.key}>
    <span><strong>{c.key}</strong><small>{c.category}</small></span><span>{c.before} → {c.after}</span>
  </li>)}</ul>;
}

function MediaProfileConfirmation({plan,title,subject,description,t,onCancel,onConfirm}) {
  const id=React.useId();
  return <CompactDecisionDialog title={title} className="media-profile-confirmation" describedBy={id+'-description'}
    scrollLabel={CommandI18n.message('pair.1324f030d9a1')} onCancel={onCancel}
    confirmLabel={CommandI18n.message('pair.772a232c3e4c')} onConfirm={onConfirm}>
    <p id={id+'-description'}><strong>{subject}</strong> · {description}</p>
    {plan.reuseManual&&<p>{CommandI18n.message('pair.a809604b8367')}</p>}
    {plan.changes.length>0&&<WorldRadioChanges changes={plan.changes}/>}
  </CompactDecisionDialog>;
}

function WorldRadioProfileControls({host,enabled,light,busy,setBusy,snapshot,setSnapshot,source,setSource}) {
  const [plan,setPlan]=useState(null),[message,setMessage]=useState('');
  const epoch=useRef(0);
  const t=(de,en)=>CommandI18n.language==='de'?de:en;
  useEffect(()=>{
    epoch.current++;setPlan(null);setMessage('');
    return ()=>{epoch.current++;};
  },[host,light,!!snapshot?.autoActive]);
  useEffect(()=>{
    const invalidate=()=>{epoch.current++;setPlan(null);setMessage('');};
    window.addEventListener('ultimate-settings-changed',invalidate);
    window.addEventListener('radio-profile-changed',invalidate);
    return ()=>{
      window.removeEventListener('ultimate-settings-changed',invalidate);
      window.removeEventListener('radio-profile-changed',invalidate);
    };
  },[]);
  if(!window.c64Desktop?.radioProfile||snapshot?.autoActive)return null;
  const inspect=async(action,selectedSource=source)=>{
    if(busy||!enabled||!host)return;
    const id=++epoch.current;
    setBusy(true);setMessage('');
    try{
      const result=await window.c64Desktop.radioProfile(action,{light,source:selectedSource,approval:plan?.approval});
      if(id!==epoch.current)return;
      if(!result.ok)throw Error(result.error);
      if(action==='inspect'){
        setPlan(result);if(result.source)setSource(result.source);
      }else{
        window.dispatchEvent(new Event('radio-profile-changed'));
        setPlan(null);setSnapshot(result);
        setMessage(action==='apply'?CommandI18n.message('pair.9e2ab5912849'):
          (result.preserved?CommandI18n.message('pair.eb71e906fc9b'):
          CommandI18n.message('pair.439957b6d19a')));
      }
    }catch(error){
      if(id===epoch.current){
        setMessage(CommandI18n.error(String(error.message)));setPlan(null);
        const status=await window.c64Desktop.radioProfile('status').catch(()=>null);
        if(id===epoch.current && status?.ok)setSnapshot(status);
      }
    }finally{setBusy(false);}
  };
  const changes=snapshot?.pending?(snapshot.changes||[]):(plan?.changes||[]);
  return <section className="wr-profile" aria-label={CommandI18n.message('pair.c5886f604ca9')}>
    <h4>{CommandI18n.message('pair.c5886f604ca9')}</h4>
    {snapshot?.pending?<p className="wr-hint">{CommandI18n.message('pair.f8134254528c')} {snapshot.origin}.</p>:
      <button type="button" disabled={busy||!enabled||!host} onClick={()=>inspect('inspect')}>{CommandI18n.message('pair.9bb2b87f0067')}</button>}
    {plan&&light&&plan.sources.length>1&&<label>{CommandI18n.message('pair.accdea9f8cc1')}<select value={source} disabled={busy} onChange={e=>{setSource(e.target.value);inspect('inspect',e.target.value);}}>{plan.sources.map(s=><option key={s} value={s}>{s}</option>)}</select></label>}
    {changes.length>0&&<details open={!snapshot?.pending}><summary>{snapshot?.pending?CommandI18n.message('pair.a640d4d41d87'):CommandI18n.message('pair.1324f030d9a1')}</summary>
      <WorldRadioChanges changes={changes}/></details>}
    {plan?.missing.length>0&&<p className="wr-error">{CommandI18n.message('pair.1e255fd88dcf')}: {plan.missing.map(c=>c.key).join(', ')}</p>}
    {plan&&!plan.missing.length&&!changes.length&&<p className="wr-hint">{CommandI18n.message('pair.14d44a7c89ca')}</p>}
    {plan&&!plan.missing.length&&changes.length>0&&<button disabled={busy||!enabled||!host} type="button" onClick={()=>inspect('apply')}>{CommandI18n.message('pair.329496a8ac37')}</button>}
    {snapshot?.pending&&!snapshot?.autoPending&&<button type="button" disabled={busy||!enabled||!host} onClick={()=>inspect('restore')}>{CommandI18n.message('pair.3648ec873318')}</button>}
    {message&&<p role="status" className="wr-hint">{message}</p>}
  </section>;
}

// Attach only after the audio context runs, so an unavailable analyser never
// interrupts the media element's normal playback path.
function monitorRadioAudio(audio){
  let context,analyser,source,closed=false;
  try {
    context=new AudioContext();
    context.resume().then(()=>{
      if(closed||context.state!=='running')return;
      try {
        analyser=context.createAnalyser();analyser.fftSize=256;
        source=context.createMediaElementSource(audio);
        source.connect(analyser);analyser.connect(context.destination);
      }catch{
        if(source){source.disconnect();source.connect(context.destination);}
        analyser=null;
      }
    }).catch(()=>{});
  }catch{}
  return {
    playbackSeconds:()=>audio.currentTime,
    readWaveform(target){if(!analyser||context.state!=='running')return false;analyser.getFloatTimeDomainData(target);return true;},
    close(){closed=true;source?.disconnect();analyser?.disconnect();context?.close().catch(()=>{});}
  };
}

function WorldRadioPanel({enabled,host,password,osLink}) {
  const saved=()=>{try{return JSON.parse(appLocalStorage.getItem('world-radio-options')||'{}');}catch{return {};}};
  const [library,setLibrary]=useState(null);
  const rows=library?.stations||WORLD_RADIO_STATIONS;
  const applyLibrary=data=>{if(data)setLibrary(data);};
  useEffect(()=>{
    let live=true;
    const update=e=>applyLibrary(e.detail);
    window.addEventListener('radio-library-change',update);
    initializeRadioLibrary().then(data=>{if(live)applyLibrary(data);}).catch(e=>{if(live)setFailure(CommandI18n.error(e.message));});
    return ()=>{live=false;window.removeEventListener('radio-library-change',update);};
  },[]);
  const [station,setStation]=useState(()=>{const n=Number(saved().station);return n>=1&&n<=64?n:1;});
  const [quality,setQuality]=useState(()=>['T','H','S','L'].includes(saved().quality)?saved().quality:'H');
  const [lightMode,setLightMode]=useState(()=>{
    const options=saved();
    return ['device','sid','programmatic'].includes(options.lightMode)?options.lightMode:options.light?'sid':'device';
  });
  const light=lightMode==='sid', programmatic=lightMode==='programmatic';
  const launchAbort=useRef(null);
  const [legacyFavorites,setFavorites]=useState(()=>Array.isArray(saved().favorites)?saved().favorites.filter(n=>Number.isInteger(n)&&n>=1&&n<=20):[]);
  const favorites=React.useMemo(()=>library?rows.filter(s=>library.favorites.includes(s.id)).map(s=>s.index):legacyFavorites,[library,rows,legacyFavorites]);
  const [country,setCountry]=useState('ALL'),[onlyFavorites,setOnlyFavorites]=useState(false);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[failure,setFailure]=useState('');
  const [preferredOutput,setPreferredOutput]=useState(()=>saved().output==='computer'?'computer':'ultimate');
  const ultimateAvailable=enabled&&Boolean(host);
  const output=ultimateAvailable?preferredOutput:'computer';
  const [localState,setLocalState]=useState('idle');
  const localAudio=useRef(null),monitor=useRef(null),playbackWatch=useRef(null);
  const t=(de,en)=>CommandI18n.language==='de'?de:en;
  const countries=[
    ['ALL',CommandI18n.message('pair.79fb87aae1b9')],['US','USA'],['DE',CommandI18n.message('pair.575cd71a8650')],
    ['FR',CommandI18n.message('pair.5d1f632294b0')],['ES',CommandI18n.message('pair.1d89757eefbe')],['JP',CommandI18n.message('pair.72f5e9ea48e5')]
  ];
  for(const s of rows)if(!countries.some(([id])=>id===s.country))countries.push([s.country,s.country==='INT'?CommandI18n.message('pair.9661206368c2'):s.country]);
  useEffect(()=>{appLocalStorage.setItem('world-radio-options',JSON.stringify({station,quality,lightMode,favorites,output:preferredOutput}));},[station,quality,lightMode,favorites,preferredOutput]);
  const selected=rows[station-1]||rows[0];
  const [colors,setColors]=useState(stationLights);
  useEffect(()=>{
    const update=()=>setColors(stationLights());
    window.addEventListener('station-light-change',update);
    return ()=>window.removeEventListener('station-light-change',update);
  },[]);
  const stationColor=stationLightValue(colors,selected.id);
  const [snapshot,setSnapshot]=useState(null),[startPlan,setStartPlan]=useState(null);
  const [source,setSource]=useState('UltiSID1-A');
  const startButton=useRef(null),deviceEpoch=useRef(0),operating=useRef(false),seenStartError=useRef(null);
  const profile=async(action,options)=>{
    const result=await window.c64Desktop?.radioProfile?.(action,options);
    if(!result?.ok)throw Error(result?.error||CommandI18n.message('pair.f257e958f02e'));
    return result;
  };
  const stoppedText=outcome=>{
    if(outcome?.preserved)return CommandI18n.message('pair.2fe16b2be2c8');
    if(outcome?.restored)return CommandI18n.message('pair.0b0b381e3a84');
    return CommandI18n.message('pair.6429020efa24');
  };
  useEffect(()=>{
    deviceEpoch.current++;
    setSnapshot(null);setStartPlan(null);
    return ()=>{deviceEpoch.current++;launchAbort.current?.abort();};
  },[host,password,output]);
  useEffect(()=>{
    if(output!=='ultimate'||busy||!window.c64Desktop?.radioProfile)return;
    let cancelled=false,timer;
    async function refresh(){
      try{
        const status=await profile('status');
        if(cancelled)return;
        setSnapshot(status);
        if(status.lastStartError&&status.lastStartError.id!==seenStartError.current){
          seenStartError.current=status.lastStartError.id;
          setMessage('');
          setFailure(status.lastStartError.kind==='light'
            ?CommandI18n.message('pair.f850fe6ca5e2')
            :t(status.lastStartError.message,'The C64 needs a new profile check. Start World Radio again in Command Modern.'));
        }else if(snapshot?.autoActive&&!status.autoActive){
          setMessage(stoppedText(status.lastOutcome));setFailure(CommandI18n.error(status.lastOutcome?.error||''));
        }else if(!snapshot?.autoActive&&status.autoActive){
          setMessage(CommandI18n.message('pair.d5280924c27a'));setFailure('');
        }
      }catch{
        // The next status check can reconnect after a transient IPC error.
      }
      if(!cancelled)timer=setTimeout(refresh,snapshot?.autoActive?1200:2400);
    }
    refresh();
    return ()=>{cancelled=true;clearTimeout(timer);};
  },[host,output,busy,snapshot?.autoActive]);
  const stopLocal=()=>{
    clearInterval(playbackWatch.current);playbackWatch.current=null;
    const audio=localAudio.current;
    localAudio.current=null;
    if(audio){audio.onplaying=audio.onerror=audio.onended=audio.onwaiting=audio.onstalled=null;audio.pause();audio.removeAttribute('src');audio.load();}
    monitor.current?.close();monitor.current=null;
  };
  useEffect(()=>{
    setLocalState('idle');setMessage('');setFailure('');
    return stopLocal;
  },[output]);
  const playLocal=next=>{
    stopLocal();
    const audio=new Audio('app://command/radio/'+next.id);
    localAudio.current=audio;monitor.current=monitorRadioAudio(audio);
    setFailure('');setMessage('');setLocalState('loading');
    const fail=reason=>{
      if(localAudio.current!==audio)return;
      stopLocal();setLocalState('retry');setMessage('');setFailure(reason);
    };
    const failed=()=>fail(CommandI18n.message('pair.bb0ead523c83'));
    const playing=()=>{if(localAudio.current===audio){setLocalState('playing');setMessage(next.name+CommandI18n.message('pair.81fb65da1c57'));}};
    const buffering=()=>{if(localAudio.current===audio){setLocalState('buffering');setMessage(CommandI18n.message('pair.03e3bb93dd11'));}};
    audio.onerror=failed;
    audio.onended=()=>{if(localAudio.current===audio){stopLocal();setLocalState('idle');setMessage(CommandI18n.message('pair.83e39db7948c'));}};
    audio.onwaiting=buffering;
    audio.onplaying=playing;
    let position=audio.currentTime,lastProgress=Date.now();
    playbackWatch.current=setInterval(()=>{
      if(localAudio.current!==audio)return;
      if(Number.isFinite(audio.currentTime)&&audio.currentTime!==position){
        position=audio.currentTime;lastProgress=Date.now();
      }else if(Date.now()-lastProgress>=15000){
        fail(CommandI18n.message('pair.ff6af26a9d30'));
      }
    },1000);
    audio.play().catch(failed);
  };
  const toggleLocal=()=>{
    if(localAudio.current){stopLocal();setLocalState('idle');setMessage('');return;}
    playLocal(selected);
  };
  const chooseStation=next=>{
    if(station===next.index)return;
    setStation(next.index);
    setMessage('');setFailure('');
    if(output==='computer'&&localAudio.current)playLocal(next);
    else setLocalState('idle');
  };
  const items=rows.filter(s=>(country==='ALL'||s.country===country)&&(!onlyFavorites||favorites.includes(s.index)));
  const selectionHidden=!items.some(item=>item.index===station);
  const toggleFavorite=async index=>{
    if(library){try{applyLibrary(await radioLibrary('favorite',{id:rows[index-1].id}));}catch(e){setFailure(CommandI18n.error(e.message));}return;}
    setFavorites(old=>old.includes(index)?old.filter(n=>n!==index):[...old,index]);};
  const finishOperation=()=>{operating.current=false;setBusy(false);};
  const cancelConfirmation=()=>{
    setStartPlan(null);setMessage('');
    requestAnimationFrame(()=>startButton.current?.focus({preventScroll:true}));
  };
  const start=async approvedPlan=>{
    if(!enabled||!host||busy||operating.current||(programmatic&&!osLink?.lightZones))return;
    operating.current=true;
    const epoch=deviceEpoch.current;
    const stillHere=()=>epoch===deviceEpoch.current;
    const verifyContext=()=>{if(!stillHere())throw Error(CommandI18n.message('pair.6529224d3388'));};
    let sessionId;
    setBusy(true);setFailure('');
    setMessage(CommandI18n.message('pair.9279c0400e9d'));
    try{
      if(programmatic){
        const check=await window.c64Desktop?.studioLighting?.('check',{host,password,zones:osLink.lightZones});
        verifyContext();
        if(!check?.ok)throw Error(check?.error||CommandI18n.message('pair.7ec241bf0170'));
      }else if(!approvedPlan){
        await osLink.endRadio();
        verifyContext();
      }
      const plan=approvedPlan||await profile('inspect-start',{light,source});
      verifyContext();
      if(plan.missing.length)throw Error(CommandI18n.message('pair.fd4bb57c6316')+plan.missing.map(item=>item.category+' · '+item.key).join(', '));
      if(!approvedPlan&&(plan.changes.length||programmatic)){
        setMessage('');setStartPlan(plan);return;
      }
      setStartPlan(null);
      const begun=await profile('begin',{light,source:plan.source||source,approval:plan.approval});
      sessionId=begun.sessionId;
      verifyContext();
      const request=p=>fetchData(diskSetHost(host)+p,{method:'GET',headers:password?{'X-Password':password}:{}},readRestResponse,10000);
      const check=await PcmDevice.read(request);
      if(!check.ok)throw Error(CommandI18n.message('pair.ffe03be90bba')+check.rows.filter(r=>r.ok!==true).map(r=>r.label+' ('+(r.value||CommandI18n.message('pair.4ee13ba188ae'))+')').join(', '));
      const config=await request('/v1/configs/'+encodeURIComponent('C64 and Cartridge Settings'));
      if(config?.['C64 and Cartridge Settings']?.['Command Interface']!=='Enabled')throw Error(CommandI18n.message('pair.ea8befbb19e6'));
      verifyContext();
      setMessage(CommandI18n.message('pair.1eb0d52d0338'));
      const result=await window.c64Desktop?.radioProgram?.({station,quality,light,sessionId,...(programmatic?{programmatic:true}:{})});
      if(!result?.ok)throw Error(result?.error||CommandI18n.message('pair.95cc16306be2'));
      verifyContext();
      if(programmatic){
        launchAbort.current=new AbortController();
        await osLink.startRadio(result,selected.id,quality,sessionId,launchAbort.current.signal);
      }else{
        await fetchData(diskSetHost(host)+'/v1/runners:run_prg',{method:'POST',headers:{...(password?{'X-Password':password}:{}),'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="world-radio.prg"'},body:new Uint8Array(result.bytes)},readRestResponse,30000);
      }
      verifyContext();
      await profile('launched',{sessionId});
      if(!stillHere())return;
      setSnapshot(previous=>({...previous,autoActive:true}));
      setMessage(selected.name+CommandI18n.message('pair.80f7deab6d20'));
    }catch(error){
      let detail=error.message||CommandI18n.message('pair.53f97ab66ad9');
      if(sessionId){
        try{await profile('abort',{sessionId});}
        catch(rollback){detail+=' '+rollback.message;}
      }
      if(stillHere()){setMessage('');setFailure(detail);}
    }finally{launchAbort.current=null;finishOperation();}
  };
  const stopOrRestore=async()=>{
    if(busy||operating.current)return;
    operating.current=true;setBusy(true);setFailure('');
    const recovery=snapshot?.autoPending&&!snapshot.autoActive;
    setMessage(recovery?CommandI18n.message('pair.677be7ec6922'):CommandI18n.message('pair.e1772f741ce5'));
    try{
      const result=await profile(recovery?'restore':'stop');
      window.dispatchEvent(new Event('radio-profile-changed'));
      await osLink.endRadio(snapshot?.sessionId);
      setSnapshot(previous=>({...previous,autoActive:false,autoPending:false}));
      setMessage(recovery?CommandI18n.message('pair.ea9b5929c416'):stoppedText(result.lastOutcome||result));
    }catch(error){setMessage('');setFailure(CommandI18n.error(error.message));}
    finally{finishOperation();}
  };
  const deviceButton=snapshot?.autoActive?CommandI18n.message('pair.9786821e6c41'):
    snapshot?.autoPending?CommandI18n.message('pair.274e693e00a9'):programmatic?CommandI18n.message('pair.dca7608631e6'):CommandI18n.message('pair.bcf1916756fd');
  const stationColorPicker=(<fieldset className="wr-station-color"><legend>{CommandI18n.message('pair.65968a464800')}</legend>
          <div>{stationPalette.slice(1).map(([color,de,en])=><button type="button" key={color} style={{'--swatch':color}} title={t(de,en)} aria-label={t(de,en)} aria-pressed={stationColor===color} onClick={()=>saveStationLight(selected.id,color)}>{stationColor===color?'✓':''}</button>)}
          <label>{CommandI18n.message('pair.cbf79e9cf516')} <input type="color" value={stationColor||'#00c42c'} onChange={e=>saveStationLight(selected.id,e.target.value)}/></label>
          <button type="button" disabled={!stationColor} onClick={()=>saveStationLight(selected.id,null)}>{CommandI18n.message('pair.c5bc495f8cd4')}</button></div>
        </fieldset>);
  return <section className="world-radio" aria-label="World Radio">
    {startPlan&&<MediaProfileConfirmation plan={startPlan} title={programmatic?CommandI18n.message('pair.dca7608631e6'):CommandI18n.message('pair.bd64f5c143a5')} subject={selected.name}
      description={programmatic?CommandI18n.message('pair.8991190d35c8'):CommandI18n.message('pair.5bd2ade8fafe')}
      t={t} onCancel={cancelConfirmation} onConfirm={()=>start(startPlan)}/>}
    <header className="wr-hero neon-hero"><div><h2>{rows.length} {CommandI18n.message('pair.95d0a993d355')} · {new Set(rows.map(item=>item.country)).size} {CommandI18n.message('pair.9dc20977906f')}</h2></div>
      <img className="neon-title" src="assets/neon-radio.png" alt=""/></header>
    {library&&<StationDiscovery packs={library.packs} stations={rows} onChange={applyLibrary} t={t}/>}
    <div className="wr-layout"><section className="wr-list-panel" aria-label={CommandI18n.message('pair.84ab6afd7a5f')}>
      <div className="wr-filter"><select aria-label={CommandI18n.message('pair.e229782e2404')} value={country} onChange={e=>setCountry(e.target.value)}>{countries.map(([id,label])=><option value={id} key={id}>{label}</option>)}</select>
        <button type="button" aria-pressed={onlyFavorites} className={onlyFavorites?'active':''} onClick={()=>setOnlyFavorites(!onlyFavorites)}>{onlyFavorites?'★':'☆'} {CommandI18n.message('pair.a3b2ea135046')}</button></div>
      <div className="wr-stations">{items.map(s=><div className={'wr-station '+(station===s.index?'selected':'')} key={s.index}>
        <button type="button" className="wr-station-select" title={s.genre+' · '+s.country} aria-label={s.name+' · '+s.genre+' · '+s.country} disabled={busy||(output==='ultimate'&&snapshot?.autoActive)} onClick={()=>chooseStation(s)} aria-pressed={station===s.index}><span className="wr-country">{s.country}</span><span><strong>{s.name}</strong><small>{s.genre}</small></span></button>
        <button type="button" className="wr-star" aria-pressed={favorites.includes(s.index)} aria-label={(favorites.includes(s.index)?CommandI18n.message('pair.48e66cda80f4'):CommandI18n.message('pair.337dc09c9c9f'))+' · '+s.name} onClick={()=>toggleFavorite(s.index)}>{favorites.includes(s.index)?'★':'☆'}</button></div>)}{!items.length&&<p>{CommandI18n.message('pair.536fd1993598')}</p>}</div></section>
      <aside className="wr-deck"><div className="wr-selection-label">{CommandI18n.message('pair.70f60dd258dc')}</div><div className="wr-station-head">{selected.id==='hamburg'&&<img src="assets/modern-hamburg.png" alt=""/>}
        <div><h3>{selected.name}</h3><p>{selected.genre} · {countries.find(([id])=>id===selected.country)?.[1]||selected.country}</p></div></div>
        <label htmlFor="world-radio-output">{CommandI18n.message('pair.08c6ee062f82')}</label><select id="world-radio-output" disabled={busy} value={output} onChange={e=>setPreferredOutput(e.target.value)}><option value="ultimate" disabled={!ultimateAvailable}>C64 Ultimate</option><option value="computer">{window.c64Desktop?.platform==='darwin'?CommandI18n.message('pair.c14803f731c3'):CommandI18n.message('pair.a8123ce887a5')}</option></select>
        {output==='computer'?<details className="wr-color-preference"><summary>{CommandI18n.message('pair.bf932161a448')}</summary>{stationColorPicker}</details>:<>
          <label htmlFor="world-radio-light-mode">{CommandI18n.message('pair.db76fb22e82b')}</label>
          <select id="world-radio-light-mode" disabled={busy||snapshot?.autoActive||snapshot?.autoPending} value={lightMode} onChange={event=>setLightMode(event.target.value)}>
            <option value="device">{CommandI18n.message('pair.662f51a77c91')}</option>
            <option value="sid">{CommandI18n.message('pair.57f2e944cd93')}</option>
            <option value="programmatic">{CommandI18n.message('pair.2a39dc82f664')}</option>
          </select>
          {programmatic&&<>
            <StudioLightZones model={osLink} disabled={busy}/>
            {stationColorPicker}
            {!osLink.lightZones&&<p className="wr-hint">{CommandI18n.message('pair.1283e4657964')}</p>}
            {osLink.lightError&&osLink.lightError!==failure&&<p className="wr-error" role="alert">{osLink.lightError}</p>}
          </>}
        </>}
        {output==='computer'?<button type="button" className="wr-start" aria-describedby={selectionHidden?'wr-filter-note':undefined} onClick={toggleLocal}>{localState==='retry'?CommandI18n.message('pair.869cef8f0797'):localState==='idle'?CommandI18n.message('pair.bc7a6038a8e1'):localState==='loading'?CommandI18n.message('pair.98a3ad304dc7'):CommandI18n.message('pair.e11ca69cfeed')}</button>:
          <button ref={startButton} className="wr-start" type="button" aria-describedby={selectionHidden?'wr-program-replacement wr-filter-note':'wr-program-replacement'} disabled={!enabled||!host||busy||(programmatic&&!osLink.lightZones&&!snapshot?.autoActive&&!snapshot?.autoPending)||!window.c64Desktop?.radioProgram||!window.c64Desktop?.radioProfile} onClick={snapshot?.autoActive||snapshot?.autoPending?stopOrRestore:()=>start()}>{busy?CommandI18n.message('pair.1e0fbb84df69'):deviceButton}</button>}
        {output==='computer'&&failure&&<p role="alert" className="wr-error">{failure}</p>}
        {output==='ultimate'&&<p id="wr-program-replacement" className="wr-replace-hint">{snapshot?.autoActive?CommandI18n.message('pair.76f7ab77ffc9'):snapshot?.autoPending?CommandI18n.message('pair.4fc52d6ee7a0'):CommandI18n.message('pair.a7def122f51d')}</p>}
        {output==='ultimate'&&message&&<p role="status" className="wr-status">{message}</p>}
        {output==='ultimate'&&failure&&<p role="alert" className="wr-error">{failure}</p>}
        {selectionHidden&&<div className="wr-hidden-selection"><span id="wr-filter-note">{CommandI18n.message('pair.8b89a1482530')}</span>
          <button type="button" onClick={()=>{setCountry('ALL');setOnlyFavorites(false);}}>{CommandI18n.message('pair.1a39bb113710')}</button></div>}
        {output==='computer'?<MediaSignal source={['playing','buffering'].includes(localState)?monitor.current:null} traceActive={localState==='playing'} label={localState==='playing'?CommandI18n.message('pair.5c1c0a0031f3'):localState==='buffering'?CommandI18n.message('pair.8d891ae46a20'):localState==='loading'?CommandI18n.message('pair.8ad512f7af6f'):CommandI18n.message('pair.7a623aa9a2a4')}/>:<>
        <label htmlFor="world-radio-quality">{CommandI18n.message('pair.e877da51812e')}</label><select id="world-radio-quality" disabled={busy||snapshot?.autoActive} value={quality} onChange={e=>setQuality(e.target.value)}><option value="T">{CommandI18n.message('pair.c3c6f1112231')}</option><option value="H">{CommandI18n.message('pair.54a44de0ecbf')}</option><option value="S">{CommandI18n.message('pair.35f03e508dd7')}</option><option value="L">{CommandI18n.message('pair.e67dd43c7443')}</option></select>
        <WorldRadioProfileControls host={host} enabled={enabled} light={light} busy={busy} setBusy={setBusy} snapshot={snapshot} setSnapshot={setSnapshot} source={source} setSource={setSource}/>
        </>}
        {output==='computer'&&message&&<p role="status" className="wr-status">{message}</p>}
      </aside></div>
  </section>;
}
