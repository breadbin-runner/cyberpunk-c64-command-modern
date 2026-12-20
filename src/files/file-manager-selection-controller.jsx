  // Scope selection to both the connection and folder. Refresh/search explicitly
  // clear it, so a hidden or stale selection cannot become a destructive target.
  const [choosingDownloads,setChoosingDownloads]=useState(false);
  const downloadStartCount=useRef(0);
  const latestDownload=choosingDownloads&&transfers.length>downloadStartCount.current&&transfers.at(-1)?.direction?.includes('download')?transfers.at(-1):null;
  useEffect(()=>{
    if(transferView||!active)setChoosingDownloads(false);
  },[active,transferView]);
  const selectedRemoteEntries=visibleEntries.filter(entry=>remoteNames.includes(entry.name));
  const selectedRemoteFiles=selectedRemoteEntries.filter(entry=>!entry.directory);
  const selectedRemoteDisks=selectedRemoteFiles.filter(entry=>diskFileType(entry.name));
  const selectedDisk=selected&&selectedRemoteDisks.length===1?selected:null;
  const selectedRemoteBytes=selectedRemoteFiles.reduce((total,entry)=>total+(Number(entry.size)||0),0);
  const allRemoteChecked=visibleEntries.length>0&&selectedRemoteEntries.length===visibleEntries.length;
  const allRemoteCheckbox=useRef(null),remoteListFocus=useRef(null);
  const [deleteProgress,setDeleteProgress]=useState(null),[selectionResult,setSelectionResult]=useState(null);
  const deleteDialogRef=useRef(null),deleteReturnFocus=useRef(null);
  useEffect(()=>{setStartTarget(null);setLaunchTarget(null);setActionStatus('');},[configKey]);
  useEffect(()=>{if(allRemoteCheckbox.current)allRemoteCheckbox.current.indeterminate=selectedRemoteEntries.length>0&&!allRemoteChecked;},[selectedRemoteEntries.length,allRemoteChecked]);
  useEffect(()=>{
    setDeleteTarget(null);setDeleteProgress(null);setSelectionResult(null);
    return()=>remoteMutationLock.current?.controller.abort();
  },[configKey,path]);
  useEffect(()=>{
    const guard=event=>{if(remoteMutationLock.current){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);
  },[]);
  useEffect(()=>{
    if(!deleteTarget)return;
    deleteReturnFocus.current=document.activeElement;
    deleteDialogRef.current?.querySelector('button')?.focus();
    return()=>{const target=deleteReturnFocus.current;if(target?.isConnected&&!target.disabled)target.focus();else remoteListFocus.current?.focus();};
  },[deleteTarget]);
  const clearRemoteSelection=()=>setRemoteSelection({scope:selectionScope,names:[],anchor:null});
  // Chromium may dispatch dblclick to the second row even when the first click
  // hit a different one. Compare the actual listing entry, not its index or name.
  const firstRemoteClick=useRef(null);
  const activateRemoteEntry=entry=>{
    const first=firstRemoteClick.current;
    firstRemoteClick.current=null;
    if(first!==entry||busy||remoteMutationLock.current)return;
    if(entry.directory)load(join(path,entry.name));
    else if(!choosingDownloads&&diskFileType(entry.name))startRemoteDisk(entry,join(path,entry.name));
  };
  const chooseRemoteEntry=(event,entry,toggle=false)=>{
    if(busy||remoteMutationLock.current)return;
    if(!toggle&&event.detail===2)return;
    firstRemoteClick.current=!toggle&&event.detail===1?entry:null;
    const ordered=visibleEntries.map(item=>item.name),anchor=remoteSelection.scope===selectionScope?remoteSelection.anchor:null;
    let names;
    if(event.shiftKey&&ordered.includes(anchor)){
      const a=ordered.indexOf(anchor),b=ordered.indexOf(entry.name);
      names=[...new Set([...remoteNames,...ordered.slice(Math.min(a,b),Math.max(a,b)+1)])];
    }else if(toggle||event.ctrlKey||event.metaKey){names=remoteNames.includes(entry.name)?remoteNames.filter(name=>name!==entry.name):[...remoteNames,entry.name];}
    else names=[entry.name];
    // At the scroll limit a shorter inspector would move the rows between
    // clicks. Preserve the batch layout's height for this single selection.
    let gridHeight;
    if(firstRemoteClick.current&&names.length===1&&remoteSelection.scope===selectionScope){
      gridHeight=remoteNames.length>1
        ?event.currentTarget.closest('.dw-browser-grid')?.getBoundingClientRect().height
        :remoteSelection.gridHeight;
    }
    setRemoteSelection({scope:selectionScope,names,anchor:event.shiftKey&&anchor?anchor:entry.name,gridHeight});
    setNewName(names.length===1?names[0]:'');
  };
  const toggleAllRemote=checked=>{
    if(busy||remoteMutationLock.current)return;
    setRemoteSelection({scope:selectionScope,names:checked?visibleEntries.map(entry=>entry.name):[],anchor:null});setNewName('');
  };
  const requestRemoteDelete=(targets=selectedRemoteEntries)=>{
    if(!targets.length||busy||transferBusy||uploadLock.current||remoteMutationLock.current||!fileManagerOnline)return;
    setDeleteTarget({entries:targets.map(entry=>({...entry})),path,configKey});setDeleteProgress(null);
  };
  const closeRemoteDelete=()=>{if(!remoteMutationLock.current)setDeleteTarget(null);};
  const remoteSelectionKeys=event=>{
    if(!active||transferView||busy||workspaceModalOpen()||event.target.closest('input:not([type="checkbox"]),textarea,select,[contenteditable="true"]'))return;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='a'){event.preventDefault();event.stopPropagation();toggleAllRemote(true);}
    else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();clearRemoteSelection();}
    else if(event.key==='Delete'&&!choosingDownloads&&selectedRemoteEntries.length){event.preventDefault();event.stopPropagation();requestRemoteDelete();}
  };
  const deleteDialogKeys=event=>{
    event.stopPropagation();
    if(event.key==='Escape'){event.preventDefault();closeRemoteDelete();}
    if(event.key==='Tab'){
      const buttons=[...deleteDialogRef.current.querySelectorAll('button:not(:disabled)')];
      if(!buttons.length){event.preventDefault();return;}
      const first=buttons[0],last=buttons.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    }
  };
  const removeRemoteSelection=async()=>{
    const target=deleteTarget;
    if(!target?.entries.length||busy||transferBusy||uploadLock.current||remoteMutationLock.current||!fileManagerOnline||target.configKey!==latestConfigKey.current||target.path!==latestFolder.current)return;
    const operation={controller:new AbortController()};remoteMutationLock.current=operation;
    const current=()=>fileManagerMounted.current&&target.configKey===latestConfigKey.current&&target.path===latestFolder.current&&!operation.controller.signal.aborted;
    const removed=[];let failure=null;
    setBusy(true);setNotice('');setSelectionResult(null);
    const activity=onSystemAnimation?.('disk',{detail:'DELETING SELECTED ITEMS'});
    try{
      for(const entry of target.entries){
        if(!current())break;
        setDeleteProgress({completed:removed.length,total:target.entries.length,name:entry.name});
        try{
          await call('/delete',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:join(target.path,entry.name),directory:Boolean(entry.directory)}),signal:operation.controller.signal});
          removed.push(entry.name);
        }catch(error){failure={name:entry.name,message:error.message};break;}
      }
      if(!current()){activity?.finish(false,'DELETE INTERRUPTED');return;}
      // Refresh after the batch, never between files. Keep the unprocessed
      // names selected after a partial failure, including when refresh fails.
      setDeleteTarget(null);
      await load(target.path,false);
      if(!current())return;
      setEntries(old=>old.filter(entry=>!removed.includes(entry.name)));
      const remaining=target.entries.filter(entry=>!removed.includes(entry.name));
      setRemoteSelection({scope:selectionScope,names:remaining.map(entry=>entry.name),anchor:null});
      setSelectionResult({removed:removed.length,total:target.entries.length,remaining:remaining.length,failure});
      activity?.finish(!failure,failure?'DELETE STOPPED':'DELETE COMPLETE');
    }finally{
      if(remoteMutationLock.current===operation){remoteMutationLock.current=null;if(fileManagerMounted.current){setBusy(false);setDeleteProgress(null);}}
    }
  };
  const addRemoteSelectionToFlip=()=>{
    if(busy||diskFlipBusy||!selectedRemoteDisks.length)return;
    if(onAddDisksToSet)onAddDisksToSet(selectedRemoteDisks.map(entry=>({entry,path:join(path,entry.name)})));
    else selectedRemoteDisks.forEach(entry=>onAddDiskToSet?.(entry,join(path,entry.name)));
  };
