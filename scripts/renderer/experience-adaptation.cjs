'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=function(source){
 const read=n=>fs.readFileSync(path.join(__dirname,'../../src',n),'utf8');
 const rep=(a,b)=>{assert.equal(source.split(a).length-1,1,'Experience anchor: '+a.slice(0,90));source=source.replace(a,b);};
 // A real password-protected Ultimate answers with 403 and "Forbidden.".
 // Keep unrelated 403 responses (for example local address policy) intact.
 const restError='  if (!response.ok) throw new Error(body?.errors?.join(" · ") || `HTTP ${response.status}`);';
 rep(restError, `  if (response.status === 403 && Array.isArray(body?.errors) && body.errors.some(value => /^Forbidden[.]?$/i.test(String(value).trim()))) {
    const error = new Error(CommandI18n.message('pair.b876fa2762e3'));
    error.name = 'UltimateAccessDenied';
    throw error;
  }
` + restError);
 const offline='onMessage(`Ultimate not reachable: ${error.message}`);';
 rep(offline, "if (error.name === 'UltimateAccessDenied') onMessage(error.message); else " + offline);
 // Drive artwork is only attached by Disk Flip after the preflight identifies the drive.
 rep('label: options.label || "", detail: options.detail || "", resultDetail: ""','label: options.label || "", detail: options.detail || "", resultDetail: "", drive1541: options.drive1541');
 // The original HTML stays intact. This layer follows the existing workspace adaptation.
 //
 // The old InfoPanel - photo, real name, a hand-written credit line - used to
 // be reachable from F8 and the bottom-bar INFO button, while the gear icon
 // opened the newer SettingsPanel: two different "Info" screens with two
 // different stories. It is removed outright here, avatar photo included,
 // rather than having just its text edited. Both routes now open the one
 // SettingsPanel, whose own About section (settings-panel.jsx) carries the
 // pseudonymous copyright line instead.
 {
   const panelStart=source.indexOf('function InfoPanel(');
   const panelEnd=source.indexOf('\n}\n\nfunction UltimateConnectionDialog(',panelStart)+2;
   assert.ok(panelStart>0&&panelEnd>panelStart,'InfoPanel definition not found');
   source=source.slice(0,panelStart)+source.slice(panelEnd);
 }
 {
   const renderStart=source.indexOf('      <InfoPanel\n');
   const renderEnd=source.indexOf('/>\n',renderStart)+3;
   assert.ok(renderStart>0&&renderEnd>renderStart,'InfoPanel render call not found');
   source=source.slice(0,renderStart)+source.slice(renderEnd);
 }
 {
   // The About view loads the original portrait as a shared JPEG asset.
   const b64Start=source.indexOf('const AVATAR_B64 = ');
   const b64End=source.indexOf('\n',b64Start)+1;
   const srcStart=source.indexOf('const AVATAR_SRC = ');
   const srcEnd=source.indexOf('\n',srcStart)+1;
   assert.ok(b64Start>0&&srcStart>b64End,'avatar constants not found');
   source=source.slice(0,srcStart)+source.slice(srcEnd);
   source=source.slice(0,b64Start)+source.slice(b64End);
 }
 // The accessibility attributes that step used to add to InfoPanel's own
 // dialog wrapper now belong on SettingsPanel's, added below where that
 // dialog is wired up.
 // `start`/`end` are reused as plain assignments (no `let`) further down.
 let start, end;
 rep('function C64DiskTool() {',`function C64DiskTool({showAbout,setShowAbout,closeAbout,firstSetupAddress}) {
  const [language,setLanguage]=useState(()=>window.CommandI18n.language);
  const [prefs,setPrefs]=useState(()=>readAppPreferences());
  const [showSettings,setShowSettings]=useState(false);
  const recoverStartupConnection=useRef(false);
  const startupConnectionAttempted=useRef(false);
  const [initialCredentials]=useState(()=>{
    const values=window.c64Desktop?.credentials?.initial||{available:false,rest:'',ftp:''};
    const boundHost=appLocalStorage.getItem('c64u-credential-host');
    if(boundHost&&boundHost!==appLocalStorage.getItem('c64u-host'))return {available:values.available,rest:'',ftp:''};
    if(values.rest&&!appSessionStorage.getItem('c64u-rest-password'))appSessionStorage.setItem('c64u-rest-password',values.rest);
    if(values.ftp&&!appSessionStorage.getItem('c64u-ftp-password'))appSessionStorage.setItem('c64u-ftp-password',values.ftp);
    return values;
  });
  const [rememberNetwork,setRememberNetwork]=useState(Boolean(initialCredentials.rest));
  const [rememberFtp,setRememberFtp]=useState(Boolean(initialCredentials.ftp));
  const [credentialError,setCredentialError]=useState('');
  const preferencesRef=useRef(prefs); preferencesRef.current=prefs;
  const changeLanguage=useCallback(value=>{window.CommandI18n.setLanguage(value);setLanguage(value);},[]);
  const changePreference=useCallback((key,value)=>{if(key==='reducedMotion'){const motion=value?'off':'on';appLocalStorage.setItem('c64-command-motion',motion);document.documentElement.dataset.motion=motion;}setPrefs(old=>{const next={...old,[key]:value};appLocalStorage.setItem('c64-command-preferences',JSON.stringify(next));return next;});},[]);
  useEffect(()=>{document.documentElement.dataset.reducedMotion=String(prefs.reducedMotion);},[prefs.reducedMotion]);`);
 {
  const pagesStart=source.indexOf('const COMMAND_CENTER_PAGES = [');
  const pagesEnd=source.indexOf('];',pagesStart)+2;
  source=source.slice(0,pagesStart)+`const COMMAND_CENTER_PAGES = [
  { id: "home", key: "F1", short: "HOME", title: "MAIN MENU" },
  { id: "disk", key: "F2", short: "DISK", title: "DISK WORKBENCH", number: "01",
    description: "Open and inspect D64, D71 and D81 images. Preview, extract, rename or delete files and create new D64 images.",
    state: "READY \u00b7 D64 / D71 / D81" },
  { id: "files", key: "F3", short: "FILES", title: "FILE MANAGER", ultimate: true, number: "02",
    description: "Manage Ultimate files: browse folders, upload, download, rename, delete and start disk images.",
    state: "BUILT-IN FTP \u2194 ULTIMATE" },
  { id: "remote", key: "F4", short: "C64", title: "C64 REMOTE CONTROL", ultimate: true, number: "03",
    description: "Control the C64, drives A and B, system functions and permanent configuration storage through REST." },
  { id: "media", key: "F5", short: "MEDIA", title: "MEDIA LAUNCHER", ultimate: true, number: "04",
    description: "Launch PRG and CRT files or play SID and MOD music from the Mac or directly from an open disk image.",
    state: "PRG / CRT / SID / MOD" },
  { id: "light", key: "F6", short: "LIGHT", title: "LIGHT STUDIO", ultimate: true, english: true, number: "05",
    description: "Live control for case and keyboard lighting. Use 30 presets or adjust mode, pattern, brightness, color and tint.",
    state: "CASE LIGHT + KEYBOARD LIGHT" },
  { id: "hvsc", key: "F7", short: "SID", title: "SID COLLECTION", ultimate: true, number: "06",
    description: "Search the High Voltage SID Collection on your computer, listen to tunes on the C64 and collect them in the basket.",
    state: "SEARCH \u00b7 PLAY \u00b7 COLLECT" },
  { id: "transfers", key: "F8", short: "TRANSFER", title: "TRANSFER CENTER", ultimate: true, number: "07",
    description: "Queue uploads and downloads, follow progress, cancel transfers and retry individual files.",
    state: "UPLOADS / DOWNLOADS" },
  { id: "pcm", key: "F9", short: "AUDIO", title: "PCM/REU AUDIO STUDIO", number: "08",
    description: "Import WAV audio, prepare 8-bit mono samples and export PCM or REU data images.",
    state: "WAV / PCM / REU" },
  { id: "radio", key: "F10", short: "RADIO", title: "WORLD RADIO", ultimate: true, number: "09",
    description: "20 stations, stereo sound and reactive lighting on the C64 Ultimate.",
    state: "LIVE / WORLD / REU" },
];
// Info always sits behind the modules, so adding a module pushes it one key
// further instead of taking its number away.
const COMMAND_INFO_KEY = \`F\${COMMAND_CENTER_PAGES.length + 1}\`;`+source.slice(pagesEnd);
  const homeStart=source.indexOf('function CommandCenterHome({');
  const homeEnd=source.indexOf('  ];',homeStart)+4;
  source=source.slice(0,homeStart)+`function CommandCenterHome({ onNavigate, ultimateEnabled, connection, modules: moduleFlags }) {
  const designLayout = useDesignLayout();
  const modules = orderByLayout(COMMAND_CENTER_PAGES.filter(page => page.id !== "home" && moduleOn(moduleFlags, page.id)), designLayout.order).map(page => ({
    ...page,
    state: page.id === "remote"
      ? (connection.state === "ONLINE" ? "ONLINE \u00b7 REST READY" : connection.state === "CONNECTING" ? "CONNECTING\u2026" : "CONNECTION REQUIRED")
      : page.state,
  }));
  const availableCount = modules.filter(module => !(module.ultimate && !ultimateEnabled)).length;
  const blockedCount = modules.length - availableCount;`+source.slice(homeEnd);
 }
 rep('{ultimateEnabled ? "5 OF 5 AVAILABLE" : "1 OF 5 AVAILABLE \u00b7 4 REQUIRE ULTIMATE"}',
     '{blockedCount ? `${availableCount} OF ${modules.length} AVAILABLE \u00b7 ${blockedCount} REQUIRE ULTIMATE` : `${availableCount} OF ${modules.length} AVAILABLE`}');
 rep('function CommandCenterNavigation({ activePage, onNavigate, ultimateEnabled, onInfo }) {',
     'function CommandCenterNavigation({ activePage, onNavigate, ultimateEnabled, onInfo, modules: moduleFlags }) {\n  const designLayout = useDesignLayout();');
 rep('    {COMMAND_CENTER_PAGES.map((page) => <button',
     '    {orderByLayout(COMMAND_CENTER_PAGES.filter((page) => moduleOn(moduleFlags, page.id)), designLayout.order).map((page) => <button');
 rep('<CommandCenterHome onNavigate={navigateToPage} ultimateEnabled={ultimateEnabled} connection={ultimateConnection} />',
     '<CommandCenterHome onNavigate={navigateToPage} ultimateEnabled={ultimateEnabled} connection={ultimateConnection} modules={prefs.modules} />');
 rep('<CommandCenterNavigation activePage={activePage} onNavigate={navigateToPage} ultimateEnabled={ultimateEnabled} onInfo={() => setShowInfo(true)} />',
     '<CommandCenterNavigation activePage={activePage} onNavigate={navigateToPage} ultimateEnabled={ultimateEnabled} onInfo={() => setShowAbout(true)} modules={prefs.modules} />');
 // The F-key shortcut for "info" opens the same settings dialog as the gear
 // and the bottom-bar button now, rather than the InfoPanel just removed above.
 rep('if (shortcuts[event.key] === "info") setShowInfo(true);','if (shortcuts[event.key] === "info") setShowSettings(true);');
 // showInfo/setShowInfo have no reader or caller left now that InfoPanel is gone.
 rep('  const [showInfo, setShowInfo] = useState(false);\n','');
 rep('      else if (!["files", "remote", "media", "light"].includes(shortcuts[event.key]) || ultimateEnabled) navigateToPage(shortcuts[event.key]);',
     '      else if (moduleOn(preferencesRef.current.modules, shortcuts[event.key]) && (!["files", "remote", "media", "light", "radio"].includes(shortcuts[event.key]) || ultimateEnabled)) navigateToPage(shortcuts[event.key]);');
 // Muss NACH der activePage-Deklaration stehen: frueher gelesen ist es die
 // temporale Totzone und das erste Rendern wirft.
 rep('  const navigateToPage = useCallback((page) => {',
`  useEffect(()=>{if(!moduleOn(prefs.modules,activePage))setActivePage("home");},[prefs.modules,activePage]);
  const navigateToPage = useCallback((page) => {`);
 rep('const [activePage, setActivePage] = useState("home");',`const [activePage, setActivePage] = useState(()=>{const p=readAppPreferences().startPage;return appLocalStorage.getItem('c64tool-ultimate-enabled')==='false'&&!['home','disk','pcm'].includes(p)?'home':p;});`);
 rep('    clearAnimationTimers();\n    const config = SYSTEM_ANIMATION_CONFIG',`    clearAnimationTimers();
    if(preferencesRef.current.reducedMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){setSystemAnimation(null);setBootComplete(true);return {finish(){}};}
    const config = SYSTEM_ANIMATION_CONFIG`);
 rep('    if (!ultimateEnabled) return;\n    if (ultimateHost.trim())', '    if (!ultimateEnabled || !prefs.autoConnect) return;\n    if (ultimateHost.trim())');
 rep('}, [bootComplete, ultimateEnabled, ultimateHost]);','}, [bootComplete, ultimateEnabled, ultimateHost, prefs.autoConnect]);');
 rep('if (!ultimateEnabled || !prefs.autoConnect) return;',
     'if (!ultimateEnabled || !prefs.autoConnect) return;\n    if(!startupConnectionAttempted.current){recoverStartupConnection.current=Boolean(firstSetupAddress && ultimateHost.trim());startupConnectionAttempted.current=true;}');
 rep('    else setShowUltimateConnection(true);\n  }, [bootComplete, ultimateEnabled, ultimateHost, prefs.autoConnect]);',
     '  }, [bootComplete, ultimateEnabled, ultimateHost, prefs.autoConnect]);');
 rep('className={`c64-root c64-desktop-only ${layoutMode', 'data-language={language} className={`c64-root c64-desktop-only ${layoutMode');
 rep('<style>{C64_STYLES}</style><style>{DISK_WORKSPACE_STYLES}</style>','<style>{C64_STYLES}</style><style>{DISK_WORKSPACE_STYLES}</style><style>{EXPERIENCE_STYLES}</style>');
 rep('onClick={() => setShowInfo(true)}\n            title="Info"','onClick={() => setShowSettings(true)}\n            title="Settings" aria-label="Settings"');
 rep('<IconInfo size={18} />\n          </button>','<IconSettings size={18} />\n          </button>');
 rep('          <button\n            className="c64-btn c64-btn-icon"\n            onClick={() => setShowSettings(true)}',`          <button className="c64-btn c64-btn-icon" onClick={() => setShowAbout(true)}
            title="About this app" aria-label="About this app" style={{width:36,height:36,flexShrink:0}}>
            <IconInfo size={18}/>
          </button>
          <button
            className="c64-btn c64-btn-icon"
            onClick={() => setShowSettings(true)}`);
 rep('if (shortcuts[event.key] === "info") setShowSettings(true);','if (shortcuts[event.key] === "info") setShowAbout(true);');
 rep('document.querySelector(".c64-dialog-backdrop")','document.querySelector(".c64-dialog-backdrop, dialog[open]")');
 rep('          <C64UltimatePanel\n','          <C64UltimatePanel\n            onOpenSettings={()=>setShowSettings(true)}\n            ftpUser={savedFtpUser} ftpPassword={savedFtpPassword}\n');
 rep('host, password, connectionRequestId }) {','host, password, connectionRequestId, onOpenSettings, ftpUser, ftpPassword }) {');
 rep('  const [info, setInfo] = useState(null);', '  const [info, setInfo] = useState(null);\n  const [actionFeedback,setActionFeedback]=useState(null);');
 rep('    const activity = onSystemAnimation?.("ultimate", { detail: label });\n    setBusy(true);','    const activity = onSystemAnimation?.("ultimate", { detail: label });\n    setActionFeedback({kind:"pending",text:`${label}: working…`});\n    setBusy(true);');
 rep('      onMessage(`${label}: command sent.`);', '      onMessage(`${label}: command sent.`);\n      setActionFeedback({kind:"success",text:`${label}: command sent.`});');
 rep('        onMessage(`${label}: ${error.message}`);','        onMessage(`${label}: ${error.message}`);\n        setActionFeedback({kind:"error",text:`${label}: ${error.message}`});');
 rep('onMessage(`${label}: command sent; connection closed as expected.`);','onMessage(`${label}: connection closed; check the device to confirm the result.`); setActionFeedback({kind:"warning",text:`${label}: connection closed; check the device to confirm the result.`});');
 rep('<div className={`cc-connection-summary ${state', '<div className={`cc-connection-summary cx-connection-summary ${state');
 rep('      </div>\n\n      {activePage === "remote" && <div',`        <WorkspaceButton icon="settings" onClick={onOpenSettings}>Connection</WorkspaceButton>
      </div>
      {actionFeedback && activePage==='remote' && <div role={actionFeedback.kind==='error'?'alert':'status'} aria-live="polite" className={'dw-notice cx-local-feedback'+(actionFeedback.kind==='error'?' is-error':'')}>{actionFeedback.text}</div>}

      {activePage === "remote" && <div`);
 source=source.replaceAll('CONNECTION SETTINGS: F7 INFO','CONNECTION SETTINGS: GEAR').replaceAll('Set the Ultimate address in Info first.','Set the Ultimate address in Settings first.');
 // Replace paired state buttons with a switch backed by the existing on/off commands.
 start=source.indexOf('                <PixelButton variant={enabled === true ?');
 end=source.indexOf('\n              </div>',start);
 assert.ok(start>0&&end>start);
 source=source.slice(0,start)+`                <AppSwitch label={\`Drive \${key.toUpperCase()} enabled\`} checked={enabled===true} disabled={!isReady||enabled===null} onChange={value=>run(\`DRIVE \${key.toUpperCase()} \${value?'ENABLE':'DISABLE'}\`,\`/v1/drives/\${key}:\${value?'on':'off'}\`)}/>`+source.slice(end);
 // Consistent bank selection and switch semantics; API values are never translated.
 // Consolidated settings. Draft edits cannot change a running connection.
 start=source.indexOf('      <UltimateConnectionDialog\n');
 end=source.indexOf('\n    </div>\n  );\n}',start);
 assert.ok(start>0&&end>start);
 source=source.slice(0,start)+`      <AboutPanel open={showAbout} onClose={closeAbout}/>
      <SettingsPanel open={Boolean(showSettings||showUltimateConnection||showFileManagerConnection)} returnToMedia={showSettings==="media"}
        onSetupApplied={result=>{
          setLanguage(result.language);setPrefs(readAppPreferences());
          if(!result.enabled)setUltimateEnabled(false);
          if(result.changed||result.passwordChanged||result.enabled!==ultimateEnabled){
            const rest=appSessionStorage.getItem('c64u-rest-password')||'',ftp=appSessionStorage.getItem('c64u-ftp-password')||'',user=appLocalStorage.getItem('c64u-ftp-user')||'anonymous';
            setUltimateHost(result.address);setSavedUltimateHost(result.address);setUltimatePassword(rest);setSavedUltimatePassword(rest);
            setFtpUser(user);setSavedFtpUser(user);setFtpPassword(ftp);setSavedFtpPassword(ftp);
            if(result.changed){setRememberNetwork(false);setRememberFtp(false);}
            if(result.enabled){setUltimateEnabledState(true);setConnectionRequestId(v=>v+1);setFileManagerRequestId(v=>v+1);}
          }
        }}
        onClose={closeSettings} enabled={ultimateEnabled} onEnabled={setUltimateEnabled}
        savedHost={savedUltimateHost} host={ultimateHost} onHost={setUltimateHost} password={ultimatePassword} onPassword={setUltimatePassword}
        user={ftpUser} onUser={setFtpUser} ftpPassword={ftpPassword} onFtpPassword={setFtpPassword}
        connection={ultimateConnection} ftpConnection={fileManagerConnection} onSave={saveSettings} onTest={testSavedConnection}
        canTest={!!savedUltimateHost&&(ultimateHost.trim()!==savedUltimateHost||ultimatePassword!==savedUltimatePassword||ftpUser.trim()!==savedFtpUser||ftpPassword!==savedFtpPassword)} onReset={resetConnection}
        rememberNetwork={rememberNetwork} onRememberNetwork={setRememberNetwork}
        rememberFtp={rememberFtp} onRememberFtp={setRememberFtp}
        credentialAvailable={initialCredentials.available} credentialError={credentialError}
        prefs={prefs} onPreference={changePreference} language={language} onLanguage={changeLanguage}/>`+source.slice(end);
 rep('  const [diskViewMode, setDiskViewMode]',`  useEffect(()=>{
    if(!recoverStartupConnection.current)return;
    if(ultimateConnection.state==='ONLINE'){recoverStartupConnection.current=false;return;}
    if(!ultimateEnabled||!prefs.autoConnect||!ultimateConnection.error)return;
    recoverStartupConnection.current=false;
    setShowUltimateConnection(true);
  },[ultimateConnection.error,ultimateConnection.state,ultimateEnabled,prefs.autoConnect]);
  const closeSettings=useCallback(()=>{
    setShowSettings(false);setShowUltimateConnection(false);setShowFileManagerConnection(false);
    setUltimateHost(appLocalStorage.getItem('c64u-host')||'');setUltimatePassword(appSessionStorage.getItem('c64u-rest-password')||'');
    setFtpUser(appLocalStorage.getItem('c64u-ftp-user')||'anonymous');setFtpPassword(appSessionStorage.getItem('c64u-ftp-password')||'');
  },[]);
  const saveSettings=async(deviceId,separateFtp)=>{
    if(!ultimateEnabled||!ultimateHost.trim())return;
    setCredentialError('');
    const keepFtp=separateFtp?rememberFtp:rememberNetwork;
    try{
      if(window.c64Desktop?.confirmUltimateHost){
        const confirmation=await window.c64Desktop.confirmUltimateHost(ultimateHost,deviceId);
        if(!confirmation.ok)throw Error(confirmation.error);
      }
      if(rememberNetwork&&ultimatePassword)await window.c64Desktop.credentials.save('rest',ultimatePassword);
      else await window.c64Desktop?.credentials?.delete('rest');
      if(keepFtp&&ftpPassword)await window.c64Desktop.credentials.save('ftp',ftpPassword);
      else await window.c64Desktop?.credentials?.delete('ftp');
    }catch(error){setCredentialError(error.message||'Could not save passwords securely.');return;}
    const cleanHost=ultimateHost.trim().replace(/\\/$/,'');const cleanUser=ftpUser.trim()||'anonymous';
    setUltimateHost(cleanHost);setSavedUltimateHost(cleanHost);setSavedUltimatePassword(ultimatePassword);
    setFtpUser(cleanUser);setSavedFtpUser(cleanUser);setSavedFtpPassword(ftpPassword);
    appLocalStorage.setItem('c64u-host',cleanHost);appLocalStorage.setItem('c64u-ftp-user',cleanUser);
    appLocalStorage.setItem('c64u-credential-host',cleanHost);
    appLocalStorage.setItem('c64u-ftp-password-mode',separateFtp?'separate':'shared');setRememberFtp(keepFtp);
    appSessionStorage.setItem('c64u-rest-password',ultimatePassword);appSessionStorage.setItem('c64u-ftp-password',ftpPassword);
    setUltimateConnection({state:'CONNECTING',firmware:'',error:''});setFileManagerConnection({state:'OFFLINE',error:''});
    setConnectionRequestId(v=>v+1);setFileManagerRequestId(v=>v+1);
  };
  // A verified wireless DHCP renewal can change the literal IP. Leave saved
  // hostnames and drafts for other machines alone.
  const reconnectVic=(oldHost,newIp)=>{
    if(!ultimateEnabled||savedUltimateHost!==oldHost)return;
    if(newIp){
      if(appLocalStorage.getItem('c64u-credential-host')===oldHost)appLocalStorage.setItem('c64u-credential-host',newIp);
      appLocalStorage.setItem('c64u-host',newIp);
      setSavedUltimateHost(newIp);
      setUltimateHost(value=>value===oldHost?newIp:value);
    }
    // Refresh REST only. The file manager reconnects when it is opened.
    setUltimateConnection({state:'CONNECTING',firmware:'',error:''});
    setFileManagerConnection({state:'OFFLINE',error:''});
    setConnectionRequestId(v=>v+1);
  };
  const testSavedConnection=()=>{
    if(!ultimateEnabled||!savedUltimateHost.trim())return;
    setUltimateConnection({state:'CONNECTING',firmware:'',error:''});setFileManagerConnection({state:'OFFLINE',error:''});
    setConnectionRequestId(v=>v+1);setFileManagerRequestId(v=>v+1);
  };
  const resetConnection=()=>{
    window.c64Desktop?.credentials?.delete('rest').catch(()=>{});
    window.c64Desktop?.credentials?.delete('ftp').catch(()=>{});
    setRememberNetwork(false);setRememberFtp(false);setCredentialError('');
    for(const key of ['c64u-host','c64u-ftp-user','c64u-credential-host','c64u-ftp-password-mode'])appLocalStorage.removeItem(key);
    for(const key of ['c64u-rest-password','c64u-ftp-password'])appSessionStorage.removeItem(key);
    setUltimateHost('');setSavedUltimateHost('');setUltimatePassword('');setSavedUltimatePassword('');
    setFtpUser('anonymous');setSavedFtpUser('anonymous');setFtpPassword('');setSavedFtpPassword('');
    setUltimateConnection({state:'OFFLINE',firmware:'',error:''});setFileManagerConnection({state:'OFFLINE',error:''});
    setStatus('Connection details reset.');
  };
  const [diskViewMode, setDiskViewMode]`);
 // Synchronize visual remote state when address/features are reset, invalidate pending responses.
 rep('  const [launchKind, setLaunchKind] = useState(null);',`  useEffect(()=>{if(!host.trim()){connectionEpoch.current++;restControllers.current.forEach(c=>c.abort());setInfo(null);setState('OFFLINE');setDrives({a:null,b:null});setBusy(false);setActionFeedback(null);}},[host]);
  const [launchKind, setLaunchKind] = useState(null);`);
 source=source.replaceAll('ENABLE ULTIMATE IN INFO','ENABLE ULTIMATE IN SETTINGS').replaceAll('Enable Ultimate in Info','Enable Ultimate in Settings').replaceAll('Ultimate IP is missing. Open Info and set up the Ultimate connection first.','Ultimate IP is missing. Open Settings and set up the Ultimate connection first.').replaceAll('SID PLAY: Open Info → Ultimate Connection and connect first.','SID PLAY: Open Settings and connect first.').replaceAll('Information and settings','Information');
 // Replace the two original pixel icons, keeping the other glyphs intact.
 for(const name of ['IconSettings','IconInfo']){
   const start=source.indexOf('const '+name+' = (p) => (');
   const end=source.indexOf('\n);',start);
   assert.ok(start>=0&&end>start,'Missing icon: '+name);
   source=source.slice(0,start)+(name==='IconSettings'?read('desktop/utility-icons.jsx'):'')+source.slice(end+3);
 }
 source=source.replace('<div className="u64-grid" style={{ marginTop: "var(--sp-16)" }}>','<div className="u64-grid cx-remote-grid" style={{ marginTop: "var(--sp-16)" }}>');
 for(const [label,icon] of [['MOUNT IMAGE','disk'],['EJECT','eject'],['RESET','refresh'],['RESET C64','refresh'],['ULTIMATE MENU','settings'],['PAUSE','pause'],['RESUME','play'],['REBOOT','refresh'],['POWER OFF','power'],['SAVE PERMANENTLY','save'],['LOAD SAVED VALUES','folder']]){
   const re=new RegExp('(<PixelButton)([^>]*?)(>'+label+'<\\/PixelButton>)','g');
   source=source.replace(re,(all,a,b,c)=>b.includes('icon=')?all:a+' icon={<WorkspaceIcon name="'+icon+'"/>}'+b+c);
 }
 // Replace only the remote control's presentation; its existing actions and state remain shared.
 const drivePoll='const data = await request("/v1/drives");\n        if (alive)';
 assert.ok(source.includes(drivePoll),'Remote drive poll missing');
 source=source.replace(drivePoll,'if(document.querySelector(".vic-monitor[data-wifi-active]")){timer=setTimeout(poll,1500);return;}\n        '+drivePoll);
 const remoteStart=source.indexOf('{activePage === "remote" && <div className="u64-grid cx-remote-grid"');
 const remoteEnd=source.indexOf('      {activePage === "media" &&',remoteStart);
 assert.ok(remoteStart>=0&&remoteEnd>remoteStart,'C64 remote control view not found');
 source=source.slice(0,remoteStart)+read('device/c64-remote-view.jsx')+'\n\n'+source.slice(remoteEnd);
 // Replace the old always-expanded light cards with the zone and scene workspace.
 const cardStart=source.indexOf('function LedBrightnessSlider(');
 const cardEnd=source.indexOf('function C64UltimatePanel(',cardStart);
 assert.ok(cardStart>=0&&cardEnd>cardStart,'Light card functions not found');
 source=source.slice(0,cardStart)+source.slice(cardEnd);
 const lightStart=source.indexOf('{activePage === "light" && <div className="u64-led-stack">');
 const lightEnd=source.indexOf('      </div>}',lightStart);
 assert.ok(lightStart>=0&&lightEnd>lightStart,'Light workspace not found');
 source=source.slice(0,lightStart)+`{activePage === "light" && <LightStudio
   key={host} caseLed={caseLed} keyboardLed={keyboardLed}
   connected={restSupported()} connecting={state==="CONNECTING"} busy={busy||ledWriting}
   onSettings={onOpenSettings} onReadCase={readCaseLed} onReadKeyboard={readKeyboardLed}
   onWriteCase={(key,value)=>writeLed("LED Strip Settings",setCaseLed,key,value)}
   onWriteKeyboard={(key,value)=>writeLed("Keyboard Lighting",setKeyboardLed,key,value)}
   bank={ledPresetBank} activePreset={activeLedPreset} sceneStatus={lightSceneStatus}
   onBank={bank=>{setLedPresetBank(bank);appLocalStorage.setItem("c64u-led-preset-bank",String(bank));}}
   onPreset={applyLedPreset}/>}`+source.slice(lightEnd+'      </div>}'.length);
 // A saved FTP form connects once even while its browser module is hidden.
 rep('  const lastAutoConnectKey = useRef("");','  const lastAutoConnectKey = useRef("");\n  const lastManualConnectRequest=useRef(0);');
 rep('    if (!active) {\n      lastAutoConnectKey.current = "";','    if (!active && connectionRequestId===lastManualConnectRequest.current) {\n      lastAutoConnectKey.current = "";');
 rep('    const cleanHost = ftpHost.trim();','    lastManualConnectRequest.current=connectionRequestId;\n    const cleanHost = ftpHost.trim();');
 rep('  const config = () => ({ host: ftpHost.trim()',`  useEffect(()=>{listRequest.current.id++;listRequest.current.controller?.abort();setEntries([]);setSelected(null);setBusy(false);setNotice('');},[configKey]);
  const config = () => ({ host: ftpHost.trim()`);
 // Remove unused connection dialogs now that Settings owns the forms.
 const oldDialogsStart=source.indexOf('function UltimateConnectionDialog('),oldDialogsEnd=source.indexOf('function PixelDialog(',oldDialogsStart);
 if(oldDialogsStart>0&&oldDialogsEnd>oldDialogsStart)source=source.slice(0,oldDialogsStart)+source.slice(oldDialogsEnd);
 // The launch artwork is in the initial HTML so the first painted frame and
 // the replay in Settings share one timeline independently of React.
 rep(`const root = ReactDOM.createRoot(document.getElementById("root"));
prepareSystemAnimationImage().then((ready) => {
  window.__c64AnimationReady = ready;
  root.render(<C64DiskTool />);
});`, `function AppWithFirstRun() {
  const [pending, setPending] = useState(() => firstRunPending());
  const [firstSetupAddress,setFirstSetupAddress]=useState(false);
  const [showAbout,setShowAbout]=useState(false);
  const closeAbout=useCallback(()=>setShowAbout(false),[]);
  React.useLayoutEffect(()=>{applyMotionPreference();window.CommandStartup.ready();},[]);
  useEffect(()=>{let active=true;window.c64Desktop?.customFont?.('read').then(result=>{if(active&&result?.ok)void applyCustomFont(result.font);}).catch(()=>{});return()=>{active=false;};},[]);
  useEffect(()=>window.c64Desktop?.onShowAbout?.(()=>{
    window.CommandStartup.dismiss();
    setShowAbout(true);
  }),[]);
  if(pending) return <><FirstRunSetup onDone={result=>{setFirstSetupAddress(Boolean(result.enabled&&result.address));setPending(false);}}/>
    {showAbout&&<div className="c64-root c64-desktop-only modern-shell"><AboutPanel open onClose={closeAbout}/></div>}
  </>;
  return <C64DiskTool showAbout={showAbout} setShowAbout={setShowAbout} closeAbout={closeAbout} firstSetupAddress={firstSetupAddress}/>;
}
const root=ReactDOM.createRoot(document.getElementById("root"));
root.render(<AppWithFirstRun />);`);
 const oldBootStart=source.indexOf('  useEffect(() => {\n    if (!window.__c64AnimationReady)');
 const oldBootEnd=source.indexOf('  }, [beginSystemAnimation]);',oldBootStart);
 assert.ok(oldBootStart>=0 && oldBootEnd>oldBootStart,'Start effect not found');
 source=source.slice(0,oldBootStart)+'  useEffect(()=>{setBootComplete(true);},[]);'+source.slice(oldBootEnd+'  }, [beginSystemAnimation]);'.length);
 const helpers=`const COMMAND_MODULE_IDS=["disk","files","remote","media","light","hvsc","transfers","pcm","radio","flip"];
function normalizeModuleFlags(stored){const flags={};for(const id of COMMAND_MODULE_IDS)flags[id]=!(stored&&stored[id]===false);return flags;}
// Unknown ids count as on, so a future module shows up without a migration.
function moduleOn(flags,id){return id==="home"||!(flags&&flags[id]===false);}
function readAppPreferences(){try{const p=JSON.parse(appLocalStorage.getItem('c64-command-preferences')||'{}');return {autoConnect:p.autoConnect!==false,updateCheck:p.updateCheck!==false,dropMode:p.dropMode==='instant'?'instant':'confirm',startPage:['home','disk','files','remote','media','light','hvsc','transfers','pcm','radio'].includes(p.startPage)?p.startPage:'home',reducedMotion:p.reducedMotion===true,modules:normalizeModuleFlags(p.modules)};}catch{return {autoConnect:true,updateCheck:true,dropMode:'confirm',startPage:'home',reducedMotion:false,modules:normalizeModuleFlags(null)};}}\n`;
 source=require('./light-controller-adaptation.cjs')(source);
 return `const EXPERIENCE_STYLES=${JSON.stringify(['desktop/experience.css','pcm/pcm-studio.css','device/ultimate-menu.css','live/vic-monitor.css','idf/controls.css','radio/world-radio.css','device/device-concept.css','desktop/setup-modern.css','desktop/about-panel.css','device/light-studio.css'].map(read).join('\n'))};\n${helpers}\n${read('desktop/module-settings.jsx')}\n${read('desktop/first-run.jsx')}\n${read('design/custom-font-faces.js')}\n${read('design/custom-font-ui.jsx')}\n${read('desktop/settings-panel.jsx')}\n${read('desktop/about-panel.jsx')}\n${read('device/ultimate-menu.jsx')}\nconst vicPalette=${read('live/vic-palette.json')};\n${read('idf/decision.js')}\n${read('idf/guard.js')}\n${read('idf/observer.jsx')}\n${read('idf/controls.jsx')}\n${read('live/vic-monitor.jsx')}\n${read('ui/c64-keys.mjs').replace('export function c64Keys','function c64Keys')}\n${read('device/light-photo.jsx')}\n${read('device/light-studio.jsx')}\n${read('disks/drive-1541.jsx')}\n${read('device/live-keyboard-view.jsx')}\n${source}`;
};
