<div className="dw-workbench-toolbar dw-workbench-primary wb-image-header">
  <img alt="" src="assets/modern-disk.png"/>
  <div className="wb-image-name"><h2 className="dw-workbench-current" data-literal="">{diskInfo?workbenchFilename||diskInfo.diskName:CommandI18n.message('pair.e0424cba8921')}</h2>
    <p>{diskInfo?[
      diskInfo.diskName,
      format==='d64'?CommandI18n.message('pair.a7b2b4e92a1d'):CommandI18n.message('pair.8e06d941e36d'),
      diskInfo.freeBlocks!=null?diskInfo.freeBlocks+' '+CommandI18n.message('pair.7438aab38359'):null
    ].filter(Boolean).join(' · '):'D64 · D71 · D81'}</p>
    {bytes&&bytes!==savedDiskBytes.current&&<span className="wb-changed">{CommandI18n.message('pair.f62145b88a0e')}</span>}
    {exportNotice&&exportNotice.bytes===bytes&&<p role="status">{exportNotice.text}</p>}
  </div>
  <div className="wb-image-actions">
    <details className="dw-workbench-more" {...workspaceActionMenuEvents}>
      <summary>{CommandI18n.message('pair.e467bd923e89')}</summary><div className="dw-workbench-more-actions">
        {diskInfo&&<WorkspaceButton icon="folder" onClick={event=>{imagePickerOpener.current=event.currentTarget;fileInputRef.current?.click();}} disabled={workbenchWriteBusy}>Open disk image</WorkspaceButton>}
        <WorkspaceButton icon="plus" onClick={()=>confirmReplaceDisk(createBlankDisk)} disabled={workbenchWriteBusy}>{CommandI18n.message('pair.b18730786e70')}</WorkspaceButton>
        <WorkspaceButton icon="close" onClick={clearOpenDisk} disabled={!bytes||workbenchWriteBusy}>{CommandI18n.message('pair.7ed3d4605c0c')}</WorkspaceButton>
        <WorkspaceButton icon="plus" onClick={()=>diskFlip.addCurrent(bytes,format,diskInfo?.diskName)} disabled={!bytes||diskFlip.busy}>Add snapshot to Disk Flip</WorkspaceButton>
        <WorkspaceButton icon="disk" onClick={()=>diskFlip.mountCurrent(bytes,format,diskInfo?.diskName)} disabled={!bytes||!ultimateEnabled||diskFlip.busy}>Mount only · no reset</WorkspaceButton>
        {moduleOn(prefs.modules,'flip')&&<WorkspaceButton icon="next" onClick={()=>navigateToPage('flip')} disabled={!diskFlip.items.length}>{CommandI18n.message('pair.0e72a67c495b')}</WorkspaceButton>}
        <WorkspaceButton icon="play" onClick={()=>autostart.start({bytes,format,diskInfo,origin:imageOrigin})} disabled={!bytes||!ultimateEnabled||autostart.busy||!firstStartableEntry(diskInfo)}>Mount and start</WorkspaceButton>
      </div>
    </details>
    {diskInfo?<WorkspaceButton icon="save" primary disabled={exportingDisk||workbenchWriteBusy} onClick={downloadImage}>{CommandI18n.message('pair.250149723dcd')}</WorkspaceButton>:
      <WorkspaceButton primary icon="folder" onClick={event=>{imagePickerOpener.current=event.currentTarget;fileInputRef.current?.click();}} onDragOver={event=>workspaceAllowDrop(event,!workbenchWriteBusy)} onDrop={dropOpenDisk} disabled={workbenchWriteBusy}>Open disk image</WorkspaceButton>}
  </div>
</div>
