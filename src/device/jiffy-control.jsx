function jiffyIssue(issue) {
  if (!issue) return '';
  const messages={
    JIFFY_FTP:['Die ROM-Dateien sind über FTP nicht erreichbar. Prüfe die FTP-Zugangsdaten in den Einstellungen.','The ROM files cannot be reached over FTP. Check the FTP credentials in Settings.'],
    JIFFY_CONNECTION:['Der Ultimate antwortet nicht. Prüfe Adresse, Passwort und Verbindung.','The Ultimate is not responding. Check the address, password and connection.'],
    JIFFY_DEVICE:['Der verbundene Ultimate hat gewechselt. Prüfe den Status erneut.','The connected Ultimate has changed. Check its status again.'],
    JIFFY_VERIFY:['Der Ultimate hat die Änderung nicht bestätigt. Prüfe den Gerätestatus.','The Ultimate did not confirm the change. Check its status.'],
    'missing-roms':['Die Original-ROMs für C64 und Laufwerk fehlen.','The original C64 and drive ROMs are missing.'],
    'missing-kernal':['Das JiffyDOS-ROM für den C64 fehlt noch.','The JiffyDOS ROM for the C64 is still missing.'],
    'missing-drive':['Das JiffyDOS-ROM für das 1541-Laufwerk fehlt noch.','The JiffyDOS ROM for the 1541 drive is still missing.'],
    'unsupported-device':['JiffyDOS benötigt einen kompatiblen C64 Ultimate.','JiffyDOS requires a compatible C64 Ultimate.'],
    'unsupported-config':['Die Firmware bietet die benötigte ROM-Auswahl nicht an.','This firmware does not offer the required ROM settings.'],
    'unknown-kernal':['Das aktuelle C64-ROM konnte nicht bestimmt werden. Zum BASIC-Startbildschirm wechseln und Status erneut prüfen.','The current C64 ROM could not be identified. Return to the BASIC startup screen and check the status again.'],
    'unknown-drive':['Das aktuelle Laufwerks-ROM konnte nicht bestimmt werden.','The current drive ROM could not be identified.'],
    'no-restore':['Die vorherige ROM-Auswahl muss für die Rückstellung verfügbar sein.','The previous ROM selection must be available to restore it.'],
    'device-changed':['Der verbundene Ultimate hat gewechselt. Prüfe den Status erneut.','The connected Ultimate has changed. Check its status again.'],
    'stale-selection':['Die ROM-Auswahl am Gerät hat sich geändert. Prüfe den Status erneut.','The ROM selection on the device changed. Check its status again.'],
    'verify-failed':['Der Ultimate hat den ROM-Wechsel nicht bestätigt. Prüfe den Gerätestatus.','The Ultimate did not confirm the ROM change. Check its status.'],
    'rollback-pending':['Die Rückstellung ist noch offen. Stelle die Verbindung zum selben Ultimate wieder her.','Restoration is pending. Reconnect to the same Ultimate.'],
    'transfer-failed':['Übertragung fehlgeschlagen. Prüfe die FTP-Verbindung in den Einstellungen.','Transfer failed. Check the FTP connection in Settings.'],
    JIFFY_FILES:['Wähle das Original-ZIP oder die BIN-/ROM-Dateien.','Choose the original ZIP or BIN/ROM files.'],
    JIFFY_LIMIT:['Wähle höchstens 32 Dateien mit insgesamt bis zu 32 MiB.','Choose up to 32 files totalling up to 32 MiB.'],
    JIFFY_ZIP:['Das ZIP konnte nicht gelesen werden. Entpacke es und wähle die ROM-Dateien.','The ZIP could not be read. Extract it and choose the ROM files.'],
    JIFFY_ROM:['Kein passendes JiffyDOS-ROM erkannt. Wähle die Originaldateien für den C64 oder das 1541-II-Laufwerk.','No matching JiffyDOS ROM was found. Choose the original files for the C64 or 1541-II drive.'],
    JIFFY_CONFLICT:['Mehrere ROMs passen zum selben Gerät. Wähle nur die gewünschte Version.','Several ROMs match the same device. Choose one version.']
  };
  return messages[issue.code] ? modernText(...messages[issue.code]) : issue.error || issue.message || '';
}

