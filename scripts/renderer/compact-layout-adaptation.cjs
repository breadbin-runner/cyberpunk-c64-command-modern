'use strict';
const assert=require('node:assert/strict');
module.exports=source=>{
 const replace=(before,after)=>{assert.equal(source.split(before).length-1,1,'Compact layout anchor: '+before.slice(0,90));source=source.replace(before,after);};
 // Keep the shared state and device actions; place Disk Flip after each page's work.
 replace('<CommandPageHeading title="FILE MANAGER" note="ULTIMATE STORAGE · BROWSE · TRANSFER · MOUNT" /><DiskFlipPanel model={diskFlip}/>','<CommandPageHeading title="FILE MANAGER" note="ULTIMATE STORAGE · BROWSE · TRANSFER · MOUNT" />');
 replace('onOpenConnectionSettings={() => setShowFileManagerConnection(true)}\n          />\n        </div>}','onOpenConnectionSettings={() => setShowFileManagerConnection(true)}\n          /><DiskFlipPanel model={diskFlip} currentPage={activePage} onOpenInMedia={id=>openDiskFlipItem(id,"media")} onOpenInWorkbench={id=>openDiskFlipItem(id,"disk")} opening={flipOpenBusy}/>\n        </div>}');
 replace('</WorkspaceDropGuide>}\n<DiskFlipPanel model={diskFlip}/>\n        <div className="c64-panel">','</WorkspaceDropGuide>}\n        <div className="c64-panel">');
 const basketEnd=source.indexOf('        <div className="c64-footer">',source.indexOf('        <div className="c64-panel" ref={basketRef}>'));
 assert.ok(basketEnd>0,'Workbench footer missing');
 source=source.slice(0,basketEnd)+'        <DiskFlipPanel model={diskFlip} currentPage={activePage} onOpenInMedia={id=>openDiskFlipItem(id,"media")} onOpenInWorkbench={id=>openDiskFlipItem(id,"disk")} opening={flipOpenBusy}/>\n'+source.slice(basketEnd);
 const toolbarStart=source.indexOf('            <div className="dw-workbench-toolbar">');
 const toolbarEnd=source.indexOf('            <DiskAutostartNotice model={autostart}/>',toolbarStart);
 assert.ok(toolbarStart>0&&toolbarEnd>toolbarStart,'Workbench toolbar missing');
 source=source.slice(0,toolbarStart)+`            <div className="dw-workbench-toolbar dw-workbench-primary">
              <WorkspaceButton primary icon="folder" onClick={()=>fileInputRef.current?.click()} onDragOver={event=>workspaceAllowDrop(event,!workbenchWriteBusy)} onDrop={dropOpenDisk} disabled={workbenchWriteBusy}>Open disk image</WorkspaceButton>
              <span className="dw-workbench-current">{diskInfo?\`\${diskInfo.diskName||'Disk'} · \${format?.toUpperCase()}\`:'No disk open'}</span>
              <WorkspaceButton icon="close" onClick={clearOpenDisk} disabled={!bytes}>Clear directory</WorkspaceButton>
              <WorkspaceButton icon="save" onClick={downloadImage} disabled={!bytes}>Save disk as…</WorkspaceButton>
              <details className="dw-workbench-more"><summary>More actions</summary><div className="dw-workbench-more-actions">
                <WorkspaceButton icon="plus" onClick={()=>diskFlip.addCurrent(bytes,format,diskInfo?.diskName)} disabled={!bytes||diskFlip.busy}>Add snapshot to Disk Flip</WorkspaceButton>
                <WorkspaceButton icon="disk" onClick={()=>diskFlip.mountCurrent(bytes,format,diskInfo?.diskName)} disabled={!bytes||!ultimateEnabled||diskFlip.busy}>Mount only · no reset</WorkspaceButton>
                <WorkspaceButton icon="next" onClick={()=>navigateToPage('media')} disabled={!diskFlip.items.length}>Open set in Media Launcher</WorkspaceButton>
                <WorkspaceButton icon="play" onClick={()=>autostart.start({bytes,format,diskInfo,origin:imageOrigin})} disabled={!bytes||!ultimateEnabled||autostart.busy||!firstStartableEntry(diskInfo)}>Mount and start</WorkspaceButton>
              </div></details>
            </div>
`+source.slice(toolbarEnd);
 replace('const [showLocalPane,setShowLocalPane]=useState(false);','const [showLocalPane,setShowLocalPane]=useState(true);');
 // The classic PETSCII/BAM display remains available, but its large CRT panel
 // opens on demand so the editable directory and selected-entry preview lead.
 replace('            <div className="c64-panel">\n              <div className="c64-panel-header">\n                <div className="c64-panel-title">DISK PREVIEW</div>',
   '            <details className="dw-disk-analysis"><summary>Classic directory & BAM</summary><div className="c64-panel">\n              <div className="c64-panel-header">\n                <div className="c64-panel-title">DISK PREVIEW</div>');
 replace('            </div>\n\n            <div className="dw-workbench-panes">','            </div></details>\n\n            <div className="dw-workbench-panes">');
 // Put directory and preview side by side. The local work area opens only when needed.
 const panes=source.indexOf('            <div className="dw-workbench-panes">');
 const directory=source.indexOf('            <div className={`c64-panel dw-disk-pane',panes);
 const local=source.slice(panes+'            <div className="dw-workbench-panes">\n'.length,directory);
 assert.ok(panes>0&&directory>panes&&local.includes('dw-local-pane'),'Local work area missing');
 source=source.slice(0,panes)+'            <div className="dw-workbench-panes">\n            <details className="dw-workbench-secondary"><summary>Local files &amp; collection basket</summary>'+local+'</details>\n'+source.slice(directory);
 replace('            {selected && (\n              <div className="c64-panel">','            {selected && (\n              <div className="c64-panel dw-selected-preview">');
 replace('            )}\n          </div>\n        )}\n\n\n        <div className="c64-panel" ref={basketRef}>',
   '            )}\n            {!selected&&<div className="c64-panel dw-preview-empty"><div className="c64-panel-header"><div className="c64-panel-title">PREVIEW · START</div></div><div className="dw-empty">Select a disk entry to see its preview and start options.</div></div>}\n          </div>\n        )}\n\n\n        <details className="dw-basket-details"><summary>Collection basket ({collected.length})</summary><div className="c64-panel" ref={basketRef}>');
 replace('        <DiskFlipPanel model={diskFlip} currentPage={activePage} onOpenInMedia={id=>openDiskFlipItem(id,"media")} onOpenInWorkbench={id=>openDiskFlipItem(id,"disk")} opening={flipOpenBusy}/>\n        <div className="c64-footer">','        </details>\n        <DiskFlipPanel model={diskFlip} currentPage={activePage} onOpenInMedia={id=>openDiskFlipItem(id,"media")} onOpenInWorkbench={id=>openDiskFlipItem(id,"disk")} opening={flipOpenBusy}/>\n        <div className="c64-footer">');
 replace('{!diskInfo && <div className="dw-workbench-empty-local">','{!diskInfo && <details className="dw-workbench-empty-local dw-workbench-secondary"><summary>Local files &amp; collection basket</summary>');
 replace('</div>}\n        {!diskInfo && (','</details>}\n        {!diskInfo && (');
 replace('{activePage !== "disk" && <div className="cc-global-status">','{!["disk","files","media"].includes(activePage) && <div className="cc-global-status">');
 // The launch panel owns the selection and keeps the same runner functions.
 replace('className={\`u64-control-panel \${lightPage ? "cc-light-page" : ""}\`}', 'className={\`u64-control-panel \${lightPage ? "cc-light-page" : activePage === "media" ? "cc-media-page" : ""}\`}');
 const mediaStart=source.indexOf('      {activePage === "media" && <MediaDropArea');
 const mediaEnd=source.indexOf('      {activePage === "light"',mediaStart);
 assert.ok(mediaStart>0&&mediaEnd>mediaStart,'Media layout missing');
 source=source.slice(0,mediaStart)+`      {activePage === "media" && <MediaDropArea diskFlip={diskFlip} upload={upload} ready={isReady} autostart={autostart} selectedFile={selectedFile} selectedPreviewKind={selectedPreviewKind} onPlaySelectedSid={onPlaySelectedSid} incomingDisk={mediaSelection}><DiskFlipPanel model={diskFlip} currentPage={activePage} onOpenInMedia={onOpenFlipInMedia} onOpenInWorkbench={onOpenFlipInWorkbench} opening={flipOpenBusy}/></MediaDropArea>}

`+source.slice(mediaEnd);
 replace('function C64UltimatePanel({ diskFlip, mediaSelection','function C64UltimatePanel({ diskFlip, autostart, mediaSelection');
 replace('            diskFlip={diskFlip}\n            mediaSelection={mediaSelection}','            diskFlip={diskFlip}\n            autostart={autostart}\n            mediaSelection={mediaSelection}');
 return source;
};
