'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=source=>{
 const read=name=>fs.readFileSync(path.join(__dirname,'../../src',name),'utf8');
 const one=(a,b)=>{assert.equal(source.split(a).length-1,1,'Modern navigation: '+a.slice(0,110));source=source.replace(a,()=>b);};
 const before=source.indexOf('function CommandCenterHome('),after=source.indexOf('// =====',source.indexOf('function CommandCenterNavigation(',before));
 assert(before>=0&&after>before);
 source=source.slice(0,before)+read('desktop/modern-navigation.jsx')+'\n'+source.slice(after);
 one('  { id: "home", key: "F1", short: "HOME", title: "MAIN MENU" },','  { id: "home", key: "F1", short: "HOME", title: "Launch deck" },\n  { id: "flip", key: "F12", short: "Disk Flip", title: "Disk Flip", description:"Change disks and manage saved disk sets." },');
 one('const COMMAND_INFO_KEY = `F${COMMAND_CENTER_PAGES.length + 1}`;','const COMMAND_INFO_KEY = "F11";');
 one('id: "hvsc", key: "F7", short: "SID", title: "SID COLLECTION", ultimate: true','id: "hvsc", key: "F7", short: "SID", title: "SID COLLECTION", ultimate: false');
 one("startPage:['home','disk','files','remote','media','light','hvsc','transfers','pcm','radio'].includes(p.startPage)?p.startPage:'home'", "startPage:modernStartPages(p.modules).includes(p.startPage)?p.startPage:'home'");
 one("!['home','disk','pcm'].includes(p)",'!modernLocalPage(p)');
 one('if (!["home", "disk"].includes(activePage)) setActivePage("home");','if (!modernLocalPage(activePage)) setActivePage("home");');
 one('    setActivePage(page);', '    setActivePage(page==="media"?"home":page);');
 one('(!["files", "remote", "media", "light", "radio"].includes(shortcuts[event.key]) || ultimateEnabled)','(modernLocalPage(shortcuts[event.key]) || ultimateEnabled)');
 one('window.requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: options.drag ? "instant" : "smooth", block: "start" }));',`const focusAtNavigation=document.activeElement;
    window.requestAnimationFrame(() => {
      const focusUnchanged=document.activeElement===focusAtNavigation||document.activeElement===document.body;
      if(!options.drag&&focusUnchanged)topRef.current?.querySelector("main")?.focus({preventScroll:true});
      topRef.current?.scrollIntoView({behavior:"instant",block:"start"});
    });`);
 one('<div data-language={language} className={`c64-root c64-desktop-only','<div data-theme={themeLayout.theme||"studio"} data-language={language} className={`c64-root c64-desktop-only modern-shell');
 one('      <header className="c64-header">', `      <a className="modern-skip-workspace" href="#modern-main-workspace" onClick={event=>{
        event.preventDefault();
        const main = document.getElementById('modern-main-workspace');
        main?.focus({preventScroll:true});
        topRef.current?.scrollIntoView({block:'start',behavior:'instant'});
      }}>{CommandI18n.message('pair.09bd27635499')}</a>
      <header className="c64-header">`);
 one('<style>{EXPERIENCE_STYLES}</style>','<style>{EXPERIENCE_STYLES}</style><style>{MODERN_NAV_STYLES}</style>');
 one('<img className="cc-header-banner" src={HEADER_BANNER_SRC} alt="Cyberpunk C64 Command" />','<img className="cc-header-banner modern-brand" src="assets/modern-logo.png" alt="Cyberpunk C64 Command Modern"/>');
 one('<div className="c64-subtitle">{activePageInfo.title} · {pageSubtitle}</div>', '{activePage==="transfers"?<h1 className="c64-subtitle">{modernPageName(activePage)}</h1>:<div className="c64-subtitle">{modernPageName(activePage)}</div>}');
 one('<div className={`cc-header-device ', '<button type="button" aria-haspopup="dialog" title={CommandI18n.message("pair.e061fa49385a")} onClick={()=>setShowSettings(true)} className={`cc-header-device ');
 one('? "ULTIMATE DISABLED"\n              : ultimateConnection.state', '? "NOT CONNECTED"\n              : ultimateConnection.state');
 one(': "NOT CONNECTED"}\n          </div>', ': "NOT CONNECTED"}<span aria-hidden="true" className="modern-connection-chevron">›</span>\n          </button>');
 one('      if (!shortcuts[event.key]', `      if (bootComplete && appActionKey(event)===NanoDiskKeys.appShortcuts.settings) {
        event.preventDefault();
        setShowSettings(true);
        return;
      }
      if (!shortcuts[event.key]`);
 const infoButton=source.indexOf('          <button className="c64-btn c64-btn-icon" onClick={() => setShowAbout(true)}');
 assert(infoButton>=0);
 source=source.slice(0,infoButton)+source.slice(source.indexOf('</button>',infoButton)+'</button>'.length);
 const settingsButton=source.indexOf('          <button\n            className="c64-btn c64-btn-icon"\n            onClick={() => setShowSettings(true)}');
 assert(settingsButton>=0);
 source=source.slice(0,settingsButton)+source.slice(source.indexOf('</button>',settingsButton)+'</button>'.length);
 one('  const activePageInfo =',`  const themeLayout=useDesignLayout();
  const musicSample=React.useMemo(createStudioSampleSource,[]);
  const [keyboardSessionKey,setKeyboardSessionKey]=useState(0);
  const osLink=useCommandOs(ultimateEnabled?savedUltimateHost:"",ultimateEnabled?savedUltimatePassword:"",musicSample,id=>{
    const page=['','files','disk','radio','remote','radio','pcm','pcm','pcm','radio','radio'][id];
    if(!page || !ultimateEnabled)return CommandOsReply.unavailable;
    if(!moduleOn(prefs.modules,page))return CommandOsReply.disabled;
    // A linked studio request can complete behind live video. Navigation
    // would unmount the monitor and interrupt the verified LAN session.
    if(workspaceModalOpen({allowLiveKeyboard:true,allowStudio:id>=5}))return CommandOsReply.dialog;
    if(id<=4)navigateToPage(page);
    if(id===4)setKeyboardSessionKey(key=>key+1);
    if(id===6 && !musicSample.getSnapshot().sample && activePage==='remote' && !document.querySelector('.device-key-backdrop,dialog.vic-monitor[open]'))navigateToPage('pcm');
    return CommandOsReply.opened;
  });
  useEffect(()=>{window.c64Desktop?.setNavigationModules?.(prefs.modules);},[prefs.modules]);
  useEffect(()=>window.c64Desktop?.onNavigate?.(id=>{
    if(workspaceModalOpen()||document.getElementById('root')?.inert)return;
    if(id==='settings'){setShowSettings(true);return;}
    if(NAVIGATION.some(page=>page.id===id)&&moduleOn(preferencesRef.current.modules,id)&&(modernLocalPage(id)||ultimateEnabled))navigateToPage(id);
  }),[navigateToPage,ultimateEnabled]);
  const activePageInfo =`);
 const oldNav='<CommandCenterNavigation activePage={activePage} onNavigate={navigateToPage} ultimateEnabled={ultimateEnabled} onInfo={() => setShowAbout(true)} modules={prefs.modules} />';
 one(oldNav,'');
 one('<main className="c64-main">','<ModernNavigation activePage={activePage} onNavigate={navigateToPage} ultimateEnabled={ultimateEnabled} onInfo={()=>setShowAbout(true)} onSettings={()=>setShowSettings(true)} modules={prefs.modules} updateCheck={prefs.updateCheck}/>\n      <main id="modern-main-workspace" className="c64-main" data-workspace={activePage} tabIndex={-1}>\n        <h1 className="studio-page-title">{activePage==="files"?CommandI18n.message("pair.934b99e8cfb8"):modernPageName(activePage)}</h1>\n        {activePage==="tools"&&<ModernToolsPage enabled={ultimateEnabled} modules={prefs.modules} onNavigate={navigateToPage} onSettings={()=>setShowSettings(true)}/>}');
 one('{activePage === "home" && <CommandCenterHome onNavigate={navigateToPage} ultimateEnabled={ultimateEnabled} connection={ultimateConnection} modules={prefs.modules} />}', '{activePage==="home" && !moduleOn(prefs.modules,"media") && <div className="dw-empty"><strong>{modernPageName("home")}</strong><p>{CommandI18n.message("pair.2ab611e9cbb5")}</p><WorkspaceButton icon="settings" onClick={()=>setShowSettings(true)}>Settings</WorkspaceButton></div>}');
 one('{ultimateEnabled && <div ref={ultimateRef}>','{<div ref={ultimateRef} hidden={!(["remote","light"].includes(activePage)||(activePage==="home"&&moduleOn(prefs.modules,"media")))}>');
 one('function C64UltimatePanel({ diskFlip,','function C64UltimatePanel({ onVicReconnect, musicSample, osLink, keyboardSessionKey, dropMode, onOpenDevice, onConnectMedia, onBrowseFiles, onOpenFlip, onOpenTools, onInspectDisk, diskFlip,');
 one('            diskFlip={diskFlip}\n            autostart={autostart}', '            onVicReconnect={reconnectVic}\n            dropMode={prefs.dropMode}\n            onOpenDevice={ultimateEnabled&&moduleOn(prefs.modules,"remote")?()=>navigateToPage("remote"):null}\n            onConnectMedia={()=>{if(!ultimateEnabled)setUltimateEnabled(true);setShowSettings("media");}}\n            onOpenFlip={moduleOn(prefs.modules,"flip")?()=>navigateToPage("flip"):null}\n            onOpenTools={MODERN_TOOL_PAGES.some(id=>moduleOn(prefs.modules,id))?()=>navigateToPage("tools"):null}\n            onInspectDisk={moduleOn(prefs.modules,"disk")?(file,origin)=>confirmReplaceDisk(()=>{loadImage(file,origin);navigateToPage("disk");}):null}\n            onBrowseFiles={moduleOn(prefs.modules,"files") && ultimateEnabled ? ()=>navigateToPage("files") : null}\n            diskFlip={diskFlip}\n            autostart={autostart}');
 one('            activePage={activePage}\n            onConnectionChange', '            activePage={activePage==="home" && moduleOn(prefs.modules,"media") ? "media" : activePage}\n            onConnectionChange');
 one('            host={savedUltimateHost}\n            password={savedUltimatePassword}\n            connectionRequestId={connectionRequestId}', '            host={ultimateEnabled?savedUltimateHost:""}\n            password={ultimateEnabled?savedUltimatePassword:""}\n            connectionRequestId={ultimateEnabled?connectionRequestId:0}');
 one('  if (!["remote", "media", "light"].includes(activePage)) return null;','');
 one('<div className={`u64-control-panel ${lightPage ? "cc-light-page" : activePage === "media" ? "cc-media-page" : ""}`}>\n      <CommandPageHeading', '<div className={`u64-control-panel ${lightPage ? "cc-light-page" : activePage === "media" ? "cc-media-page" : ""}`}>\n      {activePage!=="media" && <CommandPageHeading');
 one('CASE LIGHT · KEYBOARD LIGHT · 30 PRESETS"}\n      />','CASE LIGHT · KEYBOARD LIGHT · 30 PRESETS"}\n      />}');
 one('<div className={`cc-connection-summary cx-connection-summary','<div hidden={activePage==="media"} className={`cc-connection-summary cx-connection-summary');
 one('{activePage === "media" && <MediaDropArea diskFlip={diskFlip}', '<div hidden={activePage!=="media"}><MediaDropArea onOpenDevice={onOpenDevice} dropMode={dropMode} active={activePage==="media"} connectionState={state} onConnect={onConnectMedia} onBrowseFiles={onBrowseFiles} onInspectDisk={onInspectDisk} diskFlip={diskFlip}');
 one('<DiskFlipPanel model={diskFlip} currentPage={activePage} onOpenInMedia={onOpenFlipInMedia} onOpenInWorkbench={onOpenFlipInWorkbench} opening={flipOpenBusy}/></MediaDropArea>}','{onOpenFlip&&<ModernFlipSummary model={diskFlip} onOpen={onOpenFlip}/>} {onOpenTools&&<button type="button" className="dw-button" onClick={onOpenTools}>{CommandI18n.message("pair.8b2285661f03")}</button>}</MediaDropArea></div>');
 const flip='<DiskFlipPanel model={diskFlip} currentPage={activePage} onOpenInMedia={id=>openDiskFlipItem(id,"media")} onOpenInWorkbench={id=>openDiskFlipItem(id,"disk")} opening={flipOpenBusy}/>';
 one('{activePage!=="transfers"&&'+flip+' }','');
 one(flip,'');
 one('{activePage === "radio" && <WorldRadioPanel','{(activePage==="flip" || diskFlip.pendingImport) && '+flip+'}\n        {activePage === "radio" && <WorldRadioPanel');
 one('{!["disk","files","media"].includes(activePage)', '{!["disk","files","home","media","flip","tools"].includes(activePage)');
 one('title: "FILE MANAGER", ultimate: true,','title: "FILE MANAGER", ultimate: false,');
 one('title: "WORLD RADIO", ultimate: true,','title: "WORLD RADIO", ultimate: false,');
 one('{ultimateEnabled && <div className={["files","transfers"].includes(activePage)', '{<div className={["files","transfers"].includes(activePage)');
 one('            ultimateHost={savedUltimateHost}\n            ftpUser={savedFtpUser}', '            ultimateHost={ultimateEnabled?savedUltimateHost:""}\n            ftpUser={savedFtpUser}');
 one('            connectionRequestId={fileManagerRequestId}', '            connectionRequestId={ultimateEnabled?fileManagerRequestId:0}');
 one('onOpenConnectionSettings={() => setShowFileManagerConnection(true)}', 'onOpenConnectionSettings={()=>{if(ultimateEnabled)setShowFileManagerConnection(true);else{setUltimateEnabled(true);setShowSettings(true);}}}');
 one('const [showLocalPane,setShowLocalPane]=useState(false);', 'const [showLocalPane,setShowLocalPane]=useState(()=>!ultimateHost);\n  useEffect(()=>{setShowLocalPane(!ultimateHost);},[ultimateHost]);');
 one('            onOpenSettings={()=>setShowSettings(true)}\n            ftpUser=', '            osLink={osLink} keyboardSessionKey={keyboardSessionKey} musicSample={musicSample} onOpenSettings={()=>setShowSettings(true)}\n            ftpUser=');
 one('<PcmStudio active=', '<PcmStudio musicSample={musicSample} osLink={osLink} active=');
 one('const shortcuts = Object.fromEntries([...COMMAND_CENTER_PAGES.map((page) => [page.key, page.id]), [COMMAND_INFO_KEY, "info"]]);',
   'const shortcuts = Object.fromEntries(NAVIGATION.filter(page=>page.shortcut).map(page=>[page.shortcut,page.id]));');
 one('      if (!shortcuts[event.key] || ["INPUT", "SELECT", "TEXTAREA"].includes(event.target?.tagName)) return;',
   '      if (!(event.metaKey || (modernUsesControl && event.ctrlKey)) || event.altKey || event.shiftKey || !shortcuts[event.key] || ["INPUT", "SELECT", "TEXTAREA"].includes(event.target?.tagName)) return;');
 one('      if (shortcuts[event.key] === "info") setShowAbout(true);\n      else if (moduleOn(preferencesRef.current.modules, shortcuts[event.key]) && (modernLocalPage(shortcuts[event.key]) || ultimateEnabled)) navigateToPage(shortcuts[event.key]);',
   '      if (moduleOn(preferencesRef.current.modules, shortcuts[event.key]) && (modernLocalPage(shortcuts[event.key]) || ultimateEnabled)) navigateToPage(shortcuts[event.key]);');
 return 'const NAVIGATION='+JSON.stringify(require('../../src/navigation.cjs').NAVIGATION)+';\nconst MODERN_NAV_STYLES='+JSON.stringify(read('desktop/modern-navigation.css'))+';\n'+source;
};
