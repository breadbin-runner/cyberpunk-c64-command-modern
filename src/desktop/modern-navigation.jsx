const MODERN_NAV_PAGES = Object.fromEntries(NAVIGATION.map(p=>[p.id,[p.de,p.en,p.icon]]));
MODERN_NAV_PAGES.tools=['Werkzeuge','Tools','edit'];
const modernText=(de,en)=>CommandI18n.language==='de'?de:en;
const catalogText=(de,en)=>CommandI18n.pair(de,en);
const MODERN_PRIMARY_PAGES = NAVIGATION.filter(p=>p.primary).map(p=>p.id);
const MODERN_TOOL_PAGES = NAVIGATION.filter(p=>p.tool).map(p=>p.id);
const MODERN_TOOLS = NAVIGATION.filter(p=>p.tool);
const modernShortcut=id=>NAVIGATION.find(page=>page.id===id)?.shortcut||'';
const modernUsesControl=['win32','linux'].includes(window.c64Desktop?.platform);
const modernShortcutText=id=>modernShortcut(id)?(modernUsesControl?modernText('Strg+','Ctrl+'):'⌘')+modernShortcut(id):'';
function modernPageName(id) {
  const names=MODERN_NAV_PAGES[id==='media'?'home':id];
  return names?modernText(names[0],names[1]):id;
}
function appActionKey(event) {
  if(!(event.metaKey||event.ctrlKey)||event.defaultPrevented||event.repeat||event.isComposing)return '';
  if(document.getElementById('root')?.inert||workspaceModalOpen())return '';
  if(event.target?.isContentEditable||event.target?.closest?.('input,textarea,select,[data-disk-bindings]'))return '';
  return NanoDiskKeys.shortcutFromEvent(event);
}
function modernStartPages(modules) {
  const primary = MODERN_PRIMARY_PAGES.filter(id=>moduleOn(modules,id));
  const tools = MODERN_TOOL_PAGES.filter(id=>moduleOn(modules,id));
  return tools.length ? [...primary,'tools',...tools.filter(id=>!primary.includes(id))] : primary;
}
function modernLocalPage(id){return ['home','media','files','disk','flip','hvsc','pcm','radio','tools'].includes(id);}
function ModernToolsPage({modules,enabled,onNavigate,onSettings}){
  const layout=useDesignLayout();
  const tools=orderByLayout(MODERN_TOOLS.filter(tool=>moduleOn(modules,tool.id)),layout.order);
  return <section className="modern-tools-grid" aria-label={modernPageName('tools')}>
    {tools.map(tool=>{
      const needsDevice=!enabled&&!modernLocalPage(tool.id);
      return <button key={tool.id} type="button" className="modern-tool-card"
        data-tool={tool.id} disabled={needsDevice} onClick={()=>onNavigate(tool.id)}>
        <img src={tool.id==='hvsc'?'assets/sid-scene-cyberpunk.png':tool.id==='flip'?'assets/modern-disk.png':'assets/modern-tool-'+tool.id+'.png'} alt="" draggable={false}/>
        <span className="modern-tool-copy"><strong>{modernPageName(tool.id)}</strong>
          <span>{needsDevice?CommandI18n.message('pair.a6388111b796'):(tool.id==='radio'&&modernUsesControl?modernText('Sender auf dem PC oder dem Ultimate hören','Listen to radio stations on your PC or Ultimate'):modernText(...tool.description))}</span>{modernShortcut(tool.id)&&<small>{modernShortcutText(tool.id)}</small>}</span>
        <span aria-hidden="true" className="modern-tool-arrow">›</span>
      </button>;
    })}
    {!tools.length&&<div className="dw-empty"><p>{CommandI18n.message('pair.d6581a1daef6')}</p>
      <WorkspaceButton icon="settings" onClick={onSettings}>{CommandI18n.message('pair.26709e6b11b0')}</WorkspaceButton></div>}
  </section>;
}
function useStudioTopbar(theme) {
  const [query] = useState(() => window.matchMedia('(min-width:1001px)'));
  const [wide,setWide] = useState(query.matches);
  useEffect(() => {
    const sync = () => setWide(query.matches);
    query.addEventListener('change',sync);
    return () => query.removeEventListener('change',sync);
  },[query]);
  return !theme && wide;
}
function UpdateButton({enabled}){
  const [version,setVersion]=useState(null);
  useEffect(()=>{
    let closed=false;
    setVersion(null);
    if(enabled)window.c64Desktop?.checkForUpdate?.().then(found=>{if(!closed)setVersion(found);}).catch(()=>{});
    return ()=>{closed=true;};
  },[enabled]);
  return version?<button type="button" className="modern-update" title={CommandI18n.message('pair.bbb26d8aedba')+' ('+version+')'} onClick={()=>window.c64Desktop.showUpdates()}>Update</button>:null;
}
function ModernNavigation({updateCheck,activePage,onNavigate,ultimateEnabled,onInfo,onSettings,modules}) {
  const layout=useDesignLayout();
  const topbar=useStudioTopbar(layout.theme);
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>setExpanded(false),[topbar,activePage]);
  const settingsKey=NanoDiskKeys.appShortcuts.settings;
  const settingsTitle=CommandI18n.message('pair.a3a6cecc7154')+' ('+NanoDiskKeys.shortcutLabel(settingsKey,CommandI18n.language)+')';
  const navRef=useRef(null),timer=useRef(null),hovered=useRef('');
  const previousPage=useRef(activePage),dragNavigation=useRef(false);
  useEffect(()=>{
    if(!expanded)return;
    const escape=event=>{
      if(event.key!=='Escape'||event.defaultPrevented||workspaceModalOpen())return;
      closeDialogOnEscape(event,()=>{
        setExpanded(false);
        navRef.current?.querySelector('[aria-expanded="true"]')?.focus({preventScroll:true});
      });
    };
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[expanded]);
  const clear=()=>{clearTimeout(timer.current);hovered.current='';};
  useEffect(()=>{
    if(previousPage.current===activePage)return;
    previousPage.current=activePage;
    const fromDrag=dragNavigation.current;
    dragNavigation.current=false;
    const root=navRef.current?.closest('.modern-shell');
    if(fromDrag||root?.closest('.cx-motion-reduced, [data-reduced-motion="true"]')||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const transition=root?.querySelector('main')?.animate?.([{opacity:.79},{opacity:1}],{duration:145,easing:'ease-out'});
    return ()=>transition?.cancel();
  },[activePage]);
  useEffect(()=>{
    const closeWhenOutside=event=>{if(!navRef.current?.contains(event.target))setExpanded(false);};
    window.addEventListener('pointerdown',closeWhenOutside);
    window.addEventListener('dragend',clear);window.addEventListener('drop',clear);
    return ()=>{clear();window.removeEventListener('pointerdown',closeWhenOutside);window.removeEventListener('dragend',clear);window.removeEventListener('drop',clear);};
  },[]);
  function go(id,fromDrag=false){
    clear();setExpanded(false);dragNavigation.current=fromDrag;onNavigate(id,{drag:fromDrag});
  }
  function drag(event,id){
    if(!workspaceDragKind(event.dataTransfer)||workspaceModalOpen())return;
    event.preventDefault();event.dataTransfer.dropEffect='none';
    if(id===activePage||hovered.current===id)return;
    clear();hovered.current=id;timer.current=setTimeout(()=>go(id,true),450);
  }
  // Plain buttons retain their native Tab and Enter behaviour. Arrow keys
  // are scoped to this navigation, leaving the C64 and Disk Flip shortcuts alone.
  const focusEdge=useRef(null);
  useEffect(()=>{
    if(!expanded||!focusEdge.current)return;
    const items=navRef.current?.querySelectorAll('[aria-expanded="true"] + div button:enabled');
    const end=focusEdge.current==='last';
    focusEdge.current=null;
    items?.[end?items.length-1:0]?.focus();
  },[expanded]);
  function navigateKeys(event){
    if(event.altKey||event.metaKey||event.ctrlKey||event.shiftKey||event.defaultPrevented||event.isComposing)return;
    const key=event.key;
    if(!['ArrowDown','ArrowUp','Home','End'].includes(key))return;
    const target=event.target.closest('button');
    if(!target)return;
    const reverse=key==='ArrowUp'||key==='End';
    const trigger=target.hasAttribute('aria-expanded');
    if(trigger&&!expanded){
      if(key==='Home'||key==='End')return;
      event.preventDefault();
      focusEdge.current=reverse?'last':'first';
      setExpanded(true);return;
    }
    const list=trigger?document.getElementById(target.getAttribute('aria-controls')):target.closest('#studio-tools-list,#modern-route-list');
    if(!list||(!expanded&&list.id==='modern-route-list'&&list.previousElementSibling?.offsetWidth))return;
    const buttons=[...list.querySelectorAll('button:enabled')].filter(el=>el.offsetWidth);
    if(!buttons.length)return;
    event.preventDefault();
    const i=buttons.indexOf(target);
    const next=trigger||key==='Home'||key==='End'?(reverse?buttons.length-1:0):(i+(reverse?-1:1)+buttons.length)%buttons.length;
    buttons[next].focus();
  }
  function item(id){
    if(!moduleOn(modules,id))return null;
    const key=modernShortcut(id),label=modernShortcutText(id);
    const current=activePage===id||(activePage==='media'&&id==='home');
    return <button key={id} data-page={id} type="button" aria-current={current?'page':undefined}
      aria-keyshortcuts={key?(modernUsesControl?'Control+':'Meta+')+key:undefined} title={label?modernPageName(id)+' ('+label+')':modernPageName(id)} disabled={!ultimateEnabled&&!modernLocalPage(id)}
      className={'c64-bottombar-btn modern-nav-item'+(current?' is-active':'')}
      onClick={()=>go(id)} onDragEnter={event=>drag(event,id)} onDragOver={event=>drag(event,id)}
      onDragLeave={event=>{if(hovered.current===id&&!event.currentTarget.contains(event.relatedTarget))clear();}} onDrop={event=>{event.preventDefault();clear();}}>
      <WorkspaceIcon name={MODERN_NAV_PAGES[id][2]}/><span>{modernPageName(id)}</span>{key&&<kbd className="cc-key">{label}</kbd>}
    </button>;
  }
  const group=(key,label,ids)=>ids.some(id=>moduleOn(modules,id))&&<div className="modern-nav-group" key={key} aria-label={label} role="group">{ids.map(item)}</div>;
  const primary=MODERN_PRIMARY_PAGES;
  const tools=MODERN_TOOL_PAGES;
  const ordered=layout.order?orderByLayout(NAVIGATION.map(p=>p.id),layout.order,id=>id==='home'?'media':id):null;
  const showTools=tools.some(id=>moduleOn(modules,id));
  const secondary=tools.filter(id=>!primary.includes(id)&&moduleOn(modules,id));
  const hubButton=showTools&&<button type="button" data-page="tools" aria-current={activePage==='tools'?'page':undefined}
    className={'c64-bottombar-btn modern-nav-item modern-tools-link'+(activePage==='tools'?' is-active':'')} onClick={()=>go('tools')}>
    <WorkspaceIcon name="edit"/><span>{CommandI18n.message('pair.5e0b6d340c48')}</span><span aria-hidden="true" className="modern-chevron">›</span></button>;
  if(topbar) {
    const visiblePages = (ordered || NAVIGATION.map(p=>p.id)).filter(id=>moduleOn(modules,id));
    // Keep a custom order without putting every workspace into the finite header.
    const topPages = ordered ? visiblePages.slice(0,primary.length) : primary.filter(id=>moduleOn(modules,id));
    // Gallery membership is independent of navigation. Each destination
    // occurs once even if the user moved a tool into the primary row.
    const menuPages=visiblePages.filter(id=>!topPages.includes(id));
    const toolsActive=menuPages.includes(activePage)||activePage==='tools';
    return <nav className="cc-module-nav modern-navigation studio-topbar" ref={navRef} aria-label="Navigation" onKeyDown={navigateKeys}
      onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setExpanded(false);}}>
      {group('main',CommandI18n.message('pair.7de739dd7dbf'),topPages)}
      {(showTools||menuPages.length>0)&&<div className="studio-tools">
        <button type="button" className={'studio-tools-toggle'+(toolsActive?' is-active':'')} aria-expanded={expanded} aria-controls="studio-tools-list"
          onClick={()=>setExpanded(!expanded)} onDragEnter={event=>{if(workspaceDragKind(event.dataTransfer)&&!workspaceModalOpen())setExpanded(true);}}>
          <WorkspaceIcon name="edit"/><span>{modernPageName('tools')}</span><span aria-hidden="true">{expanded?'▴':'▾'}</span>
        </button>
        <div id="studio-tools-list" tabIndex={-1} hidden={!expanded}>
          {hubButton}
          <div className="modern-tool-shortcuts">{menuPages.map(item)}</div>
        </div>
      </div>}
      <UpdateButton enabled={updateCheck}/>
      <button type="button" className="studio-utility modern-settings-link" title={settingsTitle} aria-keyshortcuts={NanoDiskKeys.shortcutAria(settingsKey)} aria-label={CommandI18n.message('pair.a3a6cecc7154')} onClick={onSettings}><IconSettings size={17}/></button>
      <button type="button" className="studio-utility modern-info" title={CommandI18n.message('pair.5296a2981f60')} aria-label={CommandI18n.message('pair.5296a2981f60')} onClick={onInfo}><IconInfo size={17}/></button>
    </nav>;
  }
  return <nav className="cc-module-nav modern-navigation" aria-label={CommandI18n.message('pair.98ff5137ebaa')} ref={navRef} onKeyDown={navigateKeys}
    onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))setExpanded(false);}}>
    <button className="modern-nav-toggle" type="button" aria-expanded={expanded} aria-controls="modern-route-list" onDragEnter={event=>{if(workspaceDragKind(event.dataTransfer)&&!workspaceModalOpen())setExpanded(true);}} onClick={()=>setExpanded(!expanded)}>
      <span>{CommandI18n.message('pair.2c4abc951433')}</span><strong aria-hidden="true">{expanded?'▴':'▾'}</strong>
    </button>
    <div id="modern-route-list" tabIndex={-1} className={expanded?'is-open':''}>
      {ordered?group('custom',CommandI18n.message('pair.f269d1c0ebce'),ordered):<>
        {group('main',CommandI18n.message('pair.7de739dd7dbf'),primary)}
        {secondary.length>0&&<div className="modern-tool-shortcuts" role="group" aria-label={modernPageName('tools')}>{secondary.map(item)}</div>}
      </>}
      {hubButton}
      <div className="modern-rail-footer">
      <UpdateButton enabled={updateCheck}/>
      <button className="c64-bottombar-btn modern-nav-item modern-settings-link" type="button"
        onClick={()=>{setExpanded(false);onSettings();}} aria-keyshortcuts={NanoDiskKeys.shortcutAria(settingsKey)} title={settingsTitle}>
        <IconSettings size={18}/><span>{CommandI18n.message('pair.a3a6cecc7154')}</span></button>
      <button className="c64-bottombar-btn modern-nav-item modern-info" type="button" onClick={()=>{setExpanded(false);onInfo();}} title={CommandI18n.message('pair.e68f22c748d0')}>
        <IconInfo size={17}/><span>{CommandI18n.message('pair.5296a2981f60')}</span>
      </button>
      </div>
    </div>
  </nav>;
}

function ModernFlipSummary({model,onOpen}){
  const index=model.items.findIndex(item=>item.id===model.liveId);
  const live=model.items[index];
  const mounted=model.driveState==='live' && model.driveInfo ? (live?.name||model.mountedName) : '';
  const known=model.driveState==='live' && model.driveInfo && diskDriveEnabled(model.driveInfo);
  return <button type="button" className="modern-flip-summary" onClick={onOpen}>
    <img src="assets/modern-disk.png" alt="" width="38" height="38"/><strong>Disk Flip</strong>
    {live&&<span className="modern-flip-set" data-literal="">{model.name.trim()}</span>}
    {mounted&&known&&<span className="modern-flip-drive">{CommandI18n.text('Drive')} {model.drive.toUpperCase()} · {CommandI18n.text('Inserted')}</span>}
    <span className="modern-flip-file" data-literal="">{mounted||modernText(known?'Laufwerk leer':'Laufwerkstatus unbekannt',known?'Drive empty':'Drive status unknown')}</span>
    {live&&<span className="modern-flip-count" data-literal="">{index+1} / {model.items.length}</span>}
    <span className="modern-flip-open">{CommandI18n.message('pair.0e72a67c495b')} →</span>
  </button>;
}
