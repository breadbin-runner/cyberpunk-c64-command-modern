/* Disk workspace additions. All device writes are explicit; Disk Flip never
   resets/enables a drive, changes its type, or saves device configuration. */
// Files stay in memory for an internal drag; the transfer carries only a token.
// Capture the payload at drop time, before dragend clears it.
let workspaceDragPayload=null;
const WORKSPACE_DRAG_TYPE='application/x-c64-files';
function workspaceBeginDrag(event,files,names,source='local') {
  const token=crypto.randomUUID();
  workspaceDragPayload={token,files,names:names||files.map(file=>file.name),source};
  event.dataTransfer.setData(WORKSPACE_DRAG_TYPE,token);
  event.dataTransfer.effectAllowed='copy';
}
function workspaceDragKind(transfer) {
  const types=Array.from(transfer?.types||[]);
  return types.includes(WORKSPACE_DRAG_TYPE)?'app-files':types.includes('Files')?'files':'';
}
// Finder and Explorer can withhold names until drop. In that case keep every applicable destination available.
function workspaceDragNames(transfer) {
  if (workspaceDragKind(transfer)==='app-files') return workspaceDragPayload?.names || [];
  return Array.from(transfer?.files || [],file=>file.name);
}
function workspaceFolderDrag(transfer) {
  return Array.from(transfer?.items || []).some(item=>item.webkitGetAsEntry?.()?.isDirectory);
}
// Capture the entries during the drop event. Chromium invalidates the drag
// data afterwards and may return directories in several batches.
async function readUploadEntries(entries,signal) {
  const items=[];
  async function visit(entry,parent) {
    signal.throwIfAborted();
    const parts=[...parent,entry.name];
    if(entry.isDirectory){
      const reader=entry.createReader();
      for(;;){
        signal.throwIfAborted();
        const batch=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));
        if(!batch.length)break;
        for(const child of batch)await visit(child,parts);
      }
    }else if(entry.isFile){
      // Keep the original File so the preload can stream it from disk.
      const file=await new Promise((resolve,reject)=>entry.file(resolve,reject));
      items.push({file,parts});
    }else throw Error('Unsupported entry');
  }
  for(const entry of entries)await visit(entry,[]);
  return items;
}
// All three import paths (Finder drop, local staging and chooser) use the same list.
const WORKBENCH_ENTRY_TYPES = ['prg','seq','usr','sid'];
const WORKBENCH_ENTRY_ACCEPT = WORKBENCH_ENTRY_TYPES.map(ext=>'.'+ext).join(',');
function workbenchEntryType(name) {
  const match=/\.([^.]+)$/.exec(name);
  const ext=match?.[1].toLowerCase();
  return WORKBENCH_ENTRY_TYPES.includes(ext) ? ext : null;
}
// A SID is stored verbatim as a PRG directory entry. Reserve four of the
// sixteen PETSCII characters for .SID, even when two stems truncate alike.
function workbenchSidName(filename,used) {
  const stem=filename.replace(/(?:\.sid)+$/i,'').toUpperCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'').replace(/[^A-Z0-9 ._+!()\-]/gu,'_').trim() || 'TUNE';
  for(let n=1;;n++){
    const suffix=n===1?'':'-'+n;
    const candidate=stem.slice(0,12-suffix.length).trimEnd()+suffix+'.SID';
    if(!used.has(candidate))return candidate;
  }
}
function workbenchExportName(entry,data) {
  const name=(entry.name||'').trim()||'UNTITLED';
  if(parseHvscSidHeader(data))return name.replace(/(?:\.sid)+$/i,'')+'.sid';
  return name+'.'+entry.type.toLowerCase();
}
function workspaceDiskDrag(transfer) {
  if(workspaceFolderDrag(transfer))return 'unsupported';
  const names=workspaceDragNames(transfer);
  if(!names.length)return 'unknown';
  if(names.every(name=>/\.(d64|d71|d81)$/i.test(name)))return 'images';
  if(names.every(workbenchEntryType))return 'entries';
  return 'unsupported';
}
function workspaceSidDrag(transfer) {
  if(workspaceFolderDrag(transfer))return 'unsupported';
  const names=workspaceDragNames(transfer);
  return !names.length || names.some(name=>/\.sid$/i.test(name))?'sid':'unsupported';
}
function workspaceFileDrag(transfer) {
  return workspaceFolderDrag(transfer)?'folder':'files';
}
function workspaceModalOpen({allowLiveKeyboard=false,allowLiveVideo=false,allowStudio=false}={}) {
  const dialogs=document.querySelectorAll('.c64-dialog-backdrop,.cx-firstrun-backdrop,dialog[open]');
  return Array.from(dialogs).some(el=>el.getClientRects().length &&
    !(allowLiveKeyboard&&el.classList.contains('device-key-backdrop'))&&
    !(allowLiveVideo&&el.matches('dialog.vic-monitor[data-flip-active]'))&&
    !(allowStudio&&el.matches('dialog.vic-monitor[data-studio-active]')));
}
function workspaceAllowDrop(event,allowed=true,allowUnknown=false) {
  if(!allowUnknown&&!workspaceDragKind(event.dataTransfer))return false;
  event.preventDefault();event.stopPropagation();
  const accepted=allowed&&!workspaceModalOpen();
  event.dataTransfer.dropEffect=accepted?'copy':'none';
  return accepted;
}
async function workspaceDroppedFiles(transfer) {
  const token=transfer.getData(WORKSPACE_DRAG_TYPE);
  if(token){
    const payload=workspaceDragPayload;
    if(!payload||payload.token!==token)throw Error('The dragged files are no longer available. Try again.');
    return typeof payload.files==='function'?await payload.files():payload.files;
  }
  const items=Array.from(transfer.items||[]);
  if(items.some(item=>item.webkitGetAsEntry?.()?.isDirectory))throw Error('Drop individual files, not folders.');
  const files=Array.from(transfer.files||[]);
  if(files.length)return files;
  const itemFiles=items.filter(item=>item.kind==='file').map(item=>item.getAsFile?.()).filter(Boolean);
  if(itemFiles.length)return itemFiles;
  // Windows archive managers can expose a native OLE drop without forwarding a
  // File to Chromium. Show only format names, never paths or clipboard contents.
  const types=Array.from(transfer.types||[]).map(type=>String(type).slice(0,80));
  const itemTypes=items.map(item=>`${item.kind}:${String(item.type||'?').slice(0,80)}`);
  throw Error(`No readable file was provided. Drag types: ${types.join(', ')||'none'}; items: ${itemTypes.join(', ')||'none'}. Send these details to the developer, or extract the file and drag it from Explorer.`);
}
function useWorkspaceDropGuide(active,allowUnknown=false,classify=null) {
  const [kind,setKind]=useState('');
  useEffect(()=>{
    if(!active){setKind('');return;}
    const over=event=>{
      const dragged=workspaceDragKind(event.dataTransfer)||(allowUnknown&&event.target?.closest?.('.dw-manager')?'unknown':'');
      if(!dragged)return;
      event.preventDefault();event.dataTransfer.dropEffect='none';
      setKind(workspaceModalOpen()?'':classify?classify(event.dataTransfer):dragged);
    };
    const clear=()=>setKind('');
    const leave=event=>{if(!event.relatedTarget&&(event.clientX<=0||event.clientY<=0||event.clientX>=innerWidth||event.clientY>=innerHeight))clear();};
    // Keep the guide mounted until React has handled the drop on its target.
    const drop=event=>{if(workspaceDragKind(event.dataTransfer)||(allowUnknown&&event.target?.closest?.('.dw-manager')))event.preventDefault();setTimeout(clear,0);};
    const end=()=>{clear();workspaceDragPayload=null;};
    const key=event=>{if(event.key==='Escape')end();};
    window.addEventListener('dragenter',over,true);window.addEventListener('dragover',over,true);
    window.addEventListener('dragleave',leave,true);window.addEventListener('drop',drop,true);
    window.addEventListener('dragend',end);window.addEventListener('blur',clear);window.addEventListener('keydown',key);
    return()=>{window.removeEventListener('dragenter',over,true);window.removeEventListener('dragover',over,true);
      window.removeEventListener('dragleave',leave,true);window.removeEventListener('drop',drop,true);
      window.removeEventListener('dragend',end);window.removeEventListener('blur',clear);window.removeEventListener('keydown',key);};
  },[active,allowUnknown,classify]);
  return kind;
}
function WorkspaceDropGuide({title,hint,children}) {
  return <div className="dw-drop-overlay"><div className="dw-drop-panel">
    <div className="dw-drop-heading"><WorkspaceIcon name="folder" size={20}/><strong>{title}</strong></div>
    <p>{hint || CommandI18n.text('Drop into a file area or choose a destination below.')}</p>
    {children && <div className="dw-drop-targets">{children}</div>}
  </div></div>;
}
function WorkspaceDropTarget({icon,title,description,disabled,onDrop,allowUnknown=false}) {
  // Finder drags don't reliably update CSS :hover.
  const [dragOver,setDragOver]=useState(false);
  return <div className={`dw-drop-target${disabled?' is-disabled':dragOver?' is-drag-over':''}`} role="group" aria-label={title}
    onDragEnter={()=>setDragOver(!disabled)}
    onDragOver={event=>setDragOver(workspaceAllowDrop(event,!disabled,allowUnknown))}
    onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget))setDragOver(false);}}
    onDrop={event=>{setDragOver(false);event.preventDefault();event.stopPropagation();if(!disabled&&!workspaceModalOpen())onDrop(event);}}>
    <WorkspaceIcon name={icon} size={24}/><strong>{title}</strong><span>{description}</span>
  </div>;
}
const DISK_SET_LIMIT = 32;
function formatWorkspaceBytes(value) {
  const bytes=Number(value);if(!Number.isFinite(bytes)||bytes<0)return '—';
  return bytes<1024?`${bytes} B`:bytes<1048576?`${(bytes/1024).toFixed(1)} KB`:`${(bytes/1048576).toFixed(1)} MB`;
}
function formatTransferEta(seconds) {
  if(!Number.isFinite(seconds)||seconds<=0)return '';
  const total=Math.ceil(seconds);
  if(total>99*3600)return '>99 h';
  const hours=Math.floor(total/3600);
  const two=value=>String(value).padStart(2,'0');
  return (hours?hours+':':'')+two(Math.floor(total/60)%60)+':'+two(total%60);
}
// A row describes the current file, not a byte percentage across unrelated jobs.
// Never pass File objects, DOM references, paths or connection data to the monitor.
function transferMiniSnapshot(jobs) {
  function row(items,label) {
    const active=items.find(job=>['uploading','downloading','checking','conflict'].includes(job.status));
    const job=active||['waiting','failed','cancelled','skipped'].map(status=>items.find(item=>item.status===status)).find(Boolean)||items.at(-1);
    const state=job?.status||'idle';
    const done=items.filter(item=>item.status==='done').length;
    const running=state==='uploading'||state==='downloading';
    const bytes=Math.max(0,Number(job?.bytes)||0);
    const percent=running&&job.size>0&&bytes<=job.size?Math.floor(100*bytes/job.size):null;
    const paused=running&&!!job.paused;
    const eta=!paused&&percent!==null&&percent<100&&job.speed>0?formatTransferEta(job.eta):'';
    const status=running ? (percent===null?formatWorkspaceBytes(bytes):percent+' %') :
      CommandI18n.text({idle:'No activity',checking:'Checking destination…',conflict:'Choose an action',
        waiting:'In queue',failed:'Transfer failed',cancelled:'Cancelled',skipped:'Skipped',
        done:job?.direction==='upload'?'Uploaded':'Downloaded'}[state]);
    return {label:CommandI18n.text(label),state,status,percent,eta,
      controlId:running&&percent!==100?job.controlId:null,paused,pausePending:running&&!!(job.pausePending||job.resuming),
      count:items.length?done+'/'+items.length:'',
      name:String(job?.targetName||'').slice(0,255),
      rate:paused?CommandI18n.text('Paused'):running&&job.resuming?CommandI18n.text('Resuming…'):running&&job.speed>0?formatWorkspaceBytes(Math.round(job.speed))+'/s':'',
      detail:running&&percent!==null?formatWorkspaceBytes(bytes)+' / '+formatWorkspaceBytes(job.size):status};
  }
  const upload=row(jobs.filter(job=>job.direction==='upload'),'Uploads');
  const download=row(jobs.filter(job=>['download','folder-download'].includes(job.direction)),'Downloads');
  return {upload,download,needsAction:upload.state==='conflict',
    etaLabel:CommandI18n.text('Estimated time remaining'),
    pause:CommandI18n.text('Pause transfer'),resume:CommandI18n.text('Resume transfer'),cancel:CommandI18n.text('Cancel this file'),
    language:CommandI18n.language,paper:document.querySelector('.modern-shell')?.dataset.theme==='paper',look:transferMiniLook(),
    title:CommandI18n.text('Transfer Center'),restore:CommandI18n.text('Open Transfer Center')};
}
// Das Minifenster kennt das Themeprofil nicht und bekommt Design und Akzent mit den Daten.
function transferMiniLook() {
  const {commandTheme:theme,scanlines}=document.documentElement.dataset,shell=document.querySelector('.modern-shell');
  return {theme,scanlines,accent:shell?getComputedStyle(shell).getPropertyValue('--selected').trim():''};
}
function workspaceEntryType(entry) {
  if(entry.directory)return 'FOLDER';
  return /\.([a-z0-9]{1,8})$/i.exec(entry.name||'')?.[1].toUpperCase() || 'FILE';
}
function workspaceFileIcon(type) {
  if(type==='FOLDER')return 'folder';
  if(['D64','D71','D81','G64','DNP','C64SET'].includes(type))return 'disk';
  if(['SID','MUS','MOD','WAV'].includes(type))return 'music';
  return 'document';
}
function WorkspaceType({type}) {
  const text=type==='FOLDER'||type==='FILE'?CommandI18n.text(type):type;
  return <span className="dw-file-type" data-kind={workspaceFileIcon(type)}>{text}</span>;
}
function WorkspaceLocalFile({file}) {
  const type=workspaceEntryType(file);
  return <>
    <WorkspaceIcon name={workspaceFileIcon(type)}/>
    <span className="dw-file-name">{file.name}</span>
    <WorkspaceType type={type}/>
    <small className="dw-file-size">{formatWorkspaceBytes(file.size)}</small>
  </>;
}
function diskFileType(name) { return /\.(d64|d71|d81)$/i.exec(name || '')?.[1].toLowerCase() || null; }
async function diskFlipItemFile(item,{host,ftpUser,ftpPassword}) {
  if(!item||!diskFileType(item.name))throw Error('Select a disk image in Disk Flip first.');
  let bytes;
  if(item.source==='local')bytes=item.bytes;
  else if(item.source==='ultimate'){
    if(diskSetHost(item.host)!==diskSetHost(host))throw Error('Connect to the Ultimate that contains this disk.');
    const config={host,port:21,username:ftpUser.trim()||'anonymous',password:ftpPassword};
    const blob=await fetchData(`http://127.0.0.1:6464/download?path=${encodeURIComponent(diskSetPath(item.path))}`,
      {headers:{'X-U64-Config':JSON.stringify(config)}},readBridgeDownload,120000);
    bytes=new Uint8Array(await blob.arrayBuffer());
  }else throw Error('This Disk Flip item has no readable source.');
  if(!(bytes instanceof Uint8Array)||detectFormat(bytes.length)!==diskFileType(item.name))throw Error(`Invalid disk image: ${item.name}`);
  return new File([bytes],item.name,{type:'application/octet-stream'});
}
function diskSetHost(host) {
  const value = String(host || '').trim().replace(/\/$/,'');
  if (!value) throw Error('Set the Ultimate address in Info first.');
  const url = new URL(/^https?:\/\//i.test(value) ? value : `http://${value}`);
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    throw Error('Use an Ultimate address without a path or credentials.');
  return url.origin;
}
function diskSetPath(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || /[\u0000-\u001f\u007f\\]/.test(path) || path.split('/').some(p=>p==='.'||p==='..'))
    throw Error('The disk path is invalid.');
  return path;
}
function diskSetDrive(data, drive) {
  return (data?.drives || []).find(item=>item && Object.hasOwn(item,drive))?.[drive] || null;
}
function diskDriveEnabled(drive) { return [true,1,'true','1','Enabled','enabled','on'].includes(drive?.enabled); }
function diskMountedName(drive) {
  return drive?.image_file || (allocatedUploadPath.test(drive?.image_path||'')?drive.image_path:'');
}
function diskMountedPath(drive) {
  const file=diskMountedName(drive), directory=drive?.image_path;
  if(file.startsWith('/'))return file;
  if(!file)return null;
  if(directory===file||directory?.endsWith('/'+file))return directory;
  return file&&directory?String(directory).replace(/\/$/,'')+'/'+file:null;
}
// Uploaded disks can be reported under firmware-assigned paths. Keep only the
// last confirmed association per device and drive; paths stay in the protocol.
const uploadedDiskNames=new Map();
const allocatedUploadPath=/^\/Temp\/(?:cache\/upload\/)?temp[0-9a-f]{4}$/i;
function isInternalDiskPath(reported) {
  const file=reported.split('/').pop();
  return /^\/Temp\//i.test(reported)||/^disk-flip-.*\.(d64|d71|d81)$/i.test(file)||/^temp[0-9a-f]{4}$/i.test(file);
}
function diskDisplayName(info,host,drive) {
  const reported=diskMountedPath(info)||diskMountedName(info);
  if(!reported)return '';
  if(!isInternalDiskPath(reported))return reported.split('/').pop();
  const known=host&&uploadedDiskNames.get(diskSetHost(host)+'/'+drive);
  if(known&&known.path===reported)return known.name;
  return CommandI18n.text(`Drive ${drive.toUpperCase()} in use`);
}
function diskBytesBase64(bytes) {
  let text=''; for(let i=0;i<bytes.length;i+=32768) text+=String.fromCharCode(...bytes.subarray(i,i+32768));
  return btoa(text);
}
function diskSetDocument(name,items) {
  return {format:'c64-command-disk-set',version:1,name:name.trim() || 'Untitled set',
    disks:items.map(item=>item.source==='ultimate' ? {name:item.name,source:'ultimate',host:item.host,path:item.path} :
      {name:item.name,source:'local',data:diskBytesBase64(item.bytes)})};
}
function parseDiskSet(value) {
  if (!value || value.format!=='c64-command-disk-set' || value.version!==1 || !Array.isArray(value.disks) || !value.disks.length || value.disks.length>DISK_SET_LIMIT)
    throw Error('Choose a supported disk set containing 1–32 disks.');
  const items=value.disks.map(entry=>{
    if(!entry || typeof entry!=='object') throw Error('The set contains an invalid disk entry.');
    if (typeof entry.name!=='string' || entry.name.length>255 || /[\u0000-\u001f\u007f]/.test(entry.name) || !diskFileType(entry.name)) throw Error('The set contains an invalid disk name.');
    const item={id:crypto.randomUUID(),name:entry.name,type:diskFileType(entry.name),source:entry.source};
    if(entry.source==='ultimate') return {...item,host:diskSetHost(entry.host),path:diskSetPath(entry.path)};
    if(entry.source!=='local' || typeof entry.data!=='string' || entry.data.length>1200000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(entry.data)) throw Error('The set contains invalid disk data.');
    const bytes=Uint8Array.from(atob(entry.data),char=>char.charCodeAt(0));
    if(detectFormat(bytes.length)!==item.type) throw Error(`Invalid disk image: ${item.name}`);
    return {...item,bytes};
  });
  return {name:typeof value.name==='string'?value.name.slice(0,80):'Imported set',items};
}
async function mountFlipDisk({item,drive,host,password,request=fetchData,signal,onMounting}) {
  if(!['a','b'].includes(drive) || !item || !diskFileType(item.name)) throw Error('Choose a disk and drive A or B.');
  const origin=diskSetHost(host), headers=password?{'X-Password':password}:{};
  if(item.source==='ultimate' && diskSetHost(item.host)!==origin) throw Error('This disk belongs to a different Ultimate. Reconnect to that device or add the disk again.');
  // Read before writing. Never implicitly enable/reset a disabled drive.
  const before=await request(`${origin}/v1/drives`,{headers,signal},readRestResponse);
  const current=diskSetDrive(before,drive);
  if(!current) throw Error(`Drive ${drive.toUpperCase()} is not reported by the Ultimate.`);
  if(!diskDriveEnabled(current)) throw Error(`Drive ${drive.toUpperCase()} is disabled. Enable it in C64 Remote Control first.`);
  const type=diskFileType(item.name);
  let url=`${origin}/v1/drives/${drive}:mount?type=${type}&mode=readonly`, options={method:'PUT',headers,signal};
  if(item.source==='ultimate') url+=`&image=${encodeURIComponent(diskSetPath(item.path))}`;
  else {
    if(!(item.bytes instanceof Uint8Array) || detectFormat(item.bytes.length)!==type) throw Error('The local disk data is invalid.');
    options={method:'POST',signal,headers:{...headers,'Content-Type':'application/octet-stream',
      'Content-Disposition':`attachment; filename="disk-flip-${item.id.replace(/[^a-z0-9-]/gi,'')}.${type}"`},body:item.bytes};
  }
  onMounting?.(current);
  await request(url,options,readRestResponse,120000);
  const driveKey=origin+'/'+drive;
  uploadedDiskNames.delete(driveKey);
  // A failed readback must never trigger a second mount or a reset.
  try {
    const state=diskSetDrive(await request(`${origin}/v1/drives`,{headers,signal},readRestResponse),drive);
    // Ultimate firmware can allocate /Temp/tempNNNN after receiving an uploaded image.
    // Tie this acknowledgement to the actual transition observed around this one POST.
    const afterPath=diskMountedPath(state);
    const allocated=item.source==='local'&&diskDriveEnabled(state)&&allocatedUploadPath.test(afterPath||'')&&
      afterPath.toLowerCase()!==(diskMountedPath(current)||'').toLowerCase();
    const confirmed=allocated||diskLiveItemId([item],state,host)===item.id;
    if(confirmed&&item.source==='local'&&item.name&&item.hasSourceName!==false){
      uploadedDiskNames.set(driveKey,{path:afterPath||diskMountedName(state),name:item.name.split('/').pop()});
    }
    return {drive:state,confirmed,warning:confirmed?'':'Mount accepted. The drive did not confirm the disk name.'};
  } catch(error) { return {drive:null,confirmed:false,warning:`Mount accepted; status could not be refreshed: ${error.message}`}; }
}
function WorkspaceIcon({name,size=18}) {
  const shapes={
    check:'M3 12l6 6L21 6',warning:'M12 3 22 21H2z M12 9v5 M12 17v1',
    keyboard:'M2 6h20v12H2z M5 9h1m2 0h1m2 0h1m2 0h1m2 0h2 M5 12h1m2 0h1m2 0h1m2 0h1m2 0h2 M7 15h10',scenes:'M3 6h18 M3 12h18 M3 18h18 M7 3v6 M16 9v6 M10 15v6',
    mail:'M3 5h18v14H3z M3 6l9 7 9-7',heart:'M12 20l-8-8a5 5 0 0 1 8-6 5 5 0 0 1 8 6z',
    music:'M8 17V5l12-2v12 M8 8l12-2 M8 17a3 3 0 1 1-3-3h3 M20 15a3 3 0 1 1-3-3h3',device:'M3 4h18v13H3z M8 21h8 M12 17v4',
    mini:'M3 4h18v16H3z M10 12h8v5h-8z',
    document:'M5 2h9l5 5v15H5z M14 2v6h5 M9 13h6 M9 17h6',
    download:'M12 3v12 M6 10l6 6 6-6 M3 16v5h18v-5',
    transfer:'M2 8h17l-4-4 M22 16H5l4 4',audio:'M3 11v3 M7 6v12 M12 3v18 M17 7v10 M21 10v5',
    radio:'M3 9h18v11H3z M5 9L18 2 M7 13h5 M17 13v4',light:'M8 15a6 6 0 1 1 8 0l-1 2H9z M9 20h6',
    stop:'M5 5h14v14H5z',pause:'M8 4v16 M16 4v16',power:'M12 2v10 M6 5a9 9 0 1 0 12 0',folder:'M2 6h7l2 2h11v12H2z M2 6V4h7l2 2',disk:'M4 2h13l3 3v17H4z M7 2v7h9V2 M7 22v-8h10v8',
    up:'M12 20V4 M5 11l7-7 7 7',down:'M12 4v16 M5 13l7 7 7-7',next:'M4 12h15 M13 5l7 7-7 7',previous:'M20 12H5 M11 5l-7 7 7 7',
    refresh:'M20 7a9 9 0 1 0 1 8 M20 2v6h-6',plus:'M12 4v16 M4 12h16',play:'M6 3l15 9-15 9z',
    eject:'M3 15l9-11 9 11z M3 20h18',edit:'M4 16L16 4l4 4L8 20H4z',trash:'M3 6h18 M8 6V3h8v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
    search:'M16 16l6 6 M18 10a8 8 0 1 0-16 0 8 8 0 0 0 16 0',settings:'M4 7h16 M4 17h16 M8 4v6 M16 14v6',
    close:'M5 5l14 14 M19 5L5 19',save:'M4 2h13l3 3v17H4z M7 2v7h9V2 M7 22v-8h10v8',view:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0'};
  return <svg data-icon={name} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true"><path d={shapes[name]||shapes.disk}/></svg>;
}
// Native disclosure keeps Tab order and the expanded state accessible.
const workspaceActionMenuEvents = {
  onKeyDown(event) {
    if (event.key !== 'Escape' || !event.currentTarget.open) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.open = false;
    event.currentTarget.querySelector('summary').focus();
  },
  onClick(event) {
    const action = event.target.closest('button');
    if (!action) return;
    const menu = event.currentTarget;
    const restoreFocus = menu.contains(document.activeElement);
    menu.open = false;
    if (restoreFocus) menu.querySelector('summary').focus({preventScroll:true});
  },
};

function WorkspaceButton({icon,children,primary=false,danger=false,...props}) {
  return <button type="button" className={`dw-button${primary?' is-primary':''}${danger?' is-danger':''}`} {...props}>
    {icon&&<WorkspaceIcon name={icon}/>}<span>{children}</span></button>;
}
function useDiskFlip({host,password,enabled,onAnimation,onMessage}) {
  const [items,setItems]=useState([]), [name,setName]=useState(()=>CommandI18n.text('My disk set')), [drive,setDrive]=useState('a');
  const [selected,setSelected]=useState(null), [inserted,setInserted]=useState({a:null,b:null});
  const [open,setOpen]=useState(false), [busy,setBusy]=useState(false), [notice,setNotice]=useState(''),[openError,setOpenError]=useState('');
  const [driveInfo,setDriveInfo]=useState(null), [pendingImport,setPendingImport]=useState(null);
  const operation=useRef(null), context=useRef(''),livePoll=useRef(null);
  const [sessionReady,setSessionReady]=useState(typeof indexedDB==='undefined');
  const [saveState,setSaveState]=useState(''),[saveError,setSaveError]=useState(''),[saveRetry,setSaveRetry]=useState(0);
  const pendingSave=useRef(0),saveSequence=useRef(0),skipSave=useRef(false),saveChain=useRef(Promise.resolve());
  const [driveState,setDriveState]=useState('unknown');
  const [sessions,setSessions]=useState([]),[sessionError,setSessionError]=useState(''),[sessionNotice,setSessionNotice]=useState('');
  const namedSaveLock=useRef(false);
  const [sessionDecision,setSessionDecision]=useState(null),[sessionWriting,setSessionWriting]=useState(false);
  const refreshSessions=async()=>{try{const all=await namedDiskSessionTransaction('readonly',store=>store.getAll());setSessions(all.sort((a,b)=>b.updatedAt-a.updatedAt));setSessionError('');}catch(error){setSessionError(error.message);}};
  useEffect(()=>{if(typeof indexedDB!=='undefined')void refreshSessions();},[]);
  const saveNamedSession=async(opener=document.activeElement)=>{
    if(namedSaveLock.current||sessionDecision)return;
    namedSaveLock.current=true;
    setSessionError('');setSessionNotice('');
    try{
      const sessionName=name.trim()||CommandI18n.text('My disk set');
      const storedSessions=await namedDiskSessionTransaction('readonly',store=>store.getAll());
      const matches=storedSessions.filter(session=>session.name.toLocaleLowerCase()===sessionName.toLocaleLowerCase());
      if(matches.length>1)throw Error(CommandI18n.text('Several sessions have this name. Rename the set or remove duplicates first.'));
      const record={id:matches[0]?.id||crypto.randomUUID(),name:sessionName,updatedAt:Date.now(),snapshot:diskSessionSnapshot(name,items,drive,selected)};
      if(matches.length){setSessionDecision({session:matches[0],record,opener});return;}
      await changeNamedDiskSession(sessionName,null,record);
      await refreshSessions();setSessionNotice('Session saved locally.');
    }catch(error){setSessionError(error.message);}finally{namedSaveLock.current=false;}
  };
  const confirmSessionDecision=async()=>{
    if(!sessionDecision||namedSaveLock.current)return;
    namedSaveLock.current=true;setSessionWriting(true);
    const {session,record}=sessionDecision;
    try{
      await changeNamedDiskSession(session.name,session,record);
      await refreshSessions();
      setSessionNotice(record?'Session updated locally.':CommandI18n.message('pair.185f5d6a932e'));
    }catch(error){await refreshSessions();setSessionNotice('');setSessionError(error.message);}
    finally{namedSaveLock.current=false;setSessionWriting(false);setSessionDecision(null);}
  };
  const requestSessionDelete=(session,opener)=>{
    if(sessionDecision||namedSaveLock.current)return;
    setSessionError('');setSessionNotice('');setSessionDecision({session,opener});
  };
  const loadNamedSession=(session,opener=document.activeElement)=>{try{const parsed=parseDiskSession(session.snapshot);setPendingImport({...parsed,sessionDrive:parsed.drive,opener});setSessionError('');}catch(error){setSessionError(error.message);}};
  useEffect(()=>{
    if(typeof indexedDB==='undefined')return;
    let alive=true;
    readDiskSession().then(raw=>{
      if(!alive)return;
      if(raw){const saved=parseDiskSession(raw);setItems(saved.items);setName(saved.name);setDrive(saved.drive);setSelected(saved.selected);setSaveState('Disk set restored.');}
    }).catch(error=>{if(alive){skipSave.current=true;setSaveError(error.message);}})
      .finally(()=>{if(alive)setSessionReady(true);});
    return()=>{alive=false;};
  },[]);
  useEffect(()=>{
    if(!sessionReady||typeof indexedDB==='undefined')return;
    if(skipSave.current){skipSave.current=false;return;}
    const sequence=++saveSequence.current;
    let snapshot;
    try{snapshot=diskSessionSnapshot(name,items,drive,selected);}catch(error){setSaveError(error.message);return;}
    pendingSave.current++;setSaveState('Saving disk set…');setSaveError('');
    saveChain.current=saveChain.current.catch(()=>{}).then(()=>writeDiskSession(snapshot)).then(()=>{
      if(sequence===saveSequence.current)setSaveState('Disk set saved automatically.');
    }).catch(error=>{if(sequence===saveSequence.current){setSaveState('');setSaveError(error.message);}})
      .finally(()=>{pendingSave.current--;});
  },[sessionReady,name,items,drive,selected,saveRetry]);
  useEffect(()=>{
    if(typeof window==='undefined')return;
    const guard=event=>{if(pendingSave.current){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',guard);
    return()=>window.removeEventListener('beforeunload',guard);
  },[]);
  context.current=`${host}|${password}|${enabled}`;
  useEffect(()=>{setInserted({a:null,b:null});setDriveInfo(null);setDriveState('unknown');operation.current?.abort();livePoll.current?.abort();},[host,password,enabled]);
  useEffect(()=>()=>operation.current?.abort(),[]);
  useEffect(()=>{
    if(typeof window==='undefined'||!enabled||!host.trim())return;
    let disposed=false,timer;
    const poll=async()=>{
      clearTimeout(timer);
      if(disposed)return;
      const switching=document.querySelector('.vic-monitor[data-wifi-active]:not([data-flip-active])');
      if(!operation.current&&!livePoll.current&&document.visibilityState!=='hidden'&&!switching){
        const controller=new AbortController();livePoll.current=controller;
        try{
          const data=await fetchData(`${diskSetHost(host)}/v1/drives`,{headers:password?{'X-Password':password}:{},signal:controller.signal},readRestResponse,8000);
          if(!disposed&&!controller.signal.aborted){setDriveInfo(diskSetDrive(data,drive));setDriveState('live');}
        }catch(error){if(!disposed&&!controller.signal.aborted){setDriveInfo(null);setDriveState('unavailable');}}
        finally{if(livePoll.current===controller)livePoll.current=null;}
      }
      if(!disposed)timer=setTimeout(poll,4000);
    };
    const visibility=()=>{if(document.visibilityState!=='hidden')poll();};
    poll();document.addEventListener('visibilitychange',visibility);
    return()=>{disposed=true;clearTimeout(timer);livePoll.current?.abort();livePoll.current=null;document.removeEventListener('visibilitychange',visibility);};
  },[host,password,enabled,drive]);
  const run=async (task,propagate=false)=>{
    if(operation.current||!sessionReady)return false;
    livePoll.current?.abort();
    const controller=new AbortController(), key=context.current; operation.current=controller;setBusy(true);setNotice('');
    const current=()=>context.current===key&&!controller.signal.aborted;
    try {await task(controller.signal,current);return current();} catch(error){if(propagate)throw error;if(current())setNotice(error.message);return false;}
    finally{if(operation.current===controller){operation.current=null;setBusy(false);}}
  };
  const addItems=newItems=>{
    setItems(old=>{
      const fresh=newItems.filter(n=>!old.some(o=>n.source==='ultimate'&&o.source==='ultimate'&&n.host===o.host&&n.path===o.path));
      if(old.length+fresh.length>DISK_SET_LIMIT){setNotice('A disk set can contain up to 32 disks.');return old;}
      return [...old,...fresh];
    });
  };
  const addFiles=files=>run(async(_signal,current)=>{
    if(items.length+files.length>DISK_SET_LIMIT)throw Error('A disk set can contain up to 32 disks.');
    const batch=[];
    for(const file of files){
      const type=diskFileType(file.name);if(!type||file.size>900000)throw Error(`Unsupported disk: ${file.name}`);
      const bytes=new Uint8Array(await file.arrayBuffer());if(detectFormat(bytes.length)!==type)throw Error(`Invalid disk image: ${file.name}`);
      batch.push({id:crypto.randomUUID(),source:'local',name:file.name,type,bytes});
    }
    if(current())addItems(batch);
  });
  const addRemoteMany=targets=>{if(operation.current||!sessionReady)return;try{
    const batch=targets.map(({entry,path})=>{const type=diskFileType(entry.name);if(entry.directory||!type)throw Error(`Unsupported disk: ${entry.name}`);return {id:crypto.randomUUID(),source:'ultimate',name:entry.name,type,host:diskSetHost(host),path:diskSetPath(path)};});
    // One state update preserves all-or-nothing capacity checking for the batch.
    setNotice('');addItems(batch);
  }catch(error){setNotice(error.message);}};
  const addRemote=(entry,path)=>addRemoteMany([{entry,path}]);
  const addCurrent=(bytes,format,diskName)=>{if(operation.current||!sessionReady||!bytes)return;addItems([{id:crypto.randomUUID(),source:'local',name:`${diskName||'Workbench snapshot'}.${format}`,type:format,bytes:bytes.slice()}]);};
  function mountFeedback(item,target,driveInfo){
    const previousId=diskLiveItemId(items,driveInfo,host,inserted[target]);
    const previous=items.find(entry=>entry.id===previousId)?.name||diskDisplayName(driveInfo,host,target);
    const address=Number(driveInfo.bus_id);
    const iec=driveInfo.bus_id!=null&&driveInfo.bus_id!==''&&Number.isInteger(address)&&address>=0&&address<=30?address:null;
    const is1541=String(driveInfo.type).trim()==='1541' && diskFileType(item.name)==='d64';
    return onAnimation?.('disk',{
      detail:`DISK FLIP · ${target.toUpperCase()} · ${item.name}`,
      ...(is1541?{drive1541:{drive:target,iec,previous:previous?.split('/').pop()||'',next:item.name},minimum:previous?1470:820}:{})
    });
  }
  // A single owner for the drive, including the time between mount and RUN.
  // Commit an acknowledged mount even if the subsequent program start fails.
  const recordMount=(target,result,id)=>{
    const actualPath=diskMountedPath(result.drive);
    const mapping=result.confirmed&&actualPath&&id?{id,path:actualPath}:null;
    setInserted(old=>({...old,[target]:mapping}));
    if(target===drive){
      if(id)setSelected(id);
      setDriveInfo(result.drive);
      setDriveState(result.drive?'live':'unavailable');
    }
  };
  function matchingItem(item,id){
    if(item.source==='ultimate')return items.find(entry=>entry.source==='ultimate'&&
      diskSetHost(entry.host)===diskSetHost(item.host)&&entry.path===item.path);
    if(item.hasSourceName===false)return null;
    const matches=items.filter(entry=>entry.source==='local'&&entry.name===item.name&&
      entry.bytes.length===item.bytes.length&&entry.bytes.every((v,i)=>v===item.bytes[i]));
    // If the user picked a new file, never infer its side just from its name.
    return matches.find(entry=>entry.id===id)||(matches.length===1?matches[0]:null);
  }
  const withMediaStart=async (flipId,start)=>{
    let outcome;
    const ok=await run(async(signal,current)=>{
      const mount=async options=>{
        const item=options.item;
        const source=matchingItem(item,flipId);
        const result=await mountFlipDisk({...options,item:source||item});
        if(!current())throw new DOMException('Connection changed','AbortError');
        recordMount(options.drive,result,source?.id);
        if(result.warning)setNotice(result.warning);
        return result;
      };
      outcome=await start(signal,mount);
    },true);
    if(!ok)throw new DOMException('Disk operation cancelled','AbortError');
    return outcome;
  };
  const mountCurrent=(bytes,format,diskName,origin=null)=>run(async(signal,current)=>{
    if(!enabled)throw Error('Enable Ultimate in Settings before mounting a disk.');
    if(!(bytes instanceof Uint8Array)||detectFormat(bytes.length)!==format)throw Error('Open a supported disk image first.');
    const filename=(diskName||'Workbench disk')+'.'+format;
    const upload=origin?mountItemFor({bytes,format,origin,filename}).item:
      {id:crypto.randomUUID(),source:'local',name:filename,type:format,bytes:bytes.slice()};
    const source=matchingItem(upload);
    const item=source||upload;
    const target=drive;let activity;
    try{
      const result=await mountFlipDisk({item,drive:target,host,password,signal,onMounting:info=>{if(current())activity=mountFeedback(item,target,info);}});
      if(!current()){activity?.finish(false,'CONNECTION CHANGED · VERIFY DRIVE STATUS');return;}
      recordMount(target,result,source?.id);setNotice(result.warning||`Mounted ${item.name} in drive ${target.toUpperCase()}. No reset sent.`);
      onMessage?.(result.warning||`Workbench: ${item.name} → drive ${target.toUpperCase()} · read-only · no reset`);
      activity?.finish(true,result.confirmed?'DISK MOUNTED · NO RESET':'MOUNT ACCEPTED · VERIFY DRIVE STATUS');
    }catch(error){activity?.finish(false,error.message);throw error;}
  });
  const mount=(id,live=null)=>run(async(signal,current)=>{
    if(!enabled)throw Error('Enable Ultimate in Settings before mounting a disk.');
    const item=(live?.items||items).find(d=>d.id===id);if(!item)throw Error('Select a disk first.');
    const target=drive;let activity;
    try{
      const result=await mountFlipDisk({item,drive:target,host,password,signal,onMounting:info=>{
        if(!current())throw Error('CONNECTION CHANGED · VERIFY DRIVE STATUS');
        // A hardware change can arrive between the last poll and the click.
        // Reuse the pre-mount drive read. Do not mount twice or skip a disk.
        if(live&&(!live.liveId||diskLiveItemId(live.items,info,host,inserted[target])!==live.liveId)){
          setDriveInfo(info);setDriveState('live');
          throw Error(CommandI18n.pair('Disk gewechselt. Prüfe die angezeigte Seite.','Disk changed. Check the displayed side.'));
        }
        activity=mountFeedback(item,target,info);
      }});if(!current()){activity?.finish(false,'CONNECTION CHANGED · VERIFY DRIVE STATUS');return;}
      recordMount(target,result,items.includes(item)?id:null);setNotice(result.warning || `Inserted ${item.name} in drive ${target.toUpperCase()}. No reset sent.`);
      onMessage?.(result.warning||`Disk Flip: ${item.name} → drive ${target.toUpperCase()} · read-only · no reset`);activity?.finish(true,result.confirmed?'DISK INSERTED · NO RESET':'MOUNT ACCEPTED · VERIFY DRIVE STATUS');
    }catch(error){activity?.finish(false,error.message);throw error;}
  });
  const refresh=()=>run(async(signal,current)=>{
    setDriveInfo(null);setDriveState('unknown');
    if(!enabled)throw Error('Enable Ultimate in Settings before mounting a disk.');
    const headers=password?{'X-Password':password}:{}, data=await fetchData(`${diskSetHost(host)}/v1/drives`,{headers,signal},readRestResponse);
    if(current()){const info=diskSetDrive(data,drive);setDriveInfo(info);setDriveState('live');setNotice(info?`Drive ${drive.toUpperCase()}: ${diskDriveEnabled(info)?diskDisplayName(info,host,drive)||CommandI18n.text('empty'):CommandI18n.text('disabled')}`:'Drive not reported.');}
  });
  const save=()=>run(async()=>{
    if(!items.length)return;const blob=new Blob([JSON.stringify(diskSetDocument(name,items))],{type:'application/json'}), url=URL.createObjectURL(blob);
    const a=document.createElement('a');a.href=url;a.download=`${name.replace(/[^a-z0-9 _-]/gi,'_')||'disk-set'}.c64set`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  const load=(file,opener=document.activeElement)=>run(async(_signal,current)=>{if(!file)return;if(file.size>40000000)throw Error('This set is too large (40 MB maximum).');const parsed=parseDiskSet(JSON.parse(await file.text()));if(current())setPendingImport({...parsed,opener});});
  const confirmImport=()=>{
    if(!pendingImport||operation.current||!sessionReady)return;
    const imported=reconcileDiskSetItems(pendingImport.items,items);
    setItems(imported);setName(pendingImport.name);setSelected(null);
    // Keep a firmware Temp path only for an image still in this set. The
    // badge also requires the current live drive path to match this mapping.
    setInserted(old=>Object.fromEntries(['a','b'].map(key=>[key,imported.some(item=>item.id===old[key]?.id)?old[key]:null])));
    if(pendingImport.sessionDrive&&pendingImport.sessionDrive!==drive){
      setDrive(pendingImport.sessionDrive);setDriveInfo(null);setDriveState('unknown');
    }
    setPendingImport(null);setOpen(true);setNotice('Disk set loaded.');
  };
  const remove=id=>{if(operation.current)return;setItems(old=>old.filter(d=>d.id!==id));setSelected(old=>old===id?null:old);setInserted(old=>({a:old.a?.id===id?null:old.a,b:old.b?.id===id?null:old.b}));};
  const move=(id,delta)=>{if(operation.current)return;setItems(old=>{const next=[...old],index=next.findIndex(d=>d.id===id),to=index+delta;if(index<0||to<0||to>=next.length)return old;[next[index],next[to]]=[next[to],next[index]];return next;});};
  const liveId=driveState==='live'?diskLiveItemId(items,driveInfo,host,inserted[drive]):null;
  // Keep the observed start disk only for live controls. Never change the
  // saved set, its order, or the user's named sessions.
  const [startDisk,setStartDisk]=useState(null);
  useEffect(()=>{
    if(driveState!=='live'||liveId)return;
    const disk=liveStartDisk(items,driveInfo,host);
    setStartDisk(disk?{disk,drive,host,items}:null);
  },[driveState,liveId,driveInfo,items,drive,host]);
  const first=startDisk?.drive===drive&&startDisk.host===host&&startDisk.items===items?startDisk.disk:null;
  const liveItems=first?[first,...items]:items;
  const live={items:liveItems,liveId:driveState==='live'?diskLiveItemId(liveItems,driveInfo,host,inserted[drive]):null};
  live.mount=id=>mount(id,live);
  // Serialize detection-driven changes and keys with manual mounts, media start
  // and polling. Preserve the existing manual shortcuts and run() contract.
  live.intelligent=async(target,guard)=>{
    let readback;
    const ok=await run(async(signal,current)=>{
      if(!enabled||pendingImport||sessionDecision||!live.liveId)throw Error('expired');
      readback=await FlipGuard.perform({guard:{...guard,path:diskMountedPath(driveInfo),
        valid:()=>current()&&guard.valid()},current:live.liveId,items:live.items,
        host,password,signal,drive,target,local:inserted[drive],
        record:result=>{if(current())recordMount(drive,result,items.some(i=>i.id===target)?target:null);}});
    },true);
    if(!ok)throw Error('expired');
    return readback;
  };
  const bindings=useFlipShortcuts(items,liveId,mount,enabled && !busy && sessionReady && !pendingImport && !sessionDecision,live);
  return {bindings,live,withMediaStart,items,name,setName,mountedName:diskDisplayName(driveInfo,host,drive),drive,setDrive:value=>{if(!operation.current){setDrive(value);setDriveInfo(null);setDriveState('unknown');}},selected,setSelected,inserted,open,setOpen,busy:busy||!sessionReady,notice,driveInfo,driveState,liveId,saveState,saveError,retrySave:()=>setSaveRetry(value=>value+1),pendingImport,setPendingImport,confirmImport,openError,setOpenError,sessions,sessionError,sessionNotice,saveNamedSession,loadNamedSession,requestSessionDelete,sessionDecision,setSessionDecision,sessionWriting,confirmSessionDecision,addFiles,addRemote,addRemoteMany,addCurrent,mountCurrent,mount,refresh,save,load,remove,move,enabled};
}
function DiskFlipPanel({model:m,onOpenInMedia,onOpenInWorkbench,opening=false,currentPage='',exchange=null}) {
  const filesRef=useRef(null),setRef=useRef(null),setOpener=useRef(null),index=m.items.findIndex(item=>item.id===m.liveId);
  const selected=m.items.find(item=>item.id===m.selected), next=m.items[index+1];
  const hasNewSelection=Boolean(selected&&selected.id!==m.liveId);
  const available=m.driveState==='live'&&diskDriveEnabled(m.driveInfo);
  const insertedName=available&&(m.items[index]?.name||m.mountedName);
  const driveLabel=insertedName||CommandI18n.text(m.driveState!=='live'?'Status unknown':
    !m.driveInfo?'Drive not reported.':!available?'disabled':'empty');
  const target=hasNewSelection?selected:next;
  const diskAction=(label,item)=><span className="wb-flip-target"><span>{CommandI18n.text(label)}</span>{item&&<strong data-literal="">{item.name}</strong>}</span>;
  const sequenceLabel=index<0?'Insert first disk':next?'Next disk':'End of set';
  const [dropError,setDropError]=useState('');
  const drop=async event=>{
    event.preventDefault();event.stopPropagation();
    if(m.busy||workspaceModalOpen())return;
    try{const files=await workspaceDroppedFiles(event.dataTransfer);
      if(!files.length)return;
      if(files.length===1&&/\.c64set$/i.test(files[0].name))await m.load(files[0]);
      else if(files.every(file=>/\.(d64|d71|d81)$/i.test(file.name)))await m.addFiles(files);
      else throw Error('Drop D64, D71, D81 images or one C64SET file here.');
      setDropError('');
    }catch(error){setDropError(error.message);}
  };
  return <section className="dw-flip" aria-label="Disk Flip" onDragOver={event=>workspaceAllowDrop(event,!m.busy)} onDrop={drop}>
    {dropError&&<p className="dw-notice is-error" role="alert">{CommandI18n.text(dropError)}</p>}
    {currentPage==="flip"&&<div className="dw-flip-body">
      <div className="studio-drive-status">
        <button type="button" className="dw-flip-status-button" onClick={m.refresh} disabled={m.busy||!m.enabled}
          aria-label={CommandI18n.text('Drive status')} aria-describedby="dw-flip-live-state" title={CommandI18n.text('Drive status')}>
          <span className="dw-flip-current" id="dw-flip-live-state" aria-live="polite" aria-atomic="true">
            {CommandI18n.text('Drive')} {m.drive.toUpperCase()} · {insertedName&&CommandI18n.text('Inserted')+' '}
            <strong data-literal="">{driveLabel}</strong>
          </span>
          <WorkspaceIcon name="refresh"/>
        </button>
        <div className="dw-session-status" role="status">{m.saveError?<><span>{CommandI18n.text('Automatic saving failed:')} {m.saveError}</span><WorkspaceButton icon="refresh" onClick={m.retrySave}>Retry saving</WorkspaceButton></>:CommandI18n.text(m.saveState)}</div>
      </div>
      <ExpandHint name={insertedName}/>
      <div className="studio-flip-spread"><div className="studio-flip-controls">
    <div tabIndex={-1} className="dw-flip-heading" hidden={currentPage!=="flip"}>
      <div className="dw-flip-identity">
        <h1 className="modern-flip-heading">
          <span className="wb-set-name" data-literal="">{m.name || CommandI18n.message('pair.d3abc589dc3c')}</span> <span className="dw-badge">{m.items.length} {m.items.length===1?CommandI18n.message('pair.a3a7ddb1ec53'):CommandI18n.message('pair.6a9f78c59245')}</span>
        </h1>
        {exchange&&<DriveExchangeScene key={exchange.id} animation={exchange} compact/>}
      </div>
    </div>

      {!m.items.length?<div className="dw-empty"><WorkspaceIcon name="disk" size={28}/><strong>Your next disk, one click away.</strong><p>Add D64, D71 or D81 files from your computer, or use “Add to Disk Flip” in the Ultimate File Manager.</p></div>:
      <ol className="dw-set-list">{m.items.map((item,i)=><li key={item.id} className={(m.selected===item.id?'is-selected ':'')+(m.liveId===item.id?'wb-mounted':'')}>
        <button className="dw-set-select" disabled={m.busy} aria-pressed={m.selected===item.id} onClick={()=>m.setSelected(item.id)}><span className="wb-disk-mini" aria-hidden="true"><img src="assets/modern-disk.png" alt=""/><b>{i+1}</b></span><span className="dw-grow"><strong>{item.name}</strong><small>{item.source==='local'?'LOCAL · SNAPSHOT':`ULTIMATE · ${item.path}`}</small></span><WorkspaceType type={workspaceEntryType(item)}/>{m.selected===item.id&&m.liveId!==item.id&&<span className="wb-selection-label">{CommandI18n.message('pair.5ddbef1ad64f')}</span>}{m.liveId===item.id&&<span className="dw-badge">INSERTED</span>}{index>=0&&next?.id===item.id&&target?.id===item.id&&<span className="dw-badge wb-next-disk">{CommandI18n.message('pair.e608642d6cf7')}</span>}</button>
        <div className="dw-mini-actions dw-row-actions">
          <button type="button" aria-label={`Move ${item.name} up`} title="Move up" disabled={m.busy||i===0} onClick={()=>m.move(item.id,-1)}><WorkspaceIcon name="up"/></button>
          <button type="button" aria-label={`Move ${item.name} down`} title="Move down" disabled={m.busy||i===m.items.length-1} onClick={()=>m.move(item.id,1)}><WorkspaceIcon name="down"/></button>
          <button type="button" aria-label={`Remove ${item.name} from set`} title="Remove from set — does not delete the file" disabled={m.busy} onClick={()=>m.remove(item.id)}><WorkspaceIcon name="close"/></button>
        </div></li>)}</ol>}
      <div className="dw-toolbar wb-flip-drive">
        <label className="dw-field">TARGET DRIVE<select value={m.drive} disabled={m.busy} onChange={e=>m.setDrive(e.target.value)}><option value="a">Drive A</option><option value="b">Drive B</option></select></label>
        <WorkspaceButton icon="plus" primary={!m.items.length} onClick={()=>filesRef.current.click()} disabled={m.busy}>Add disks</WorkspaceButton>
        <WorkspaceButton icon="folder" onClick={event=>{setOpener.current=event.currentTarget;setRef.current.click();}} disabled={m.busy}>Load set</WorkspaceButton>
        <WorkspaceButton icon="save" onClick={m.save} disabled={m.busy||!m.items.length}>Export set</WorkspaceButton>
      </div>
      <input type="file" multiple accept=".d64,.d71,.d81" hidden ref={filesRef} onChange={e=>{m.addFiles(Array.from(e.target.files));e.target.value='';}}/>
      <input type="file" accept=".c64set" hidden ref={setRef} onChange={e=>{m.load(e.target.files[0],setOpener.current);e.target.value='';}}/>
      {m.items.length>0&&<div className="dw-flip-controls">
        <span className="wb-flip-method">{CommandI18n.message('pair.bb27d3849805')}</span>
        <WorkspaceButton icon={hasNewSelection?'disk':'next'} primary onClick={()=>m.mount(target?.id)} disabled={m.busy||!target||!m.enabled}>{diskAction(hasNewSelection?'Insert selected':sequenceLabel,target)}</WorkspaceButton>
        {selected&&!hasNewSelection&&<WorkspaceButton icon="disk" title={selected.name} onClick={()=>m.mount(selected.id)} disabled={m.busy||!m.enabled}>{diskAction('Insert selected',selected)}</WorkspaceButton>}
        {hasNewSelection&&next&&next.id!==target.id&&<WorkspaceButton icon="next" title={next.name} onClick={()=>m.mount(next.id)} disabled={m.busy||!m.enabled}>{diskAction(sequenceLabel,next)}</WorkspaceButton>}
        <WorkspaceButton icon="previous" onClick={()=>m.mount(m.items[index-1]?.id)} disabled={m.busy||index<=0||!m.enabled}>{diskAction('Previous disk',m.items[index-1])}</WorkspaceButton>
      </div>}
      </div>
      <figure className="studio-drive-photo"><Drive1541Artwork portrait stationary status={m.driveState==='live'&&m.driveInfo&&diskMountedName(m.driveInfo)?'success':'idle'}/><figcaption>Commodore 1541</figcaption></figure>
      </div>
      {selected&&<div className="dw-flip-open-actions">
        <span>SHOW SELECTED DISK</span>
        <WorkspaceButton icon="play" onClick={()=>onOpenInMedia?.(selected?.id)} disabled={!selected||opening}>{CommandI18n.message('pair.e61eb4b4f945')}</WorkspaceButton>
        <WorkspaceButton icon="folder" onClick={()=>onOpenInWorkbench?.(selected?.id)} disabled={!selected||opening}>In directory</WorkspaceButton>
      </div>}
      {(m.busy||m.notice)&&<div className="dw-notice" role="status">{m.busy?'Working…':m.notice}</div>}
      {opening&&<p className="dw-notice" role="status">{CommandI18n.text('Opening disk…')}</p>}{m.openError&&<p className="dw-notice is-error" role="alert">{m.openError}</p>}
      <FlipShortcutControls bindings={m.bindings}/>
      <div className="dw-toolbar">
        <label className="dw-field dw-grow">SET NAME<input value={m.name} maxLength={80} onChange={e=>m.setName(e.target.value)} disabled={m.busy}/></label>
      </div>
      <div className="dw-session-library">
        <div><strong>{CommandI18n.text('Sessions')}</strong><p>{CommandI18n.text('Save a disk set locally and return to it later. Loading never starts or mounts a disk.')}</p><p>{CommandI18n.text('Saving again updates the session with the same name. Export a set to share it as a file.')}</p></div>
        <WorkspaceButton icon="save" onClick={event=>m.saveNamedSession(event.currentTarget)} disabled={m.busy||!m.items.length}>Save session</WorkspaceButton>
        {m.sessions.length>0&&<ul>{m.sessions.map(session=><li key={session.id}><span><strong>{session.name}</strong><small>{session.snapshot.document.disks.length} {CommandI18n.text('disks')} · {new Date(session.updatedAt).toLocaleString()}</small></span><WorkspaceButton onClick={event=>m.loadNamedSession(session,event.currentTarget)} disabled={m.busy}>Load session</WorkspaceButton><button type="button" className="dw-session-delete" aria-label={`${CommandI18n.text('Delete session')} ${session.name}`} onClick={event=>m.requestSessionDelete(session,event.currentTarget)}>×</button></li>)}</ul>}
        {m.sessionError&&<p role="alert">{m.sessionError}</p>}{m.sessionNotice&&<p role="status">{CommandI18n.text(m.sessionNotice)}</p>}
      </div>
      <p className="dw-hint">Read-only mounting protects your source files. Saving to these disks is disabled. No reset, auto-enable or drive-type change.</p>
      <p className="dw-hint">Drive status refreshes every four seconds while the app is visible. Disk sets are restored locally when the app starts.</p>
    </div>}
    {m.sessionDecision&&<CompactDecisionDialog
      title={m.sessionDecision.record?CommandI18n.message('pair.90b0d746a4e5'):CommandI18n.message('pair.a57c62584fca')}
      opener={m.sessionDecision.opener} fallbackFocus=".dw-session-library > button" describedBy="flip-session-decision"
      busy={m.sessionWriting} danger onCancel={()=>m.setSessionDecision(null)} onConfirm={m.confirmSessionDecision}
      confirmLabel={m.sessionDecision.record?CommandI18n.message('pair.90b0d746a4e5'):CommandI18n.message('pair.a57c62584fca')}>
      <p id="flip-session-decision">{m.sessionDecision.record
        ?CommandI18n.message('pair.9584c4075f82')
        :CommandI18n.message('pair.51ae627b24be')} <strong data-literal="">{m.sessionDecision.session.name}</strong></p>
    </CompactDecisionDialog>}
    {m.pendingImport&&<WorkspaceDialog title="Load disk set" describedBy="disk-set-import-message" opener={m.pendingImport.opener} fallbackFocus=".dw-flip-heading"
      onCancel={()=>m.setPendingImport(null)}>
      <div className="c64-dialog-body" id="disk-set-import-message">Replace the current set with “{m.pendingImport.name}” ({m.pendingImport.items.length} disks)? Save your current set first if you want to keep it. No disk will be mounted.</div>
      <div className="c64-dialog-footer"><WorkspaceButton onClick={()=>m.setPendingImport(null)}>Cancel</WorkspaceButton><WorkspaceButton primary onClick={m.confirmImport}>Load set</WorkspaceButton></div>
    </WorkspaceDialog>}
  </section>;
}
