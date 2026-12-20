'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=source=>{
  const replace=(before,after)=>{assert.equal(source.split(before).length-1,1,'Drag/drop anchor: '+before.slice(0,80));source=source.replace(before,after);};
  replace('<div className={`dw-workspace ${activePage === "disk" ? "" : "cc-hidden-page"}`}>','<div className={`dw-workspace ${activePage === "disk" ? "" : "cc-hidden-page"} ${workbenchDragKind?"is-dragging":""}`} onDragOver={event=>workspaceAllowDrop(event,!workbenchWriteBusy)} onDrop={dropOnWorkbench}>');
  replace('onDragStart={event=>{event.dataTransfer.setData("application/x-c64-disk-entry",String(diskInfo.files.indexOf(f)));event.dataTransfer.effectAllowed="copy";}}','onDragStart={event=>beginDiskEntryDrag(event,f)}');
  replace('onDragOver={event=>{if(format!=="d64")return;event.preventDefault();event.dataTransfer.dropEffect="copy";setDiskDropActive(true);}}','onDragOver={event=>{workspaceAllowDrop(event,!workbenchWriteBusy);if(workspaceDragKind(event.dataTransfer))setDiskDropActive(true);}}');
  // The local file area must also be available before a disk has been opened.
  replace('{!diskInfo && (','{!diskInfo && <div className="dw-workbench-empty-local">'+fs.readFileSync(path.join(__dirname,'../../src/disks/workbench-local-pane.jsx'),'utf8')+'</div>}\n        {!diskInfo && (');
  replace('onClick={()=>fileInputRef.current?.click()}>Open disk image','onClick={()=>fileInputRef.current?.click()} onDragOver={event=>workspaceAllowDrop(event,!workbenchWriteBusy)} onDrop={dropOpenDisk} disabled={workbenchWriteBusy}>Open disk image');
  replace('function CommandCenterNavigation({ activePage, onNavigate, ultimateEnabled, onInfo, modules: moduleFlags }) {',`function CommandCenterNavigation({ activePage, onNavigate, ultimateEnabled, onInfo, modules: moduleFlags }) {
    const dragTimer=useRef(null),dragPage=useRef('');
    const clearDrag=()=>{clearTimeout(dragTimer.current);dragPage.current='';};
    useEffect(()=>{window.addEventListener('dragend',clearDrag);window.addEventListener('drop',clearDrag);return()=>{clearDrag();window.removeEventListener('dragend',clearDrag);window.removeEventListener('drop',clearDrag);};},[]);
    const dragNavigate=(event,page)=>{
      if(!workspaceDragKind(event.dataTransfer)||workspaceModalOpen())return;
      event.preventDefault();event.dataTransfer.dropEffect='none';
      if(page.id===activePage||dragPage.current===page.id)return;
      clearDrag();dragPage.current=page.id;
      dragTimer.current=setTimeout(()=>onNavigate(page.id,{drag:true}),450);
    };`);
  replace('      onClick={() => onNavigate(page.id)}','      onClick={() => onNavigate(page.id)} onDragEnter={event=>dragNavigate(event,page)} onDragOver={event=>dragNavigate(event,page)} onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget))clearDrag();}} onDrop={event=>{event.preventDefault();clearDrag();}}');
  replace('const navigateToPage = useCallback((page) => {','const navigateToPage = useCallback((page, options = {}) => {');
  replace('topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })','topRef.current?.scrollIntoView({ behavior: options.drag ? "instant" : "smooth", block: "start" })');
  replace('{activePage === "media" && <><DiskFlipPanel model={diskFlip}/>', '{activePage === "media" && <MediaDropArea diskFlip={diskFlip} upload={upload} ready={isReady}><DiskFlipPanel model={diskFlip}/>');
  const media=source.indexOf('{activePage === "media" && <MediaDropArea');
  const end=source.indexOf('{activePage === "light"',media);
  const close=source.lastIndexOf('</div></>}',end);
  assert.ok(close>media,'Media drop closing anchor');
  source=source.slice(0,close)+source.slice(close).replace('</div></>}','</div></MediaDropArea>}');
  return fs.readFileSync(path.join(__dirname,'../../src/files/media-drop.jsx'),'utf8')+'\n'+source;
};
