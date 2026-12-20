const DIRECTORY_LIBRARY = 'c64-command-directory-art-v1';
function directoryLibrary() {
  const values=JSON.parse(localStorage.getItem(DIRECTORY_LIBRARY)||'[]');
  if(!Array.isArray(values))throw Error('Invalid template library.');
  for(const item of values){
    if(typeof item?.name!=='string'||!item.name.trim()||item.name.length>42)throw Error('Invalid template library.');
    DirectoryArt.checkDesign(item.design);
  }
  return values;
}
function directoryDownload(name,bytes,type='application/octet-stream') {
  const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement('a');
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function directoryBadge(raw) {
  return raw.map(DirectoryArt.glyph).join('');
}
function ArtTemplateTile({name,design,selected,onPick,disabled,id}) {
  return <button type="button" className="art-tile" data-design={id} disabled={disabled}
      aria-pressed={selected} onClick={onPick}>
    <pre aria-hidden="true">{design.slice(0,6).map(row=>directoryBadge(row.raw)).join('\n')}</pre>
    <span data-literal="">{name}</span>
  </button>;
}

function DirectoryDesigner({active,bytes,original,format,diskInfo,busy,filename,onChange,onOpen,onNew}) {
  const [visited,setVisited]=useState(false);
  useEffect(()=>{if(active)setVisited(true)},[active]);
  if(!active&&!visited)return null;
  if(!bytes||!diskInfo)return <div className="art-studio art-empty">
    <h3>Directory designer</h3>
    <p>Start with a blank D64 or open an image to edit its listing. D71 and D81 can supply designs.</p>
    <div className="art-actions">
      <WorkspaceButton primary icon="plus" onClick={onNew} disabled={busy}>New D64</WorkspaceButton>
      <WorkspaceButton icon="folder" onClick={onOpen} disabled={busy}>Open disk image</WorkspaceButton>
    </div>
    <div className="art-tiles art-samples" aria-hidden="true">{DirectoryTemplates.builtins.slice(0,5).map(t=>
      <pre key={t.id}>{t.lines.map(s=>directoryBadge(DirectoryArt.encode(s))).join('\n')}</pre>)}</div>
  </div>;
  return <DirectoryStudio {...{active,bytes,original,format,diskInfo,busy,filename,onChange,onOpen,onNew}}/>;
}

function DirectoryStudio({active,bytes,original,format,diskInfo,busy,filename,onChange,onOpen,onNew}) {
  const [mode,setMode]=useState('templates'),[before,setBefore]=useState(false);
  const [notice,setNotice]=useState(null), [dialog,setDialog]=useState(null);
  const [loading,setLoading]=useState(false), pick=useRef(null);
  const [library,setLibrary]=useState([]);
  const [sign,setSign]=useState('BREADBIN'),[side,setSide]=useState('A');
  const [selection,setSelection]=useState(0);
  const present=useRef(bytes);present.current=bytes;
  const history=useRef({past:[],future:[],current:bytes});
  const model=React.useMemo(()=>DirectoryArt.read(bytes,format,diskInfo),[bytes,format,diskInfo]);
  const initial=React.useMemo(()=>DirectoryArt.read(original,format),[original,format]);
  const inspection=React.useMemo(()=>{
    try{return DirectoryArt.inspect(model)}
    catch(e){return {error:e.message}}
  },[model]);
  const readOnly=!!inspection.error;
  const comparison=before?initial:model;
  const visibleArt=comparison.rows.filter(r=>r.art).length;
  const visibleFiles=comparison.rows.length-visibleArt;
  const locked=busy||loading||readOnly;
  const design=DirectoryTemplates.capture(model.rows);
  const count=design.length;
  const currentChoice=DirectoryTemplates.revisions.get(bytes)?.id;
  const choosingPreset=DirectoryTemplates.builtins.some(t=>t.id===currentChoice);
  const alertError=e=>setNotice({error:true,text:e.message});
  const tell=text=>setNotice({text});
  useEffect(()=>{
    try{setLibrary(directoryLibrary())}
    catch{alertError(Error('Could not read the local template library.'))}
    return ()=>{present.current=null};
  },[]);
  // An import/deletion in the other tab starts a new edit sequence. Undo must
  // never accidentally discard programs added after the most recent design.
  React.useLayoutEffect(()=>{
    if(history.current.current!==bytes){
      history.current={past:[],future:[],current:bytes};
      setNotice(null);setSelection(0);setBefore(false);setDialog(null);
    }
    const saved=DirectoryTemplates.revisions.get(bytes)||DirectoryTemplates.readFooter(model.rows.at(-1));
    if(saved){setSign(saved.sign);setSide(saved.side)}
  },[bytes]);
  const stale=()=>{throw Error('The image changed. Please try again.')};
  function publish(next,from=bytes){
    if(locked||present.current!==from||!onChange(from,next))stale();
    history.current.current=next;
    setBefore(false);
  }
  function change(rows,options={}) {
    try{
      const next=DirectoryArt.write(model,rows,options.header);
      if(!DirectoryArt.same(bytes,next)){
        publish(next);
        const h=history.current;
        if(!options.group||h.group!==options.group){
          h.past.push(bytes);if(h.past.length>50)h.past.shift();
        }
        h.group=options.group;
        h.future=[];
      }else setBefore(false);
      if(options.index!=null)setSelection(options.index);
      const saved=options.binding || (options.header&&DirectoryTemplates.revisions.get(bytes)) ||
        {id:options.id,...(DirectoryTemplates.readFooter(rows.at(-1))||{sign,side})};
      DirectoryTemplates.revisions.set(history.current.current,saved);
      setNotice(options.message?{text:options.message}:null);
      return true;
    }catch(e){alertError(e);return false}
  }
  function travel(back){
    const h=history.current,stack=back?h.past:h.future;
    if(!stack.length||locked)return;
    try{
      publish(stack.at(-1));
      stack.pop();(back?h.future:h.past).push(bytes);h.group=null;
      setNotice(null);
    }catch(e){alertError(e)}
  }
  function useDesign(pattern,id,message){
    return change(DirectoryArt.apply(model.rows,pattern),{id,index:0,message});
  }
  function usePreset(id,signature=sign,face=side){
    try{
      const pattern=DirectoryTemplates.preset(id,model.rows,signature,face);
      change(DirectoryArt.apply(model.rows,pattern),{binding:{id,sign:signature,side:face},index:0,message:'Template applied to the working copy.'});
    }catch(e){alertError(e)}
  }
  function customize(signature,face){
    setSign(signature);setSide(face);
    if(choosingPreset)usePreset(currentChoice,signature,face);
  }
  function signCopy(){
    try{
      const rows=model.rows.slice(),last=DirectoryTemplates.footer(sign,side);
      if(DirectoryTemplates.readFooter(rows.at(-1)))rows.pop();
      if(last)rows.push(DirectoryArt.decoration(last.raw));
      change(rows,{index:Math.max(0,rows.length-1)});
    }catch(e){alertError(e)}
  }
  async function importDesign(file){
    if(!file||locked)return;
    setLoading(true);
    try{
      const fmt=detectFormat(file.size);
      if(!fmt||!file.name.toLowerCase().endsWith('.'+fmt))throw Error('Choose a D64, D71 or D81 image.');
      const source=DirectoryArt.read(new Uint8Array(await file.arrayBuffer()),fmt);
      const pattern=DirectoryTemplates.capture(source.rows);
      if(!pattern.length)throw Error('No safe decorative DEL entries were found. The target is unchanged.');
      if(present.current!==bytes)stale();
      useDesign(pattern,null,'Design copied. Source files, disk name and ID were left out.');
    }catch(e){alertError(e)}
    finally{setLoading(false)}
  }
  function libraryChange(name,remove){
    try{
      const all=directoryLibrary();
      if(remove){
        const i=all.findIndex(t=>t.name===name);
        if(i<0)stale();
        all.splice(i,1);
      }else{
        if(!name.trim())throw Error('Enter a template name.');
        if(all.some(t=>t.name.toLowerCase()===name.trim().toLowerCase()))throw Error('This template name is already in use.');
        all.push({name:name.trim(),design:DirectoryArt.checkDesign(design)});
      }
      localStorage.setItem(DIRECTORY_LIBRARY,JSON.stringify(all));setLibrary(all);
      tell(remove?'Template removed.':'Design saved locally, without files.');
      return true;
    }catch(e){alertError(e);return false}
  }
  const action=(title,body,commit,extra={})=>{
    setNotice(null);
    setDialog({title,body,commit,...extra});
  };
  const button=(id,label)=><button type="button" aria-pressed={mode===id} onClick={()=>{setMode(id);setNotice(null)}}>{label}</button>;
  const message=notice&&<p className={notice.error?'art-error':'art-info'} role={notice.error?'alert':'status'}>{notice.text}</p>;
  const heading=DirectoryArt.text(model.name);
  const h=history.current;
  const canTravel=!locked&&h.current===bytes;
  return <div className="art-studio">
    <div className="art-top">
      <div className="art-choices" role="group" aria-label="Designer tools">
        {button('templates','Templates')}{!readOnly&&button('rows','Rows and logo')}{button('series','Disk series')}
      </div>
      <div className="art-actions">
        <WorkspaceButton icon="folder" disabled={busy||loading} onClick={onOpen}>Open image</WorkspaceButton>
        <WorkspaceButton icon="plus" disabled={busy||loading} onClick={onNew}>New D64</WorkspaceButton>
        <WorkspaceButton icon="previous" disabled={!canTravel||!h.past.length} onClick={()=>travel(true)}>Undo change</WorkspaceButton>
        <WorkspaceButton icon="next" disabled={!canTravel||!h.future.length} onClick={()=>travel(false)}>Redo change</WorkspaceButton>
      </div>
    </div>
    {readOnly&&<p className="art-warning">{format==='d64'?inspection.error:'Read only. Save this design as a template, then open a D64.'}</p>}
    {!dialog&&message}
    <div className="art-layout">
      <div className="art-tools">
        {mode==='templates'&&<>
          <div className="art-bar"><h3>Templates</h3>
            <input ref={pick} hidden type="file" accept=".d64,.d71,.d81" onChange={e=>{importDesign(e.target.files[0]);e.target.value=''}}/>
            <WorkspaceButton icon="transfer" primary disabled={locked} onClick={()=>pick.current.click()}>{loading?'Reading image…':'Copy design from disk…'}</WorkspaceButton>
          </div>
          <p>Choose a design to replace the decorative lines on this copy. File names and data stay intact.</p>
          <div className="art-tiles">{DirectoryTemplates.builtins.map(t=>
            <ArtTemplateTile key={t.id} name={CommandI18n.text(t.name)} id={t.id} disabled={locked} selected={currentChoice===t.id}
              design={t.lines.map(s=>({raw:DirectoryArt.encode(s)}))} onPick={()=>usePreset(t.id)}/>)}</div>
          <div className="art-options">
            <label className="dw-field">Signature<input maxLength={8} disabled={locked} value={sign} onChange={e=>customize(e.target.value.toUpperCase().slice(0,8),side)}/></label>
            <label className="dw-field">Side<select value={side} disabled={locked} onChange={e=>customize(sign,e.target.value)}>
              <option value="A">A</option><option value="B">B</option><option value="">None</option>
            </select></label>
            {!choosingPreset&&<WorkspaceButton disabled={locked} onClick={signCopy}>Set signature</WorkspaceButton>}
            <WorkspaceButton disabled={locked||!count} icon="trash" onClick={()=>useDesign([],null,'Decorative lines removed.')}>Remove decoration</WorkspaceButton>
          </div>
          {!!library.length&&<div className="art-library">
            <h4>My templates</h4>
            <div className="art-tiles">{library.map(t=><div key={t.name} className="art-own">
              <ArtTemplateTile name={t.name} design={t.design} selected={currentChoice==='user:'+t.name} disabled={locked}
                onPick={()=>useDesign(t.design,'user:'+t.name,'Template applied to the working copy.')}/>
              <button type="button" onClick={()=>action('Delete template?',t.name,()=>libraryChange(t.name,true),{remove:true})}>Delete</button>
            </div>)}</div>
          </div>}
        </>}
        {mode==='rows'&&!readOnly&&<DirectoryEditor {...{model,change,selection,setSelection,locked,action,alertError}}/>}
        {mode==='series'&&<DirectorySeries {...{design,sign,currentChoice,busy}}/>}
      </div>
      <div className="art-monitor">
        <div className="art-bar">
          <h3>Directory preview</h3>
          <div className="art-choices" role="group" aria-label="Compare versions">
            <button type="button" aria-pressed={before} onClick={()=>setBefore(true)}>Before</button>
            <button type="button" aria-pressed={!before} onClick={()=>setBefore(false)}>After</button>
          </div>
        </div>
        <div className="art-listing" key={String(before)}>
          {active&&<DirectoryScreenPreview bytes={comparison.bytes} format={format} diskInfo={comparison.info}/>}
        </div>
        <div className="art-meta">
          <span>{visibleFiles} {visibleFiles===1?'file':'files'}</span>
          <span>{visibleArt} {visibleArt===1?'decorative entry':'decorative entries'}</span>
          {!readOnly&&<span>{inspection.capacity-comparison.rows.length} {inspection.capacity-comparison.rows.length===1?'free slot':'free slots'}</span>}
        </div>
        {!readOnly&&<DirectoryHeader key={JSON.stringify([model.name,model.id])} {...{model,change,locked}}/>}
        <div className="art-actions">
          <WorkspaceButton icon="save" disabled={!count||loading} onClick={()=>action('Save template','Only decorative rows and their positions are stored on this device.',v=>libraryChange(v,false),{value:heading.slice(0,42),label:'Template name',max:42})}>Save as template…</WorkspaceButton>
          <WorkspaceButton icon="download" disabled={busy} onClick={()=>directoryDownload((filename||'disk').replace(/\.[^.]+$/,'')+'-original.'+format,original)}>Save original</WorkspaceButton>
        </div>
        <p>Use Save a copy above to keep the edited image. Custom loaders may depend on names, ID or directory positions.</p>
      </div>
    </div>
    {dialog&&active&&<DirectoryActionDialog dialog={dialog} message={message} close={()=>{setDialog(null);if(notice?.error)setNotice(null)}}/>}
  </div>;
}

function DirectoryHeader({model,change,locked}) {
  const title=DirectoryArt.text(model.name),code=DirectoryArt.text(model.id);
  const [name,setName]=useState(title),[id,setId]=useState(code);
  return <form className="art-options" onSubmit={e=>{
    e.preventDefault();
    const header={};
    if(name!==title)header.name=name;
    if(id!==code)header.id=id;
    change(model.rows,{header,message:'Disk header updated.'});
  }}>
    <label className="dw-field">Disk name<input value={name} disabled={locked} maxLength={16} onChange={e=>setName(e.target.value)}/></label>
    <label className="dw-field">Disk ID<input value={id} disabled={locked} maxLength={2} onChange={e=>setId(e.target.value)}/></label>
    <button type="submit" className="dw-button" disabled={locked||name===title&&code===id}>Apply</button>
  </form>;
}

function DirectoryActionDialog({dialog,message,close}){
  const [value,setValue]=useState(dialog.value??'');
  return <WorkspaceDialog title={dialog.title} onCancel={close} fallbackFocus="#wb-tab-designer">
    <form className="wb-dialog-form" onSubmit={e=>{e.preventDefault();if(dialog.commit(value))close()}}>
      <div className="c64-dialog-body">
        <p>{dialog.body}</p>
        {dialog.label&&<label className="dw-field">{dialog.label}
          <input className="c64-input" data-dialog-start="" value={value} maxLength={dialog.max||16}
            onChange={e=>setValue(e.target.value)} onFocus={e=>e.target.select()}/>
        </label>}
        {message}
      </div>
      <div className="c64-dialog-footer">
        <WorkspaceButton onClick={close}>Cancel</WorkspaceButton>
        <button type="submit" className={'dw-button '+(dialog.remove?'is-danger':'is-primary')}>{dialog.remove?'Delete':'Apply'}</button>
      </div>
    </form>
  </WorkspaceDialog>;
}
