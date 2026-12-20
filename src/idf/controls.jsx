function IntelligentFlip(props){
  const m=props.model;
  const key=JSON.stringify([props.deviceId,props.base,m.drive,m.name,m.items.map(i=>i.id)]);
  return <FlipPanel key={key} {...props}/>;
}
function FlipPanel({model:m,observer,session,canvas,valid,held,base,deviceId,firmware,password,bridge}){
  const tr=(de,en)=>CommandI18n.pair(de,en);
  const items=m.live.items,drive=m.drive.toUpperCase(),current=m.live.liveId;
  const name=id=>items.find(i=>i.id===id)?.name;
  const index=id=>m.items.findIndex(i=>i.id===id);
  const store=React.useMemo(()=>flipStorage(m,deviceId),[m.items,m.name,deviceId]);
  const [book,setBook]=useState(store.get),[mode,setMode]=useState('manual'),[autoKeys,setAutoKeys]=useState(false);
  const [panel,setPanel]=useState(''),[event,setEvent]=useState(null),[notice,setNotice]=useState('');
  const [choice,setChoice]=useState(''),[remember,setRemember]=useState(false),[learning,setLearning]=useState(null);
  const [working,setWorking]=useState(false),[after,setAfter]=useState(null),[box,setBox]=useState(null);
  const track=React.useMemo(()=>FlipDecision.tracker(),[]);
  const lock=useRef(false),state=useRef(null),proof=useRef(null),start=useRef(null),autoDone=useRef(false);
  const active=mode!=='manual',canUse=valid&&!m.pendingImport&&!m.sessionDecision&&!!current&&!!deviceId&&m.driveState==='live';
  const enabled=active&&canUse;
  const blocked=!enabled||m.busy||working;
  const rack=useRef(null);
  const expanded=!!(panel||learning||notice||event||working||after);
  React.useLayoutEffect(()=>{
    const node=rack.current,stage=canvas.current?.parentElement;
    if(!node||!stage)return;
    const update=()=>stage.style.setProperty('--idf-height',node.offsetHeight+'px');
    update();
    const resize=new ResizeObserver(update);resize.observe(node);
    return ()=>{resize.disconnect();stage.style.removeProperty('--idf-height');};
  // Settings and selection are both expanded. Measure their new layout
  // before the first pointer event, without waiting for ResizeObserver.
  },[expanded,panel,!!learning]);
  const modes={manual:tr('Manuell','Manual'),assist:tr('Assistent','Assistant'),auto:tr('Automatisch','Automatic')};
  const known={disk:tr('Diskette','Disk'),side:tr('Seite','Side'),next:tr('Nächste Diskette','Next disk'),save:tr('Speicherdiskette','Save disk'),data:tr('Datendiskette','Data disk'),game:tr('Spieldiskette','Game disk'),pattern:tr('Bildmuster','Image pattern')};
  const request=p=>known[p.kind]+(p.value?' '+p.value:'');
  const label=tr('Intelligenter Diskettenwechsel','Intelligent Disk Flip');
  state.current={after,valid:enabled&&!held.current,m,mode,session:session.current,panel,learning};
  const update=value=>{store.save(value);setBook(value);};
  function hide(){
    track.latch();proof.current=null;setEvent(null);setChoice('');setRemember(false);setPanel('');
  }
  function changeMode(value){
    track.resetEvidence();proof.current=null;
    setEvent(null);setPanel('');setAutoKeys(false);setAfter(null);setMode(value);
    setNotice('');setLearning(null);setChoice('');setBox(null);setRemember(false);
  }
  function unavailable(){
    changeMode('manual');
    setNotice(tr('Erkennung nicht verfügbar. Manuell wechseln.','Recognition unavailable. Switch manually.'));
  }
  function fail(error){
    if(!state.current)return;
    const message={menu:tr('Ultimate-Menü prüfen und schließen.','Check and close the Ultimate menu.'),
      device:tr('Gerät konnte nicht bestätigt werden.','Could not verify the device.'),
      drive:tr('Diskette oder Laufwerk hat sich geändert.','Disk or drive has changed.'),
      expired:tr('Livebild oder Freigabe nicht mehr aktuell.','Live video or approval expired.'),
      unconfirmed:tr('Einlegen nicht bestätigt. Laufwerk prüfen.','Mount unconfirmed. Check drive.')};
    setNotice(message[error.message]||tr('Verbindung prüfen. Laufwerkszustand unklar.','Check connection and drive status.'));
    setAutoKeys(false);setMode('assist');setAfter(null);
  }
  const check=useFlipObserver({enabled,observer,session,state,patterns:book.patterns,
    onError:unavailable,onLearn:data=>{
      if(!state.current?.learning)return;
      if(!data.bits){setNotice(tr('Mehr Schrift und weniger Rand markieren.','Select more lettering and less border.'));return;}
      setLearning({box:data.box,bits:data.bits,h:data.h});setPanel('save');setChoice('');setNotice('');
    },accept:(result,at)=>{
      const matches=book.patterns.filter(p=>result.matches.includes(p.id));
      const ids=matches.map(p=>m.items[p.to]?.id).filter(Boolean);
      const prompt=FlipDecision.resolve(result.prompt,items,current)||(ids.length?{id:'pattern-'+matches.map(p=>p.id).join('/'),kind:'pattern',exact:false}:null);
      proof.current=prompt?{...prompt,at}:null;
      if(learning||panel==='settings'||panel==='confirm'||lock.current||m.busy)return;
      const signal=track.sample(prompt,at);
      if(!signal){
        if(event&&event.id!==prompt?.id&&!event.dim)setEvent({...event,dim:true});
        if(!track.blocked()&&event&&at-event.at>2100){setEvent(null);setChoice('');setPanel('');}
        return;
      }
      const manual=m.items[book.bindings[signal.id]]?.id;
      const decision=FlipDecision.decide(signal,items,current,manual,ids);
      const next={...signal,...decision,from:current};
      if(event&&(event.id!==next.id||event.from!==current)){setChoice('');setRemember(false);setPanel('');}
      if(!event||event.id!==next.id){setNotice('');setAfter(null);}
      setEvent(next);
      if(mode==='auto'&&next.automatic&&next.stable&&!panel&&!blocked&&document.hasFocus())
        void change(next,next.target,true);
    }});
  React.useLayoutEffect(()=>()=>{state.current=null;},[]);
  React.useLayoutEffect(()=>{
    track.resetEvidence();proof.current=null;
    if(!enabled){setAutoKeys(false);if(mode==='auto'&&!held.current)setMode('assist');setEvent(null);setAfter(null);setBox(null);setLearning(null);setPanel('');}
  },[enabled]);
  React.useLayoutEffect(()=>{
    if(event&&event.from!==current&&!lock.current)hide();
    else track.resetEvidence();
    if(after&&current!==after.id)setAfter(null);
  },[current]);
  useEffect(()=>{
    if(!after&&!notice)return;
    const timer=setTimeout(()=>{setAfter(null);setNotice('');},after?.key?11000:4500);
    return ()=>clearTimeout(timer);
  },[notice,after]);
  const recent=p=>p&&!p.dim&&proof.current?.id===p.id&&performance.now()-proof.current.at<600;
  function authorized(snapshot){
    return !!(state.current?.session===snapshot.session&&session.current===snapshot.session&&
      state.current?.mode===snapshot.mode&&state.current?.m.items===snapshot.m.items&&!held.current&&
      !session.current?.stopping&&check.fresh());
  }
  async function change(p,id,automatic=false){
    if(lock.current||blocked||!id||id===current||p.from!==current||!check.fresh()||
      !recent(p)||automatic&&(!p.automatic||!p.stable||mode!=='auto'))return;
    const snapshot=state.current;
    lock.current=true;setWorking(true);setNotice('');setAfter(null);track.latch();
    setPanel('');setEvent(null);
    const bind=remember&&index(id)>=0&&p.kind!=='pattern';
    const key=p.key&&['SPACE','RETURN'].includes(p.key)&&p.key===proof.current.key&&bridge.liveKeyboard?p.key:'';
    let mounted=false;
    try{
      const answer=await m.live.intelligent(id,{deviceId,firmware,
        valid:()=>authorized(snapshot)&&(mounted||recent(p)&&(!automatic||document.hasFocus())),
        onReadback:()=>{mounted=true;}});
      if(!answer?.confirmed||!authorized(snapshot))throw Error('expired');
      if(bind)update({...book,bindings:{...book.bindings,[p.id]:index(id)}});
      autoDone.current=false;
      setAfter({id,key,auto:automatic&&autoKeys&&!!key,request:p.id,at:performance.now()});
    }catch(error){fail(error);}
    finally{lock.current=false;if(state.current){setChoice('');setRemember(false);setWorking(false);}}
  }
  async function send(entry,automatic=false){
    if(!entry||blocked||lock.current||!check.fresh()||entry.id!==current||!entry.key)return;
    const snapshot=state.current;
    lock.current=true;setWorking(true);setAfter(null);
    const approved=()=>authorized(snapshot)&&state.current.m.live.liveId===entry.id&&
      (!automatic||document.hasFocus()&&proof.current?.id===entry.request&&proof.current?.key===entry.key&&
       proof.current?.exact&&proof.current.at>entry.at&&performance.now()-proof.current.at<500);
    try{
      await m.live.intelligent(current,{deviceId,firmware,valid:approved,press:async ensure=>{
        let id;
        const source='vic:idf';
        try{
          ensure();id=await bridge.liveKeyboard('start',{host:base,password:password||''});
          ensure();
          await bridge.liveKeyboard('input',{id,source,keys:[entry.key.toLowerCase()]});
          await new Promise(resolve=>setTimeout(resolve,130));
          await bridge.liveKeyboard('input',{id,source,keys:[]});
        }finally{if(id)await bridge.liveKeyboard('stop',{id});}
      }});
      if(state.current)setNotice(entry.key+' · '+tr('gesendet','sent'));
    }catch(error){fail(error);}
    finally{lock.current=false;if(state.current)setWorking(false);}
  }
  useEffect(()=>{
    if(!after?.auto||!autoKeys||mode!=='auto'||autoDone.current||blocked||panel)return;
    const timer=setTimeout(()=>{
      if(autoDone.current||after!==state.current?.after||!check.fresh()||!document.hasFocus())return;
      autoDone.current=true;
      if(proof.current?.id===after.request&&proof.current?.key===after.key&&proof.current.at>after.at&&performance.now()-after.at<1500)
        void send(after,true);
    },520);
    return ()=>clearTimeout(timer);
  },[after,autoKeys,mode,blocked,panel]);

  function beginLearn(){
    setLearning({});setPanel('');setEvent(null);setAfter(null);setNotice('');setBox(null);setChoice('');
    setMode('assist');setAutoKeys(false);track.resetEvidence();
  }
  function stopLearn(){start.current=null;setBox(null);setLearning(null);setPanel('');setNotice('');track.resetEvidence();}
  function point(e){
    const c=canvas.current,r=c.getBoundingClientRect();
    const scale=(value,n,size)=>Math.max(0,Math.min(n,Math.round(value*n/size)));
    return [scale(e.clientX-r.left,c.width,r.width),scale(e.clientY-r.top,c.height,r.height)];
  }
  function drag(e,done=false){
    if(!start.current)return;
    const c=canvas.current,a=start.current,b=point(e),r=c.getBoundingClientRect(),pad=e.currentTarget.getBoundingClientRect();
    const rect=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])];
    setBox({left:r.left-pad.left+rect[0]*r.width/c.width,top:r.top-pad.top+rect[1]*r.height/c.height,
      width:rect[2]*r.width/c.width,height:rect[3]*r.height/c.height});
    if(done){
      start.current=null;
      if(!check.learn(rect,session.current?.visible))setNotice(tr('Auf Livebild warten.','Wait for live video.'));
    }
  }
  const options=(set=m.items)=>set.map(i=><option key={i.id} value={i.id} data-literal="">{i.name}</option>);
  const chooser=(list)=> <select className="idf-choice" aria-label={tr('Diskette auswählen','Choose disk')} value={choice} onChange={e=>setChoice(e.target.value)}>
    <option value="">{tr('Diskette auswählen …','Choose disk …')}</option>{options(list)}</select>;
  const cancel=tr('Abbrechen','Cancel'),insert=tr('Einlegen','Insert'),learn=tr('Bildmuster lernen','Learn image pattern');
  const manualName=tr('Eigene Zuordnungen','Custom matches');
  const fallback=mode==='auto'&&event&&!event.automatic;
  const canSelect=event&&!event.already&&!!event.target;
  const ignored=tr('Ignorieren','Ignore');
  const autoLabel=tr('Automatik für dieses Set aktivieren','Enable automatic mode for this set');
  const alternates=event?.hint?items.filter(i=>i.id===event.hint).concat(items.filter(i=>i.id!==event.hint)):items;
  const badge=tr('Laufwerk','Drive')+' '+drive;
  return <div className="idf-root" data-literal="" data-mode={mode} data-disk-bindings="true"
      onKeyDown={e=>{if(e.key==='Escape'&&(panel||learning)){e.stopPropagation();e.preventDefault();stopLearn();}}}>
    <button type="button" className="idf-mode" aria-label={label+' · '+modes[mode]} title={label} aria-expanded={!!panel}
      disabled={working} onClick={()=>{if(learning)stopLearn();else{setPanel(panel?'':'settings');setNotice('');track.resetEvidence();}}}>
      <WorkspaceIcon name="disk" size={15}/><span>Disk Flip</span><strong>{fallback?modes.assist:modes[mode]}</strong>
      <svg width="12" height="9" viewBox="0 0 12 9" aria-hidden="true"><path d="M1 2l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.7"/></svg>
    </button>
    {learning&&panel!=='save'&&<div className="idf-mark" data-mark="true"
      onPointerDown={e=>{if(e.button!==0)return;e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);start.current=point(e);setBox(null);setNotice('');}}
      onPointerMove={e=>drag(e)} onPointerUp={e=>drag(e,true)} onPointerCancel={()=>{start.current=null;setBox(null);}}>
      {box&&<div style={box}/>}</div>}
    {expanded&&<section ref={rack} className="idf-deck" aria-label={label}>
      {panel==='settings'?<>
        <div className="idf-row"><strong>{label}</strong><small>{badge}</small>
          <button type="button" className="idf-plain" aria-label={tr('Schließen','Close')} onClick={()=>setPanel('')}><WorkspaceIcon name="close"/></button></div>
        <div className="idf-row idf-modes">{Object.entries(modes).map(([v,text])=>
          <button type="button" key={v} data-set={v} aria-pressed={mode===v}
            onClick={()=>v==='auto'&&mode!=='auto'?setPanel('confirm'):changeMode(v)}>{text}</button>)}</div>
        {!canUse?<small>{tr('Aktive Diskette im Set und Laufwerk prüfen.','Check the active disk in the set and drive.')}</small>:
          <div className="idf-row"><small>{mode==='manual'?tr('Erkennung aus. Der Assistent fragt vor jedem Wechsel.','Detection off. The assistant asks before each change.'):
            mode==='auto'?tr('Nur eindeutige Treffer in dieser Sitzung.','Only unique matches in this session.'):tr('Der Assistent fragt vor jedem Wechsel.','Confirm each change in the assistant.')}</small>
            <button type="button" className="idf-learn" disabled={m.busy||book.patterns.length>=12} onClick={beginLearn}><WorkspaceIcon name="edit" size={14}/>{learn}</button></div>}
        {mode==='auto'&&bridge.liveKeyboard&&<label><input type="checkbox" checked={autoKeys} onChange={e=>setAutoKeys(e.target.checked)}/>{tr('SPACE oder RETURN nach bestätigtem Wechsel automatisch senden','Send SPACE or RETURN automatically after verified change')}</label>}
        {(book.patterns.length>0||Object.keys(book.bindings).length>0)&&<strong>{manualName}</strong>}
        {book.patterns.map((p,i)=><div className="idf-row idf-stored" key={p.id}><small>{known.pattern+' '+(i+1)}</small>
          <select aria-label={known.pattern+' '+(i+1)} value={m.items[p.to]?.id||''} onChange={e=>update({...book,patterns:book.patterns.map(q=>q===p?{...q,to:index(e.target.value)}:q)})}>{options()}</select>
          <button type="button" aria-label={tr('Muster löschen','Delete pattern')} onClick={()=>update({...book,patterns:book.patterns.filter(q=>q!==p)})}><WorkspaceIcon name="trash" size={15}/></button></div>)}
        {Object.keys(book.bindings).map(k=><div className="idf-row idf-stored" key={k}><small>{request({kind:k.split('-')[0],value:k.split('-')[1]})}</small>
          <select aria-label={manualName} value={m.items[book.bindings[k]]?.id||''} onChange={e=>update({...book,bindings:{...book.bindings,[k]:index(e.target.value)}})}>{options()}</select>
          <button type="button" aria-label={tr('Zuordnung löschen','Remove match')} onClick={()=>{const bindings={...book.bindings};delete bindings[k];update({...book,bindings});}}><WorkspaceIcon name="trash" size={15}/></button></div>)}
      </>:panel==='confirm'?<>
        <strong>{m.name} · {badge}</strong>
        <small>{tr('Vier eindeutige Bilder erlauben einen schreibgeschützten Wechsel für diese Live-Sitzung. Speicherdisketten und unsichere Treffer bleiben manuell.','Four clear frames allow a read-only change for this live session. Save disks and uncertain matches require confirmation.')}</small>
        <div className="idf-row"><button type="button" className="idf-go" disabled={!canUse||m.busy} onClick={()=>changeMode('auto')}>{autoLabel}</button>
          <button type="button" onClick={()=>setPanel('settings')}>{cancel}</button></div>
      </>:learning?<div className="idf-row">
        {panel==='save'?<><strong>{known.pattern}</strong>{chooser(m.items)}
          <button type="button" className="idf-go" disabled={blocked||index(choice)<0} onClick={()=>{
            update({...book,patterns:[...book.patterns,{...learning,id:crypto.randomUUID(),to:index(choice)}]});stopLearn();
            setNotice(tr('Bildmuster lokal gespeichert.','Image pattern saved locally.'));
          }}>{tr('Speichern','Save')}</button></>:<small>{notice||tr('Rahmen um die Aufforderung mit Diskettennummer ziehen.','Drag around the prompt including the disk number.')}</small>}
        <button type="button" onClick={stopLearn}>{cancel}</button></div>:
      working?<strong role="status">{tr('Prüfe Gerät und Laufwerk …','Checking device and drive …')}</strong>:
      after?<div className="idf-row"><WorkspaceIcon name="check"/><strong role="status">{tr('Eingelegt','Inserted')} · {name(after.id)}</strong>
        {after.key&&<button type="button" disabled={blocked} className="idf-key idf-go" onClick={()=>send(after)}>{after.key+' '+tr('drücken','key')}</button>}</div>:
      event?<><div className="idf-row idf-head" role="status"><WorkspaceIcon name="disk" size={18}/><strong>{tr('Wechsel erkannt','Disk change detected')} · {request(event)}</strong><small>{badge}</small></div>
        <div className="idf-media"><div><small>{tr('Eingelegt','Inserted')}</small><b title={name(current)}>{name(current)}</b></div>
          <WorkspaceIcon name="next"/><div><small>{event.already?tr('Schon eingelegt','Already inserted'):event.save?tr('Nur manuell · schreibgeschützt','Manual only · read-only'):event.ambiguous?tr('Mehrere Treffer','Multiple matches'):tr('Vorschlag','Suggested')}</small>
          <b title={name(event.target)}>{name(event.target)||tr('Bitte auswählen','Choose a disk')}</b></div></div>
        {event.key&&!['SPACE','RETURN'].includes(event.key)&&<small>{event.key} · {tr('Am C64 bestätigen','Confirm on the C64')}</small>}
        <div className="idf-row idf-buttons">
          {panel==='choose'||!canSelect?<>
            {chooser(alternates.filter(i=>i.id!==current))}
            <button type="button" className="idf-go" disabled={!choice||blocked||!!event.dim} onClick={()=>change(event,choice)}>{insert}</button>
          </>:<>
            <button type="button" className="idf-go" disabled={blocked||!!event.dim} onClick={()=>change(event,event.target)}><WorkspaceIcon name="disk" size={15}/>{insert}</button>
            <button type="button" className="idf-other" onClick={()=>{setChoice('');setPanel('choose');}}>{tr('Andere wählen','Choose another')}</button></>}
          <button type="button" className="idf-ignore idf-plain" onClick={hide}>{ignored}</button>
        </div>
        {choice&&event.kind!=='pattern'&&index(choice)>=0&&<label><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>{tr('Für dieses Set merken','Remember for this set')}</label>}
      </>:<small role="status">{notice}</small>}
    </section>}
  </div>;
}