function JiffyDialog({mode,busy,feedback,snapshot,onFiles,onCancel,onSwitch}) {
  const input=useRef(null);
  const [over,setOver]=useState(false);
  const setup=mode==='import',enable=mode==='enable',recover=!setup&&!enable&&snapshot?.reason==='rollback-pending';
  const title=setup ? CommandI18n.message('pair.68aa441e3703') :
    recover ? CommandI18n.message('pair.576c97263acd') :
    enable ? CommandI18n.message('pair.5382e856dc08') : CommandI18n.message('pair.aaacf2d82f76');
  function allowDrop(event) {
    if(!Array.from(event.dataTransfer.types).includes('Files'))return;
    event.preventDefault();event.stopPropagation();
    event.dataTransfer.dropEffect=busy?'none':'copy';
    if(!busy)setOver(true);
  }
  const target=recover?snapshot?.recovery:enable?snapshot?.targets:snapshot?.originals;
  const confirmLabel=recover?CommandI18n.message('pair.79b58d3c8754'):enable?
    CommandI18n.message('pair.7749b0b77012'):CommandI18n.message('pair.14af25c38c42');
  return <CompactDecisionDialog key={mode} title={title} className="jiffy-dialog" describedBy="jiffy-dialog-description"
    busy={busy} onCancel={onCancel} danger confirmLabel={setup?null:confirmLabel} onConfirm={onSwitch}>
    {setup?<React.Fragment>
      <p id="jiffy-dialog-description">{CommandI18n.message('pair.a54526bafb08')}</p>
      <div className={'jiffy-drop'+(over?' is-over':'')} onDragEnter={allowDrop} onDragOver={allowDrop}
        onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOver(false);}}
        onDrop={e=>{e.preventDefault();e.stopPropagation();setOver(false);if(!busy)onFiles(e.dataTransfer.files);}}>
        <span>{CommandI18n.message('pair.25feb097a932')}</span>
        <input ref={input} type="file" multiple accept=".zip,.bin,.rom" hidden
          onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(files.length)onFiles(files);}}/>
        <button type="button" className="c64-btn c64-btn-primary" data-dialog-start disabled={busy} onClick={()=>input.current.click()}>{CommandI18n.message('pair.1b6adc604234')}</button>
      </div>
      {snapshot?.reason&&snapshot.reason!=='missing-roms'&&<p role="status" className="jiffy-target">{jiffyIssue({code:snapshot.reason})}</p>}
    </React.Fragment>:<React.Fragment>
      <p id="jiffy-dialog-description">{CommandI18n.message('pair.f108911ed238')}</p>
      <p className="jiffy-target">{enable?CommandI18n.message('pair.22966e78f64e'):CommandI18n.message('pair.d4a610c7a9a2')}</p>
      {target&&<dl className="jiffy-roms"><dt>C64</dt><dd>{target.kernal||CommandI18n.message('pair.9ef2415c821b')}</dd>
        {(target.drives||[]).map(d=><React.Fragment key={d.id}><dt>{CommandI18n.message('pair.e27bb7874625')+' '+(d.bus??d.id?.toUpperCase())}</dt><dd>{d.rom}</dd></React.Fragment>)}</dl>}
    </React.Fragment>}
    {feedback&&<p role="alert" className="jiffy-error">{feedback}</p>}
    {busy&&<p role="status">{setup?CommandI18n.message('pair.68fc3015f0f4'):CommandI18n.message('pair.0550f84c01d3')}</p>}
  </CompactDecisionDialog>;
}

