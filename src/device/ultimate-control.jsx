// Ultimate Control lives for the remote page, including its live-video dialog.
const hardwareText=(de,en)=>CommandI18n.pair(de,en);
function hardwareLabel(key){
  const t=hardwareText;
  return ({
    speed:t('CPU-Takt','CPU speed'),turbo:t('Turbo-Steuerung','Turbo control'),
    reu:t('Speichermodus','Memory mode'),size:t('REU-Größe','REU size'),
    command:'Command Interface',audio:'Ultimate Audio',iec:t('IEC-Dienst','IEC service'),
    scan:t('HDMI-Scanlines','HDMI scan lines'),joy:t('Joystick-Ports','Joystick ports'),
    socket1:t('Sockel 1','Socket 1'),socket2:t('Sockel 2','Socket 2'),ulti1:'UltiSID 1',ulti2:'UltiSID 2',
    arm1:'ARMSID 1',arm2:'ARMSID 2'
  })[key];
}
function hardwareValue(key,value){
  if(!value)return '—';
  if(key==='speed')return value.trim()+' MHz';
  if(key==='reu'&&value==='Enabled')return 'REU';
  const t=hardwareText;
  return ({Disabled:t('Aus','Off'),Enabled:t('Ein','On'),Off:t('Aus','Off'),Manual:t('Manuell','Manual'),
    OFF:t('Stumm','Mute'),Swapped:t('Vertauscht','Swapped'),'UCI Only':t('Nur UCI','UCI only'),
    'GeoRAM Mode':'GeoRAM'})[value]||value.trim();
}
function hardwareError(code){
  const t=hardwareText;
  return ({
    CONTROL_DEVICE:t('Gerätekennung geändert. Bitte neu verbinden.','Device ID changed. Reconnect first.'),
    CONTROL_BUSY:t('Das Gerät ist beschäftigt. Wiedergabe oder Übertragung zuerst beenden.','Device busy. Stop playback or transfer first.'),
    CONTROL_FIELD:t('Diese Firmware bietet die Auswahl nicht an. Bitte aktualisieren.','Setting unavailable on this firmware. Refresh first.'),
    CONTROL_STALE:t('Werte am C64 geändert. Bitte neu einlesen.','Settings changed on the C64. Refresh before continuing.'),
    CONTROL_CONFLICT:t('Am C64 wurde ein Wert geändert. Die Rückstellung würde ihn überschreiben.','A setting changed on the C64. Restoring would overwrite it.'),
    CONTROL_ROLLBACK:t('Übernahme fehlgeschlagen. Die zuletzt gelesenen Werte wurden wiederhergestellt.','Could not apply. Previous values restored.'),
    CONTROL_RECOVER:t('Rückstellung unbestätigt. Neu verbinden und Sicherung prüfen.','Restore not confirmed. Reconnect and check the backup.'),
    CONTROL_BACKUP:t('Lokale Sicherung nicht lesbar. Keine Änderung.','Local backup unreadable. No changes made.'),
    storage:t('Profil konnte nicht lokal gespeichert werden.','Unable to save profile locally.')
  })[code]||t('Werte nicht bestätigt. Verbindung prüfen und neu einlesen.','Values unconfirmed. Check the connection and refresh.');
}
function hardwareClock(fields){
  const mode=fields.turbo?.current;
  return !mode?'—':mode==='Off'?'1 MHz':mode==='Manual'?hardwareValue('speed',fields.speed?.current):'Auto';
}
function hardwareMemory(fields){
  const mode=fields.reu?.current;
  return !mode?'—':mode==='Disabled'?hardwareText('Aus','Off'):(mode==='Enabled'?'REU':'GeoRAM')+' '+(fields.size?.current||'');
}
function clockSettings(fields,mhz){
  return {turbo:Number(mhz)===1?'Off':'Manual',speed:fields.speed?.values.find(x=>Number(x)===Number(mhz))};
}
function hardwarePresets(fields){
  const normal=clockSettings(fields,1);
  return [
    ['Classic',{...normal,reu:'Disabled'}],
    ['Demo',{...normal,iec:'Disabled',command:'Disabled',audio:'Disabled'}],
    ['Turbo',clockSettings(fields,4)],
    ['GEOS',{...normal,reu:'Enabled',size:'512 KB'}],
    [hardwareText('Musikstudio','Music Studio'),{...normal,reu:'Enabled',size:'16 MB',command:'Enabled',audio:'Enabled'}]
  ];
}
function UltimateHardware({host,password,id,ready,studioView,children}){
  const bridge=window.c64Desktop?.ultimateControl,t=hardwareText;
  const available=!!(bridge&&ready&&id);
  const localKey='ultimate-control-v1-'+id;
  const readCustom=()=>{
    try{return JSON.parse(localStorage.getItem(localKey))||null;}catch{return null;}
  };
  const [custom,setCustom]=useState(readCustom);
  const [state,setState]=useState(null),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const [busy,setBusy]=useState(false),[modal,setModal]=useState(null),[tab,setTab]=useState('board');
  const lock=useRef(false),dialog=useRef(null),lastFocus=useRef(null);
  const connected=useRef();
  connected.current=available?id:null;
  const fields=state?.fields||{},entries=state?.entries||{},meta=state?.meta||{};
  const current=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.current]));
  const valid=values=>values&&Object.keys(values).length>0&&Object.entries(values).every(([k,v])=>Object.hasOwn(fields,k)&&fields[k].values.includes(v));
  const seen=Object.keys(entries).length;
  const disabled=!available||busy;
  const studioBusy=[3,6].includes(studioView);
  const request=async(action,options={})=>{
    const result=await bridge(action,{host,password:password||'',id,...options});
    if(!result?.ok)throw Error(result?.code||'CONTROL_NETWORK');
    return result;
  };
  const load=async(action='read',changes={})=>{
    if(!available||lock.current)return;
    lock.current=true;setBusy(true);setError('');setNotice('');
    try{
      if(action!=='read')await request(action,{values:changes,expected:current});
      const data=await request('read');
      if(connected.current!==id)return;
      setState(data);
      if(action!=='read'){
        window.dispatchEvent(new Event('ultimate-settings-changed'));
        setNotice(action==='restore'?t('Ausgangswerte bestätigt.','Original values verified.'):t('Am C64 bestätigt.','Verified on the C64.'));
        setModal(m=>m?.back?{view:'desk'}:null);
      }
    }catch(e){
      if(connected.current!==id)return;
      if(action==='read'||!['CONTROL_BUSY','CONTROL_ROLLBACK'].includes(e.message))setState(null);
      setError(hardwareError(e.message));
      if(action!=='read')setModal(m=>m?.back?{view:'desk'}:null);
    }finally{lock.current=false;setBusy(false);}
  };
  useEffect(()=>{
    const refresh=()=>{setNotice('');void load();};
    window.addEventListener('radio-profile-changed',refresh);
    return ()=>window.removeEventListener('radio-profile-changed',refresh);
  },[id,available,host,password]);
  // Keep the live monitor mounted when DHCP renews the address of the
  // same paired device, but invalidate every setting on an identity change.
  useEffect(()=>{setState(null);setModal(null);setNotice('');setError('');setCustom(readCustom());},[id,available]);
  useEffect(()=>{
    const el=dialog.current;
    if(!el)return;
    if(!modal){if(el.open){el.close();lastFocus.current?.focus({preventScroll:true});}return;}
    if(!el.open){lastFocus.current=document.activeElement;el.showModal();}
    el.scrollTop=0;
    el.querySelector('.uc-dismiss')?.focus({preventScroll:true});
  },[modal]);
  function review(title,values,action='apply'){
    if(disabled||!state)return;
    setError('');setNotice('');
    if(!valid(values)){setError(hardwareError('CONTROL_FIELD'));return;}
    const changes=Object.fromEntries(Object.entries(values).filter(([k,v])=>v!==current[k]));
    if(action==='apply'&&!Object.keys(changes).length){
      setNotice(t('Diese Werte sind bereits aktiv.','These settings are already active.'));return;
    }
    setModal({view:'review',back:modal?.view==='desk',title,changes,action});
  }
  function saveCustom(){
    if(custom&&!window.confirm(t('Mein Profil auf diesem Computer ersetzen?','Replace my profile on this computer?')))return;
    try{
      localStorage.setItem(localKey,JSON.stringify(current));setCustom(current);
      setNotice(t('Mein Profil liegt auf diesem Computer.','My profile is stored on this computer.'));setError('');
    }catch{setError(hardwareError('storage'));}
  }
  const model={available,disabled,busy,notice,error,fields,current,entries,meta,seen,custom,saveCustom,valid,review,
    ready:!!state,recovery:state?.recovery,load,tab,setTab,
    restore:()=>review(t('Ausgangswerte wiederherstellen','Restore original settings'),
      Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,v.before])),'restore'),
    openDesk:page=>{setTab(page);setModal({view:'desk'});if(!state)load();},
    clock:v=>review(hardwareLabel('speed'),clockSettings(fields,v)),
    memory:v=>review(hardwareLabel('size'),v==='Disabled'?{reu:v}:{reu:current.reu==='GeoRAM Mode'?current.reu:'Enabled',size:v})
  };
  function dismiss(){if(!busy)setModal(modal?.back?{view:'desk'}:null);}
  const affected=Object.keys(modal?.changes||{});
  const changesMemory=affected.some(k=>k==='reu'||k==='size');
  return <React.Fragment>
    {children(model)}
    <dialog className="uc-dialog uc" ref={dialog} onCancel={e=>{e.preventDefault();dismiss();}} aria-labelledby="uc-heading">
      {modal&&<React.Fragment>
        <div className="uc-dialog-title">
          <h3 id="uc-heading">{modal.title||'Ultimate Control'}</h3>
          <button type="button" className="uc-dismiss" disabled={busy} onClick={dismiss} aria-label={t('Schließen','Close')}><WorkspaceIcon name="close"/></button>
        </div>
        {modal.view==='desk'?<HardwareDesk model={model} live/>:<React.Fragment>
          <dl className="uc-review">
            {affected.map(k=><div key={k}><dt>{hardwareLabel(k)}</dt><dd data-literal="">{hardwareValue(k,current[k])}</dd><dd data-literal="">{hardwareValue(k,modal.changes[k])}</dd></div>)}
          </dl>
          {!affected.length&&<p>{t('Der C64 hat bereits die Ausgangswerte. Sicherung abschließen?','Original values already active. Clear the backup?')}</p>}
          {changesMemory&&<p className="uc-warning">{t('REU-Daten können verloren gehen. Die Rückstellung sichert nur Einstellungen. Ein Neustart kann nötig sein.','REU data may be lost. Restore covers settings only. A restart may be needed.')}</p>}
          {affected.some(k=>['command','audio','iec'].includes(k))&&<p className="uc-warning">{t('Laufende Programme können die Verbindung verlieren. Bei Bedarf den C64 danach selbst zurücksetzen.','Running programs may lose access. Reset the C64 manually afterwards if needed.')}</p>}
          {affected.some(k=>['turbo','speed'].includes(k))&&<p>{t('Geändertes Timing kann Spiele, Demos und Diskettenzugriffe stören.','Timing changes may affect games, demos and disk access.')}</p>}
          {studioBusy&&<p role="alert">{t('Zuerst die Wiedergabe im Musikstudio stoppen.','Stop Music Studio playback first.')}</p>}
          <p className="uc-note">{t('Kein automatischer Reset. Kein Speichern im Flash.','No automatic reset. No flash write.')}</p>
          <div className="uc-choices">
            <button type="button" disabled={busy} onClick={dismiss}>{t('Abbrechen','Cancel')}</button>
            <button type="button" className="uc-apply" disabled={disabled||studioBusy} onClick={()=>load(modal.action,modal.changes)}>
              {busy?t('Prüfe …','Verifying…'):modal.action==='restore'?t('Zurückstellen','Restore'):t('Am C64 anwenden','Apply to C64')}
            </button>
          </div>
        </React.Fragment>}
      </React.Fragment>}
    </dialog>
  </React.Fragment>;
}

