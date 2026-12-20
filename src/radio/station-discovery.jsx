async function radioLibrary(action='list', payload={}) {
  const api=window.c64Desktop?.radioCatalog;
  if(!api)return null;
  const result=await api(action,payload);
  if(!result?.ok)throw Error(result?.error||CommandI18n.text('Station catalog unavailable.'));
  return result;
}
async function initializeRadioLibrary() {
  let options={};
  try{options=JSON.parse(appLocalStorage.getItem('world-radio-options')||'{}');}catch{}
  return radioLibrary('migrate',{favorites:options.favorites||[]});
}

function StationEditor({editing,pending,add,finishEditing}) {
  const [tint,setTint]=useState(false);
  return <form className="wr-station-form" onSubmit={async e=>{
    e.preventDefault();const form=e.currentTarget,fields=new FormData(form);
    const row=Object.fromEntries(['name','genre','country','url'].map(k=>[k,String(fields.get(k)).trim()]));
    row.country=(row.country||'INT').toUpperCase();row.genre=row.genre||'Eclectic';
    if(editing)row.id=editing.id;
    if(await add([row],tint?fields.get('color'):null)){form.reset();setTint(false);finishEditing();}
  }}>
    <label>{CommandI18n.message('pair.ce6a2710be42')}<input name="name" required maxLength={64} defaultValue={editing?.name||''}/></label>
    <label>{CommandI18n.message('pair.a61efa2e4096')}<input type="url" name="url" placeholder="https://…" required maxLength={2048} defaultValue={editing?.url||''}/></label>
    <label>{CommandI18n.message('pair.70764e2595d5')}<input name="country" maxLength={3} pattern="[A-Za-z]{2}|[Ii][Nn][Tt]" defaultValue={editing?.country||''}/></label>
    <label>{CommandI18n.message('pair.b9d117c08aec')}<input name="genre" maxLength={48} defaultValue={editing?.genre||''}/></label>
    <div className="wr-tint-row">
      <AppSwitch label={CommandI18n.message('pair.44ff3b050b67')} checked={tint} onChange={setTint}/>
      <input type="color" name="color" aria-label={CommandI18n.message('pair.cbf79e9cf516')} defaultValue="#00daca" disabled={!tint}/>
    </div>
    <div className="wr-form-actions">
      <WorkspaceButton type="submit" primary disabled={pending}>{CommandI18n.message('pair.c2f1a6b2aaae')}</WorkspaceButton>
      {editing&&<WorkspaceButton onClick={finishEditing}>{CommandI18n.message('pair.0fc38ac97109')}</WorkspaceButton>}
    </div>
  </form>;
}