function JiffyControl({host,password,ftpUser,ftpPassword,online,available}) {
  const [snapshot,setSnapshot]=useState(null),[mode,setMode]=useState(null),[busy,setBusy]=useState(false),[issue,setIssue]=useState(null);
  const epoch=useRef(0),locked=useRef(false),mainButton=useRef(null);
  const bridge=window.c64Desktop?.jiffy;
  const request=async(action,extra={})=>{
    const result=await bridge(action,{host,password,ftpUser,ftpPassword,language:CommandI18n.language,...extra});
    if(!result?.ok)throw result||Error(CommandI18n.message('pair.462be775a47b'));
    return result;
  };
  async function refresh() {
    const current=epoch.current;
    setIssue(null);setSnapshot(null);
    try{
      const next=await request('status');
      if(epoch.current===current)setSnapshot(next);
    }catch(error){if(epoch.current===current){setSnapshot({state:'unknown'});setIssue(error);}}
  }
  useEffect(()=>{
    epoch.current++;locked.current=false;setBusy(false);setMode(null);setSnapshot(null);setIssue(null);
    if(bridge&&online)void refresh();
    return ()=>{epoch.current++;};
  },[online,host,password,ftpUser,ftpPassword,bridge]);
  const state=snapshot?.state;
  const next=snapshot?.nextAction===undefined?({unconfigured:'import',off:'enable',on:'disable'}[state]):snapshot.nextAction;
  const reason=snapshot?.reason && jiffyIssue({code:snapshot.reason});
  const labels={import:CommandI18n.message('pair.5405ebf51277'),enable:CommandI18n.message('pair.a200e0aa7afa'),disable:snapshot?.reason==='rollback-pending'?CommandI18n.message('pair.bbbd204f3303'):CommandI18n.message('pair.364b0b46b17f')};
  const states={
    unconfigured:CommandI18n.message('pair.0372d1226e30'),off:CommandI18n.message('pair.081b1eb262a7'),on:CommandI18n.message('pair.47dfe6fc7df4'),
    partial:CommandI18n.message('pair.9576f498ac92'),unknown:CommandI18n.message('pair.5a32abf62df9')
  };
  const status=!online?CommandI18n.message('pair.e774b0126448'):!bridge?CommandI18n.message('pair.ba0585773ca3'):
    !snapshot?CommandI18n.message('pair.062c71b0279e'):states[state]||states.unknown;
  function close() {
    setMode(null);setIssue(null);requestAnimationFrame(()=>mainButton.current?.focus({preventScroll:true}));
  }
  function choose(action) {
    if(!available||locked.current)return;
    if(!labels[action]){void refresh();return;}
    setIssue(null);setMode(action);
  }
  async function perform(action,files) {
    if(!available||!bridge||locked.current||action!==mode)return;
    const current=epoch.current;
    locked.current=true;setIssue(null);setBusy(true);
    try{
      const extra={deviceId:snapshot?.deviceId,revision:snapshot?.revision};
      if(action==='import'){
        const selected=Array.from(files||[]);
        if(!selected.length||selected.some(f=>!/[.](zip|rom|bin)$/i.test(f.name)))throw {code:'JIFFY_FILES'};
        if(selected.length>32||selected.reduce((n,f)=>n+f.size,0)>32*1024*1024)throw {code:'JIFFY_LIMIT'};
        extra.files=await Promise.all(selected.map(async f=>({name:f.name,bytes:new Uint8Array(await f.arrayBuffer())})));
        if(current!==epoch.current)return;
      }
      const result=await request(action,extra);
      if(current!==epoch.current)return;
      setSnapshot(result);
      if(action==='import'&&['missing-roms','missing-kernal','missing-drive'].includes(result.reason))setMode('import');
      else if(action==='import'&&result.canEnable!==false&&(result.nextAction==='enable'||(result.nextAction===undefined&&result.state==='off')))setMode('enable');
      else close();
    }catch(error){
      if(current!==epoch.current)return;
      if(action!=='import'){
        setMode(null);
        try{const latest=await request('status');if(current!==epoch.current)return;setSnapshot(latest);}
        catch{if(current!==epoch.current)return;setSnapshot({state:'unknown'});}
      }
      setIssue(error);
    }finally{if(current===epoch.current){locked.current=false;setBusy(false);}}
  }
  return <section className="jiffy-control" aria-label="JiffyDOS">
    <div className="jiffy-summary"><h3>JiffyDOS</h3><span role="status" className="jiffy-status" data-state={state}>{status}</span></div>
    {online&&bridge&&<div className="jiffy-actions"><button ref={mainButton} type="button" className="c64-btn" disabled={!available||busy||!snapshot}
      onClick={()=>choose(next)}>{labels[next]||CommandI18n.message('pair.a7052b05f330')}</button>
      {state==='partial'&&snapshot.canImport&&next!=='import'&&<button type="button" className="c64-btn" disabled={!available||busy} onClick={()=>choose('import')}>{CommandI18n.message('pair.5cbefde0123e')}</button>}
      {state==='partial'&&snapshot.canDisable&&next!=='disable'&&<button type="button" className="c64-btn" disabled={!available||busy} onClick={()=>choose('disable')}>{labels.disable}</button>}
    </div>}
    {online&&!mode&&!issue&&reason&&snapshot.reason!=='missing-roms'&&<p className="jiffy-target">{reason}</p>}
    {online&&!mode&&issue&&<p role="alert" className="jiffy-error">{jiffyIssue(issue)}</p>}
    {online&&mode&&<JiffyDialog mode={mode} busy={busy||!available} snapshot={snapshot} feedback={jiffyIssue(issue)}
      onFiles={files=>perform('import',files)} onCancel={close} onSwitch={()=>perform(mode)}/>}
  </section>;
}
