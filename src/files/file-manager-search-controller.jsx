  const indexSupported=typeof window.c64Desktop?.fileIndex==='function';
  const indexConnected=Boolean(indexReady||fileManagerOnline);
  const globalSearchActive=indexSupported&&searchScope==='all'&&Boolean(searchText.trim());
  const [indexStatus,setIndexStatus]=useState({phase:'idle',foldersScanned:0,pendingFolders:0,entries:0,partial:false,lastError:''});
  const [indexOffset,setIndexOffset]=useState(0);
  const [indexPage,setIndexPage]=useState(null);
  const [indexAttempt,setIndexAttempt]=useState(0);
  const searchInput=useRef(null);
  const indexQueryKey=JSON.stringify([configKey,searchText,sortOrder,fileTypeFilter,indexOffset,indexAttempt]);
  const currentIndexPage=indexPage?.key===indexQueryKey?indexPage:null;
  const indexResults=currentIndexPage?.results||[];
  const indexTotal=currentIndexPage?.total||0;
  const queryError=currentIndexPage?.error;
  const queryReady=Boolean(currentIndexPage&&!queryError);
  const scanFailed=indexStatus.phase==='error';
  const indexCountKnown=queryReady&&(indexTotal>0||(!scanFailed&&indexStatus.phase!=='scanning'));
  useEffect(()=>setIndexOffset(0),[searchText,sortOrder,configKey,fileTypeFilter,searchScope]);
  useEffect(()=>{
    if(!indexSupported)return;
    return window.c64Desktop.onFileIndexProgress?.(setIndexStatus);
  },[indexSupported]);
  useEffect(()=>{
    if(!indexSupported)return;
    let cancelled=false;
    const action=indexConnected&&ftpHost.trim()?'start':'cancel';
    window.c64Desktop.fileIndex(action,config()).then(result=>{
      if(!cancelled&&result?.status)setIndexStatus(result.status);
    }).catch(()=>{});
    return()=>{cancelled=true;};
  },[indexSupported,indexConnected,configKey]);
  useEffect(()=>{
    if(indexSupported)void window.c64Desktop.fileIndex('pause',config(),{paused:transferBusy}).catch(()=>{});
  },[indexSupported,transferBusy,configKey]);
  // While scanning, poll for new matches without restarting the debounce on every folder.
  const settledIndexEntries=indexStatus.phase==='scanning'?null:indexStatus.entries;
  useEffect(()=>{
    if(!globalSearchActive){setIndexPage(null);return;}
    let cancelled=false,pending=false,failed=false;
    const refresh=async()=>{
      if(cancelled||pending||failed)return;
      pending=true;
      try{
        const result=await window.c64Desktop.fileIndex('search',config(),{query:searchText,sort:sortOrder,offset:indexOffset,type:fileTypeFilter});
        if(cancelled)return;
        if(!result?.ok||!Array.isArray(result.results)||!Number.isSafeInteger(result.total)||result.total<0)
          throw Error(result?.error||'The file index did not return a valid result.');
        setIndexPage({key:indexQueryKey,results:result.results,total:result.total});
        if(result.status)setIndexStatus(result.status);
      }catch(error){
        if(cancelled)return;
        failed=true;
        setIndexPage({key:indexQueryKey,error:error?.message||'The file index did not return a valid result.'});
      }finally{pending=false;}
    };
    const timer=setTimeout(refresh,120);
    const polling=indexStatus.phase==='scanning'?setInterval(refresh,900):null;
    return()=>{cancelled=true;clearTimeout(timer);if(polling)clearInterval(polling);};
  },[globalSearchActive,indexQueryKey,indexStatus.phase,settledIndexEntries]);
  const retryIndexSearch=()=>{
    searchInput.current?.focus({preventScroll:true});
    setIndexAttempt(attempt=>attempt+1);
  };
  const refreshIndex=async()=>{
    if(!indexSupported||!indexConnected)return;
    try{
      const result=await window.c64Desktop.fileIndex('refresh',config());
      if(!result?.ok||!result.status)throw Error(result?.error||'Could not rebuild the file index.');
      if(latestConfigKey.current===configKey)setIndexStatus(result.status);
    }catch(error){
      if(latestConfigKey.current===configKey)setIndexStatus(previous=>({...previous,phase:'error',lastError:error?.message||'Could not rebuild the file index.'}));
    }
  };
  const cancelIndex=()=>{
    if(!indexSupported)return;
    void window.c64Desktop.fileIndex('cancel',config()).then(result=>{if(result?.status)setIndexStatus(result.status);}).catch(()=>{});
  };
  const showIndexResult=async entry=>{
    setSearchText('');
    const folder=entry.directory?entry.path:entry.parent;
    const loaded=await load(folder,false);
    if(loaded&&!entry.directory){
      setRemoteSelection({scope:JSON.stringify([configKey,folder]),names:[entry.name],anchor:entry.name});
      setNewName(entry.name);
    }
  };
  const formatFileDate=entry=>{
    if(!entry.modifiedAt)return CommandI18n.text('Date unknown');
    const date=new Date(entry.modifiedAt);
    if(!Number.isFinite(date.getTime()))return CommandI18n.text('Date unknown');
    const display=date.toLocaleString(undefined,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
    return entry.datePrecision==='approximate'?`≈ ${display}`:display;
  };

  const favoriteKey='c64-favorites:'+ftpHost.trim().toLowerCase()+':'+ftpUser.trim().toLowerCase();
  const [favorites,setFavorites]=useState([]),[history,setHistory]=useState([]),[historyPos,setHistoryPos]=useState(-1);
  const navigatingHistory=useRef(false);
  useEffect(()=>{try{const value=JSON.parse(localStorage.getItem(favoriteKey)||'[]');setFavorites(Array.isArray(value)?value.filter(x=>typeof x==='string'&&x.startsWith('/')).slice(0,30):[]);}catch{setFavorites([]);}setHistory([]);setHistoryPos(-1);},[favoriteKey]);
  useEffect(()=>{if(!fileManagerOnline)return;if(navigatingHistory.current){navigatingHistory.current=false;return;}setHistory(old=>{if(old[historyPos]===path)return old;const next=[...old.slice(0,historyPos+1),path].slice(-50);setHistoryPos(next.length-1);return next;});},[path,fileManagerOnline,favoriteKey]);
  const moveHistory=async delta=>{const next=historyPos+delta;if(next<0||next>=history.length)return;navigatingHistory.current=true;const ok=await load(history[next]);if(ok)setHistoryPos(next);else navigatingHistory.current=false;};
  const toggleFavorite=()=>setFavorites(old=>{const next=old.includes(path)?old.filter(item=>item!==path):[...old,path].slice(-30);try{localStorage.setItem(favoriteKey,JSON.stringify(next));}catch{}return next;});

  const highlightSearch=name=>{const at=name.toLocaleLowerCase().indexOf(searchText.trim().toLocaleLowerCase());if(at<0||!searchText.trim())return name;return <>{name.slice(0,at)}<mark>{name.slice(at,at+searchText.trim().length)}</mark>{name.slice(at+searchText.trim().length)}</>;};

  const pathSegments=path.split('/').filter(Boolean);
  const parentFolders=pathSegments.map((_,i)=>'/'+pathSegments.slice(0,i+1).join('/'));
  const childFolders=entries.filter(entry=>entry.directory).map(entry=>join(path,entry.name));
  // FTP listings include a trailing slash. Keep the current select value in
  // the same form as the other options, including favorites from older builds.
  const uploadDestination=folder=>folder.replace(/\/+$/,'')||'/';
  const uploadDestinations=[...new Set(['/',...parentFolders,...childFolders,...favorites].map(uploadDestination))];

  const indexFeedback=indexSupported&&(indexStatus.phase==='scanning'||indexStatus.phase==='error'||indexStatus.partial)&&<p className="dw-hint" role="status">
          {indexStatus.phase==='scanning'?`${CommandI18n.text('Indexing Ultimate')}: ${indexStatus.foldersScanned} ${CommandI18n.text('folders')}, ${indexStatus.entries} ${CommandI18n.text('items')}`:indexStatus.phase==='error'?`${CommandI18n.text('Index error')}: ${indexStatus.lastError}`:'Partial results'}
        </p>;
