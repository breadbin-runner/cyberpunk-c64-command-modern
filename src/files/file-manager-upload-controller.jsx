  // Queue state stays with the mounted file manager across module changes.
  const uploadLock=useRef(null),conflictAnswer=useRef(null),transferJobs=useRef([]),queueRunner=useRef(null);
  const latestFolder=useRef(path);latestFolder.current=path;
  const [transfers,setTransfers]=useState([]),[transferBusy,setTransferBusy]=useState(false);
  const [transferFilter,setTransferFilter]=useState('all');
  const transferFilterSelect=useRef(null);
  const visibleTransfers=transfers.filter(job=>{
    if(transferFilter==='download')return job.direction==='download'||job.direction==='folder-download';
    if(transferFilter==='failed')return job.status==='failed'||job.status==='cancelled';
    return transferFilter==='all'||job.direction===transferFilter;
  });
  // The totals cover the whole queue. Folder downloads report bytes without a size.
  const queueTotals=transfers.reduce((totals,job)=>{
    const bytes=Number(job.bytes)||0,size=Number(job.size)||0;
    totals.bytes+=bytes;
    totals.size+=size;
    if((job.direction!=='upload'&&!size)||bytes>size)totals.known=false;
    if(job.status==='done')totals.done++;
    if(job.status==='waiting')totals.waiting++;
    if(job.status==='failed')totals.failed++;
    return totals;
  },{bytes:0,size:0,known:true,done:0,waiting:0,failed:0});
  const [uploadConflict,setUploadConflict]=useState(null),[renameUpload,setRenameUpload]=useState(''),[conflictAll,setConflictAll]=useState(false);
  const folderPicker=useRef(null),[folderPreview,setFolderPreview]=useState(null);
  const folderRead=useRef(null),[readingFolder,setReadingFolder]=useState(false);
  const transferPicker=useRef(null),transferOpener=useRef(null);
  const folderPickerTarget=useRef(null),folderCheck=useRef(null);
  const [folderChecking,setFolderChecking]=useState(false),[folderError,setFolderError]=useState('');
  const folderOnline=useRef(false);folderOnline.current=connection?.state==='ONLINE';
  const publishTransfers=jobs=>{transferJobs.current=jobs;if(fileManagerMounted.current)setTransfers(jobs);};
  const updateTransfer=(id,change)=>{
    if(change.status)change={...change,paused:false,resuming:false,pausePending:false,controlId:null};
    publishTransfers(transferJobs.current.map(job=>job.id===id?{...job,...change}:job));
  };
  const controlTransfer=(id,action)=>uploadLock.current?.control?.(id,action);
  useEffect(()=>window.c64Desktop?.onTransferMiniAction?.(controlTransfer),[]);
  const cancelUploads=()=>{
    const running=uploadLock.current;if(running){running.stopped=true;running.controller?.abort();}
    publishTransfers(transferJobs.current.map(job=>job.status==='waiting'?{...job,status:'cancelled'}:job));
  };
  const cancelTransfer=job=>{
    if(uploadLock.current?.jobId===job.id)uploadLock.current.controller?.abort();
    else if(job.status==='waiting')updateTransfer(job.id,{status:'cancelled'});
  };
  useEffect(()=>()=>cancelUploads(),[configKey]);
  useEffect(()=>{
    const guard=event=>{if(uploadLock.current){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);
  },[]);
  const resolveUploadConflict=answer=>{const resolve=conflictAnswer.current;resolve?.({...answer,applyAll:conflictAll});};
  const askUploadConflict=(job,existing,names,signal)=>new Promise(resolve=>{
    const dot=job.targetName.lastIndexOf('.'),stem=dot>0?job.targetName.slice(0,dot):job.targetName,extension=dot>0?job.targetName.slice(dot):'';
    let number=2,candidate;
    do{candidate=`${stem} (${number++})${extension}`;}while(names.some(name=>name.toLowerCase()===candidate.toLowerCase()));
    const finish=answer=>{signal.removeEventListener('abort',abort);conflictAnswer.current=null;setUploadConflict(null);resolve(answer);};
    const abort=()=>finish({action:'cancel'});
    if(signal.aborted){resolve({action:'cancel'});return;}
    signal.addEventListener('abort',abort,{once:true});conflictAnswer.current=finish;
    setRenameUpload(candidate);setConflictAll(false);setUploadConflict({job,existing,names});
  });
  const runUploadJobs=async()=>{
    if(uploadLock.current||!fileManagerMounted.current)return;
    const batchConfig=configKey,running={configKey:batchConfig,controller:null,jobId:null,stopped:false};
    uploadLock.current=running;setTransferBusy(true);
    const current=()=>fileManagerMounted.current&&latestConfigKey.current===batchConfig;
    let refresh=false,refreshFolders=false,conflictPolicy=null;
    try{
      while(current()&&!running.stopped){
        const job=transferJobs.current.find(item=>item.status==='waiting'&&item.configKey===batchConfig);
        if(!job)break;
        const controller=new AbortController(),signal=controller.signal;running.controller=controller;running.jobId=job.id;
        let targetName=job.targetName;
        updateTransfer(job.id,{status:job.direction==='download'||job.direction==='folder-download'?'downloading':'checking',bytes:0,error:''});
        // FTP reports its first sample when the data stream starts, after any
        // save or conflict dialog. Match elapsed time to the same byte interval.
        const transferId=crypto.randomUUID();
        let firstSample,paused=false,pausePending=false;
        running.control=async(id,action)=>{
          if(id!==transferId||!current()||running.controller!==controller||signal.aborted)return;
          if(action==='cancel'){controller.abort();return;}
          if(pausePending||action!==(paused?'resume':'pause'))return;
          pausePending=true;
          updateTransfer(job.id,{pausePending:true});
          try{
            const accepted=await window.c64Desktop.setTransferPaused(transferId,!paused);
            if(!accepted||!current()||running.controller!==controller||signal.aborted)return;
            paused=!paused;
            // Re-sample after resume. Buffered bytes and the time spent paused
            // must not distort the rate or remaining time.
            firstSample=undefined;
            updateTransfer(job.id,{paused,resuming:!paused,speed:0,eta:null});
          }catch(error){
            if(current()&&running.controller===controller&&!signal.aborted)setNotice(error.message);
          }finally{
            pausePending=false;
            if(current()&&running.controller===controller)updateTransfer(job.id,{pausePending:false});
          }
        };
        const onProgress=bytes=>{
          if(!current()||running.controller!==controller||signal.aborted||paused||!Number.isFinite(bytes)||bytes<0)return;
          const now=performance.now();
          if(!firstSample)firstSample={time:now,bytes};
          const seconds=(now-firstSample.time)/1000;
          const speed=seconds>0?Math.max(0,bytes-firstSample.bytes)/seconds:0;
          const eta=speed>0&&job.size>bytes?(job.size-bytes)/speed:null;
          const controlId=window.c64Desktop?.setTransferPaused&&(!job.size||bytes<job.size)?transferId:null;
          updateTransfer(job.id,{bytes,speed,eta,controlId,resuming:false});
        };
        try{
          if(job.direction==='folder-download'){
            const id=transferId,stopProgress=window.c64Desktop.onTransferProgress?.(id,onProgress),abort=()=>window.c64Desktop.cancel(id);
            try{signal.addEventListener('abort',abort,{once:true});const result=await window.c64Desktop.downloadFolder(id,{headers:configHeader()},join(job.path,targetName),targetName);if(!result.ok)throw Error(result.error||'Folder download failed.');updateTransfer(job.id,{status:result.cancelled?'cancelled':'done'});}finally{signal.removeEventListener('abort',abort);stopProgress?.();}
            continue;
          }
          if(job.direction==='download'){
            const saved=await desktopSaveRemoteFile(`${bridgeUrl}/download?path=${encodeURIComponent(join(job.path,targetName))}`,{headers:configHeader(),signal,onProgress,transferId},targetName);
            updateTransfer(job.id,{status:saved?'done':'cancelled',bytes:saved?Math.max(job.size,transferJobs.current.find(item=>item.id===job.id)?.bytes||0):0});
            continue;
          }
          if(job.folderParts?.length){
            let parent=job.basePath;
            for(const part of job.folderParts){
              const listing=await call('/list',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:parent}),signal});
              const existing=(listing.entries||[]).find(entry=>entry.name.toLowerCase()===part.toLowerCase());
              if(existing&&!existing.directory)throw Error(`A file blocks folder creation: ${part}`);
              if(!existing)await call('/mkdir',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:parent,name:part}),signal});
              parent=join(parent,existing?.name||part);
            }
            job.path=parent;
            updateTransfer(job.id,{path:parent});
          }
          for(;;){
            const listing=await call('/list',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:job.path}),signal});
            const names=(listing.entries||[]).map(entry=>entry.name),existing=(listing.entries||[]).find(entry=>entry.name.toLowerCase()===targetName.toLowerCase());
            let replace=false;
            if(existing){
              updateTransfer(job.id,{status:'conflict'});
              const answer=conflictPolicy&&(!existing.directory||conflictPolicy==='skip')?{action:conflictPolicy}:await askUploadConflict({...job,targetName},existing,names,signal);
              if(answer.applyAll&&['skip','replace'].includes(answer.action))conflictPolicy=answer.action;
              if(answer.action==='cancel'){cancelUploads();throw new DOMException('Transfer cancelled.','AbortError');}
              if(answer.action==='skip'){updateTransfer(job.id,{status:'skipped'});break;}
              if(answer.action==='rename'&&job.fixedName)throw Error('Player package filenames must remain unchanged.');
              if(answer.action==='rename'){targetName=answer.name.trim();updateTransfer(job.id,{targetName,status:'checking'});continue;}
              replace=answer.action==='replace'&&!existing.directory;
              if(!replace)throw Error('A folder cannot be replaced by a file.');
            }
            updateTransfer(job.id,{targetName,status:'uploading',bytes:0});
            try{
              await call('/upload',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-U64-Path':job.path,'X-U64-Name':targetName,'X-U64-Overwrite':replace?'replace':'reject'},body:job.file,signal,onProgress,transferId});
            }catch(error){if(error.status===409&&!signal.aborted){updateTransfer(job.id,{status:'checking'});continue;}throw error;}
            refresh=true;if(job.folderParts?.length)refreshFolders=true;updateTransfer(job.id,{status:'done',bytes:job.size});break;
          }
        }catch(error){
          const cancelled=signal.aborted||error.name==='AbortError';
          updateTransfer(job.id,{status:cancelled?'cancelled':'failed',error:cancelled?'':error.message});
        }finally{running.control=null;running.controller=null;running.jobId=null;}
      }
      if(refresh&&current())await load(latestFolder.current,false);
      if(refreshFolders&&current()&&window.c64Desktop?.fileIndex)await window.c64Desktop.fileIndex('refresh',config()).catch(()=>{});
    }finally{
      if(uploadLock.current===running){uploadLock.current=null;if(fileManagerMounted.current)setTransferBusy(false);}
      if(current()&&!running.stopped&&transferJobs.current.some(job=>job.status==='waiting'&&job.configKey===batchConfig))queueRunner.current?.();
    }
  };
  queueRunner.current=runUploadJobs;
  const queueLocked=()=>Boolean(uploadLock.current?.stopped||remoteMutationLock.current);
  const enqueueTransfers=jobs=>{
    if(!jobs.length||!fileManagerOnline||queueLocked())return false;
    publishTransfers([...transferJobs.current,...jobs]);void runUploadJobs();
    return true;
  };
  const uploadMany=async(files,opener)=>{
    const incoming=Array.from(files||[]).filter(file=>file&&file.name);
    if(!incoming.length||!fileManagerOnline)return false;
    return enqueueTransfers(incoming.map(file=>({id:crypto.randomUUID(),direction:'upload',file,opener,size:file.size,targetName:file.name,path,host:ftpHost.trim(),configKey,status:'waiting',bytes:0,error:''})));
  };
  const folderTarget=opener=>({host:ftpHost.trim(),configKey,basePath:path,opener});
  const selectUploadFolder=event=>{
    folderPickerTarget.current=folderTarget(event.currentTarget);
    folderPicker.current?.click();
  };
  const previewUploadItems=(target,items)=>{
    if(!items.length){setNotice('The selected folder contains no files.');return;}
    if(items.some(({file,parts})=>parts.at(-1)!==file.name||parts.some(part=>!part||part==='.'||part==='..'||/[\/\\\x00-\x1f\x7f]/.test(part)))){
      setNotice('Invalid folder name.');return;
    }
    const roots=new Set(items.map(item=>item.parts[0]));
    const destination=roots.size===1?join(target.basePath,items[0].parts[0]):target.basePath;
    setNotice('');setFolderError('');
    setFolderPreview({...target,items,destination});
  };
  const prepareFolderUpload=files=>{
    const target=folderPickerTarget.current||folderTarget();
    folderPickerTarget.current=null;
    previewUploadItems(target,Array.from(files,file=>({file,parts:file.webkitRelativePath.split('/')})));
  };
  const readDroppedFolders=async entries=>{
    if(folderRead.current)return;
    const target=folderTarget(),read=new AbortController();
    folderRead.current=read;setReadingFolder(true);setNotice('');
    try{
      const items=await readUploadEntries(entries,read.signal);
      if(!read.signal.aborted&&!workspaceModalOpen())previewUploadItems(target,items);
    }catch{
      if(!read.signal.aborted)setNotice('Could not read the entire folder. Try Upload folder instead.');
    }finally{
      folderRead.current=null;
      if(fileManagerMounted.current)setReadingFolder(false);
    }
  };
  useEffect(()=>()=>folderRead.current?.abort(),[active]);
  const folderBlockReason=target=>{
    if(target.configKey!==latestConfigKey.current)return 'The device or its FTP settings changed. Close the preview and select the folder again.';
    if(target.basePath!==latestFolder.current)return 'The destination path changed. Close the preview and select the folder again.';
    if(!folderOnline.current)return 'No FTP connection. Reconnect to the displayed device to start the transfer.';
    if(queueLocked())return 'The transfer queue is locked. Wait for the current operation to finish and try again.';
    return '';
  };
  const folderBlocked=folderPreview?folderBlockReason(folderPreview):'';
  useEffect(()=>{
    if(folderBlocked)folderCheck.current?.abort();
  },[folderBlocked]);
  useEffect(()=>()=>folderCheck.current?.abort(),[]);
  const closeFolderPreview=()=>{
    folderCheck.current?.abort();folderCheck.current=null;
    setFolderChecking(false);setFolderError('');setFolderPreview(null);
  };
  const confirmFolderUpload=async()=>{
    if(!folderPreview||folderCheck.current||folderBlockReason(folderPreview))return;
    const {host,configKey:targetConfig,basePath,items,opener}=folderPreview;
    const check=new AbortController();
    folderCheck.current=check;setFolderChecking(true);setFolderError('');
    try{
      const listing=await call('/list',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:basePath}),signal:check.signal});
      if(check.signal.aborted||!fileManagerMounted.current||folderBlockReason(folderPreview))return;
      if(listing.path!==basePath){
        setFolderError('FTP did not confirm the displayed destination path. Check the folder and try again.');
        return;
      }
      const folders=new Set(items.filter(item=>item.parts.length>1).map(item=>item.parts[0].toLowerCase()));
      if(listing.entries.some(entry=>!entry.directory&&folders.has(entry.name.toLowerCase()))){
        setFolderError('A file already occupies the destination path. Close the preview and choose another destination.');
        return;
      }
      const jobs=items.map(({file,parts})=>({
        id:crypto.randomUUID(),direction:'upload',file,opener,size:file.size,targetName:file.name,
        path:basePath,basePath,folderParts:parts.slice(0,-1),host,configKey:targetConfig,status:'waiting',bytes:0,error:''
      }));
      if(enqueueTransfers(jobs))setFolderPreview(null);
      else setFolderError(folderBlockReason(folderPreview)||'The transfer queue could not accept these files. Try again.');
    }catch{
      if(!check.signal.aborted&&fileManagerMounted.current)setFolderError('Cannot reach the destination folder via FTP. Check the connection and path, then try again.');
    }finally{
      if(folderCheck.current===check){
        folderCheck.current=null;
        if(fileManagerMounted.current)setFolderChecking(false);
      }
    }
  };
  const [archiveStatus,setArchiveStatus]=useState('');
  const nativeDropOnline=connection?.state==='ONLINE';
  const nativeDropList=useRef(null);
  useEffect(()=>{
    if(window.c64Desktop?.platform!=='win32'||!window.c64Desktop.setArchiveDropBounds)return;
    if(!active||!nativeDropOnline||busy||transferView){window.c64Desktop.setArchiveDropBounds(null);return;}
    const target=nativeDropList.current;
    if(!target){window.c64Desktop.setArchiveDropBounds(null);return;}
    let signature='';
    const send=()=>{
      if(!target.isConnected){if(signature!=='null'){signature='null';window.c64Desktop.setArchiveDropBounds(null);}return;}
      const rect=target.getBoundingClientRect(),viewportWidth=window.innerWidth,viewportHeight=window.innerHeight;
      const x=Math.max(0,Math.round(rect.left)),y=Math.max(0,Math.round(rect.top));
      const width=Math.min(Math.round(rect.right),viewportWidth)-x;
      const height=Math.min(Math.round(rect.bottom),viewportHeight)-y;
      const next=!workspaceModalOpen()&&width>=80&&height>=40?
        {x,y,width,height,viewportWidth,viewportHeight}:null;
      const key=JSON.stringify(next);if(key===signature)return;signature=key;
      window.c64Desktop.setArchiveDropBounds(next);
    };
    send();
    const observer=new ResizeObserver(send);observer.observe(target);
    // Layout changes and modal dialogs can move or cover the list without a
    // window resize. Observe those changes without polling the mouse or a timer.
    const mutations=new MutationObserver(send);
    mutations.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','open','hidden','aria-hidden']});
    window.addEventListener('resize',send);
    window.addEventListener('scroll',send,true);
    return()=>{mutations.disconnect();observer.disconnect();window.removeEventListener('resize',send);
      window.removeEventListener('scroll',send,true);window.c64Desktop.setArchiveDropBounds(null);};
  },[active,transferView,nativeDropOnline,busy]);
  const nativeArchiveContext=useRef(null);
  nativeArchiveContext.current={active,online:nativeDropOnline,busy,transferView,uploadMany,setNotice,setArchiveStatus,path};
  useEffect(()=>{
    if(!window.c64Desktop?.onArchiveDrop)return;
    return window.c64Desktop.onArchiveDrop(message=>{
      const context=nativeArchiveContext.current;
      if(!context)return;
      if(message?.type==='ready'){context.setArchiveStatus('Direktes Ziehen aus ZIP bereit.');return;}
      if(message?.type==='enter'){context.setArchiveStatus('Windows erkennt die gezogene Datei.');return;}
      if(message?.type==='error'){context.setArchiveStatus(`ZIP-Drop: ${message.message}`);context.setNotice(message.message);return;}
      if(message?.type!=='files'||!Array.isArray(message.files))return;
      const report=(stage,messageText='')=>window.c64Desktop.reportArchiveDrop?.({batchId:message.batchId,stage,path:context.path,message:messageText});
      if(!context.active||!context.online||context.busy||context.transferView||workspaceModalOpen()){
        const reason='Die Ultimate-Dateiliste muss geöffnet, verbunden und bedienbar sein.';
        context.setNotice(reason);context.setArchiveStatus(reason);report('rejected',reason);return;
      }
      try{
        const files=message.files.map(({name,data})=>{
          if(typeof data!=='string'||(!diskFileType(name)&&!/\.ue2$/i.test(name)))throw Error(`Unsupported file: ${name}`);
          const bytes=Uint8Array.from(atob(data),character=>character.charCodeAt(0));
          if(diskFileType(name)&&detectFormat(bytes.length)!==diskFileType(name))throw Error(`Invalid disk image: ${name}`);
          return new File([bytes],name,{type:'application/octet-stream'});
        });
        context.setNotice('');
        void context.uploadMany(files).then(queued=>{
          if(queued){context.setArchiveStatus(`${files.length} Datei(en) für ${context.path} eingereiht. Fortschritt im Transfer Center.`);report('queued');}
          else {const reason='Upload konnte nicht eingereiht werden. Ultimate-Verbindung prüfen.';context.setArchiveStatus(reason);report('rejected',reason);}
        }).catch(error=>{context.setArchiveStatus(`ZIP-Drop: ${error.message}`);context.setNotice(error.message);report('rejected',error.message);});
      }catch(error){context.setArchiveStatus(`ZIP-Drop: ${error.message}`);context.setNotice(error.message);report('rejected',error.message);}
    });
  },[]);
  const explainUnreadableDrop=error=>setNotice(error.message);
  const queueFolderDownload=(entry,folder=path)=>enqueueTransfers([{id:crypto.randomUUID(),direction:'folder-download',size:0,targetName:entry.name,path:folder,host:ftpHost.trim(),configKey,status:'waiting',bytes:0,error:''}]);
  const queueDownloads=(files,folder=path)=>enqueueTransfers(files.filter(entry=>!entry.directory).map(entry=>({id:crypto.randomUUID(),direction:'download',size:entry.size||0,targetName:entry.name,path:folder,host:ftpHost.trim(),configKey,status:'waiting',bytes:0,error:''})));
  const retryTransfer=job=>{
    if(job.configKey!==configKey||!fileManagerOnline||!['failed','cancelled'].includes(job.status))return;
    updateTransfer(job.id,{status:'waiting',bytes:0,speed:0,eta:null,error:''});void runUploadJobs();
  };
  const clearTransfers=()=>{
    const remaining=transferJobs.current.filter(job=>['waiting','checking','conflict','uploading','downloading'].includes(job.status));
    if(!remaining.length)setTransferFilter('all');
    publishTransfers(remaining);
  };
  const fileManagerDragKind=useWorkspaceDropGuide(active,true,workspaceFileDrag);
  const allowFileManagerDrop=(event,allowed=true)=>{
    workspaceAllowDrop(event,allowed,true);
  };
  const localQueueInputRef=useRef(null);
  const stageUploadFiles=files=>{const incoming=Array.from(files||[]);if(!incoming.length)return;setLocalQueue(old=>[...old,...incoming]);setShowLocalPane(true);setNotice('');};
  const dropOnQueue=async event=>{
    event.preventDefault();event.stopPropagation();if(workspaceModalOpen())return;
    try{stageUploadFiles(await workspaceDroppedFiles(event.dataTransfer));}catch(error){await explainUnreadableDrop(error);}
  };
  const dropOnFileManager=event=>{
    // Files dragged from Finder/Explorer upload immediately. Internal drags
    // keep their existing staging behavior unless aimed at the Ultimate list.
    if(workspaceFolderDrag(event.dataTransfer)||(fileManagerOnline&&workspaceDragKind(event.dataTransfer)==='files'))return dropOnUltimate(event);
    return dropOnQueue(event);
  };
  const dropOnUltimate=async event=>{
    event.preventDefault();event.stopPropagation();
    if(!fileManagerOnline||busy||workspaceModalOpen()){setNotice('Connect to Ultimate and wait for the current operation to finish.');return;}
    try{
      const entries=Array.from(event.dataTransfer.items||[]).filter(item=>item.kind==='file').map(item=>item.webkitGetAsEntry?.());
      if(entries.some(entry=>entry?.isDirectory))return await readDroppedFolders(entries);
      await uploadMany(await workspaceDroppedFiles(event.dataTransfer));
    }catch(error){await explainUnreadableDrop(error);}
  };
  const beginRemoteDrag=(event,entry)=>{
    if(entry.directory||busy){event.preventDefault();return;}
    const url=`${bridgeUrl.replace(/\/$/,'')}/download?path=${encodeURIComponent(join(path,entry.name))}`;
    const headers=configHeader();
    workspaceBeginDrag(event,async()=>{
      const blob=await fetchData(url,{headers},readBridgeDownload,120000);
      return [new File([blob],entry.name,{type:'application/octet-stream'})];
    },[entry.name],'ultimate');
  };
  const upload=file=>uploadMany([file]);
