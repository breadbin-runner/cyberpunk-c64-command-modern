  const [localFiles,setLocalFiles]=useState([]);
  const [selectedLocal,setSelectedLocal]=useState([]);
  const [diskDropActive,setDiskDropActive]=useState(false);
  const [localDropActive,setLocalDropActive]=useState(false);
  const workbenchDragKind=useWorkspaceDropGuide(activePage==='disk',false,workspaceDiskDrag);
  const workbenchWriteLock=useRef(false);
  const [workbenchWriteBusy,setWorkbenchWriteBusy]=useState(false);
  const currentDiskBytes=useRef(bytes);currentDiskBytes.current=bytes;
  const localFilesInputRef=useRef(null);
  const supportedLocalFile=file=>workbenchEntryType(file.name)!==null&&file.size<=1024*1024;
  const stageLocalFiles=files=>{
    const incoming=Array.from(files||[]);
    const supported=incoming.filter(supportedLocalFile);
    if(supported.length){setLocalFiles(old=>[...old,...supported]);setStatus(supported.length+' file(s) prepared locally.');}
    if(incoming.length!==supported.length)setStatus('Only PRG, SEQ, USR and SID files up to 1 MB can be added to the workbench.');
  };
  const importToDisk=useCallback(async files=>{
    if(workbenchWriteLock.current){setStatus('A disk operation is already running. Please wait.');return;}
    const incoming=Array.from(files||[]);
    if(!bytes||format!=='d64'){setStatus('Open a D64 image before adding files.');return;}
    if(!incoming.length)return;
    if(incoming.length>64||incoming.some(file=>!supportedLocalFile(file))){
      setStatus('Use up to 64 PRG, SEQ, USR or SID files of at most 1 MB each.');return;
    }
    workbenchWriteLock.current=true;setWorkbenchWriteBusy(true);
    const activity=beginSystemAnimation('disk',{detail:'ADDING FILES TO D64'});
    try{
      const working=new Uint8Array(bytes);
      const used=new Set(diskInfo.files.map(entry=>entry.name.trim().toUpperCase()));
      // Reserve regular names up front, regardless of the order in a mixed drop.
      for(const file of incoming){
        if(workbenchEntryType(file.name)!=='sid')used.add(file.name.replace(/\.[^.]+$/,'').slice(0,16).toUpperCase());
      }
      for(const file of incoming){
        const data=new Uint8Array(await file.arrayBuffer());
        const ext=workbenchEntryType(file.name);
        const sid=ext==='sid';
        if(sid){
          const header=parseHvscSidHeader(data);
          const minimum=header?.version===1 ? 0x76 : 0x7c;
          if(!header||!header.version||header.dataOffset<minimum||
              header.dataOffset+(header.loadAddress===0?2:0)>=data.length){
            throw Error(file.name+' · '+CommandI18n.text('Invalid or incomplete PSID/RSID file.'));
          }
        }
        const type=sid?'PRG':ext.toUpperCase();
        const name=sid?workbenchSidName(file.name,used):file.name.replace(/\.[^.]+$/,'').slice(0,16);
        if(sid)used.add(name);
        const result=addFileToD64(working,name,data,type);
        if(!result.ok)throw Error(file.name+': '+result.error);
      }
      if(currentDiskBytes.current!==bytes)throw Error('The disk changed while files were being read. Please try again.');
      setBytes(working);setDiskInfo(readDisk(working,'d64'));setSelected(null);
      setStatus(incoming.length+' file(s) added to the D64 image. Save the image to keep the changes.');
      activity.finish(true,'FILES WRITTEN TO D64');
    }catch(error){setStatus('Error: '+error.message);activity.finish(false,error.message);}
    finally{workbenchWriteLock.current=false;setWorkbenchWriteBusy(false);}
  },[bytes,diskInfo,format,beginSystemAnimation]);
  const addLocalFile=file=>importToDisk([file]);
  const extractToLocal=entry=>{
    if(!bytes||!format||isPlaceholderEntry(entry))return;
    try{
      const data=extractFile(bytes,format,entry.track,entry.sector);
      const filename=workbenchExportName(entry,data);
      setLocalFiles(old=>[...old,new File([data],filename,{type:'application/octet-stream'})]);
      setStatus(filename+' copied to Mac files. Use Save to Mac to choose a location.');
    }catch(error){setStatus('Error: '+error.message);}
  };
  const saveLocalFile=file=>{
    const url=URL.createObjectURL(file),link=document.createElement('a');
    link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const diskEntryFile=entry=>{
    const data=extractFile(bytes,format,entry.track,entry.sector);
    return new File([data],workbenchExportName(entry,data),{type:'application/octet-stream'});
  };
  const beginDiskEntryDrag=(event,entry)=>{
    try{workspaceBeginDrag(event,[diskEntryFile(entry)],null,'disk');}
    catch(error){event.preventDefault();setStatus('Error: '+error.message);}
  };
  const receiveWorkbenchDrop=async(event,target)=>{
    event.preventDefault();event.stopPropagation();setDiskDropActive(false);setLocalDropActive(false);
    if(workspaceModalOpen())return;
    try{
      const files=await workspaceDroppedFiles(event.dataTransfer);
      if(!files.length)return;
      const images=files.filter(file=>/\.(d64|d71|d81)$/i.test(file.name));
      // Image drops always open (one) or extend Disk Flip (many), even over
      // the directory/local panes that are rendered after the first open.
      if(images.length){
        if(images.length!==files.length)throw Error('Drop disk images separately from PRG, SEQ, USR and SID files.');
        if(workbenchWriteLock.current)throw Error('A disk operation is already running. Please wait.');
        if(images.length===1)loadImage(images[0]);else await diskFlip.addFiles(images);
      }else if(target==='open')throw Error('Drop D64, D71 or D81 images here. One opens; several go to Disk Flip.');
      else if(target==='disk'||(target==='auto'&&format==='d64'&&(
        workspaceDragPayload?.source==='local'||
        (workspaceDragPayload?.source!=='disk'&&files.some(file=>workbenchEntryType(file.name)==='sid'))
      )))await importToDisk(files);
      else stageLocalFiles(files);
    }catch(error){setStatus('Error: '+error.message);}
  };
  const dropOnDisk=event=>receiveWorkbenchDrop(event,'disk');
  const dropOnLocal=event=>receiveWorkbenchDrop(event,'local');
  const dropOnWorkbench=event=>receiveWorkbenchDrop(event,'auto');
  const dropOpenDisk=event=>receiveWorkbenchDrop(event,'open');
