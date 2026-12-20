const [miniActive,setMiniActive]=useState(false);
  useEffect(()=>window.c64Desktop?.onTransferMiniClosed?.(()=>setMiniActive(false)),[]);
  useEffect(()=>{
    if(miniActive)window.c64Desktop.updateTransferMini(transferMiniSnapshot(transfers));
  },[miniActive,transfers,CommandI18n.language]);
  const showTransferMini=async()=>{
    if(miniActive)return;
    setMiniActive(true);
    try {
      if(await window.c64Desktop.openTransferMini(transferMiniSnapshot(transferJobs.current)))return;
    } catch {}
    setMiniActive(false);
    setNotice(CommandI18n.text('Could not open the mini window.'));
  };
  const miniButton=window.c64Desktop?.openTransferMini&&
    <WorkspaceButton icon="mini" title="Show progress and estimated time remaining in two rows" disabled={miniActive} onClick={showTransferMini}>Mini window</WorkspaceButton>;
  return <div className={`c64-panel dw-manager ${transferView?'is-transfer-center':''} ${choosingDownloads?'is-choosing-downloads':''} ${!ultimateHost?'is-local-only':''}`} onKeyDown={remoteSelectionKeys} onDragOver={allowFileManagerDrop} onDrop={dropOnFileManager}>
    {fileManagerDragKind&&window.c64Desktop?.platform!=='win32'&&<WorkspaceDropGuide title={CommandI18n.text('FILE MANAGER')} hint={fileManagerDragKind==='folder' ? CommandI18n.message('pair.0a8227c304f4') : undefined}>
      <WorkspaceDropTarget icon="folder" title={CommandI18n.text('Prepare Mac files')} description={CommandI18n.text('Keep files locally before uploading.')} disabled={fileManagerDragKind==='folder'} onDrop={dropOnQueue} allowUnknown/>
      <WorkspaceDropTarget icon="folder" title={CommandI18n.text('Upload to Ultimate')}
        description={fileManagerOnline?`${CommandI18n.text('Current folder')}: ${path}`:CommandI18n.text('Connect to Ultimate first.')}
        disabled={!fileManagerOnline||busy||queueLocked()||readingFolder} onDrop={dropOnUltimate} allowUnknown/>
    </WorkspaceDropGuide>}
    {<div className="dw-manager-body">
      <input ref={folderPicker} type="file" webkitdirectory="" multiple hidden onChange={e=>{prepareFolderUpload(e.target.files);e.target.value='';}}/>
      {!transferView&&!choosingDownloads&&<div className="dw-toolbar dw-manager-primary">
        <WorkspaceButton icon="folder" primary={!ultimateHost} onClick={()=>localQueueInputRef.current?.click()}>{CommandI18n.message('pair.0d42f8e77222')}</WorkspaceButton>
        <input ref={localQueueInputRef} type="file" multiple hidden onChange={event=>{stageUploadFiles(event.target.files);if(event.target.files.length)setShowLocalPane(true);event.target.value='';}}/>
        {Boolean(ultimateHost)&&<WorkspaceButton icon="folder" onClick={selectUploadFolder} disabled={busy||!fileManagerOnline||readingFolder||queueLocked()}>Upload folder</WorkspaceButton>}

        {window.c64Desktop?.platform==='win32'&&<WorkspaceButton icon="view" onClick={()=>window.c64Desktop.openArchiveDropLog?.()}>Drop log</WorkspaceButton>}
        {Boolean(ultimateHost)&&<WorkspaceButton icon={showLocalPane?'folder':'view'} aria-pressed={showLocalPane} onClick={()=>setShowLocalPane(value=>!value)}>{showLocalPane?CommandI18n.message('pair.2991ed7e895a'):CommandI18n.message('pair.330df7957fb6')+' ('+localQueue.length+')'}</WorkspaceButton>}
        <span className="dw-action-spacer"/>{ultimateHost?<WorkspaceButton icon="next" onClick={onOpenTransfers}>Transfer Center</WorkspaceButton>:<WorkspaceButton icon="settings" onClick={onOpenConnectionSettings}>{CommandI18n.message('pair.ff03c6cf6cc7')}</WorkspaceButton>}
        {showLocalPane&&selectedQueue.length>0&&<WorkspaceButton icon="next" primary onClick={event=>uploadMany(selectedQueue.map(index=>localQueue[index]).filter(Boolean),event.currentTarget)} disabled={busy||!fileManagerOnline}>Upload selected</WorkspaceButton>}
        {Boolean(ultimateHost)&&<details className="dw-manager-more" {...workspaceActionMenuEvents}><summary title="File manager actions">More</summary><div className="dw-manager-more-panel">
          {fileManagerOnline&&<WorkspaceButton icon="settings" onClick={onOpenConnectionSettings} disabled={busy}>Connection</WorkspaceButton>}
          <WorkspaceButton icon="refresh" onClick={()=>load(path)} disabled={busy||!ftpHost.trim()}>Refresh</WorkspaceButton>
          <WorkspaceButton icon="up" onClick={goUp} disabled={busy||path==='/'}>Parent folder</WorkspaceButton>
        </div></details>}
      </div>}
      {!transferView&&!fileManagerOnline&&ultimateHost&&<div className="dw-connection-line"><span>{ftpHost.trim()||'No Ultimate address'} · {ftpUser.trim()||'anonymous'}</span><WorkspaceButton icon="settings" onClick={onOpenConnectionSettings} disabled={busy}>Connection</WorkspaceButton><WorkspaceButton icon="refresh" primary onClick={()=>load(path)} disabled={busy||!ftpHost.trim()}>Connect</WorkspaceButton></div>}
      {choosingDownloads&&<div className="dw-toolbar dw-download-mode">
        <strong>{CommandI18n.message('pair.3dfe6cb4bbe1')}</strong>
        <WorkspaceButton icon="close" onClick={()=>setChoosingDownloads(false)}>{CommandI18n.message('pair.e4dc2f7ad5e3')}</WorkspaceButton>
        {onOpenTransfers&&<WorkspaceButton icon="transfer" onClick={onOpenTransfers}>Transfer Center</WorkspaceButton>}
      </div>}
      {Boolean(ultimateHost)&&<section className="dw-manager-controls" aria-label="File manager navigation and search">
        <div className="dw-search-row">
          <label className="dw-search-field"><span>Search</span><span className="dw-search"><WorkspaceIcon name="search"/><input ref={searchInput} aria-label="Search all Ultimate files" placeholder="Search all…" value={searchText} onChange={e=>{setSearchText(e.target.value);clearRemoteSelection();}}/></span></label>
        </div>
        <p className="dw-hint">Search matches file names and paths. Results can grow while indexing.</p>
        <details className="dw-details dw-file-filters">
          <summary>Filters and sorting{(fileTypeFilter!=='all'||searchScope!=='all')&&<span> · Active</span>}</summary>
          <div className="dw-file-filter-fields">
            <label className="dw-field dw-scope-field">Search scope<select aria-label="Search scope" value={searchScope} onChange={e=>{setSearchScope(e.target.value);clearRemoteSelection();}}><option value="all">All media</option><option value="folder">Current folder</option></select></label>
            <label className="dw-field dw-sort-field">SORT<select aria-label="Sort files" value={sortOrder} onChange={e=>setSortOrder(e.target.value)}><option value="name">Name A–Z</option><option value="date">Modified (newest)</option><option value="type">File type</option><option value="size">Size</option></select></label>
          </div>
          <div className="dw-filter-row">
            <div className="dw-type-filters" role="group" aria-label="File type">{[['all','All'],['disk','Disks'],['prg','PRG'],['crt','CRT'],['sid','SID']].map(([value,label])=><WorkspaceButton key={value} primary={fileTypeFilter===value} onClick={()=>{setFileTypeFilter(value);clearRemoteSelection();}}>{label}</WorkspaceButton>)}</div>
            {indexSupported&&<div className="dw-index-status"><WorkspaceButton icon="refresh" onClick={refreshIndex} disabled={!indexConnected||indexStatus.phase==='scanning'}>Refresh index</WorkspaceButton>{indexStatus.phase==='scanning'&&<WorkspaceButton icon="close" onClick={cancelIndex}>Stop</WorkspaceButton>}</div>}
          </div>
          {!globalSearchActive&&indexFeedback}
        </details>
        {globalSearchActive&&!scanFailed&&indexFeedback}
        <div className="dw-navigation-row">
          <div className="dw-history-buttons"><WorkspaceButton aria-label="Back" onClick={()=>moveHistory(-1)} disabled={busy||historyPos<=0}>←</WorkspaceButton><WorkspaceButton aria-label="Forward" onClick={()=>moveHistory(1)} disabled={busy||historyPos>=history.length-1}>→</WorkspaceButton></div>
          <nav className="dw-breadcrumbs" aria-label="Ultimate folder path">
            <button type="button" disabled={busy} onClick={()=>load('/')}>Ultimate</button>
            {path.split('/').filter(Boolean).map((part,i,parts)=><React.Fragment key={i}><span aria-hidden="true">/</span><button type="button" title={part} disabled={busy} aria-current={i===parts.length-1?'location':undefined} onClick={()=>load('/'+parts.slice(0,i+1).join('/'))}>{part}</button></React.Fragment>)}
          </nav>
          {choosingDownloads&&<WorkspaceButton icon="refresh" onClick={()=>load(path,false)} disabled={busy||!ftpHost.trim()}>Refresh</WorkspaceButton>}
          <div className="dw-favorites"><WorkspaceButton onClick={toggleFavorite} disabled={!fileManagerOnline}>{favorites.includes(path)?'★ Remove favorite':'☆ Add to favorites'}</WorkspaceButton><select aria-label="Favorites" value="" onChange={e=>{if(e.target.value)load(e.target.value);}}><option value="">Choose a favorite</option>{favorites.map(item=><option key={item} value={item}>{item}</option>)}</select></div>
        </div>
      </section>}
      <p className="dw-hint dw-manager-upload-hint" hidden={window.c64Desktop?.platform!=='win32'}>Drag D64, D71, D81 or UE2 files directly from ZIP folders into the Ultimate file list.</p>
      {window.c64Desktop?.platform==='win32'&&<p className="dw-hint dw-archive-status" role="status" title={archiveStatus}>{archiveStatus||'\u00a0'}</p>}
      <input ref={uploadInputRef} type="file" multiple hidden onChange={e=>{const files=Array.from(e.target.files||[]);stageUploadFiles(files);e.target.value='';}}/>
      {ejectConfirm&&<WorkspaceDialog title="⏏ EJECT DRIVE A" describedBy="eject-drive-message" opener={ejectConfirm} fallbackFocus=".dw-manager-primary > button" busy={busy}
        onCancel={()=>{if(!busy)setEjectConfirm(false);}} dismissOnBackdrop>
        <div className="c64-dialog-body"><p id="eject-drive-message">Eject the image currently mounted in drive A?</p>
          {notice&&<p className="dw-notice is-error" role="alert">{notice}</p>}
        </div>
        <div className="c64-dialog-footer"><PixelButton fullWidth onClick={()=>setEjectConfirm(false)} disabled={busy}>CANCEL</PixelButton>
          <PixelButton variant="danger" fullWidth disabled={busy||!fileManagerOnline} onClick={ejectDriveA}>EJECT</PixelButton></div>
      </WorkspaceDialog>}
      {folderPreview&&<WorkspaceDialog title="Upload folder" describedBy="folder-upload-message" opener={folderPreview.opener} fallbackFocus={transferView?'.dw-transfer-intro .dw-toolbar button':'.dw-manager-primary > button'}
        onCancel={closeFolderPreview}>
        <div className="c64-dialog-body">
          <p id="folder-upload-message" className="dw-folder-destination">
            {CommandI18n.text('Target device')}: <strong data-literal="">{folderPreview.host}</strong><br/>
            {CommandI18n.text('Destination path')}: <code data-literal="">{folderPreview.destination}</code>
          </p>
          <p>{folderPreview.items.length} {CommandI18n.text(folderPreview.items.length===1?'file':'files')} · {formatWorkspaceBytes(folderPreview.items.reduce((total,item)=>total+item.file.size,0))}</p>
          <p>The folder structure is preserved. Empty folders are omitted.</p>
          {folderPreview.items.length>100&&<p>{modernText('Erste 100 von '+folderPreview.items.length+' Dateien','First 100 of '+folderPreview.items.length+' files')}</p>}
          <div className="dw-folder-preview-files">{folderPreview.items.slice(0,100).map(({parts},index)=><div key={index}><code data-literal="">{parts.join('/')}</code></div>)}</div>
          {(folderBlocked||folderError)&&<p className="dw-notice is-error" role="alert">{CommandI18n.text(folderBlocked||folderError)}</p>}
          {folderChecking&&!folderBlocked&&<p role="status">Checking FTP destination…</p>}
        </div>
        <div className="c64-dialog-footer">
          <WorkspaceButton onClick={closeFolderPreview}>Cancel</WorkspaceButton>
          <WorkspaceButton primary disabled={Boolean(folderBlocked)||folderChecking} onClick={confirmFolderUpload}>Start transfer</WorkspaceButton>
        </div>
      </WorkspaceDialog>}
      {uploadConflict&&<WorkspaceDialog key={uploadConflict.job.id} title="File already exists" describedBy="upload-conflict-message" className="dw-upload-conflict"
        opener={uploadConflict.job.opener} fallbackFocus={transferView?'.dw-transfer-intro .dw-toolbar button':'.dw-manager-primary > button'}
        onCancel={()=>resolveUploadConflict({action:'cancel'})}>
        <div className="c64-dialog-body">
          <p><strong>{uploadConflict.job.targetName}</strong></p><p>{uploadConflict.job.path}</p>
          <p id="upload-conflict-message">{uploadConflict.existing.directory?'A folder with this name already exists. Choose another name or skip this file.':'Choose whether to skip, rename or replace this file.'}</p>
          {uploadConflict.job.fixedName&&<p>Player package filenames must remain unchanged.</p>}
          <label><input type="checkbox" checked={conflictAll} onChange={event=>setConflictAll(event.target.checked)}/> {CommandI18n.text('Apply to further conflicts (skip or replace)')}</label><label className="dw-field">New filename<input disabled={uploadConflict.job.fixedName} data-dialog-start="" maxLength={255} value={renameUpload} onChange={event=>setRenameUpload(event.target.value)}/></label>
        </div><div className="c64-dialog-footer">
          <WorkspaceButton onClick={()=>resolveUploadConflict({action:'cancel'})}>Cancel uploads</WorkspaceButton>
          <WorkspaceButton onClick={()=>resolveUploadConflict({action:'skip'})}>Skip file</WorkspaceButton>
          <WorkspaceButton primary disabled={uploadConflict.job.fixedName||!renameUpload.trim()||/[\\/\x00-\x1f\x7f]/.test(renameUpload)||['.','..'].includes(renameUpload.trim())||uploadConflict.names.some(name=>name.toLowerCase()===renameUpload.trim().toLowerCase())} onClick={()=>resolveUploadConflict({action:'rename',name:renameUpload})}>Upload with new name</WorkspaceButton>
          <WorkspaceButton danger disabled={uploadConflict.existing.directory} onClick={()=>resolveUploadConflict({action:'replace'})}>Replace file</WorkspaceButton>
        </div>
      </WorkspaceDialog>}
      {latestDownload&&<div className="dw-download-feedback" role="status"><span>{latestDownload.targetName} · {CommandI18n.text(({done:'Downloaded',failed:'Failed',cancelled:'Cancelled',waiting:'Waiting'})[latestDownload.status]||'Downloading…')}</span></div>}
      {readingFolder&&<div className="dw-notice" role="status">Reading folder…</div>}
      {notice&&<div className="dw-notice is-error" role="alert">{notice}</div>}
      {actionStatus&&<div className="dw-notice" role="status">{actionStatus}</div>}
      {selectionResult&&<div className={`dw-notice${selectionResult.failure?' is-error':''}`} role={selectionResult.failure?'alert':'status'}>
        <span>{selectionResult.removed} / {selectionResult.total} {CommandI18n.text('items deleted')} · {selectionResult.remaining} {CommandI18n.text('remaining')}</span>
        {selectionResult.failure&&<p>{CommandI18n.text('Stopped at')}: {selectionResult.failure.name} · {selectionResult.failure.message}</p>}
      </div>}
      {ultimateHost&&!transferView&&!choosingDownloads&&<section className="dw-disk-tools" aria-label={CommandI18n.message('pair.28efa7ccf8a0')}>
        <div className="dw-disk-layout">
          <div className="dw-disk-context">
            <strong><WorkspaceIcon name="disk"/>{CommandI18n.message('pair.28efa7ccf8a0')}</strong>
            <span data-literal="" title={selectedDisk?.name||CommandI18n.message('pair.5d207a0a36da')}>{selectedDisk?.name||CommandI18n.message('pair.adf83b653ace')}</span>
          </div>
          <div className="dw-disk-commands">
            <WorkspaceButton primary icon="view" onClick={openDisk} disabled={!selectedDisk||busy||!fileManagerOnline}>View disk directory</WorkspaceButton>
            {onAddDiskToSet&&<WorkspaceButton icon="plus" onClick={()=>onAddDiskToSet(selectedDisk,join(path,selectedDisk.name))} disabled={!selectedDisk||busy||diskFlipBusy||!fileManagerOnline}>Add to Disk Flip</WorkspaceButton>}
          </div>
          <div className="dw-drive-commands">
            <label className="dw-field"><span>{CommandI18n.text('Target drive')}</span>
              <select value={fmDrive} disabled={busy} onChange={event=>setFmDrive(event.target.value)}>
                <option value="a">Drive A</option><option value="b">Drive B</option>
              </select>
            </label>
            <WorkspaceButton icon="power" disabled={!selectedDisk||busy||!fileManagerOnline} onClick={()=>{
              setNotice('');setActionStatus('');
              setStartTarget({name:selectedDisk.name,path:join(path,selectedDisk.name),configKey,drive:fmDrive,reset:true});
            }}>Mount &amp; Reset</WorkspaceButton>
          </div>
          <WorkspaceButton icon="eject" onClick={event=>{setNotice('');setEjectConfirm(event.currentTarget);}} disabled={busy||!fileManagerOnline}>Eject drive A</WorkspaceButton>
        </div>
      </section>}
      <div className={`dw-browser-grid ${showLocalPane&&!choosingDownloads?'has-local':''}`}
        style={selected&&remoteSelection.gridHeight?{minHeight:remoteSelection.gridHeight,alignContent:'start'}:undefined}>
        {showLocalPane&&!choosingDownloads&&<section className="dw-browser-list dw-manager-local" aria-label="Mac files">
          <div className="dw-list-caption"><span>MAC FILES</span><span>{localQueue.length} {localQueue.length===1?CommandI18n.message('pair.b7ae6a9f9093'):CommandI18n.message('pair.5c34761a871f')}</span></div>
          <div className="dw-file-list">
            {!localQueue.length&&<div className="dw-empty"><strong>{CommandI18n.message('pair.fc855fe420f9')}</strong><p>{fileManagerOnline?CommandI18n.text('Choose files to prepare them locally, or drop Finder/Explorer files anywhere here to upload immediately.'):CommandI18n.message('pair.72e5e0a8cb61')}</p></div>}
            {localQueue.map((file,index)=><div key={index} className="dw-local-file" draggable onDragStart={event=>{const indexes=selectedQueue.includes(index)?selectedQueue:[index];workspaceBeginDrag(event,indexes.map(index=>localQueue[index]).filter(Boolean));}}>
              <label><input type="checkbox" checked={selectedQueue.includes(index)} onChange={event=>setSelectedQueue(old=>event.target.checked?[...old,index]:old.filter(item=>item!==index))}/><WorkspaceLocalFile file={file}/></label>
            </div>)}
          </div>
          <div className="dw-toolbar"><WorkspaceButton icon="close" onClick={()=>{setLocalQueue([]);setSelectedQueue([]);}} disabled={!localQueue.length}>Clear list</WorkspaceButton></div>
        </section>}
         {Boolean(ultimateHost)&&<div className="dw-browser-list">
           {globalSearchActive?<>
             <div className="dw-list-caption"><span>{CommandI18n.text('ALL ULTIMATE FILES')}</span>{indexCountKnown&&<span>{indexTotal} {CommandI18n.text('results')}{indexTotal?` · ${indexOffset+1}–${Math.min(indexOffset+indexResults.length,indexTotal)}`:''}</span>}</div>
             <div className="dw-file-list" aria-label="Ultimate search results">
               {!currentIndexPage&&<div className="dw-empty" role="status"><strong>Searching file index…</strong></div>}
               {queryError&&<div className="dw-empty">
                 <div role="alert"><strong>File search failed</strong><p>{CommandI18n.text(queryError)}</p></div>
                 <WorkspaceButton icon="refresh" onClick={retryIndexSearch}>Retry search</WorkspaceButton>
               </div>}
               {queryReady&&scanFailed&&<div className="dw-empty">
                 <div role="alert"><strong>Index error</strong><p>{CommandI18n.text(indexStatus.lastError)}</p></div>
                 {indexConnected?<WorkspaceButton icon="refresh" onClick={refreshIndex}>Refresh index</WorkspaceButton>:<p>Connect to Ultimate first.</p>}
               </div>}
               {queryReady&&!scanFailed&&!indexResults.length&&<div className="dw-empty" role="status">
                 <WorkspaceIcon name="search" size={30}/><strong>{indexStatus.phase==='scanning'?CommandI18n.text('Searching while indexing…'):CommandI18n.text('No matching files')}</strong>
                 {indexStatus.phase!=='scanning'&&<p>Search covers all indexed Ultimate folders.</p>}
               </div>}
               {indexResults.map(entry=>(
                 <div className="dw-index-result-row dw-file-action-row" key={entry.path}>
                   <button type="button" className="dw-index-result" onClick={()=>showIndexResult(entry)} disabled={busy||!fileManagerOnline}>
                     <WorkspaceIcon name={workspaceFileIcon(workspaceEntryType(entry))}/>
                     <span className="dw-index-result-text"><strong>{highlightSearch(entry.name)}</strong><small>{entry.path}</small></span>
                     <span className="dw-index-result-date">{formatFileDate(entry)}</span>
                     <WorkspaceType type={workspaceEntryType(entry)}/>
                   </button>
                   <div className="dw-disk-actions dw-row-actions">{primaryFileAction(entry,entry.path)}</div>
                 </div>
               ))}
             </div>
             {indexTotal>200&&<div className="dw-toolbar"><WorkspaceButton onClick={()=>setIndexOffset(Math.max(0,indexOffset-200))} disabled={indexOffset===0}>Previous</WorkspaceButton><span>{Math.floor(indexOffset/200)+1} / {Math.ceil(indexTotal/200)}</span><WorkspaceButton onClick={()=>setIndexOffset(indexOffset+200)} disabled={indexOffset+200>=indexTotal}>Next</WorkspaceButton></div>}
             {queryReady&&indexStatus.phase==='scanning'&&<div className="dw-selection-hint">{CommandI18n.text('More results may appear as folders are scanned.')}</div>}
           </>:<>
          <div ref={nativeDropList} className={`dw-file-list dw-remote-list${selectedRemoteEntries.length>1?' is-batch':''}`} aria-label="Ultimate files" onDragOver={event=>allowFileManagerDrop(event,fileManagerOnline&&!busy)} onDrop={dropOnUltimate}>
            <div className="dw-list-caption dw-remote-caption">
              <label><input ref={allRemoteCheckbox} type="checkbox" checked={allRemoteChecked} onChange={event=>toggleAllRemote(event.target.checked)} disabled={busy||!visibleEntries.length} aria-label="Select all visible items"/><span>NAME</span></label>
              <span>Type</span><span className="dw-size-heading">Size</span>
              {selectedRemoteEntries.length<=1&&<span className="dw-actions-heading">Actions</span>}
            </div>
            {!visibleEntries.length?<div className="dw-empty"><WorkspaceIcon name={searchText?'search':'folder'} size={30}/><strong>{busy?'Loading folder…':searchText?'No matching files':fileManagerOnline?'This folder is empty':'Connect to your Ultimate'}</strong><p>{searchText?'Try a different name or clear the search.':fileManagerOnline?'Upload a file or create a folder to get started.':'Open Connection to check the address and FTP credentials.'}</p></div>:
              visibleEntries.map((entry,index)=><div key={entry.name} className={`dw-file-row dw-multi-file-row dw-file-action-row${remoteNames.includes(entry.name)?' is-selected':''}`} draggable={!entry.directory&&!busy} onDragStart={event=>beginRemoteDrag(event,entry)}>
                <label className="dw-file-check"><input type="checkbox" checked={remoteNames.includes(entry.name)} aria-label={`${CommandI18n.text('Select item')}: ${entry.name}`} disabled={busy} onChange={()=>{}} onClick={event=>chooseRemoteEntry(event,entry,true)}/></label>
                <button type="button" ref={index===0?remoteListFocus:undefined} className="dw-file-main" aria-pressed={remoteNames.includes(entry.name)} disabled={busy} onClick={event=>chooseRemoteEntry(event,entry)} onDoubleClick={()=>activateRemoteEntry(entry)}>
                   <WorkspaceIcon name={workspaceFileIcon(workspaceEntryType(entry))}/>
                   <span className="dw-file-title"><span className="dw-file-name">{entry.name}</span>{sortOrder==='date'&&<small className="dw-file-date">{formatFileDate(entry)}</small>}</span>
                   <WorkspaceType type={workspaceEntryType(entry)}/>
                   <span className="dw-file-size">{entry.directory?'—':formatWorkspaceBytes(entry.size)}</span>
                </button>
                {selectedRemoteEntries.length<=1&&<div className="dw-disk-actions dw-row-actions">{primaryFileAction(entry,join(path,entry.name))}</div>}
              </div>)}
          </div>
      {!globalSearchActive&&selectedRemoteEntries.length>1&&<div className="dw-manager-selection-bar" role="group" aria-label="Selected file quick actions">
        <span className="dw-selection-count" role="status">{selectedRemoteEntries.length} {CommandI18n.text('selected')} · {formatWorkspaceBytes(selectedRemoteBytes)}</span>
        <WorkspaceButton icon="close" onClick={clearRemoteSelection} disabled={busy||!selectedRemoteEntries.length}>Clear selection</WorkspaceButton>
        {selectedRemoteFiles.length>0&&<WorkspaceButton icon="down" primary onClick={()=>queueDownloads(selectedRemoteFiles)} disabled={busy||!fileManagerOnline}>Download</WorkspaceButton>}
        {!choosingDownloads&&selectedRemoteDisks.length>0&&<WorkspaceButton icon="plus" onClick={addRemoteSelectionToFlip} disabled={busy||diskFlipBusy}>Add disks to Disk Flip</WorkspaceButton>}
        {!choosingDownloads&&<details className="dw-manager-more" {...workspaceActionMenuEvents}>
          <summary>{CommandI18n.message('pair.64e80193c059')}</summary>
          <div className="dw-manager-more-panel">
            <WorkspaceButton icon="trash" danger onClick={()=>requestRemoteDelete()} disabled={busy||transferBusy||!fileManagerOnline}>Delete selected items</WorkspaceButton>
          </div>
        </details>}
      </div>}
          <div className="dw-selection-hint"><span className="dw-entry-count">{visibleEntries.length} {CommandI18n.message('pair.b4e7b441bd95')} {entries.length} {entries.length===1?CommandI18n.message('pair.e5ec1e7579e2'):CommandI18n.message('pair.f133df26604d')}</span> <span>Checkboxes: select multiple · Shift: range · Ctrl/Cmd+A: select all · Esc: clear</span></div>
           {!choosingDownloads&&<details className="dw-details"><summary><WorkspaceIcon name="folder"/> New folder</summary><form className="dw-toolbar" onSubmit={e=>{e.preventDefault();if(!busy&&!transferBusy)createFolder();}}><label className="dw-field dw-grow">FOLDER NAME<input value={newFolder} onChange={e=>setNewFolder(e.target.value)} disabled={busy} placeholder="Folder name"/></label><WorkspaceButton icon="plus" onClick={createFolder} disabled={busy||transferBusy||!fileManagerOnline||!newFolder.trim()}>Create folder</WorkspaceButton></form></details>}
           </>}
        </div>}
        {!choosingDownloads&&!globalSearchActive&&selected&&<aside className="dw-inspector wb-file-inspector" aria-label="Selected item actions">
          <h3 data-literal="">{selected.name}</h3>
          <p className="wb-file-meta">{workspaceEntryType(selected)}{!selected.directory&&typeof selected.size==='number'?' · '+formatWorkspaceBytes(selected.size):''}</p>
          <div className="wb-file-art" aria-hidden="true">{diskFileType(selected.name)&&!selected.directory?<img src="assets/modern-disk.png" alt=""/>:<WorkspaceIcon name={selected.directory?'folder':/\.sid$/i.test(selected.name)?'music':'file'} size={48}/>}</div>
          <div className="wb-file-actions">
            {!selected.directory&&(diskFileType(selected.name)||/\.(prg|crt|sid)$/i.test(selected.name))&&<WorkspaceButton icon="down" onClick={download} disabled={busy||!fileManagerOnline}>Download to Mac</WorkspaceButton>}
          </div>

          <details className="dw-details" onKeyDown={workspaceActionMenuEvents.onKeyDown}>
            <summary>Selected file actions</summary>
            <div className="dw-action-stack">
              {selected.directory&&!choosingDownloads&&<WorkspaceButton icon="down" onClick={()=>queueFolderDownload(selected)} disabled={busy||!fileManagerOnline||!window.c64Desktop?.downloadFolder}>Download folder</WorkspaceButton>}
              <details className="dw-details" onKeyDown={workspaceActionMenuEvents.onKeyDown}><summary><WorkspaceIcon name="edit"/> Rename</summary><form onSubmit={e=>{e.preventDefault();if(!busy&&!transferBusy)rename();}}><label className="dw-field">NEW NAME<input value={newName} onChange={e=>setNewName(e.target.value)} disabled={busy}/></label><WorkspaceButton icon="edit" onClick={rename} disabled={busy||transferBusy||!fileManagerOnline||!newName.trim()||newName===selected.name}>Apply name</WorkspaceButton></form></details>
              <WorkspaceButton icon="trash" danger onClick={()=>requestRemoteDelete([selected])} disabled={busy||transferBusy||!fileManagerOnline}>Delete from Ultimate</WorkspaceButton>
            </div>
          </details>
        </aside>}
        {!choosingDownloads&&!globalSearchActive&&selectedRemoteEntries.length>1&&<aside className="dw-inspector" aria-label="Selection summary">
          <div className="dw-eyebrow">SELECTED ITEMS</div><WorkspaceIcon name="folder" size={30}/>
          <h3>{selectedRemoteEntries.length} {CommandI18n.text('items selected')}</h3>
          <p>{formatWorkspaceBytes(selectedRemoteBytes)}</p>
          <p>{selectedRemoteFiles.length} {CommandI18n.text('files')} · {selectedRemoteEntries.length-selectedRemoteFiles.length} {CommandI18n.text('folders')}</p>
          <p>{selectedRemoteDisks.length} {CommandI18n.text('disk images')}</p>
        </aside>}
      </div>
      {(transferView||(!choosingDownloads&&!!transfers.length))&&<section className="dw-transfers" aria-label="Transfers">
        {transferView&&<div className="dw-transfer-intro">
          {!transfers.length&&<h2 className="dw-empty-transfer-heading" role="status">Your transfer queue is empty</h2>}
          <div className="dw-transfer-setup">
            <label className="dw-field dw-upload-destination">{CommandI18n.message('pair.2980dbbb7bca')}
              <select value={uploadDestination(path)} disabled={!fileManagerOnline||busy} onChange={event=>load(event.target.value,false)}>
                {uploadDestinations.map(folder=><option key={folder} value={folder}>{folder}</option>)}
              </select>
            </label>
            {miniButton}
            <div className="dw-toolbar dw-transfer-pickers">
              <WorkspaceButton primary icon="up" disabled={!fileManagerOnline||busy||queueLocked()} onClick={event=>{transferOpener.current=event.currentTarget;transferPicker.current?.click();}}>Add uploads</WorkspaceButton>
              <WorkspaceButton icon="folder" onClick={selectUploadFolder} disabled={busy||!fileManagerOnline||readingFolder||queueLocked()}>Upload folder</WorkspaceButton>
              <WorkspaceButton icon="down" disabled={!onBrowseFiles||busy} onClick={()=>{clearRemoteSelection();setSearchText('');setFileTypeFilter('all');setSearchScope('all');downloadStartCount.current=transfers.length;setChoosingDownloads(true);onBrowseFiles();if(fileManagerOnline)void load(path,false);}}>Choose downloads on Ultimate</WorkspaceButton>
            </div>
          </div>
          <details className="dw-details dw-transfer-help"><summary>{CommandI18n.message('pair.7b9cb5c14041')}</summary>
            <p className="dw-hint">Queue uploads and downloads here. Transfers continue while you use other modules.</p>
            <p className="dw-hint">Uploads use the displayed Ultimate folder. Choose a download destination when its save dialog opens. The queue lasts until the app closes.</p>
          </details>
          {!fileManagerOnline&&<div className="dw-toolbar"><span>Connect to Ultimate first.</span><WorkspaceButton icon="settings" onClick={onOpenConnectionSettings}>Connection</WorkspaceButton><WorkspaceButton icon="refresh" disabled={busy||!ftpHost.trim()} onClick={()=>load(path)}>Connect</WorkspaceButton></div>}
          <input ref={transferPicker} type="file" multiple hidden onChange={event=>{uploadMany(event.target.files,transferOpener.current);event.target.value='';}}/>
        </div>}
        {transfers.length>0&&<>
          <div className="dw-toolbar dw-queue-controls">
            {transferView?<h2>{CommandI18n.message('pair.8c1c5c5af642')}</h2>:<strong>Transfers</strong>}
            <label className="dw-field"><span>Show transfers</span>
              <select ref={transferFilterSelect} aria-label="Show transfers" value={transferFilter} onChange={event=>setTransferFilter(event.target.value)}>
                <option value="all">All transfers</option><option value="upload">Uploads</option>
                <option value="download">Downloads</option><option value="failed">Failed or cancelled</option>
              </select>
            </label>
            {transferFilter!=='all'&&<span className="dw-filter-count" role="status">{visibleTransfers.length} / {transfers.length}</span>}
            <div className="dw-toolbar dw-queue-actions">
              {!transferView&&miniButton}
              {transferBusy&&<WorkspaceButton icon="close" danger onClick={cancelUploads}>Cancel all transfers</WorkspaceButton>}
              <WorkspaceButton icon="close" onClick={clearTransfers} disabled={!transfers.some(job=>['done','failed','cancelled','skipped'].includes(job.status))}>Clear finished transfers</WorkspaceButton>
            </div>
          </div>
          <div className="dw-transfer-summary" role="status">
            <span>{formatWorkspaceBytes(queueTotals.bytes)} {queueTotals.known?' / '+formatWorkspaceBytes(queueTotals.size):CommandI18n.message('pair.f102a6927536')}</span>
            <span>{queueTotals.done} / {transfers.length} {CommandI18n.message('pair.cea70ba66115')}</span>
            {queueTotals.waiting>0&&<span>{queueTotals.waiting} {CommandI18n.text('waiting')}</span>}
            {queueTotals.failed>0&&<strong>{queueTotals.failed} {CommandI18n.text('failed')}</strong>}
          </div>
          {!visibleTransfers.length&&<div className="dw-toolbar dw-filter-empty">
            <span role="status">{CommandI18n.message('pair.09dbe142518d')}</span>
            <WorkspaceButton onClick={()=>{setTransferFilter('all');transferFilterSelect.current?.focus();}}>{CommandI18n.message('pair.0d6ef8549a93')}</WorkspaceButton>
          </div>}
        </>}
        <div className="dw-transfer-list">{visibleTransfers.map(job=><div className="dw-transfer-row" key={job.id} data-state={job.status} data-direction={job.direction}>
          <div className="wb-transfer-icon" aria-hidden="true"><WorkspaceIcon name={job.direction==='upload'?'up':'down'} size={27}/></div>
          <div className="dw-transfer-title">
            <strong data-literal="">{job.targetName}</strong>
            <WorkspaceType type={workspaceEntryType({name:job.targetName,directory:job.direction==='folder-download'})}/>
            <span className="dw-job-status">{CommandI18n.text(job.paused?'Paused':job.resuming?'Resuming…':{waiting:'Waiting',checking:'Checking destination…',conflict:'Choose an action',uploading:'Uploading…',downloading:'Downloading…',done:['download','folder-download'].includes(job.direction)?'Downloaded':'Uploaded',failed:'Failed',cancelled:'Cancelled',skipped:'Skipped'}[job.status])}</span></div>
          <small>{CommandI18n.text(['download','folder-download'].includes(job.direction)?'Ultimate → Computer':'Computer → Ultimate')} · {job.host} · {job.path}</small>
          <small>{formatWorkspaceBytes(job.bytes)}{job.size>0?' / '+formatWorkspaceBytes(Math.max(job.size,job.bytes)):''}{job.speed>0&&['uploading','downloading'].includes(job.status)?` · ${formatWorkspaceBytes(job.speed)}/s${job.eta!=null?` · ~${Math.ceil(job.eta)} s`:``}`:''}</small>
          <TransferByteMeter job={job}/>
          {job.error&&<p className="dw-notice is-error" role="alert">{job.error}</p>}
          <div className="dw-toolbar wb-transfer-actions dw-row-actions">{['failed','cancelled'].includes(job.status)&&<WorkspaceButton icon="refresh" aria-label="Retry this file" onClick={()=>retryTransfer(job)} disabled={!fileManagerOnline||job.configKey!==configKey}>Retry</WorkspaceButton>}
          {job.controlId&&<WorkspaceButton icon={job.paused?'play':'pause'} aria-label={job.paused?'Resume transfer':'Pause transfer'} disabled={job.pausePending||job.resuming} onClick={()=>controlTransfer(job.controlId,job.paused?'resume':'pause')}>{CommandI18n.text(job.paused?'Resume':'Pause')}</WorkspaceButton>}
          {['waiting','checking','conflict','uploading','downloading'].includes(job.status)&&<WorkspaceButton icon="close" aria-label="Cancel this file" onClick={()=>cancelTransfer(job)}>Cancel</WorkspaceButton>}</div>
          {['failed','cancelled'].includes(job.status)&&job.configKey!==configKey&&<p className="dw-hint">Reconnect to the original Ultimate before retrying these files.</p>}
        </div>)}</div>
        {transfers.some(job=>job.direction==='upload'&&['failed','cancelled'].includes(job.status))&&<p className="dw-hint">An interrupted upload may leave an incomplete file. Retrying checks the destination again.</p>}
      </section>}
    </div>}
