function readFlipShortcuts(){
    try{
      const keys=JSON.parse(appLocalStorage.getItem('modern-disk-shortcuts'));
      if(keys && keys.previous!==keys.next){
        const defaults=NanoDiskKeys.defaultShortcuts;
        const previous=NanoDiskKeys.validShortcut(keys.previous);
        const next=NanoDiskKeys.validShortcut(keys.next);
        if(previous && next)return keys;
        if(previous)return {previous:keys.previous,next:keys.previous===defaults.next?defaults.previous:defaults.next};
        if(next)return {previous:keys.next===defaults.previous?defaults.next:defaults.previous,next:keys.next};
      }
    }catch{}
    return NanoDiskKeys.defaultShortcuts;
}
function useFlipShortcuts(items,liveId,mount,enabled,live){
  const [shortcuts,setShortcuts]=useState(readFlipShortcuts);
  function saveKeys(keys){appLocalStorage.setItem('modern-disk-shortcuts',JSON.stringify(keys));setShortcuts(keys);}
  useEffect(()=>{
    const keydown=event=>{
      if(!enabled||event.defaultPrevented||event.repeat||event.isComposing)return;
      if(event.target?.closest?.('input,textarea,select,[contenteditable="true"],[data-disk-bindings]'))return;
      const key=NanoDiskKeys.shortcutFromEvent(event);
      if(key!==shortcuts.previous && key!==shortcuts.next)return;
      const liveKeys=!!document.querySelector('.device-key-dialog [data-flip-active]');
      const liveVideo=!!document.querySelector('dialog.vic-monitor[open][data-flip-active]');
      if(workspaceModalOpen({allowLiveKeyboard:liveKeys,allowLiveVideo:liveVideo}))return;
      const sequence=(liveKeys||liveVideo)?live:{items,liveId,mount};
      const index=sequence.items.findIndex(item=>item.id===sequence.liveId);
      if((liveKeys||liveVideo)&&index<0)return;
      const target=sequence.items[index+(key===shortcuts.previous?-1:1)];
      if(target){event.preventDefault();sequence.mount(target.id);}
    };
    window.addEventListener('keydown',keydown);
    return ()=>window.removeEventListener('keydown',keydown);
  },[items,liveId,mount,enabled,shortcuts,live]);
  return {shortcuts,saveKeys};
}

function isExpandFirst(name){
  return /^expand[ _-]+side[ _-]*0?1\.d64$/i.test(name||'');
}
function ExpandHint({name}){
  if(!isExpandFirst(name))return null;
  return <span className="expand-hint" data-literal="">{CommandI18n.language==='de'
    ?'Expand · Beim Wechsel zuerst SPACE drücken. Wenn die Sterne weg sind, Seite 2 einlegen.'
    :'Expand · At the swap prompt press SPACE first. Insert side 2 once the stars disappear.'}</span>;
}
function LiveDiskControls({model:m,space,disabled=false,focusAfter}){
  if(!m?.enabled||m.items.length<2)return null;
  const sequence=m.live||m;
  const index=sequence.items.findIndex(item=>item.id===sequence.liveId),current=sequence.items[index];
  const blocked=disabled||m.busy||!!m.pendingImport||!!m.sessionDecision;
  function change(direction,delta){
    const item=current&&sequence.items[index+delta];
    const key=m.bindings.shortcuts[direction];
    return <button type="button" className={'live-flip-'+direction} disabled={!item||blocked}
      title={item?.name} aria-keyshortcuts={NanoDiskKeys.shortcutAria(key)}
      onClick={()=>{focusAfter?.();if(item)sequence.mount(item.id);}}>
      {direction==='next'?(CommandI18n.language==='de'?'Nächste Disk':'Next disk'):(CommandI18n.language==='de'?'Zurück':'Previous')}
      <kbd>{NanoDiskKeys.shortcutLabel(key,CommandI18n.language)}</kbd></button>;
  }
  return <div className="live-flip" data-flip-active={blocked?undefined:'true'}>
    <div className="live-flip-row">
      <strong data-literal="" role="status" title={current?.name}>{current?(index+1)+'/'+sequence.items.length+' · '+current.name:CommandI18n.text('Drive status')}</strong>
      {space}
      {current?<>{change('previous',-1)}{change('next',1)}</>:<button type="button" disabled={blocked} onClick={m.refresh}>{CommandI18n.text('Refresh')}</button>}
    </div>
    <ExpandHint name={current?.name}/>
    {m.notice&&<small role="status">{CommandI18n.text(m.notice)}</small>}
  </div>;
}

function FlipShortcutControls({bindings}){
  const [recording,setRecording]=useState(''),[hint,setHint]=useState('');
  const label=(de,en)=>CommandI18n.language==='de'?de:en;
  function record(event,direction){
    if(recording!==direction||event.key==='Tab')return;
    event.stopPropagation();event.preventDefault();
    if(event.key==='Escape'){setRecording('');setHint('');return;}
    if(['Shift','Alt','Control','Meta'].includes(event.key)||event.repeat)return;
    const key=NanoDiskKeys.shortcutFromEvent(event);
    if(!NanoDiskKeys.validShortcut(key)||key===bindings.shortcuts[direction==='previous'?'next':'previous']){
      setHint(CommandI18n.message('pair.c14525a2dce3'));return;
    }
    bindings.saveKeys({...bindings.shortcuts,[direction]:key});setRecording('');setHint('');
  }
  return <details className="dw-flip-shortcuts" data-disk-bindings="true" onToggle={e=>{if(!e.currentTarget.open){setRecording('');setHint('');}}}>
    <summary>{CommandI18n.message('pair.60e41a241440')}</summary>
    <div className="dw-toolbar">{['previous','next'].map(direction=><button className="dw-button" type="button" key={direction}
      onClick={()=>{setRecording(direction);setHint(CommandI18n.message('pair.49c3a2b7c2cd'));}}
      onBlur={()=>{if(recording===direction){setRecording('');setHint('');}}}
      onKeyDown={event=>record(event,direction)}>
      {direction==='previous'?CommandI18n.message('pair.c8e9feaae75e'):CommandI18n.message('pair.3ae0499dafd5')} · {recording===direction?'…':NanoDiskKeys.shortcutLabel(bindings.shortcuts[direction],CommandI18n.language)}
    </button>)}<button type="button" className="dw-button" onClick={()=>{bindings.saveKeys(NanoDiskKeys.defaultShortcuts);setRecording('');setHint('');}}>{CommandI18n.message('pair.4c96f50cdaad')}</button></div>
    {hint&&<p role="status">{hint}</p>}
  </details>;
}
