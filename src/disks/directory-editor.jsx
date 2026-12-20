function DirectoryEditor({model,change,selection,setSelection,locked,action,alertError}){
  const [ink,setInk]=useState(null), [target,setTarget]=useState(-1);
  const dragged=useRef(null),stroke=useRef(null),list=useRef(null);
  const rows=model.rows;
  const index=Math.max(0,Math.min(rows.length-1,selection));
  const selected=rows[index];
  const palette=[32,...DirectoryArt.palette];
  useEffect(()=>{
    const up=()=>{stroke.current=null};
    window.addEventListener('pointerup',up);
    window.addEventListener('pointercancel',up);
    window.addEventListener('blur',up);
    return ()=>{
      window.removeEventListener('pointerup',up);
      window.removeEventListener('pointercancel',up);
      window.removeEventListener('blur',up);
    };
  },[]);
  function reveal(i){
    requestAnimationFrame(()=>{
      const box=list.current,child=box?.children[i];
      if(!child)return;
      const r=child.getBoundingClientRect(),b=box.getBoundingClientRect();
      if(r.top<b.top)box.scrollTop+=r.top-b.top;
      if(r.bottom>b.bottom)box.scrollTop+=r.bottom-b.bottom;
    });
  }
  function move(from,to){
    if(locked||from===to||!rows[from]||!rows[to])return;
    const next=rows.slice();
    next.splice(to,0,...next.splice(from,1));
    if(change(next,{index:to}))reveal(to);
  }
  function insert(type){
    const next=rows.slice(),at=selected?index+1:0;
    const entries=Array.from({length:type==='logo'?4:1},()=>DirectoryArt.decoration(
      DirectoryArt.encode(type==='rule'?'─'.repeat(16):'',16,32)));
    next.splice(at,0,...entries);
    if(change(next,{index:at})){
      if(type==='logo')setInk(166);
      reveal(at);
    }
  }
  function edit(i) {
    const row=rows[i];
    if(!row||locked)return;
    const art=row.art;
    const value=DirectoryArt.text(row.raw).trimEnd();
    action(art?'Edit decorative line':'Rename file',
      art?'Up to 16 characters. For individual graphics, use the palette.':
        'A loader may require this exact name. Test the copy before replacing the original.',
      s=>{
        if(s===value)return true;
        const next=rows.slice();
        try{next[i]={...row,raw:DirectoryArt.encode(art?s:s.trim(),16,art?32:160)}}
        catch(e){alertError(e);return false}
        return change(next,{index:i});
      },{value,label:art?'Line text':'File name'});
  }
  function paint(e,i){
    if(ink==null||locked||!rows[i].art)return;
    const area=e.currentTarget.getBoundingClientRect();
    const x=Math.floor((e.clientX-area.left)*16/area.width);
    if(x<0||x>15)return;
    const raw=rows[i].raw.slice();
    // Extend padding with spaces only through the targeted cell. Preserve all
    // other original bytes, including aliased PETSCII and quoted controls.
    for(let n=0;n<x;n++)if(raw[n]===160)raw[n]=32;
    raw[x]=ink;
    const next=rows.slice();
    next[i]={...rows[i],raw};
    change(next,{index:i,group:stroke.current});
  }
  const dragType='application/x-c64-directory-row';
  return <div className="art-editor">
    <div className="art-bar"><h3>Rows and logo</h3>
      <div className="art-actions">
        <WorkspaceButton icon="plus" disabled={locked} onClick={()=>insert('text')}>Line</WorkspaceButton>
        <WorkspaceButton disabled={locked} onClick={()=>insert('rule')}>Divider</WorkspaceButton>
        <WorkspaceButton disabled={locked} onClick={()=>insert('logo')}>Logo (4 rows)</WorkspaceButton>
      </div>
    </div>
    <p>Drag a row by its number or use the arrows. Select a symbol and draw on DEL rows.</p>
    <div className="art-rows" ref={list}>
      {rows.map((row,i)=>{
        const label=DirectoryArt.text(row.raw).trim();
        const active=index===i;
        const start=!row.art&&model.start===row.offset;
        return <div key={i} className={'art-row'+(active?' is-active':'')+(target===i?' is-over':'')}
          onDragOver={e=>{
            if(dragged.current==null)return;
            e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';setTarget(i);
          }}
          onDrop={e=>{
            if(dragged.current==null)return;
            e.preventDefault();e.stopPropagation();move(dragged.current,i);dragged.current=null;setTarget(-1);
          }}>
          <button type="button" className="art-grip" draggable={!locked} onClick={()=>setSelection(i)}
            aria-label={CommandI18n.text('Select row')+' '+(i+1)}
            onDragStart={e=>{
              dragged.current=i;e.dataTransfer.setData(dragType,String(i));e.dataTransfer.effectAllowed='move';
            }} onDragEnd={()=>{dragged.current=null;setTarget(-1)}}>
            <WorkspaceIcon name="scenes" size={14}/>{i+1}
          </button>
          <button type="button" className={'art-name'+(row.art&&ink!=null?' is-brush':'')}
            aria-pressed={active} aria-label={(row.art?'DEL':row.entry.type)+' '+(i+1)+' '+label}
            onClick={()=>setSelection(i)}
            onDoubleClick={()=>{if(ink==null)edit(i)}}
            onKeyDown={e=>{
              if(e.key==='ArrowDown'||e.key==='ArrowUp'){
                e.preventDefault();
                const to=i+(e.key==='ArrowDown'?1:-1);
                if(!rows[to])return;
                if(e.altKey)move(i,to);else setSelection(to);
                list.current.children[to].querySelector('.art-name').focus();
              }
            }}
            onPointerDown={e=>{
              if(!row.art||ink==null||e.button!==0)return;
              stroke.current={};paint(e,i);
            }}
            onPointerMove={e=>{if(stroke.current && e.buttons===1)paint(e,i)}}>
            <code>{directoryBadge(row.raw)}</code>
          </button>
          <span className="art-type">{start?'1. PRG':row.art?'DEL':row.entry.type}</span>
        </div>;
      })}
      {!rows.length&&<p>Add a line or start a logo.</p>}
    </div>
    <div className="art-actions">
      <WorkspaceButton icon="up" disabled={locked||index===0} onClick={()=>move(index,index-1)}>Up</WorkspaceButton>
      <WorkspaceButton icon="down" disabled={locked||index>=rows.length-1} onClick={()=>move(index,index+1)}>Down</WorkspaceButton>
      <WorkspaceButton icon="edit" disabled={locked||!selected||selected.entry?.locked} onClick={()=>edit(index)}>{selected?.art?'Edit text':'Rename file'}</WorkspaceButton>
      <WorkspaceButton icon="trash" disabled={locked||!selected?.art}
        onClick={()=>change(rows.filter((_,i)=>i!==index),{index:Math.max(index-1,0)})}>Remove line</WorkspaceButton>
    </div>
    <div className="art-bar">
      <h4>PETSCII</h4>
      <div className="art-choices">
        <button type="button" aria-pressed={ink==null} onClick={()=>setInk(null)}>Select</button>
        <button type="button" aria-pressed={ink===32} onClick={()=>setInk(32)}>Eraser</button>
      </div>
    </div>
    <div className="art-palette">{palette.slice(1).map(b=>
      <button key={b} type="button" title={'PETSCII $'+b.toString(16).toUpperCase()}
        aria-label={'PETSCII $'+b.toString(16).toUpperCase()} aria-pressed={ink===b}
        onClick={()=>setInk(ink===b?null:b)}><code>{DirectoryArt.glyph(b)}</code></button>)}</div>
  </div>;
}
