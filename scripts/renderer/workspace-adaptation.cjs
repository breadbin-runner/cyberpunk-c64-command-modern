'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=function adaptWorkspace(input){
  let source=input;
  const replace=(before,after)=>{assert.equal(source.split(before).length-1,1,`Workspace anchor must be unique: ${before.slice(0,100)}`);source=source.replace(before,after);};
  // Uploads have a progress-based timeout in the FTP service. A second,
  // fixed renderer deadline would cancel even a continuously advancing file.
  replace('route === "/upload" ? 120000 : 30000','route === "/upload" ? null : 30000');
  replace('const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);',
    'const timer = timeoutMs === null ? null : setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);');
  replace('function UltimateFileManager({\n  onMessage,','function UltimateFileManager({\n  onPrepareDisk,\n  onAddDiskToSet,\n  diskFlipBusy = false,\n  onMessage,');
  replace('  const fileManagerOnline = connection?.state === "ONLINE";',`  const [searchText,setSearchText]=useState("");
  const [sortOrder,setSortOrder]=useState("name");
  const [fmDrive,setFmDrive]=useState("a");
  const [localQueue,setLocalQueue]=useState([]);
  const [selectedQueue,setSelectedQueue]=useState([]);
  const [showLocalPane,setShowLocalPane]=useState(false);
  const visibleEntries=entries.filter(entry=>entry.name.toLowerCase().includes(searchText.toLowerCase())).sort((a,b)=>{
    if(sortOrder==='date'){
      if(Boolean(a.modifiedAt)!==Boolean(b.modifiedAt))return a.modifiedAt?-1:1;
      if(a.modifiedAt&&b.modifiedAt){const order=b.modifiedAt.localeCompare(a.modifiedAt);if(order)return order;}
    }
    if(Boolean(a.directory)!==Boolean(b.directory))return a.directory?-1:1;
    if(sortOrder==='size'&&!a.directory)return (b.size||0)-(a.size||0)||a.name.localeCompare(b.name,undefined,{numeric:true});
    if(sortOrder==='type'&&!a.directory){const type=a.name.split('.').pop().localeCompare(b.name.split('.').pop());if(type)return type;}
    return a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'});
  });
  const fileManagerOnline = connection?.state === "ONLINE";`);
  {
    const uploadStart=source.indexOf('  const upload = async (file) => {',source.indexOf('function UltimateFileManager('));
    const uploadEnd=source.indexOf('  const createFolder = async () => {',uploadStart);
    assert.ok(uploadStart>0&&uploadEnd>uploadStart,'FTP upload controller missing');
    source=source.slice(0,uploadStart)+fs.readFileSync(path.join(__dirname,'../../src/files/file-manager-upload-controller.jsx'),'utf8')+source.slice(uploadEnd);
  }
  {
    const start=source.indexOf('  const download = async () => {',source.indexOf('function UltimateFileManager('));
    const end=source.indexOf('  const openDisk = async () => {',start);
    assert.ok(start>0&&end>start,'Download queue anchor missing');
    source=source.slice(0,start)+"  const download=()=>{if(selected&&!selected.directory)queueDownloads([selected]);};\n"+source.slice(end);
  }
  replace('setPath(result.path); setEntries(result.entries || []); setSelected(null); setNewName("");',
    'if(result.path!==path)setSearchText(""); setPath(result.path); setEntries(result.entries || []); setSelected(null); setNewName("");');
  replace('if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);',
    `if (!response.ok) {
        const detail = body.error || \`HTTP \${response.status}\`;
        const hint = body.hint ? CommandI18n.text(body.hint) : "";
        const error = new Error(hint ? hint + " (" + detail + ")" : detail);
        error.status = response.status;
        throw error;
      }`);

  // Keep existing write/reset route, adding an explicitly separate non-reset path.
  replace('    if (!startTarget) return;\n    const activity =',`    if (!startTarget || busy || !fileManagerOnline || startTarget.configKey !== latestConfigKey.current) return;
    if (startTarget.reset === false) {
      setBusy(true); setNotice("");
      const activity=onSystemAnimation?.('disk',{detail:'MOUNTING IMAGE · NO RESET'});
      try {
        const result=await mountFlipDisk({item:{id:crypto.randomUUID(),source:'ultimate',name:startTarget.name,host:ftpHost,path:startTarget.path},drive:startTarget.drive||'a',host:ftpHost,password:appSessionStorage.getItem('c64u-rest-password')||''});
        const status = result.warning || 'Image mounted read-only. No reset sent.';
        setStartTarget(null);setActionStatus(status);onMessage(status);activity?.finish(true,result.warning || 'IMAGE MOUNTED · NO RESET');
      }catch(error){setNotice(error.message);activity?.finish(false,error.message);}finally{setBusy(false);}
      return;
    }
    const activity =`);
  replace('`${restHost}/v1/drives/a:mount?image=${encodeURIComponent(imagePath)}`','`${restHost}${startTarget.drive === "b" ? "/v1/drives/b:mount" : "/v1/drives/a:mount"}?image=${encodeURIComponent(imagePath)}`');
  replace('detail: `MOUNTING ${startTarget.name.toUpperCase()} IN DRIVE A`','detail: `MOUNTING ${startTarget.name.toUpperCase()} IN DRIVE ${(startTarget.drive || "a").toUpperCase()}`');
  replace('onMessage(`Image started: ${startTarget.name} mounted in drive A and C64 reset.`);',
    'const status = `Image started: ${startTarget.name} mounted in drive ${(startTarget.drive || "a").toUpperCase()} and C64 reset.`;\n      setActionStatus(status); onMessage(status);');
  replace('const imagePath = join(path, startTarget.name);','const imagePath = startTarget.path;');
  replace('    if (!launchTarget) return;','    if (!launchTarget || busy || !fileManagerOnline || launchTarget.configKey !== latestConfigKey.current) return;');
  replace('encodeURIComponent(join(path, launchTarget.name))}`, { method: "PUT",',
    'encodeURIComponent(launchTarget.path)}`, { method: "PUT", sidFtp: ext === "sid" ? configHeader()["X-U64-Config"] : undefined,');
  replace('onMessage(`${routes[ext][1]}: ${launchTarget.name}`);',
    'const status = `Sent to the Ultimate: ${launchTarget.name}`;\n      setActionStatus(status); onMessage(status);');
  replace('  const selectedExtension = selected?.name?.split(".").pop().toLowerCase();\n  const selectedLaunchLabel = selectedExtension === "prg" ? "▶ START PRG" : selectedExtension === "crt" ? "🎮 START CRT" : selectedExtension === "sid" ? "♫ PLAY SID" : null;',`  const launchExtension = launchTarget?.name.split(".").pop().toLowerCase();
  const launchLabel = launchExtension === "sid" ? "Play SID" : "Start program";
  const [actionStatus, setActionStatus] = useState("");
  const actionDialog = useRef(null);
  const actionDialogOpen = startTarget?.configKey === configKey || launchTarget?.configKey === configKey;
  useEffect(() => {
    if (!actionDialogOpen) return;
    const trigger = document.activeElement;
    actionDialog.current?.querySelector("button")?.focus();
    return () => { if (trigger?.isConnected && !trigger.disabled) trigger.focus(); };
  }, [actionDialogOpen]);
  const closeFileAction = () => {
    if (busy) return;
    setStartTarget(null);
    setLaunchTarget(null);
  };
  const fileActionKeys = event => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeFileAction();
    }
    if (event.key === "Tab") {
      const controls = actionDialog.current?.querySelectorAll("button:not(:disabled), select:not(:disabled)");
      const boundary = event.shiftKey ? controls?.[0] : controls?.[controls.length - 1];
      if (!boundary || document.activeElement === boundary) {
        event.preventDefault();
        (event.shiftKey ? controls?.[controls.length - 1] : controls?.[0])?.focus();
      }
    }
  };
  const latestManagerActive=useRef(active);latestManagerActive.current=active;
  const startRemoteDisk = async (entry,remotePath) => {
    if(busy||!fileManagerOnline||!diskFileType(entry?.name)||typeof onPrepareDisk!=='function')return;
    const key=configKey;setBusy(true);setNotice('');setActionStatus('');
    try {
      const blob=await fetchData((bridgeUrl.endsWith('/')?bridgeUrl.slice(0,-1):bridgeUrl)+'/download?path='+encodeURIComponent(remotePath),{headers:configHeader()},readBridgeDownload,120000);
      if(key!==latestConfigKey.current||!latestManagerActive.current)return;
      onPrepareDisk(new File([blob],entry.name,{type:'application/octet-stream'}),{source:'ultimate',path:remotePath,host:ftpHost});
    }catch(error){if(key===latestConfigKey.current&&latestManagerActive.current)setNotice(CommandI18n.text('Could not prepare the disk:')+' '+error.message);}finally{setBusy(false);}
  };
  const primaryFileAction = (entry, remotePath) => {
    const target = { name: entry.name, path: remotePath, configKey };
    const disabled = busy || !fileManagerOnline || (!globalSearchActive && selectedRemoteEntries.length > 1);
    const folder=remotePath.slice(0,remotePath.lastIndexOf('/'))||'/';
    if (entry.directory) {
      const open=<WorkspaceButton icon="folder" aria-label="Open folder" onClick={() => load(remotePath)} disabled={disabled}>Open</WorkspaceButton>;
      if(!choosingDownloads||!window.c64Desktop?.downloadFolder)return open;
      return <>{open}<WorkspaceButton icon="download" aria-label="Download folder" title="Download folder" onClick={()=>queueFolderDownload(entry,folder)} disabled={disabled}>Download</WorkspaceButton></>;
    }
    if (choosingDownloads) {
      return <WorkspaceButton primary icon="download" onClick={()=>queueDownloads([entry],folder)} disabled={disabled}>Download</WorkspaceButton>;
    }
    if (diskFileType(entry.name)) {
      return <>
        <WorkspaceButton icon="play" aria-label="Start…" onClick={()=>startRemoteDisk(entry,remotePath)} disabled={disabled}>{CommandI18n.language==='de'?'Start':'Start…'}</WorkspaceButton>
        <WorkspaceButton icon="disk" onClick={() => { setNotice(""); setActionStatus(""); setStartTarget({...target, drive: fmDrive, reset: false}); }} disabled={disabled} title="Mount · no reset">Mount</WorkspaceButton>
      </>;
    }
    const extension = /\\.(prg|crt|sid)$/i.exec(entry.name)?.[1].toLowerCase();
    if (extension) {
      return <WorkspaceButton icon="play" onClick={() => { setNotice(""); setActionStatus(""); setLaunchTarget(target); }} disabled={disabled}>{extension === "sid" ? "Play SID" : "Start"}</WorkspaceButton>;
    }
    return <WorkspaceButton icon="download" title="Save to computer" onClick={()=>queueDownloads([entry],folder)} disabled={disabled}>Download</WorkspaceButton>;
  };`);
  replace('{selectedLaunchLabel}</div><div className="c64-dialog-body">Start “{launchTarget.name}” on the Ultimate? {selectedExtension !== "sid"', '{launchLabel}</div><div className="c64-dialog-body">Start “{launchTarget.name}” on the Ultimate? {launchExtension !== "sid"');
  replace('onClick={launchSelectedFile}>START</PixelButton>','onClick={launchSelectedFile} disabled={busy}>{launchExtension === "sid" ? "Play SID" : "Start"}</PixelButton>');
  const start=source.indexOf('  return <div className="c64-panel" style={{ marginTop: "var(--sp-16)" }}>\n',source.indexOf('function UltimateFileManager('));
  const end=source.indexOf('    {deleteTarget &&',start);
  assert.ok(start>0&&end>start,'File Manager view anchors missing');
  source=source.slice(0,start)+'  '+fs.readFileSync(path.join(__dirname,'../../src/files/file-manager-view.jsx'),'utf8')+'\n'+source.slice(end);
  replace('<div className="c64-dialog-header">▶ START IMAGE</div><div className="c64-dialog-body">Mount “{startTarget.name}” in drive A and reset the C64?</div>',
    `<div className="c64-dialog-header">{startTarget.reset === false ? "MOUNT · NO RESET" : "MOUNT & RESET"}</div>
      <div className="c64-dialog-body">
        {startTarget.name}
        <p className="dw-remote-target-path">{startTarget.path}</p>
        <label className="dw-field">TARGET DRIVE<select aria-label="TARGET DRIVE" value={startTarget.drive} disabled={busy} onChange={event=>setStartTarget({...startTarget,drive:event.target.value})}>
          <option value="a">Drive A</option><option value="b">Drive B</option>
        </select></label>
        <p>{startTarget.reset === false ? "The image will be mounted read-only. The C64 keeps running." : "This also resets the C64. Unsaved work on the C64 may be lost."}</p>
        {notice&&<p className="dw-notice is-error" role="alert">{notice}</p>}
      </div>`);
  replace('onClick={startImage}>START</PixelButton>','onClick={startImage} disabled={busy}>{startTarget.reset === false ? "MOUNT" : "MOUNT & RESET"}</PixelButton>');
  replace('{startTarget && <div className="c64-dialog-backdrop" onClick={() => setStartTarget(null)}><div className="c64-dialog"',
    '{startTarget?.configKey === configKey && <div className="c64-dialog-backdrop" onClick={closeFileAction}><div className="c64-dialog" ref={actionDialog} onKeyDown={fileActionKeys} role="dialog" aria-modal="true" aria-label={startTarget.reset ? "Mount & Reset" : "Mount · no reset"}');
  replace('{launchTarget && <div className="c64-dialog-backdrop" onClick={() => setLaunchTarget(null)}><div className="c64-dialog"',
    '{launchTarget?.configKey === configKey && <div className="c64-dialog-backdrop" onClick={closeFileAction}><div className="c64-dialog" ref={actionDialog} onKeyDown={fileActionKeys} role="dialog" aria-modal="true" aria-label={launchLabel}');
  replace('onClick={() => setStartTarget(null)}>CANCEL</PixelButton>','onClick={closeFileAction} disabled={busy}>CANCEL</PixelButton>');
  replace('onClick={() => setLaunchTarget(null)}>CANCEL</PixelButton>','onClick={closeFileAction} disabled={busy}>CANCEL</PixelButton>');
  replace('{launchExtension !== "sid" && "The C64 will be reset."}</div>',
    '{launchExtension !== "sid" && "The C64 will be reset."}<p className="dw-remote-target-path">{launchTarget.path}</p>{notice&&<p className="dw-notice is-error" role="alert">{notice}</p>}</div>');
  replace('  const statusTone = /error|failed/i.test(status)',`  const diskFlip=useDiskFlip({host:savedUltimateHost,password:savedUltimatePassword,enabled:ultimateEnabled,onAnimation:beginSystemAnimation,onMessage:setStatus});
  const autostart=useDiskAutostart({withMediaStart:diskFlip.withMediaStart,workbenchFilename,host:savedUltimateHost,password:savedUltimatePassword,enabled:ultimateEnabled,onAnimation:beginSystemAnimation,onMessage:setStatus});
  const statusTone = /error|failed/i.test(status)`);
  replace('<style>{C64_STYLES}</style>','<style>{C64_STYLES}</style><style>{DISK_WORKSPACE_STYLES}</style>');
  replace('<UltimateFileManager\n            onMessage=', '<UltimateFileManager\n            onAddDiskToSet={diskFlip.addRemote}\n            diskFlipBusy={diskFlip.busy}\n            onMessage=');
  replace('<CommandPageHeading title="FILE MANAGER" note="MANAGE ULTIMATE FILES THROUGH THE LOCAL FTP BRIDGE" />',
    '<CommandPageHeading title="FILE MANAGER" note="ULTIMATE STORAGE · BROWSE · TRANSFER · MOUNT" /><DiskFlipPanel model={diskFlip}/>');
  replace('<div className={activePage === "disk" ? "" : "cc-hidden-page"}>','<div className={`dw-workspace ${activePage === "disk" ? "" : "cc-hidden-page"}`}>');
  replace('<CommandPageHeading title="DISK WORKBENCH" note="FULL D64 SUPPORT · D71/D81 READ-ONLY" />',
    '<CommandPageHeading title="DISK WORKBENCH" note="LOCAL DISK EDITOR · D64 · D71/D81 READ-ONLY" />'
    +fs.readFileSync(path.join(__dirname,'../../src/disks/workbench-drop-guide.jsx'),'utf8')
    +'<DiskFlipPanel model={diskFlip}/>');
  replace('function C64UltimatePanel({ imageBytes', 'function C64UltimatePanel({ diskFlip, mediaSelection, onOpenFlipInMedia, onOpenFlipInWorkbench, flipOpenBusy, imageBytes');
  replace('          <C64UltimatePanel\n', '          <C64UltimatePanel\n            diskFlip={diskFlip}\n            mediaSelection={mediaSelection}\n            onOpenFlipInMedia={id=>openDiskFlipItem(id,"media")}\n            onOpenFlipInWorkbench={id=>openDiskFlipItem(id,"disk")}\n            flipOpenBusy={flipOpenBusy}\n');
  replace('{activePage === "media" && <div className="u64-grid" style={{ marginTop: "var(--sp-16)" }}>',
    '{activePage === "media" && <><DiskFlipPanel model={diskFlip}/><div className="u64-grid" style={{ marginTop: "var(--sp-16)" }}>');
  {
    const media=source.indexOf('{activePage === "media" && <><DiskFlipPanel');
    const light=source.indexOf('{activePage === "light"',media);
    const closing=source.lastIndexOf('</div>}',light);
    assert.ok(media>0&&light>media&&closing>media,'Media Launcher closing tag missing');
    source=source.slice(0,closing)+source.slice(closing).replace('</div>}', '</div></>}');
  }
  const toolStart=source.indexOf('            <PixelButton variant="primary" icon={<IconDisk />} onClick={() => fileInputRef.current?.click()}>');
  const toolEnd=source.indexOf('            <input\n              ref={fileInputRef}',toolStart);
  assert.ok(toolStart>0&&toolEnd>toolStart,'Disk toolbar missing');
  source=source.slice(0,toolStart)+`            <div className="dw-workbench-toolbar">
              <WorkspaceButton primary icon="folder" onClick={()=>fileInputRef.current?.click()}>Open disk image</WorkspaceButton>
              <WorkspaceButton icon="save" onClick={downloadImage} disabled={!bytes}>Save disk as…</WorkspaceButton>
              <WorkspaceButton icon="plus" onClick={()=>diskFlip.addCurrent(bytes,format,diskInfo?.diskName)} disabled={!bytes||diskFlip.busy}>Add snapshot to Disk Flip</WorkspaceButton>
              <WorkspaceButton icon="disk" onClick={()=>diskFlip.mountCurrent(bytes,format,diskInfo?.diskName)} disabled={!bytes||!ultimateEnabled||diskFlip.busy}>Mount only · no reset</WorkspaceButton>
              <WorkspaceButton icon="next" onClick={()=>navigateToPage('media')} disabled={!diskFlip.items.length}>Open set in Media Launcher</WorkspaceButton>
              <WorkspaceButton primary icon="disk" onClick={()=>autostart.start({bytes,format,diskInfo,origin:imageOrigin})} disabled={!bytes||!ultimateEnabled||autostart.busy||!firstStartableEntry(diskInfo)} title={!ultimateEnabled?'Enable the Ultimate connection in Settings first':!firstStartableEntry(diskInfo)?'This disk has no startable PRG file':'Mount in drive A and start the first program'}>Mount and start</WorkspaceButton>
              <span className="dw-caption">D64 · D71 · D81</span>
            </div>
            <DiskAutostartNotice model={autostart}/>
`+source.slice(toolEnd);
  replace('<div className="u64-actions" style={{ marginTop: 0 }}>\n              <PixelButton onClick={() => scrollToRef(topRef)}>PAGE TOP</PixelButton>\n              <PixelButton onClick={() => scrollToRef(directoryRef)} disabled={!diskInfo}>DIRECTORY</PixelButton>\n              <PixelButton onClick={() => scrollToRef(basketRef)}>COLLECTION BASKET</PixelButton>\n            </div>',
    '<div className="dw-toolbar dw-workbench-nav"><WorkspaceButton icon="up" onClick={()=>scrollToRef(topRef)}>Overview</WorkspaceButton><WorkspaceButton icon="folder" onClick={()=>scrollToRef(directoryRef)} disabled={!diskInfo}>Disk directory</WorkspaceButton><WorkspaceButton icon="plus" onClick={()=>scrollToRef(basketRef)}>Collection basket ({collected.length})</WorkspaceButton><WorkspaceButton icon="disk" onClick={()=>diskFlip.setOpen(!diskFlip.open)}>Disk Flip ({diskFlip.items.length})</WorkspaceButton></div>');
  replace('onChange={(e) => e.target.files[0] && loadImage(e.target.files[0])}', 'onChange={(e) => { if(e.target.files[0])loadImage(e.target.files[0]);e.target.value=""; }}');
  {
    const controllerStart=source.indexOf('  const downloadImage = useCallback(');
    const controllerEnd=source.indexOf('  const renameFile = useCallback(',controllerStart);
    assert.ok(controllerStart>0&&controllerEnd>controllerStart,'Workbench file controller missing');
    source=source.slice(0,controllerStart)+['disks/workbench-controller.jsx','disks/workbench-save.jsx'].map(name=>fs.readFileSync(path.join(__dirname,'../../src',name),'utf8')).join('\n')+'\n'+source.slice(controllerEnd);
  }
  replace('a.download = `${selected.entry.name || "file"}.prg`;',
    'a.download = workbenchExportName(selected.entry,selected.data);');
  replace('onChange={(e) => e.target.files[0] && addLocalFile(e.target.files[0])}',
    'onChange={(e) => { importToDisk(Array.from(e.target.files));e.target.value=""; }}');
  replace('                  ref={addInputRef}\n                  type="file"',
    '                  ref={addInputRef}\n                  type="file" multiple accept={WORKBENCH_ENTRY_ACCEPT}');
  {
    const start=source.indexOf('            <div className="c64-panel" ref={directoryRef}>');
    const end=source.indexOf('            {selected && (',start);
    assert.ok(start>0&&end>start,'Workbench directory layout missing');
    const local=fs.readFileSync(path.join(__dirname,'../../src/disks/workbench-local-pane.jsx'),'utf8');
    source=source.slice(0,start)+'            <div className="dw-workbench-panes">\n'+local+source.slice(start,end)
      .replace('<div className="c64-panel" ref={directoryRef}>','<div className={`c64-panel dw-disk-pane ${diskDropActive?"is-drop-active":""}`} ref={directoryRef} onDragOver={event=>{if(format!=="d64")return;event.preventDefault();event.dataTransfer.dropEffect="copy";setDiskDropActive(true);}} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget))setDiskDropActive(false);}} onDrop={dropOnDisk}>')
      +'            </div>\n'+source.slice(end);
  }
  // Remember where the user was browsing. Leaving the page clears
  // lastAutoConnectKey, so returning re-listed the root and threw away the
  // folder and selection the user had open.
  replace('{f.name || "(EMPTY)"}', '{(f.name || "").trim() || "(EMPTY)"}');
  // The HVSC module gets its own page, like every other module.
  replace(`        {ultimateEnabled && <div className={activePage === "files" ? "" : "cc-hidden-page"}>`,
`        <div className={activePage === "hvsc" ? "" : "cc-hidden-page"}>
          <CommandPageHeading title="SID COLLECTION" note="SEARCH THE HIGH VOLTAGE SID COLLECTION ON YOUR COMPUTER" />
          <HvscModule
            active={activePage === "hvsc"}
            enabled={ultimateEnabled}
            host={savedUltimateHost}
            password={savedUltimatePassword}
            onMessage={setStatus}
            onSystemAnimation={beginSystemAnimation}
            onCollect={({ name, data }) => setCollected((prev) => [...prev, { id: \`\${Date.now()}-\${Math.random().toString(36).slice(2, 7)}\`, name, data }])}
          />
        </div>

        {ultimateEnabled && <div className={activePage === "files" ? "" : "cc-hidden-page"}>`);
  // Keys follow the module list, and info keeps the number behind it.
  replace('const shortcuts = { F1: "home", F2: "disk", F3: "files", F4: "remote", F5: "media", F6: "light", F7: "info" };',
    'const shortcuts = Object.fromEntries([...COMMAND_CENTER_PAGES.map((page) => [page.key, page.id]), [COMMAND_INFO_KEY, "info"]]);');
  replace('<span className="cc-key">F7</span>', '<span className="cc-key">{COMMAND_INFO_KEY}</span>');
  // The name button now spans the row. Click or Space selects, double-click or
  // Enter runs the entry, arrow keys walk the list.
  replace('                  <div key={i} className={`c64-file-card ${selected?.entry === f ? "is-selected" : ""}`}>\n                    <button className="c64-file-main" onClick={() => selectFile(f)}>',
    '                  <div key={i} className={`c64-file-card ${selected?.entry === f ? "is-selected" : ""}${isPlaceholderEntry(f) ? " is-placeholder" : ""}`}>\n                    <button className="c64-file-main" onClick={() => selectFile(f)} onDoubleClick={() => startDirectoryEntry(f)} onKeyDown={(e) => directoryKey(e, f)} aria-pressed={selected?.entry === f}>');
  replace('                  <div key={i} className={`c64-file-card ${selected?.entry === f ? "is-selected" : ""}${isPlaceholderEntry(f) ? " is-placeholder" : ""}`}>',
    '                  <div key={i} className={`c64-file-card ${selected?.entry === f ? "is-selected" : ""}${isPlaceholderEntry(f) ? " is-placeholder" : ""}`} draggable={!isPlaceholderEntry(f)} onDragStart={event=>{event.dataTransfer.setData("application/x-c64-disk-entry",String(diskInfo.files.indexOf(f)));event.dataTransfer.effectAllowed="copy";}}>');
  replace('  const selectFile = useCallback(\n    (entry) => {\n      if (!bytes || !format) return;\n      const data = extractFile(bytes, format, entry.track, entry.sector);',
    `  const startDirectoryEntry = (entry, method = null) => {
    // A placeholder or a non-program has nothing to run; those only select.
    if (isPlaceholderEntry(entry) || entry.type !== "PRG") return;
    autostart.start({ bytes, format, diskInfo, entry, origin: imageOrigin, method });
  };
  const directoryKey = (event, entry) => {
    if (event.key === "Enter") { event.preventDefault(); startDirectoryEntry(entry); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const rows = [...event.currentTarget.closest(".c64-file-card").parentElement.querySelectorAll(".c64-file-main")];
    const next = rows[rows.indexOf(event.currentTarget) + (event.key === "ArrowDown" ? 1 : -1)];
    if (next) { next.focus(); next.click(); }
  };
  const selectFile = useCallback(
    (entry) => {
      if (!bytes || !format) return;
      const data = isPlaceholderEntry(entry) ? new Uint8Array(0) : extractFile(bytes, format, entry.track, entry.sector);`);
  // Inspector: the primary action first, then the tools, then managing the
  // entry in a row of its own with the destructive action last.
  replace(`                  <div className="c64-utility-row" style={{ marginBottom: "var(--sp-12)" }}>
                    <PixelButton icon={<IconCollect size={16} />} onClick={addToCollected}>
                      ADD TO BASKET
                    </PixelButton>
                    <PixelButton icon={<IconDownload size={16} />} onClick={downloadExtracted}>
                      EXTRACT
                    </PixelButton>
                    {previewKind === "sid" && (
                      <PixelButton variant="success" onClick={playSelectedSidOnUltimate}>
                        ♫ PLAY SID ON ULTIMATE
                      </PixelButton>
                    )}
                  </div>`,
`                  {isPlaceholderEntry(selected.entry) ? (
                    <p className="dw-inspector-note">Empty directory entry, usually decoration. There is nothing to preview or start.</p>
                  ) : (
                  <div className="c64-utility-row" style={{ marginBottom: "var(--sp-12)" }}>
                    {previewKind !== "sid" && selected.entry.type === "PRG" && (
                      <PixelButton variant="success" onClick={() => startDirectoryEntry(selected.entry)} disabled={!ultimateEnabled || autostart.busy} title={ultimateEnabled ? "Mount the disk in drive A and start this program" : "Enable the Ultimate connection in Settings first"}>
                        ▶ MOUNT AND START
                      </PixelButton>
                    )}
                    {previewKind !== "sid" && selected.entry.type === "PRG" && (
                      <PixelButton onClick={() => startDirectoryEntry(selected.entry, "load")} disabled={!ultimateEnabled || autostart.busy} title="Types LOAD and RUN as you would by hand. For disks that bring their own loader.">
                        ⌨ START VIA LOAD
                      </PixelButton>
                    )}
                    {previewKind === "sid" && (
                      <PixelButton variant="success" onClick={playSelectedSidOnUltimate}>
                        ♫ PLAY SID ON ULTIMATE
                      </PixelButton>
                    )}
                    <PixelButton icon={<IconCollect size={16} />} onClick={addToCollected}>
                      ADD TO BASKET
                    </PixelButton>
                    <PixelButton icon={<IconDownload size={16} />} onClick={downloadExtracted}>
                      EXTRACT
                    </PixelButton>
                  </div>
                  )}
                  <div className="c64-utility-row dw-inspector-manage">
                    <PixelButton icon={<IconEdit size={16} />} onClick={() => renameFile(selected.entry)} disabled={format !== "d64"} title={format !== "d64" ? "D71 and D81 are read-only" : "Rename directory entry"}>
                      RENAME
                    </PixelButton>
                    <PixelButton variant="danger" icon={<IconDelete size={16} />} onClick={() => deleteFile(selected.entry)} disabled={format !== "d64"} title={format !== "d64" ? "D71 and D81 are read-only" : "Delete directory entry"}>
                      DELETE
                    </PixelButton>
                  </div>
                  <p className="dw-inspector-note">Double-click or Enter starts a program. Arrow keys move through the list.</p>`);
  // 40-track images. The workbench addressed every track with the 35-track
  // formula, which for track 36 lands on the disk name at $90. Writes now go
  // through d64BamEntryOffset(), which knows the extended layouts and refuses
  // when it cannot identify one.
  replace('function markSectorUsedD64(bytes, track, sector, used) {\n  const bamOff = sectorOffset("d64", 18, 0);\n  const entryOff = bamOff + 4 + (track - 1) * 4;',
    'function markSectorUsedD64(bytes, track, sector, used) {\n  const entryOff = d64BamEntryOffset(bytes, track);');
  replace('    if (format === "d71") {\n      for (let t = 0; t < 35; t++) free += bytes[bamOff + 0xdd + t] || 0;',
    '    if (format === "d64") free += d64ExtendedSummary(bytes)?.free || 0;\n    if (format === "d71") {\n      for (let t = 0; t < 35; t++) free += bytes[bamOff + 0xdd + t] || 0;');
  replace('    tracks.push({ track: t, sectors });\n  }\n  return tracks;\n}',
    '    tracks.push({ track: t, sectors });\n  }\n  if (format === "d64") tracks.push(...d64ExtendedTracks(bytes));\n  return tracks;\n}');
  replace('  return { diskName, diskId, files, dirTrack, dirSector, freeBlocks };',
    '  return { diskName, diskId, files, dirTrack, dirSector, freeBlocks, extended: format === "d64" ? d64ExtendedSummary(bytes) : null };');
  // Unknown sectors get their own look; falling through to the directory
  // colour would present a guess as a reading.
  replace('                                  background: state === "free" ? "var(--success)" : state === "used" ? "var(--danger)" : "var(--highlight)",\n                                  opacity: state === "dir-free" ? 0.45 : 1,',
    '                                  background: state === "free" ? "var(--success)" : state === "used" ? "var(--danger)" : state === "unknown" ? "transparent" : "var(--highlight)",\n                                  outline: state === "unknown" ? "1px dashed var(--text-secondary)" : "none",\n                                  outlineOffset: -1,\n                                  opacity: state === "dir-free" ? 0.45 : 1,');
  replace('                        DIRECTORY (TRACK {format === "d81" ? 40 : 18})\n                      </span>',
    '                        DIRECTORY (TRACK {format === "d81" ? 40 : 18})\n                      </span>\n                      {diskInfo?.extended && !diskInfo.extended.layout && (\n                        <span style={{ display: "flex", alignItems: "center", gap: "6px" }}>\n                          <span style={{ width: 10, height: 10, outline: "1px dashed var(--text-secondary)", outlineOffset: -1, display: "inline-block" }} />\n                          UNKNOWN\n                        </span>\n                      )}');
  replace('                    {format !== "d64" && (\n                      <p style={{ fontSize: "10px", color: "var(--warning)", marginTop: "var(--sp-8)" }}>',
    '                    {format === "d64" && diskInfo?.extended && (\n                      <p style={{ fontSize: "10px", color: diskInfo.extended.layout ? "var(--text-secondary)" : "var(--warning)", marginTop: "var(--sp-8)" }}>\n                        {diskInfo.extended.layout\n                          ? `40-track image. Tracks 36–40 read from the ${diskInfo.extended.layout.label} extension.`\n                          : "40-track image with an extended BAM format this app cannot identify. Tracks 36–40 are shown as unknown, and deleting files stored there is blocked to protect the image."}\n                      </p>\n                    )}\n                    {format !== "d64" && (\n                      <p style={{ fontSize: "10px", color: "var(--warning)", marginTop: "var(--sp-8)" }}>');
  replace('{diskInfo.freeBlocks != null ? ` · ${diskInfo.freeBlocks} FREE` : ""}',
    '{diskInfo.freeBlocks != null ? ` · ${diskInfo.freeBlocks} FREE` : ""}{diskInfo.extended ? (diskInfo.extended.layout ? " · 40 TRACKS" : " · TRACKS 36–40 UNKNOWN") : ""}');
  // A refused delete must say so and leave the image alone. The copy is
  // simply discarded; the original was never touched.
  replace('          const newBytes = new Uint8Array(bytes);\n          deleteFileD64(newBytes, entry.entryOffset);\n          setBytes(newBytes);',
    '          const newBytes = new Uint8Array(bytes);\n          try {\n            deleteFileD64(newBytes, entry.entryOffset);\n          } catch (error) {\n            setStatus(`Error: ${error.message}`);\n            activity.finish(false, error.message);\n            return;\n          }\n          setBytes(newBytes);');
  // The image's origin travels with it from the file manager into the
  // workbench, so autostart can mount the original on the device by path.
  replace('onOpenDisk(new File([blob], selected.name, { type: "application/octet-stream" }));',
    'onOpenDisk(new File([blob], selected.name, { type: "application/octet-stream" }), { source: "ultimate", path: join(path, selected.name), host: ftpHost });');
  replace('onOpenDisk={(file) => { loadImage(file); navigateToPage("disk"); }}',
    'onPrepareDisk={(file, origin) => { setMediaSelection({file,origin}); navigateToPage("media"); }}\n            onOpenDisk={(file, origin) => { confirmReplaceDisk(()=>{loadImage(file, origin); navigateToPage("disk");}); }}');
  replace('const loadImage = useCallback((file) => {','const loadImage = useCallback((file, origin = null) => {\n    const requestId=++loadImageRequest.current;');
  replace('    reader.onload = () => {\n      const buf = new Uint8Array(reader.result);',
    '    reader.onload = () => {\n      if(requestId!==loadImageRequest.current)return;\n      const buf = new Uint8Array(reader.result);');
  replace('    reader.onerror = () => {\n      setFormatUnsupported(true);',
    '    reader.onerror = () => {\n      if(requestId!==loadImageRequest.current)return;\n      setFormatUnsupported(true);');
  // Held together with the exact array that was loaded: an edit replaces the
  // array, and autostart then knows the device copy no longer matches.
  replace('      setBytes(buf);\n','      setBytes(buf);\n      savedDiskBytes.current=buf;\n      setImageOrigin(origin ? { ...origin, bytes: buf } : null);\n');
  replace('  const [formatUnsupported, setFormatUnsupported] = useState(false);',
    '  const [formatUnsupported, setFormatUnsupported] = useState(false);\n  const [imageOrigin, setImageOrigin] = useState(null);\n  const [mediaSelection,setMediaSelection]=useState(null);\n  const [flipOpenBusy,setFlipOpenBusy]=useState(false);\n  const flipOpenLock=useRef(false);\n  const loadImageRequest=useRef(0);\n  const savedDiskBytes=useRef(null);');
  replace('  const selectFile = useCallback(',`  const clearOpenDisk=()=>confirmReplaceDisk(()=>{
    ++loadImageRequest.current;
    savedDiskBytes.current=null;
    setFormat(null);setBytes(null);setDiskInfo(null);setSelected(null);setPreviewKind(null);
    setImageOrigin(null);setFormatUnsupported(false);
    setStatus('Disk image closed. Disk Flip remains unchanged.');
  });
  const openDiskFlipItem=async(id,destination)=>{
    if(flipOpenLock.current)return;
    const item=diskFlip.items.find(candidate=>candidate.id===id);
    if(!item){setStatus('Select a disk in Disk Flip first.');return;}
    flipOpenLock.current=true;diskFlip.setOpenError('');setFlipOpenBusy(true);
    try{
      const file=await diskFlipItemFile(item,{host:savedUltimateHost,ftpUser:savedFtpUser,ftpPassword:savedFtpPassword});
      const origin=item.source==='ultimate'?{source:'ultimate',host:item.host,path:item.path}:null;
      confirmReplaceDisk(()=>{
        loadImage(file,origin);
        if(destination==='media')setMediaSelection({file,origin,flipId:item.id});
        navigateToPage(destination);
      });
    }catch(error){diskFlip.setOpenError(error.message);setStatus('Disk Flip: '+error.message);}
    finally{flipOpenLock.current=false;setFlipOpenBusy(false);}
  };

  const selectFile = useCallback(`);
  replace('  const lastAutoConnectKey = useRef("");',`  const lastAutoConnectKey = useRef("");
  const lastBrowsePath = useRef("/");
  const lastSelectedName = useRef("");
  const lastConnectionKey = useRef("");
  const pendingSelection = useRef("");`);
  replace('    load("/", true);\n  }, [active, ultimateHost, ftpUser, ftpPassword, connectionRequestId]);',
`    const connectionKey = \`\${cleanHost}|\${ftpUser.trim()}|\${ftpPassword}\`;
    // Only the same device with the same credentials may keep the old folder.
    const sameConnection = lastConnectionKey.current === connectionKey;
    lastConnectionKey.current = connectionKey;
    const target = sameConnection && lastBrowsePath.current ? lastBrowsePath.current : "/";
    pendingSelection.current = sameConnection ? lastSelectedName.current : "";
    load(target, true).then(listed => {
      // The remembered folder can be gone by now; fall back to the root.
      if (!listed && target !== "/") { pendingSelection.current = ""; load("/", true); }
    });
  }, [active, ultimateHost, ftpUser, ftpPassword, connectionRequestId]);
  useEffect(() => { lastBrowsePath.current = path; }, [path]);
  useEffect(() => { if (selected) lastSelectedName.current = selected.name; }, [selected]);
  useEffect(() => {
    if (!pendingSelection.current || !entries.length) return;
    const match = entries.find(entry => entry.name === pendingSelection.current);
    pendingSelection.current = "";
    if (match) setSelected(match);
  }, [entries]);`);
  replace('SELECT “OPEN DISK IMAGE”','SELECT “OPEN DISK IMAGE” ABOVE');
  replace('<PixelButton icon={<IconAdd size={16} />} onClick={() => addInputRef.current?.click()}>','<PixelButton icon={<IconAdd size={16} />} disabled={format !== "d64"} onClick={() => addInputRef.current?.click()}>');
  const actionsStart=source.indexOf('                    <div className="c64-file-actions">');
  const actionsEnd=source.indexOf('                    </div>',actionsStart);
  assert.ok(actionsStart>0&&actionsEnd>actionsStart);
  // Pattern C, as in the file manager: a row only selects, and the actions for
  // the selection live once in the inspector beside the list. The per-row
  // button bar is removed entirely, closing tag included.
  source=source.slice(0,actionsStart)+source.slice(source.indexOf('\n',actionsEnd)+1);
  // Remove obsolete bridge terminology in the desktop help only.
  source=source.replaceAll('CONNECTING VIA LOCAL BRIDGE','CONNECTING TO ULTIMATE').replaceAll('LOCAL BRIDGE · FTP USER','INTEGRATED FTP · USER').replaceAll('FILE MANAGER · FTP BRIDGE','FILE MANAGER · FTP CONNECTION');
  const session=fs.readFileSync(path.join(__dirname,'../../src/disks/disk-session.js'),'utf8');
  const shortcutModule=fs.readFileSync(path.join(__dirname,'../../src/ui/disk-shortcuts.mjs'),'utf8').replace(/^export /gm,'');
  const flipShortcuts='const NanoDiskKeys=(()=>{'+shortcutModule+';return {appShortcuts,defaultShortcuts,validShortcut,shortcutFromEvent,shortcutLabel,shortcutAria};})();\n'+fs.readFileSync(path.join(__dirname,'../../src/disks/flip-shortcuts.jsx'),'utf8');
  const workspaceDialog=fs.readFileSync(path.join(__dirname,'../../src/desktop/workspace-dialog.jsx'),'utf8');
  const ejectStart=source.indexOf('    {ejectConfirm && <div className="c64-dialog-backdrop"');
  assert.ok(ejectStart>=0,'Legacy eject confirmation missing');
  source=source.slice(0,ejectStart)+source.slice(source.indexOf('\n',ejectStart));
  const features=fs.readFileSync(path.join(__dirname,'../../src/disks/disk-workspace.jsx'),'utf8');
  const firmwareSupport=fs.readFileSync(path.join(__dirname,'../../src/device/firmware-support.cjs'),'utf8');
  const hvscCore=fs.readFileSync(path.join(__dirname,'../../src/sid/hvsc.js'),'utf8');
  const sidAudio=fs.readFileSync(path.join(__dirname,'../../src/sid/sid-audio.js'),'utf8');
  const localSid=fs.readFileSync(path.join(__dirname,'../../src/sid/local-sid-player.jsx'),'utf8');
  const hvscView=fs.readFileSync(path.join(__dirname,'../../src/sid/hvsc-view.jsx'),'utf8');
  const d64Extended=fs.readFileSync(path.join(__dirname,'../../src/disks/d64-extended.js'),'utf8');
  const designTokens=fs.readFileSync(path.join(__dirname,'../../src/design/design-tokens.cjs'),'utf8');
  const designMode=fs.readFileSync(path.join(__dirname,'../../src/design/design-mode.js'),'utf8');
  const autoCore=fs.readFileSync(path.join(__dirname,'../../src/disks/disk-autostart.js'),'utf8');
  const autoView=fs.readFileSync(path.join(__dirname,'../../src/disks/disk-autostart-view.jsx'),'utf8');
  const css=fs.readFileSync(path.join(__dirname,'../../src/disks/disk-workspace.css'),'utf8');
  return `const DISK_WORKSPACE_STYLES=${JSON.stringify(css)};\n${d64Extended}\n${firmwareSupport}\n${hvscCore}\n${sidAudio}\n${localSid}\n${hvscView}\n${designTokens}\n${designMode}\n${session}\n${flipShortcuts}\n${workspaceDialog}\n${features}\n${autoCore}\n${autoView}\n${source}`;
};