// A schematic, not a physical board layout. Each contact and trace belongs to
// the selector it connects. The meters show the selected firmware step.
function HardwareChip({kind,mini=false}){
  const symbol={
    speed:'M33 15H27L22 24H27L24 32L35 21H30Z',
    size:'M20 17H36V29H20ZM23 20V26H26V20ZM29 20V26H33V20Z',
    sid:'M19 21H21V25H19ZM23 17H25V29H23ZM27 14H29V32H27ZM31 19H33V27H31ZM35 21H37V25H35Z'
  };
  return <svg className="uc-chip" viewBox="0 0 56 46" width={mini?26:56} height={mini?22:46} shapeRendering="crispEdges" aria-hidden="true">
    <g fill="currentColor" opacity=".8">{[0,1,2,3,4,5].map(i=><g key={i}>
      <rect x={14+5*i} y="1" width="3" height="44"/><rect x="4" y={9+5*i} width="48" height="3"/>
    </g>)}</g>
    <path d="M12 5H43V8H46V38H43V41H12V38H9V8H12Z" fill="var(--uc-base)" stroke="currentColor" strokeWidth="2"/>
    <path d="M14 10H41V36H14Z" fill="currentColor" opacity=".13"/>
    <path d="M14 10H17V13H14Z" fill="currentColor"/>
    <path d={symbol[kind]} fill="currentColor" fillRule="evenodd"/>
  </svg>;
}
function HardwareSelect({model:m,field,compact=false}){
  const item=m.fields[field];
  const cpu=field==='speed',mem=field==='size',mode=m.current.reu;
  if(!item||cpu&&!m.fields.turbo||mem&&!m.fields.reu)return null;
  const speed=m.current.turbo==='Off'?1:m.current.turbo==='Manual'?Number(item.current):NaN;
  const current=cpu?(item.values.find(x=>Number(x)===speed)||''):mem&&mode==='Disabled'?'Disabled':item.current;
  const options=mem&&m.fields.reu.values.includes('Disabled')?['Disabled',...item.values]:item.values;
  function change(v){
    if(cpu)m.clock(v);
    else if(mem)m.memory(v);
    else m.review(hardwareLabel(field),{[field]:v});
  }
  return <select value={current} disabled={m.disabled} data-field={field} aria-label={hardwareLabel(field)}
      onChange={e=>change(e.target.value)}>
    {cpu&&!current&&<option value="" disabled>{'Auto'}</option>}
    {options.map(value=><option key={value} value={value} data-literal="" disabled={cpu&&!m.valid(clockSettings(m.fields,value))}>
      {compact&&mem&&mode==='GeoRAM Mode'?'GeoRAM ':''}{hardwareValue(field,value)}
    </option>)}
  </select>;
}
function HardwarePanel({model:m}){
  const t=hardwareText;
  return <details className="uc uc-panel" key={m.available?'ready':'offline'} onToggle={e=>{if(e.target===e.currentTarget&&e.currentTarget.open&&m.available)m.load();}}>
    <summary>
      <HardwareChip kind="speed" mini/><strong>{'Ultimate Control'}</strong>
      <span className="uc-summary">{m.ready?hardwareClock(m.fields)+' · '+hardwareMemory(m.fields):t('CPU, Speicher und SID','CPU, memory and SID')}</span>
      {m.seen>0&&<b>{t('Geändert','Changed')}</b>}<i aria-hidden="true"/>
    </summary>
    <HardwareDesk model={m}/>
  </details>;
}
function HardwareStatus({model:m}){
  const t=hardwareText;
  return <div className="uc-status" data-verified={m.ready&&!m.busy&&!m.error}>
    <span role={m.error?'alert':'status'}>{!m.available?t('Mit dem Ultimate verbinden.','Connect to the Ultimate.'):
      m.busy?t('Lese Geräteeinstellungen …','Reading device settings…'):m.error||m.notice||
      (m.seen?t('Ausgangswerte auf diesem Computer gesichert.','Original settings backed up on this computer.'):
      m.ready?m.meta.model||'C64 Ultimate':t('Werte vom Gerät einlesen.','Read settings from device.'))}</span>
    <button type="button" className="uc-refresh" aria-label={t('Neu einlesen','Refresh settings')}
      title={t('Neu einlesen','Refresh settings')} disabled={m.disabled} onClick={()=>m.load()}><WorkspaceIcon name="refresh" size={16}/></button>
  </div>;
}
function HardwareDesk({model:m,live=false}){
  const t=hardwareText;
  const {fields:f,current:c,meta}=m;
  const sid=meta.sids?.filter(s=>s.type&&s.type!=='None')||[];
  const description=sid.length===2&&sid[0].type===sid[1].type?'2 × '+sid[0].type:sid.map(s=>s.type).join(' + ')||'SID';
  const audio=meta.sids?.map(s=>s.mode).filter(Boolean).join(' / ');
  const tabs=[
    ['speed','CPU',hardwareClock(f),c.turbo==='Off'?t('Turbo aus','Turbo off'):hardwareValue('turbo',c.turbo)],
    ['size',c.reu==='GeoRAM Mode'?'GeoRAM':'REU',c.reu==='Disabled'?t('Aus','Off'):c.size||'—',c.reu==='Enabled'?t('Aktiv','Enabled'):''],
    ['sid','SID',description,audio||t('Audio-Mixer','Audio mixer')]
  ];
  const areas=[['board',t('Takt & Speicher','Speed & memory')],['sid',t('SID-Mixer','SID mixer')],['more',t('Hardware','Hardware')]];
  function choose(kind){
    m.setTab(kind==='sid'?'sid':'board');
    if(kind!=='sid')requestAnimationFrame(()=>{
      const root=document.querySelector(live?'dialog.uc-dialog[open]':'.uc-panel[open]');
      root?.querySelector('[data-field="'+kind+'"]')?.focus({preventScroll:true});
    });
  }
  const mainChoice=key=><HardwareSelect model={m} field={key}/>;
  const presetName=t('Mein Profil','My profile');
  return <div className="uc-desk">
    <HardwareStatus model={m}/>
    {m.ready&&<React.Fragment>
      <div className="uc-board">
        {tabs.map(([kind,title,value,sub])=>{
          const list=f[kind]?.values||[];
          const pos=kind==='speed'?(c.turbo==='Off'?1:c.turbo==='Manual'?list.indexOf(c.speed)+1:0):c.reu==='Disabled'?0:list.indexOf(c.size)+1;
          return <button type="button" key={kind} className={'uc-node uc-'+kind} onClick={()=>choose(kind)} disabled={m.disabled}>
            <HardwareChip kind={kind}/>
            <span className="uc-node-content">
              <small data-literal="">{title}<span>{sub}</span></small>
              <strong data-literal="">{value}</strong>
              {kind==='sid'?<span className="uc-sidled" aria-hidden="true">
                {['socket1','socket2','ulti1','ulti2'].map(k=><i key={k} data-on={!!c[k]&&c[k]!=='OFF'}/>)}
              </span>:<span className="uc-meter" aria-hidden="true">{list.map((v,i)=><i key={v} data-on={i<pos}/>)}</span>}
            </span>
          </button>;
        })}
      </div>
      <div className="uc-tabs">
        {areas.map(([k,label])=><button type="button" key={k} aria-pressed={m.tab===k} onClick={()=>m.setTab(k)}>{label}</button>)}
      </div>
      {m.tab==='board'&&<div className="uc-fields">
        {f.speed&&f.turbo&&<div className="uc-control">
          <span>{hardwareLabel('speed')}</span>
          <div className="uc-freq">
            {[1,2,4].filter(v=>m.valid(clockSettings(f,v))).map(v=><button key={v} type="button" disabled={m.disabled}
              aria-pressed={hardwareClock(f)===v+' MHz'} onClick={()=>m.clock(v)}>{v+' MHz'}</button>)}
            {mainChoice('speed')}
          </div>
        </div>}
        {f.reu&&f.size&&<div className="uc-control"><span>{t('Erweiterung','Expansion')}</span>
          <div className="uc-ram-options">{mainChoice('reu')}{mainChoice('size')}</div></div>}
        {c.turbo&&!['Manual','Off'].includes(c.turbo)&&<p className="uc-note">{t('Der C64 steuert den Turbo per Register. Die Taktwahl wechselt auf manuelle Steuerung.','C64 registers control turbo. Choosing a clock overrides register control.')}</p>}
      </div>}
      {m.tab==='sid'&&<div className="uc-fields uc-mix">{['socket1','socket2','ulti1','ulti2'].map(k=>{
        const i=k.startsWith('socket')?Number(k.slice(-1)):0;
        const chip=meta.sids?.[i-1],arm='arm'+i;
        if(!f[k]&&!f[arm])return null;
        return <div key={k} className="uc-channel">
          <span>{hardwareLabel(k)}{chip?.type&&<small data-literal="">{f[arm]?chip.type:[chip.type,chip.mode].join(' ')}</small>}</span>
          {f[arm]&&<div className="uc-modes" role="group" aria-label={hardwareLabel(arm)}>
            {f[arm].values.map(mode=><button type="button" key={mode} data-field={arm} value={mode}
              disabled={m.disabled} aria-pressed={c[arm]===mode}
              onClick={()=>m.review(hardwareLabel(arm),{[arm]:mode})}>{mode}</button>)}
          </div>}
          {mainChoice(k)}
        </div>;
      })}</div>}
      {m.tab==='more'&&<div className="uc-fields uc-more">
        {['command','audio','scan'].filter(k=>f[k]?.values.includes('Enabled')&&f[k].values.includes('Disabled')).map(k=>
          <AppSwitch key={k} label={hardwareLabel(k)} checked={c[k]==='Enabled'} disabled={m.disabled}
            onChange={on=>m.review(hardwareLabel(k),{[k]:on?'Enabled':'Disabled'})}/>)}
        {['iec','joy'].filter(k=>f[k]).map(k=><label key={k}>{hardwareLabel(k)}{mainChoice(k)}</label>)}
        {!live&&<div className="uc-links">
          <button type="button" onClick={()=>{const el=document.querySelector('.jiffy-control');el?.scrollIntoView({block:'center'});el?.querySelector('button')?.focus({preventScroll:true});}}>
            {meta.kernal?.toLowerCase().includes('jiffy')?t('JiffyDOS verwalten','Manage JiffyDOS'):t('JiffyDOS öffnen','Open JiffyDOS')}</button>
          {window.c64Desktop?.vicWifiPause&&<button type="button" disabled={m.disabled} onClick={()=>document.querySelector('.vic-launch')?.click()}>
            {t('Livebild mit WLAN-Automatik','Live video with auto Wi-Fi')}</button>}
        </div>}
      </div>}
      <div className="uc-presets">
        <span>{t('Profile','Profiles')}</span>
        {hardwarePresets(f).map(([name,values])=><button type="button" key={name}
          disabled={m.disabled||!m.valid(values)} onClick={()=>m.review(name,values)}>{name}</button>)}
        {m.custom&&<button type="button" disabled={m.disabled||!m.valid(m.custom)} onClick={()=>m.review(presetName,m.custom)}>{presetName}</button>}
        <button type="button" className="uc-save" disabled={m.disabled} onClick={m.saveCustom}><WorkspaceIcon name="save" size={15}/>{m.custom?t('Ersetzen','Replace'):t('Profil sichern','Save profile')}</button>
      </div>
      <div className="uc-bottom">
        <span>{m.recovery?t('Sicherung aus früherer Sitzung. Bitte vor Änderungen prüfen.','Backup from a previous session. Review before changing settings.'):t('Rückstellung beim Beenden der App','Restore on app exit')}</span>
        <button type="button" className="uc-restore" disabled={!m.seen||m.disabled} onClick={m.restore}>
          <WorkspaceIcon name="refresh" size={15}/>{t('Ausgangswerte','Original settings')}</button>
      </div>
    </React.Fragment>}
  </div>;
}
function HardwareBar({model:m,link}){
  const t=hardwareText;
  const modes=[...new Set([m.current.arm1,m.current.arm2].filter(Boolean))].join(' / ');
  useEffect(()=>{m.load();},[link]);
  return <div className="uc uc-bar" title={m.error||undefined}>
    {m.ready?<React.Fragment>
      {['speed','size'].map(k=><div key={k} className={'uc-'+k}>
        <HardwareChip kind={k} mini/><b>{k==='speed'?'CPU':m.current.reu==='GeoRAM Mode'?'GeoRAM':'REU'}</b>
        <HardwareSelect model={m} field={k}/>
      </div>)}
      <button type="button" className="uc-sid" onClick={()=>m.openDesk('sid')}><HardwareChip kind="sid" mini/>{'SID'}
        {modes&&<span className="uc-live-modes" data-literal="">{modes}</span>}
      </button>
    </React.Fragment>:<span>{m.busy?t('Lese Hardware …','Reading hardware…'):t('Hardware prüfen','Check hardware')}</span>}
    <button type="button" className="uc-tools" onClick={()=>m.openDesk('board')} aria-label="Ultimate Control" title={m.error||'Ultimate Control'}><WorkspaceIcon name="settings" size={18}/></button>
  </div>;
}
