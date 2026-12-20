const C64_KEYBOARD_ROWS = [
  ['arrow_left','1','2','3','4','5','6','7','8','9','0','plus','minus','pound','clr_home','inst_del','f1'],
  ['ctrl','q','w','e','r','t','y','u','i','o','p','at','star','arrow_up','restore','f3'],
  ['run_stop','shift_lock','a','s','d','f','g','h','j','k','l','colon','semicolon','equals','return','f5'],
  ['commodore','left_shift','z','x','c','v','b','n','m','comma','period','slash','right_shift','cursor_up_down','cursor_left_right','f7'],
  ['space']
];
const C64_CAPS = {
  arrow_left:'←',plus:'+',minus:'−',pound:'£',clr_home:'CLR/HOME',inst_del:'INST/DEL',
  at:'@',star:'*',arrow_up:'↑',restore:'RESTORE',run_stop:'RUN/STOP',shift_lock:'SHIFT LOCK',
  colon:':',semicolon:';',equals:'=',return:'RETURN',commodore:'C=',left_shift:'SHIFT',right_shift:'SHIFT',
  comma:',',period:'.',slash:'/',cursor_up_down:'↓ ↑',cursor_left_right:'→ ←',space:'SPACE',
  f1:'F1 / F2',f3:'F3 / F4',f5:'F5 / F6',f7:'F7 / F8'
};
function KeyboardSamplePicker({source,onPick,onReturn}) {
  const input=useRef(null);
  const {sample,message}=React.useSyncExternalStore(source.subscribe,source.getSnapshot);
  React.useLayoutEffect(()=>{
    const field=input.current;
    if(!onReturn)return;
    field.addEventListener('cancel',onReturn);
    return ()=>field.removeEventListener('cancel',onReturn);
  },[onReturn]);
  return <div className="device-sample-picker" onDragOver={e=>{e.preventDefault();e.stopPropagation();}}
    onDrop={e=>{e.preventDefault();e.stopPropagation();source.importFile?.(e.dataTransfer.files[0]);}}>
    <button type="button" onClick={()=>{onPick?.();input.current.click();}}>{CommandI18n.message('pair.5c83c2e240ae')}</button>
    <input type="file" hidden ref={input} accept=".wav,.pcmstudio"
      onChange={e=>{const file=e.target.files[0];e.target.value='';if(file)source.importFile?.(file);onReturn?.();}}/>
    <span role="status">{message?CommandI18n.text(message):sample?sample.name:CommandI18n.message('pair.db54d4d57d05')}</span>
  </div>;
}
function LiveKeyboardControl({base,password,ready,studioView,radioProfile,originalPlayer,musicSample,workspace,children,onShortcutError,diskFlip}) {
  const [open,setOpen]=useState(false),[state,setState]=useState(''),[error,setError]=useState('');
  const [lit,setLit]=useState(()=>new Set()),[full,setFull]=useState(false);
  const opener=useRef(null);
  const label=(de,en)=>CommandI18n.language==='de'?de:en;
  const picker=useRef(null);
  const session=useRef(null),generation=useRef(0),sources=useRef(new Map()),target=useRef(null);
  const stop=useCallback(()=>{
    picker.current=null;++generation.current;const id=session.current;session.current=null;sources.current.clear();setLit(new Set());setOpen(false);setState('');
    if(window.c64Desktop?.liveKeyboard)void window.c64Desktop.liveKeyboard('stop',id?{id}:{}).catch(e=>setError(CommandI18n.error(e.message)));
  },[]);
  const send=useCallback((source,keys)=>{
    const id=session.current;if(!id)return;
    if(keys.length){if(sources.current.has(source))return;sources.current.set(source,keys);}
    else if(!sources.current.delete(source))return;
    setLit(new Set([...sources.current.values()].flat()));
    const stepStation=studioView===3&&keys.includes('cursor_left_right');
    void window.c64Desktop.liveKeyboard('input',{id,source,keys,...(stepStation?{stepStation:true}:{})}).catch(e=>{if(session.current===id){stop();setError(CommandI18n.error(e.message));}});
  },[stop,studioView]);
  const start=useCallback(async(source)=>{
    const report=workspace && workspace!=='remote' && onShortcutError ? onShortcutError : setError;
    if(!window.c64Desktop?.liveKeyboard){report(CommandI18n.text('Live keyboard requires the desktop app.'));return;}
    const token=++generation.current;opener.current=source;setFull(false);setError('');setOpen(true);setState('Connecting…');
    try{const id=await window.c64Desktop.liveKeyboard('start',{host:base,password:password||''});
      if(token!==generation.current){await window.c64Desktop.liveKeyboard('stop',{id});return;}
      session.current=id;setState('LIVE');
    }catch(e){if(token===generation.current){setOpen(false);setState('');report(CommandI18n.error(e.message));}}
  },[base,password,workspace,onShortcutError]);
  useEffect(()=>{
    if(!workspace||!ready||open)return;
    const keydown=event=>{
      if(appActionKey(event)!==NanoDiskKeys.appShortcuts.liveKeyboard)return;
      event.preventDefault();
      start(document.activeElement);
    };
    window.addEventListener('keydown',keydown);
    return ()=>window.removeEventListener('keydown',keydown);
  },[workspace,ready,open,start]);
  // A native file sheet takes focus. Release held C64 keys before opening it,
  // keep the dialog mounted and reacquire input after selection or cancellation.
  const beginFilePick=()=>{
    const id=session.current;session.current=null;sources.current.clear();setLit(new Set());
    const released=id?window.c64Desktop.liveKeyboard('stop',{id}):Promise.resolve();
    picker.current={token:++generation.current,released,returned:false};
    released.catch(e=>setError(CommandI18n.error(e.message)));
    setState(CommandI18n.message('pair.39164f370126'));
  };
  const resumeKeyboard=useCallback(async()=>{
    const pick=picker.current;
    if(!pick?.returned||!document.hasFocus()||document.hidden)return;
    picker.current=null;
    try{
      await pick.released;
      if(pick.token!==generation.current)return;
      const id=await window.c64Desktop.liveKeyboard('start',{host:base,password:password||''});
      if(pick.token!==generation.current){await window.c64Desktop.liveKeyboard('stop',{id});return;}
      session.current=id;setState('LIVE');
    }catch(e){if(pick.token===generation.current){stop();setError(CommandI18n.error(e.message));}}
  },[base,password,stop]);
  const finishFilePick=()=>{if(picker.current){picker.current.returned=true;void resumeKeyboard();}};
  useEffect(()=>{
    if(!open)return;
    const down=e=>{
      if(picker.current||e.target?.closest?.('[data-about-overlay][open]'))return;
      if(!session.current||e.key==='Escape'||e.key==='Tab'||(e.target instanceof HTMLButtonElement&&['Enter',' '].includes(e.key)))return;
      // Leave configured disk shortcuts to the flip handler. Never forward
      // the Mac command chord (including Shift) to the C64 keyboard matrix.
      if(e.metaKey||e.isComposing)return;
      if(diskFlip?.enabled&&diskFlip.items.length>=2&&diskFlip.bindings){
        const key=NanoDiskKeys.shortcutFromEvent(e);
        if(Object.values(diskFlip.bindings.shortcuts).includes(key))return;
      }
      const keys=e.key==='Shift'?[e.code==='ShiftRight'?'right_shift':'left_shift']:c64Keys(e);
      if(!keys||!e.code||e.code==='Unidentified')return;
      e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)send('key:'+e.code,keys);
    };
    const up=e=>{const source='key:'+e.code;if(sources.current.has(source)){e.preventDefault();send(source,[]);}};
    const blur=()=>{if(!picker.current)stop();},visibility=()=>{if(document.hidden)blur();else void resumeKeyboard();};
    window.addEventListener('focus',resumeKeyboard);
    window.addEventListener('keydown',down,true);window.addEventListener('keyup',up,true);window.addEventListener('blur',blur);document.addEventListener('visibilitychange',visibility);
    return()=>{window.removeEventListener('focus',resumeKeyboard);window.removeEventListener('keydown',down,true);window.removeEventListener('keyup',up,true);window.removeEventListener('blur',blur);document.removeEventListener('visibilitychange',visibility);};
  },[open,send,stop,resumeKeyboard,diskFlip?.enabled,diskFlip?.items?.length,diskFlip?.bindings?.shortcuts]);
  useEffect(()=>{
    if(!open||state!=='LIVE')return;
    target.current?.focus({preventScroll:true});
    window.dispatchEvent(new Event('radio-menu-open'));
  },[open,state]);
  const connection=useRef({base,password,workspace});
  useEffect(()=>{const changed=connection.current.base!==base||connection.current.password!==password||connection.current.workspace!==workspace;connection.current={base,password,workspace};if(open&&(!ready||changed))stop();},[base,password,workspace,ready,open,stop]);
  useEffect(()=>()=>{generation.current++;const id=session.current;session.current=null;if(id)void window.c64Desktop?.liveKeyboard('stop',{id}).catch(()=>{});},[]);
  const pressCap=(source,key,keys)=>{if(key==='shift_lock'){send('lock',sources.current.has('lock')?[]:['left_shift']);}else send(source,keys);};
  const releaseCap=(source,key)=>{if(key!=='shift_lock')send(source,[]);};
  const cap=(key,caption,keys=[key])=>{
    const text=caption||C64_CAPS[key]||key.toUpperCase();
    // Only the two double-labelled cursor caps have a second hit area.
    const reverse=!caption && (key==='cursor_up_down'?'ArrowUp':key==='cursor_left_right'?'ArrowLeft':null);
    return <button type="button" data-cap={key} key={key} aria-pressed={key==='shift_lock'?sources.current.has('lock'):lit.has(key)} disabled={state!=='LIVE'}
      onPointerDown={event=>{
        if(event.button!==0)return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        const bounds=reverse && event.currentTarget.getBoundingClientRect();
        const second=bounds && event.clientX>bounds.left+bounds.width/2;
        pressCap('cap:'+event.pointerId,key,second?c64Keys({key:reverse}):keys);
      }}
      onPointerUp={event=>releaseCap('cap:'+event.pointerId,key)} onPointerCancel={event=>releaseCap('cap:'+event.pointerId,key)}
      onLostPointerCapture={event=>releaseCap('cap:'+event.pointerId,key)}
      onClick={event=>{if(event.detail===0){pressCap('cap:'+key,key,keys);releaseCap('cap:'+key,key);}}}>
      {text}</button>;
  };
  function changeLayout(){
    for(const source of [...sources.current.keys()])if(source.startsWith('cap:'))send(source,[]);
    setFull(previous=>!previous);
    target.current?.focus({preventScroll:true});
  }
  const musicHints=[
    '',CommandI18n.message('pair.70fc5773cd5d'),
    CommandI18n.message('pair.b7b5f8996f02'),
    CommandI18n.message('pair.853f8332f891'),
    originalPlayer?CommandI18n.message('pair.1b8fbc0f2934'):CommandI18n.message('pair.73a15aaba90f'),
    '',CommandI18n.message('pair.23a84946d752')
  ];
  const musicKeys={
    0:[['4',CommandI18n.message('pair.9aa8d1d63244')]],
    1:[['1',CommandI18n.message('pair.68f6c92f153b')],['2','2 PCM/REU'],['f7','F7']],
    2:[['cursor_left','←',c64Keys({key:'ArrowLeft'})],['cursor_left_right','→'],['1'],['2'],['3'],['4'],['p','PCM'],['f7','F7']],
    3:[['cursor_left','←',c64Keys({key:'ArrowLeft'})],['cursor_left_right','→'],['space',CommandI18n.message('pair.044c193e76a0')],['p','PCM'],[CommandI18n.message('pair.0a8ab4f7cca5'),CommandI18n.message('pair.964b5b7283e3')],['n','N'],['f7','F7']],
    4:originalPlayer?[['return',CommandI18n.message('pair.c293fa79f97d')],['space',CommandI18n.message('pair.0f7f5127cc5b')],['w','Radio'],['f7','F7']]:[['return',CommandI18n.message('pair.c293fa79f97d')],['space',CommandI18n.message('pair.76abe12ccfef')],['s',CommandI18n.message('pair.044c193e76a0')],['r','Replay'],['l','Loop'],['w','Radio'],[CommandI18n.message('pair.0a8ab4f7cca5'),CommandI18n.message('pair.964b5b7283e3')],['n','N'],['f7','F7']],
    6:[['space',CommandI18n.message('pair.76abe12ccfef')],['s',CommandI18n.message('pair.044c193e76a0')],['r','Replay'],['l','Loop'],['g','DE/EN'],['w','Radio'],[CommandI18n.message('pair.0a8ab4f7cca5'),CommandI18n.message('pair.964b5b7283e3')],['n','N'],['f7','F7']]
  }[studioView];
  const held=[...lit].map(key=>C64_CAPS[key]||key.toUpperCase()).join(' + ');
  const shortcut=NanoDiskKeys.appShortcuts.liveKeyboard;
  const caption=CommandI18n.text('Live keyboard');
  const shortcutLabel=NanoDiskKeys.shortcutLabel(shortcut,CommandI18n.language);
  const launcher=<><button type="button" className="c64-btn c64-btn-secondary" disabled={!ready}
      title={caption+' ('+shortcutLabel+')'} aria-keyshortcuts={NanoDiskKeys.shortcutAria(shortcut)}
      onClick={event=>start(event.currentTarget)}>
      <span className="keyboard-glyph" aria-hidden="true">⌨</span>{caption}<kbd aria-hidden="true">{shortcutLabel}</kbd>
    </button>{error&&<p className="u64-note" role="alert">{error}</p>}</>;
  return <>{children?children(launcher):launcher}
    {open&&<LargeWorkspaceDialog title={caption} titleId="live-keyboard-title" closeLabel={CommandI18n.text('Close keyboard')}
      className={'cx-live-keyboard device-key-dialog'+(full?' is-full':'')} backdropClass="device-key-backdrop"
      opener={opener.current} onClose={()=>{if(!picker.current)stop();}} dismissOnBackdrop={false}>
      <div className="c64-dialog-body">
        <div className="device-key-status" ref={target} tabIndex="0" data-dialog-start aria-label={CommandI18n.text('C64 keyboard active area')} data-held={held?'true':'false'}>
          <span className="device-key-icon" aria-hidden="true">⌨</span>
          <div><span className="device-key-signal" role="status">{state==='LIVE'?CommandI18n.message('pair.5161d9a99cb6'):CommandI18n.text(state)}</span>
            <strong>{CommandI18n.message('pair.7c64c4b640c6')}</strong>
            <div className="device-key-readout">
              <span className="device-key-hint">{musicHints[studioView]||CommandI18n.message('pair.855d9fd8cc03')}</span>
              <span className="device-key-echo" data-literal="" title={held}>{held}</span>
            </div>
          </div>
        </div>
        {diskFlip?.items?.length>=2&&<LiveDiskControls model={diskFlip} disabled={state!=='LIVE'||!!picker.current}
          focusAfter={()=>target.current?.focus({preventScroll:true})} space={!full&&!musicKeys?.some(([key])=>key==='space')?cap('space','SPACE'):null}/>}
        {radioProfile&&<StudioRadioStatus profile={radioProfile} onAction={()=>target.current?.focus({preventScroll:true})}/>}
        {(studioView===4 || picker.current) && musicSample && <KeyboardSamplePicker source={musicSample} onPick={beginFilePick} onReturn={finishFilePick}/>}
        <div className="device-key-layout"><h3>{full?CommandI18n.message('pair.e482d1622e39'):musicKeys?CommandI18n.message('pair.0a72063e8651'):CommandI18n.message('pair.a0535ff55fa9')}</h3>
          <button type="button" className="device-layout-toggle" aria-expanded={full} onClick={changeLayout}>{full?(musicKeys?CommandI18n.message('pair.0a72063e8651'):CommandI18n.message('pair.86ac5be83cd9')):CommandI18n.message('pair.bdeb8fa16fe1')}</button></div>
        {full?<div className="cx-keyboard-target"><div className="cx-keyboard-caps">{C64_KEYBOARD_ROWS.map((row,i)=><div key={i} className="cx-cap-row">{row.map(key=>cap(key))}</div>)}</div></div>
          :<div className="device-specials">{musicKeys?musicKeys.map(([key,caption,keys])=>cap(key,caption,keys)):['run_stop','commodore','clr_home','restore','left_shift','ctrl'].map(key=>cap(key))}</div>}
      </div>
      <div className="c64-dialog-footer device-key-foot"><small>{CommandI18n.message('pair.6e1591a14e3b')}</small>
        <button type="button" className="device-key-done" onClick={stop}><kbd>Esc</kbd>{CommandI18n.message('pair.c0379b8ace1d')}</button></div>
    </LargeWorkspaceDialog>}
  </>;
}
