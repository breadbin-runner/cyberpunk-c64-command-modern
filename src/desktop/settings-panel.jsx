function AppSwitch({label, checked, onChange, disabled=false, hint}) {
  const hintId=React.useId();
  return <div className="cx-setting-row"><div><label className="cx-setting-label" htmlFor={hintId+'-switch'}>{label}</label>{hint&&<p id={hintId} className="dw-hint">{hint}</p>}</div><button type="button" role="switch" id={hintId+'-switch'} aria-checked={Boolean(checked)} aria-label={label} aria-describedby={hint?hintId:undefined} disabled={disabled} className="cx-switch" onClick={()=>onChange(!checked)}><span className="cx-switch-track" aria-hidden="true"><span/></span><span>{checked?'On':'Off'}</span></button></div>;
}

function useCounterConsent(){
  const [allowed,setAllowed]=useState(()=>window.c64Desktop?.getCounterConsent?.()===true);
  useEffect(()=>window.c64Desktop?.onCounterConsent?.(setAllowed),[]);
  return [allowed,setAllowed];
}

function CounterSwitch({language,checked,onChange}){
  if(typeof window.c64Desktop?.setCounterConsent!=='function')return null;
  return <div className="cx-counter-choice">
    <AppSwitch label={CommandI18n.message('pair.65e5c097b10f',language)} checked={checked} onChange={onChange} hint={CommandI18n.message('pair.eaa464c512c5',language)}/>
  </div>;
}

function CounterSettings({language}){
  const [allowed,setAllowed]=useCounterConsent();
  const [failed,setFailed]=useState(false);
  function change(next){
    const saved=window.c64Desktop.setCounterConsent(next)===true;
    if(saved)setAllowed(next);
    setFailed(!saved);
  }
  return <>
    <CounterSwitch language={language} checked={allowed} onChange={change}/>
    {failed&&<p role="alert" className="dw-notice is-error">{CommandI18n.message('pair.4179c7081d04',language)}</p>}
  </>;
}

function InstallCountLine() {
  const [allowed]=useCounterConsent();
  const [count,setCount]=useState(null);
  useEffect(()=>{
    let cancelled=false;
    setCount(null);
    if(allowed)window.c64Desktop?.getInstallCount?.().then(value=>{if(!cancelled)setCount(value);}).catch(()=>{});
    return ()=>{cancelled=true;};
  },[allowed]);
  return allowed&&Number.isSafeInteger(count)&&count>=0?<p className="dw-hint cx-install-count">{CommandI18n.text(`${count.toLocaleString(CommandI18n.language==='de'?'de-DE':'en-US')} installations so far`)}</p>:null;
}

function ManualActions({chooseLanguage=false}) {
  const [failed,setFailed]=useState(null);
  const attempt=useRef(0);
  async function open(language) {
    const current=++attempt.current;
    setFailed(null);
    try {
      if(await window.c64Desktop?.openManual?.(language))return;
    } catch {
      // The desktop bridge can also reject when the PDF viewer is unavailable.
    }
    if(current===attempt.current)setFailed(language);
  }
  const action=CommandI18n.message('pair.825ec91127b1');
  const languageName=language=>language==='de'?CommandI18n.message('pair.d01374b59e11'):CommandI18n.message('pair.a4b8338824c0');
  return <>
    {chooseLanguage?<div className="c64-utility-row cx-manual-row">{['de','en'].map(language=>
      <PixelButton key={language} onClick={()=>open(language)}>{action+' ('+languageName(language)+')'}</PixelButton>)}</div>:
      <button type="button" className="cx-about-manual" onClick={()=>open(CommandI18n.language)}>{action}<WorkspaceIcon name="next" size={13}/></button>}
    {failed&&<p role="alert" className="cx-manual-error">{catalogText(
      'Das PDF-Handbuch ('+languageName(failed)+') konnte nicht geöffnet werden. Prüfe deinen PDF-Betrachter und versuche es erneut.',
      'Could not open the PDF manual ('+languageName(failed)+'). Check your PDF viewer and try again.')}</p>}
  </>;
}