function StationDiscovery({packs,stations,onChange,t}) {
  const [pending,setPending]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
  const [editing,setEditing]=useState(null);
  const packInput=useRef(null), fileStatusId=React.useId();
  const [packName,setPackName]=useState('');
  const [preview,setPreview]=useState(null),audio=useRef(null),lock=useRef(false);
  const clearAudio=()=>{
    if(audio.current){audio.current.pause();audio.current.removeAttribute('src');audio.current.load();audio.current=null;}
  };
  useEffect(()=>clearAudio,[]);
  function listen(station){
    clearAudio();setPreview(null);
    if(preview===station.id)return;
    const player=new Audio('app://command/radio/'+station.id);
    audio.current=player;setPreview(station.id);
    const failed=()=>{if(audio.current===player){clearAudio();setPreview(null);setError(CommandI18n.message('pair.4a386bcb62ff'));}};
    player.onerror=failed;
    player.play().catch(failed);
  }
  async function add(rows,color) {
    if(lock.current)return false;
    lock.current=true;setPending(true);setError('');
    setMessage(CommandI18n.message('pair.920923079920'));
    try{
      const data=await radioLibrary('add',{stations:rows});
      const selected=data.stations.find(s=>s.id===rows[0].id)||data.stations.find(s=>s.name===rows[0].name&&s.country===rows[0].country);
      if(color&&selected)saveStationLight(selected.id,color);
      onChange(data);
      setMessage((rows.length===1?rows[0].name:CommandI18n.message('pair.7f46039c9ec7'))+CommandI18n.message('pair.b1f94c6e9e47'));
      return true;
    }catch(e){setError(CommandI18n.error(e.message));setMessage('');return false;}
    finally{lock.current=false;setPending(false);}
  }
  async function importFile(event){
    const file=event.target.files[0];event.target.value='';
    if(!file)return;
    setPackName(file.name);
    try{
      if(file.size>131072)throw Error(CommandI18n.message('pair.ab54b0df644a'));
      const pack=JSON.parse(await file.text());
      if(!Array.isArray(pack.stations)||!pack.stations.length)throw Error(CommandI18n.message('pair.e892c0b911f6'));
      await add(pack.stations);
    }catch(e){setMessage('');setError(CommandI18n.error(e.message));}
  }
  async function removeStation(id){
    if(lock.current)return;
    lock.current=true;setPending(true);setError('');
    try{onChange(await radioLibrary('remove',{id}));if(editing?.id===id)setEditing(null);setMessage(CommandI18n.message('pair.45fef746a0c4'));}
    catch(e){setError(CommandI18n.error(e.message));}
    finally{lock.current=false;setPending(false);}
  }
  const inCatalog=station=>stations.some(s=>s.id===station.id);
  return <details className="wr-discovery" onToggle={e=>{if(!e.currentTarget.open){clearAudio();setPreview(null);}}}>
    <summary>{CommandI18n.message('pair.a6a035bb7755')}</summary>
    {packs.map(pack=><details key={pack.id} className="wr-pack">
      <summary>{pack.title}</summary><p>{pack.description}</p>
      <ul>{pack.stations.map(s=><li key={s.id}><div><strong>{s.name}</strong> <small>{s.country} · {s.genre}</small><p>{s.note}</p></div>
        <div><button type="button" onClick={()=>listen(s)}>{preview===s.id?CommandI18n.message('pair.8a0e9ce0d34d'):CommandI18n.message('pair.f2127f8aa5c7')}</button>
        <button type="button" disabled={pending||inCatalog(s)} aria-label={s.name+' · '+CommandI18n.message('pair.d0ada08e5de6')} onClick={()=>add([s])}>{inCatalog(s)?CommandI18n.message('pair.6f0c6103890b'):CommandI18n.message('pair.d0ada08e5de6')}</button></div></li>)}</ul>
      <button type="button" disabled={pending||pack.stations.every(inCatalog)} onClick={()=>add(pack.stations)}>{CommandI18n.message('pair.8e3a1b3d4d87')}</button>
    </details>)}
    <details className="wr-pack"><summary>{CommandI18n.message('pair.71ebee58b45d')}</summary>
      {stations.filter(s=>s.custom).map(s=><div key={s.id}><strong>{s.name}</strong>{' '}
        <button type="button" disabled={pending} onClick={()=>setEditing(s)}>{CommandI18n.message('pair.b3d495778866')}</button>{' '}
        <button type="button" disabled={pending} onClick={()=>removeStation(s.id)}>{CommandI18n.message('pair.dd8910bb0395')}</button></div>)}
      <StationEditor key={editing?.id||'new'} editing={editing} pending={pending} add={add} finishEditing={()=>setEditing(null)}/>
    </details>
    <div className="wr-import">
      <input ref={packInput} type="file" accept=".json,application/json" hidden disabled={pending} onChange={importFile}/>
      <WorkspaceButton icon="folder" disabled={pending} aria-describedby={fileStatusId} onClick={()=>packInput.current.click()}>{CommandI18n.message('pair.d55418dd91d8')}</WorkspaceButton>
      <span id={fileStatusId} aria-live="polite">{packName||CommandI18n.message('pair.6843f7cc600e')}</span>
    </div>
    {message&&<p role="status">{message}</p>}{error&&<p className="wr-error" role="alert">{error}</p>}
  </details>;
}
