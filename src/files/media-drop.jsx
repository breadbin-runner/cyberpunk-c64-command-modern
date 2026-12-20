function DeckMediumArtwork({kind,file}) {
  const stem=file?.name.replace(/\.[^.]+$/,'')||'';
  if(kind==='empty')return <div className="deck-empty-art"><span className="deck-inbox-arrow">↓</span><i/></div>;
  if(kind==='disk')return <><img className="modern-media-art" src="assets/modern-disk.png" alt="" draggable={false}/><span className="modern-paper-label" data-literal="">{stem}</span></>;
  if(kind==='sid')return <><img className="modern-media-art deck-sid-art" src="assets/modern-sid.png" alt="" draggable={false}/><span className="deck-sid-label" data-literal="">{stem}</span></>;
  return <div className="deck-file-ticket"><div className="deck-file-mark">
    {kind==='prg'?<b>›_</b>:kind==='crt'?<span className="deck-rom-banks"><i/><i/><i/><i/></span>:<span className="deck-tracker-notes">♪ ♫</span>}
    </div><strong data-literal="">{kind.toUpperCase()}</strong><span className="deck-ticket-label" data-literal="">{stem}</span></div>;
}

function MediaDropArea({onOpenDevice,active=true,dropMode='confirm',connectionState,onConnect,onBrowseFiles,onInspectDisk,diskFlip,upload,ready,autostart,selectedFile,selectedPreviewKind,onPlaySelectedSid,incomingDisk,children}) {
  const dragKind=useWorkspaceDropGuide(active);
  const picker=useRef(null);
  const [preparedSelection,setSelection]=useState(null),[notice,setNotice]=useState('');
  const [reading,setReading]=useState(false);
  // The deck stays mounted when hidden. Show the incoming file even on the
  // first render, before the effect has begun reading and validating its bytes.
  const [resolvedIncoming,setResolvedIncoming]=useState(null);
  const pendingFile=incomingDisk&&incomingDisk!==resolvedIncoming?incomingDisk.file:null;
  const preparing=reading||Boolean(pendingFile);
  const selection=pendingFile?null:preparedSelection;
  const [showMount,setShowMount]=useState(false);
  useEffect(()=>{if(!active)setShowMount(false);},[active]);
  const [arrival,setArrival]=useState(0);
  useEffect(()=>{
    if(!arrival)return;
    if(!active){setArrival(0);return;}
    const done=setTimeout(()=>setArrival(0),400);
    return ()=>clearTimeout(done);
  },[active,arrival]);
  const [more,setMore]=useState(false);
  const [loadChoice,setLoadChoice]=useState(false),[runAfterLoad,setRunAfterLoad]=useState(true);
  const {disk:preparedDisk,origin:preparedOrigin,flipId:preparedFlipId}=selection||{};
  const file=pendingFile||selection?.file;
  const prepareSequence=useRef(0);
  const format=pendingFile?diskFileType(pendingFile.name):preparedDisk?.format;
  const kind=format?'disk':file?file.name.split('.').pop().toLowerCase():'empty';
  const typeNames={prg:['C64-Programm','C64 program'],crt:['Cartridge-Image','Cartridge image'],sid:['SID-Musik','SID music'],mod:['Tracker-Modul','Tracker module']};
  const typeLabel=format?format.toUpperCase()+' · '+CommandI18n.message('pair.a135c474f175'):typeNames[kind]?modernText(...typeNames[kind]):'';
  const prepare=async(incoming,origin=null,flipId=null)=>{
    const revision=++prepareSequence.current;
    const current=()=>revision===prepareSequence.current;
    setReading(true);
    try{
      const files=Array.from(typeof incoming==='function'?await incoming():incoming||[]);
      if(!current()||!files.length)return;
      if(files.every(item=>diskFileType(item.name))&&files.length>1){
        const added=await diskFlip.addFiles(files);if(current())setNotice(added?'Disks added to Disk Flip. Nothing has been mounted.':'Could not add disks. See Disk Flip for details.');return;
      }
      if(files.length===1&&/\.c64set$/i.test(files[0].name)){
        const loaded=await diskFlip.load(files[0]);if(current())setNotice(loaded?'Disk set ready to import.':'Could not load the disk set. See Disk Flip for details.');return;
      }
      if(files.length!==1||!/\.(prg|crt|sid|mod|d64|d71|d81)$/i.test(files[0].name))
        throw Error('Choose one PRG, CRT, SID, MOD or disk image; multiple disks go to Disk Flip.');
      const nextFile=files[0],diskFormat=diskFileType(nextFile.name);
      let disk=null;
      if(diskFormat){
        const bytes=new Uint8Array(await nextFile.arrayBuffer());
        if(!current())return;
        if(detectFormat(bytes.length)!==diskFormat)throw Error('The disk image does not match its D64, D71 or D81 file type.');
        disk={bytes,format:diskFormat,info:readDisk(bytes,diskFormat)};
      }
      // Preserve the actual bytes loaded from the Ultimate. The Workbench
      // uses reference identity to distinguish an original from edited data.
      if(disk&&origin?.source==='ultimate'&&!origin.bytes)origin={...origin,bytes:disk.bytes};
      const accepted={file:nextFile,disk,origin,flipId,revision};
      setShowMount(false);autostart.clear?.();
      setSelection(accepted);setArrival(revision);setLoadChoice(false);setNotice('');
      return accepted;
    }catch(error){if(current())setNotice(error.message);}
    finally{if(current()){setReading(false);setResolvedIncoming(incomingDisk);}}
  };
  useEffect(()=>{
    if(!incomingDisk)return;
    setSelection(null);setNotice('');setLoadChoice(false);setShowMount(false);autostart.clear?.();
    prepare([incomingDisk.file],incomingDisk.origin,incomingDisk.flipId);
  },[incomingDisk]);
  const start=async(selection)=>{
    if(!selection?.file||!ready||autostart.busy||diskFlip.busy)return;
    const {file:mediaFile,disk,origin,flipId}=selection;
    setShowMount(false);
    if(disk){
      if(!firstStartableEntry(disk.info)){setLoadChoice(true);setNotice('');return;}
      autostart.start({bytes:disk.bytes,format:disk.format,diskInfo:disk.info,drive:diskFlip.drive,origin,flipId,filename:mediaFile.name});
      return;
    }
    const kind=mediaFile.name.split('.').pop().toLowerCase();
    const route={prg:'run_prg',crt:'run_crt',sid:'sidplay',mod:'modplay'}[kind];
    setNotice('');
    const startRevision=prepareSequence.current;
    const accepted=await upload(mediaFile,'/v1/runners:'+route,kind.toUpperCase());
    if(startRevision!==prepareSequence.current)return;
    setNotice(accepted?`${kind.toUpperCase()} · ${mediaFile.name}: ${CommandI18n.text('Sent to Ultimate.')}`:CommandI18n.text('Transfer failed. Check the status message.'));
  };
  const drop=async event=>{
    event.preventDefault();event.stopPropagation();if(!active||workspaceModalOpen())return;
    const instant=dropMode==='instant'&&workspaceDragKind(event.dataTransfer)==='files';
    try{
      const transfer=event.dataTransfer;
      const selection=await prepare(()=>workspaceDroppedFiles(transfer));
      if(instant&&selection&&selection.revision===prepareSequence.current){
        if(!ready)setNotice(CommandI18n.message('pair.f0c1f14cf669'));
        else await start(selection);
      }
    }catch(error){setNotice(error.message);}
  };
  const mountOnly=()=>{
    if(file&&preparedDisk&&!diskFlip.busy&&!autostart.busy){
      autostart.clear?.();setNotice('');setShowMount(true);
      if(preparedFlipId&&diskFlip.items.some(item=>item.id===preparedFlipId))diskFlip.mount(preparedFlipId);
      else diskFlip.mountCurrent(preparedDisk.bytes,preparedDisk.format,file.name.replace(/\.(d64|d71|d81)$/i,''),preparedOrigin);
    }
  };
  const action= !file?'Start':format?'Mount and start':/\.(sid|mod)$/i.test(file.name)?'Play':'Start';
  const canStart=Boolean(file&&ready&&!preparing&&!autostart.busy&&!diskFlip.busy);
  const canInspect=Boolean(format&&onInspectDisk&&!preparing);
  const needsConnection=file&&!format&&kind!=='sid'&&connectionState==='OFFLINE';
  return <div className={dragKind?'dw-media-drop is-dragging':'dw-media-drop'} data-arriving={Boolean(arrival)} onDragOver={event=>workspaceAllowDrop(event)} onDrop={drop}>
    <div className="studio-deck">
    <div className="dw-media-card">
      <div className="modern-deck-top"><h1>{CommandI18n.message('pair.fc1a782d4048')}</h1><span className="modern-file-formats">D64 · D71 · D81 · PRG · CRT · SID · MOD</span></div>
      <div className="modern-media-hero" data-medium={kind} aria-busy={preparing}>
        <div className="modern-media-figure" key={selection?.revision||0} data-kind={kind} aria-hidden="true">
          <DeckMediumArtwork kind={kind} file={file}/>
        </div>
        <div className="modern-media-body">
          <div className="dw-media-selection" aria-live="polite" aria-atomic="true">
            <strong data-literal="">{file?.name||CommandI18n.message('pair.afe49f372f54')}</strong>
            <ExpandHint name={file?.name}/>
            <p>{pendingFile?CommandI18n.text('Opening disk…'):<>{format&&diskFlip.items.length>0?modernText('Vorbereitet · ','Prepared · '):''}{file?typeLabel+' · '+formatWorkspaceBytes(file.size):CommandI18n.message('pair.4cd2031292b3')}</>}</p>
          </div>
          {dropMode==='instant'&&<span className="dw-hint">{CommandI18n.message('pair.d25926518af7')}</span>}
          <div className="dw-media-pick"><WorkspaceButton icon="folder" primary={!file} onClick={()=>picker.current?.click()}>{CommandI18n.message('pair.745d31a54255')}</WorkspaceButton>{onBrowseFiles&&<WorkspaceButton icon="device" onClick={onBrowseFiles}>{CommandI18n.message('pair.d47e0ad1ef1f')}</WorkspaceButton>}</div>
        </div>
      </div>
      <input ref={picker} type="file" multiple accept=".prg,.crt,.sid,.mod,.d64,.d71,.d81,.c64set" hidden onChange={event=>{prepare(Array.from(event.target.files));event.target.value='';}}/>
      <div className="dw-media-actions" key={selection?.revision||0} data-selected={Boolean(file)}>
        {needsConnection?<div className="dw-deck-connect"><p className="dw-hint">{CommandI18n.message('pair.3073b5a14530')}</p><WorkspaceButton icon="device" primary onClick={onConnect}>{CommandI18n.message('pair.fba65787f9f6')}</WorkspaceButton></div>:
          <WorkspaceButton icon="play" primary={canStart} onClick={()=>start(selection)} disabled={!canStart}>{CommandI18n.text(action)}</WorkspaceButton>}
        {format&&<WorkspaceButton icon="disk" onClick={mountOnly} disabled={preparing||!ready||diskFlip.busy||autostart.busy}>{CommandI18n.text('Mount only')}</WorkspaceButton>}
        {format&&onInspectDisk&&<WorkspaceButton icon="view" primary={canInspect&&!canStart} disabled={!canInspect} onClick={()=>onInspectDisk(file,preparedOrigin)}>{CommandI18n.message('pair.0b39c64b7b67')}</WorkspaceButton>}
        {format&&<label className="dw-field">{CommandI18n.text('Drive')}<select value={diskFlip.drive} onChange={event=>diskFlip.setDrive(event.target.value)} disabled={diskFlip.busy}><option value="a">A</option><option value="b">B</option></select></label>}
      </div>
    </div>
    <figure className="studio-deck-art">
      <div className="studio-photo-crop"><img className="studio-keyboard-photo" src="assets/originals/c64-keyboard.webp" alt={CommandI18n.message('pair.fba0b5b730ab')}/></div>
      <img className="studio-paper-disk" src="assets/originals/disk.webp" alt={CommandI18n.message('pair.eea5ba75efc2')}/>
      {onOpenDevice&&<button type="button" className="studio-device-link" onClick={onOpenDevice}><WorkspaceIcon name="device"/>{modernPageName('remote')} →</button>}
    </figure>
    </div>
    {file&&/\.sid$/i.test(file.name)&&<LocalSidPlayer active={active} tuneTitle={file.name} key={file.name+':'+file.size+':'+file.lastModified} getBytes={async()=>new Uint8Array(await file.arrayBuffer())}/>}
    {loadChoice&&preparedDisk&&<div className="dw-notice dw-load-choice" role="group" aria-label="Alternative disk start">
      <strong>No automatic starter detected</strong><p>This disk may use a special directory. Try loading it directly from the C64 drive.</p>
      <p>The C64 will restart. Unsaved C64 work will be lost.</p><code>{`LOAD"*",${Number(diskFlip.driveInfo?.bus_id)||8},1`}</code>
      <label className="dw-load-run"><input type="checkbox" checked={runAfterLoad} onChange={event=>setRunAfterLoad(event.target.checked)}/>Send RUN after loading</label>
      <div className="dw-toolbar"><WorkspaceButton primary icon="play" disabled={autostart.busy||diskFlip.busy||!ready} onClick={()=>{setLoadChoice(false);autostart.start({bytes:preparedDisk.bytes,format:preparedDisk.format,diskInfo:preparedDisk.info,drive:diskFlip.drive,origin:preparedOrigin,flipId:preparedFlipId,filename:file.name,method:'load-first',runAfterLoad});}}>Start through LOAD</WorkspaceButton><WorkspaceButton icon="disk" disabled={autostart.busy||diskFlip.busy||!ready} onClick={()=>{setLoadChoice(false);mountOnly();}}>Mount only</WorkspaceButton><WorkspaceButton onClick={()=>setLoadChoice(false)}>Cancel</WorkspaceButton></div>
    </div>}
    {!pendingFile&&notice&&<p className="dw-notice" role="status">{CommandI18n.text(notice)}</p>}
    {!pendingFile&&showMount&&format&&diskFlip.notice&&<p className="dw-notice" role="status">{CommandI18n.text(diskFlip.notice)}</p>}
    {!pendingFile&&(!file||format)&&<DiskAutostartNotice model={autostart}/>}
    <button type="button" className="dw-media-more" aria-expanded={more} onClick={()=>setMore(v=>!v)}>{more?'▾':'▸'} {CommandI18n.text('From Disk Workbench')}</button>
    {more&&<div className="dw-media-workbench"><p>{selectedFile?.entry?.name||CommandI18n.text('No file selected in Disk Workbench.')}</p><div className="dw-toolbar"><WorkspaceButton icon="play" onClick={()=>selectedFile&&upload(new File([selectedFile.data],`${selectedFile.entry.name||'program'}.prg`),'/v1/runners:run_prg','PRG START')} disabled={!ready||selectedFile?.entry?.type!=='PRG'}>{CommandI18n.text('Start selected PRG')}</WorkspaceButton><WorkspaceButton icon="play" onClick={onPlaySelectedSid} disabled={!ready||selectedPreviewKind!=='sid'}>{CommandI18n.text('Play selected SID')}</WorkspaceButton></div></div>}
    {children}
  </div>;
}