function SettingsPanel({open,returnToMedia,onClose,onSetupApplied,enabled,onEnabled,savedHost,host,onHost,password,onPassword,user,onUser,ftpPassword,onFtpPassword,connection,ftpConnection,onSave,onTest,canTest,onReset,rememberNetwork,onRememberNetwork,rememberFtp,onRememberFtp,credentialAvailable,credentialError,prefs,onPreference,language,onLanguage}) {
  const [wizard,setWizard]=useState(false);
  const [resetConfirm,setResetConfirm]=useState(false),[activeSection,setActiveSection]=useState('connection'),[copyState,setCopyState]=useState('');
  const t=(de,en)=>CommandI18n.pair(de,en,language);
  const body=useRef(null),closeDialog=useRef(onClose);
  React.useLayoutEffect(()=>{if(body.current)body.current.scrollTop=0;},[activeSection,open]);
  closeDialog.current=onClose;
  const chosenDevice=useRef('');
  const [saving,setSaving]=useState(false);
  const [separateFtp,setSeparateFtp]=useState(null);
  const savedPasswordMode=host===savedHost && appLocalStorage.getItem('c64u-ftp-password-mode');
  const ownFtpPassword=separateFtp ?? (savedPasswordMode?savedPasswordMode==='separate':password!==ftpPassword);
  useEffect(()=>{
    if(!open){setWizard(false);setResetConfirm(false);setSeparateFtp(null);setActiveSection('connection');setCopyState('');chosenDevice.current='';return;}
  },[open]);
  useEffect(()=>{
    if(!open||!returnToMedia||wizard||activeSection!=='connection'||connection.state!=='ONLINE')return;
    closeDialog.current();
    requestAnimationFrame(()=>document.querySelector('.dw-media-actions button:not(:disabled)')?.focus({preventScroll:true}));
  },[open,returnToMedia,wizard,activeSection,connection.state]);
  if(!open)return null;
  const connecting=saving||connection.state==='CONNECTING'||ftpConnection.state==='CONNECTING';
  const chooseHost=(value,id='')=>{
    chosenDevice.current=id;
    if(value.trim().toLowerCase()!==host.trim().toLowerCase()){
      setSeparateFtp(false);onPassword('');onFtpPassword('');onUser('anonymous');
    }
    onHost(value);
  };
  const stateLabel=state=>state==='ONLINE'?CommandI18n.message('pair.dd6f9ed36bde',language):state==='CONNECTING'?CommandI18n.message('pair.dd5f8e6247ec',language):CommandI18n.message('pair.db94536da214',language);
  const copyDiagnostics=async()=>{try{const ok=await window.c64Desktop?.copyConnectionStatus?.(connection.state,ftpConnection.state);setCopyState(ok?CommandI18n.message('pair.c6c420b1706b',language):CommandI18n.message('pair.e14537d60d43',language));}catch{setCopyState(CommandI18n.message('pair.e14537d60d43',language));}};
  return <LargeWorkspaceDialog title={CommandI18n.message('pair.a3a6cecc7154',language)} titleId="cx-settings-title" icon={<IconSettings/>}
    className="cx-settings" fallbackFocus=".modern-settings-link" closeLabel={CommandI18n.text('Close settings')} onClose={onClose}>
    {wizard&&<FirstRunSetup onCancel={()=>setWizard(false)} onDone={result=>{onSetupApplied(result);setWizard(false);}}/>}
    <nav className="cx-settings-nav" aria-label={CommandI18n.message('pair.0034a5a8b0e1',language)}>
      {[["connection",CommandI18n.message('pair.b3c7bdb1be73',language)],["appearance",CommandI18n.message('pair.1393427fed68',language)],["modules",CommandI18n.message('pair.aceb24553db8',language)],["help",CommandI18n.message('pair.f804e97fadc6',language)]].map(([id,label])=><button key={id} type="button" aria-pressed={activeSection===id} onClick={()=>{setActiveSection(id);setResetConfirm(false);}}>{label}</button>)}
    </nav>
    <div className="c64-dialog-body" ref={body}>
      {window.__c64StorageWarning&&<div role="alert" className="dw-notice is-error">{window.__c64StorageWarning}</div>}
      <section hidden={activeSection!=='appearance'} className="cx-settings-section"><h3>Language</h3><div className="cx-language" role="group" aria-label="Interface language"><button className="dw-button" aria-pressed={language==='de'} onClick={()=>onLanguage('de')}>Deutsch</button><button className="dw-button" aria-pressed={language==='en'} onClick={()=>onLanguage('en')}>English</button></div><p className="dw-hint">Language changes immediately and is remembered for the next start.</p></section>
      <section hidden={activeSection!=='connection'} className="cx-settings-section cx-device-settings">
        <AppSwitch label="Enable Ultimate" checked={enabled} onChange={onEnabled} disabled={saving}/>
        {!enabled && <p className="dw-hint">{CommandI18n.message('pair.48a9c61d5099',language)}</p>}
        {enabled && <>
          <div className="cx-fields cx-address-fields">
            <label className="dw-field">Ultimate address<input disabled={connecting} value={host} onChange={e=>chooseHost(e.target.value)} placeholder="IP address or host name" spellCheck={false} autoCapitalize="none"/></label>
            <label className="dw-field">Network password · optional<input disabled={connecting} type="password" value={password} onChange={e=>{onPassword(e.target.value);if(!ownFtpPassword)onFtpPassword(e.target.value);}} placeholder="Network password" autoComplete="off"/></label>
          </div>
          {activeSection==='connection'&&!connecting&&<UltimateFinder onChoose={chooseHost} host={host} autoSearch={connection.state!=='ONLINE'}/>}
          {credentialError&&<div className="dw-notice is-error" role="alert">{credentialError}</div>}
          {savedHost && <div className="cx-connection-status" role="status">
            <div><span className={`cx-status-dot ${connection.state==='ONLINE'?'is-online':''}`}/><strong data-literal="">{savedHost}</strong><span>{stateLabel(connection.state)}{connection.firmware?` · Firmware ${connection.firmware}`:''}</span></div>
            <div><span className={`cx-status-dot ${ftpConnection.state==='ONLINE'?'is-online':''}`}/><strong>{CommandI18n.message('pair.57f8d8406a60',language)}</strong><span>{ftpConnection.state==='OFFLINE'&&!ftpConnection.error?CommandI18n.message('pair.247c3db3b5bf',language):stateLabel(ftpConnection.state)}</span></div>
          </div>}
          {connection.error&&<div className="dw-notice is-error" role="alert">Ultimate · {connection.error}</div>}
          {ftpConnection.error&&<div className="dw-notice is-error" role="alert"><strong>{CommandI18n.message('pair.f994ff242762',language)}</strong><p>{CommandI18n.message('pair.947c9d6602be',language)}</p><details><summary>{CommandI18n.message('pair.0a22798d1ade',language)}</summary>{ftpConnection.error}</details></div>}
          <AppSwitch label="Connect automatically" checked={prefs.autoConnect} onChange={v=>onPreference('autoConnect',v)} hint="Connect to the saved Ultimate when the app starts."/>
          <details className="cx-connection-options"><summary>{CommandI18n.message('pair.e9f0d8dc84d6',language)}</summary>
            <AppSwitch label="Save network password securely" checked={rememberNetwork} onChange={v=>{onRememberNetwork(v);if(!ownFtpPassword)onRememberFtp(v);}} disabled={!credentialAvailable||connecting}/>
            <label className="dw-field">FTP user<input disabled={connecting} value={user} onChange={e=>onUser(e.target.value)} placeholder="anonymous" spellCheck={false} autoCapitalize="none"/></label>
            <AppSwitch label={CommandI18n.message('pair.7e8d98f6bc73',language)} checked={ownFtpPassword} disabled={connecting} onChange={v=>{setSeparateFtp(v);onFtpPassword(v?'':password);if(!v)onRememberFtp(rememberNetwork);}} hint={CommandI18n.message('pair.7e6b812e6dd1',language)}/>
            {ownFtpPassword&&<label className="dw-field">FTP password · optional<input disabled={connecting} type="password" value={ftpPassword} onChange={e=>onFtpPassword(e.target.value)} placeholder="FTP password" autoComplete="off"/></label>}
            {ownFtpPassword&&<AppSwitch label="Save FTP password securely" checked={rememberFtp} onChange={onRememberFtp} disabled={!credentialAvailable||connecting}/>}
          </details>
        </>}
        <CounterSettings language={language}/>
        <details className="cx-connection-options" onToggle={e=>{if(!e.currentTarget.open)setResetConfirm(false);}}><summary>{CommandI18n.message('pair.6682fa97a384',language)}</summary>
          {canTest&&<WorkspaceButton icon="refresh" onClick={onTest} disabled={!enabled||connecting}>{CommandI18n.message('pair.8fec60414ab1',language)}</WorkspaceButton>}
          <p className="dw-hint">{CommandI18n.message('pair.70716c7bef43',language)}</p>
          <WorkspaceButton onClick={copyDiagnostics}>{CommandI18n.message('pair.0ebd332bbccc',language)}</WorkspaceButton> <span role="status">{copyState}</span>
          {savedHost&&<div className="cx-connection-reset"><WorkspaceButton danger icon="trash" disabled={connecting} onClick={event=>setResetConfirm(event.currentTarget)}>Reset connection details…</WorkspaceButton></div>}
        </details>
      </section>
      <section hidden={activeSection!=='appearance'} className="cx-settings-section"><h3>Startup & appearance</h3><label className="dw-field">Start view<select aria-label="Start view" value={prefs.startPage} onChange={e=>onPreference('startPage',e.target.value)}>{modernStartPages(prefs.modules).map(id=><option key={id} value={id} disabled={!enabled&&!modernLocalPage(id)}>{modernPageName(id)}</option>)}</select></label><AppSwitch label="Reduce animations" checked={prefs.reducedMotion} onChange={v=>onPreference('reducedMotion',v)} hint="Use a quieter interface. The macOS reduced-motion setting is also respected."/>
        <label className="dw-field">{CommandI18n.message('pair.d831ca687f01',language)}<select value={prefs.dropMode||'confirm'} onChange={e=>onPreference('dropMode',e.target.value)}>
          <option value="confirm">{CommandI18n.message('pair.c2f7941cf07e',language)}</option>
          <option value="instant">{CommandI18n.message('pair.891a34151880',language)}</option>
        </select></label>
        <div className="cx-appearance-preview"><img src="assets/modern-logo.png" alt="" width="96"/><WorkspaceButton onClick={event=>window.CommandStartup?.preview(event.currentTarget)}>{CommandI18n.message('pair.858979166878',language)}</WorkspaceButton></div>
        <div className="cx-design-entry"><img src="./assets/design-editor-icon.svg" alt="" aria-hidden="true"/><div><strong>Theme editor</strong><p className="dw-hint">Choose a theme and preview colors, typography and density.</p></div><WorkspaceButton onClick={()=>{onClose();window.c64Desktop?.openDesignEditor?.();}}>Open theme editor</WorkspaceButton></div>
      </section>
      <div hidden={activeSection!=='appearance'}><CustomFontSettings language={language}/></div>
      <div hidden={activeSection!=='modules'}><CommandModuleSettings prefs={prefs} enabled={enabled} onPreference={onPreference}/></div>
      <div hidden={activeSection!=='help'} className="cx-settings-help">
        <section className="cx-settings-section">
          <h3>{CommandI18n.message('pair.fa8ab46a03c8',language)}</h3>
          <ManualActions chooseLanguage/>
        </section>
        {['win32','darwin'].includes(window.c64Desktop?.platform)&&<section className="cx-settings-section">
          <h3>Updates</h3>
          <AppSwitch label={CommandI18n.message('pair.4ca3c4c6e2af',language)} checked={prefs.updateCheck} onChange={v=>onPreference('updateCheck',v)} hint={CommandI18n.message('pair.526076f7a464',language)}/>
          <WorkspaceButton icon="refresh" onClick={()=>window.c64Desktop.showUpdates()}>Check for updates…</WorkspaceButton>
        </section>}
        <section className="cx-settings-section">
          <h3>{CommandI18n.message('pair.d792f1d7746d',language)}</h3>
          <WorkspaceButton icon="settings" onClick={()=>setWizard(true)}>{CommandI18n.message('pair.76366617312d',language)}</WorkspaceButton>
        </section>
        <section className="cx-settings-section">
          <h3>{CommandI18n.message('pair.0d7bab44a23e',language)}</h3>
          <dl className="cx-shortcut-list">
            <dt>{CommandI18n.text('Live keyboard')}</dt><dd><kbd>{NanoDiskKeys.shortcutLabel(NanoDiskKeys.appShortcuts.liveKeyboard,CommandI18n.language)}</kbd></dd>
            <dt>{CommandI18n.message('pair.ab232932c012',language)}</dt><dd><kbd>Esc</kbd></dd>
            <dt>{CommandI18n.message('pair.a3a6cecc7154',language)}</dt><dd><kbd>{NanoDiskKeys.shortcutLabel(NanoDiskKeys.appShortcuts.settings,CommandI18n.language)}</kbd></dd>
            {NAVIGATION.filter(page=>page.shortcut&&moduleOn(prefs.modules,page.id)).map(page=><React.Fragment key={page.id}><dt>{modernPageName(page.id)}</dt><dd><kbd>{modernShortcutText(page.id)}</kbd></dd></React.Fragment>)}
            {moduleOn(prefs.modules,'flip')&&['previous','next'].map(direction=><React.Fragment key={direction}><dt>{direction==='previous'?CommandI18n.message('pair.c8e9feaae75e',language):CommandI18n.message('pair.3ae0499dafd5',language)}</dt><dd><kbd>{NanoDiskKeys.shortcutLabel(readFlipShortcuts()[direction],language)}</kbd></dd></React.Fragment>)}
            {[
              ['Theme-Editor','Theme editor','Shift+KeyD'],['Vollbild','Full screen','Shift+KeyF'],
              ['Originalgröße','Actual size','Digit0'],['Vergrößern','Zoom in','Equal'],['Verkleinern','Zoom out','Minus'],
              ['Rückgängig','Undo','KeyZ'],['Wiederholen','Redo','Shift+KeyZ'],['Ausschneiden','Cut','KeyX'],['Kopieren','Copy','KeyC'],['Einfügen','Paste','KeyV'],['Alles auswählen','Select all','KeyA'],
            ].map(([de,en,key])=><React.Fragment key={key}><dt>{t(de,en)}</dt><dd><kbd>{key==='Equal'?(modernUsesControl?(language==='de'?'Strg++':'Ctrl++'):'⌘+'):NanoDiskKeys.shortcutLabel((modernUsesControl?'Control':'Meta')+'+'+key,language)}</kbd></dd></React.Fragment>)}
            {!modernUsesControl&&[
              ['Fenster schließen','Close window','Meta+KeyW'],['Fenster minimieren','Minimize window','Meta+KeyM'],['App ausblenden','Hide app','Meta+KeyH'],['Andere ausblenden','Hide others','Meta+Alt+KeyH'],['App beenden','Quit app','Meta+KeyQ'],
            ].map(([de,en,key])=><React.Fragment key={key}><dt>{t(de,en)}</dt><dd><kbd>{NanoDiskKeys.shortcutLabel(key,language)}</kbd></dd></React.Fragment>)}
          </dl>
        </section>
      </div>
    </div><footer className="c64-dialog-footer">
      {activeSection==='connection'&&enabled&&<WorkspaceButton primary icon="refresh" onClick={async()=>{setSaving(true);try{await onSave(chosenDevice.current,ownFtpPassword);}finally{setSaving(false);}}} disabled={!enabled||!host.trim()||connecting}>{connecting?'Connecting…':'Save & connect'}</WorkspaceButton>}
      {(activeSection==='appearance'||activeSection==='modules')&&<p className="dw-hint cx-grow">{CommandI18n.message('pair.037f731141e0',language)}</p>}
      <WorkspaceButton onClick={onClose}>Close</WorkspaceButton>
    </footer>
    {savedHost&&resetConfirm&&<CompactDecisionDialog title={CommandI18n.text('Reset the connection details?')}
      opener={resetConfirm} fallbackFocus=".cx-settings .cx-address-fields input" describedBy="connection-reset-message"
      danger confirmLabel={CommandI18n.message('pair.44a66f933169',language)} onCancel={()=>setResetConfirm(false)}
      onConfirm={()=>{onReset();setResetConfirm(false);setSeparateFtp(null);}}>
      <p id="connection-reset-message">{CommandI18n.message('pair.d41ca87eddb7',language)}</p>
    </CompactDecisionDialog>}
  </LargeWorkspaceDialog>;
}
