function DirectorySeries({design,sign,currentChoice,busy}) {
  const [files,setFiles]=useState([]),[signature,setSignature]=useState(sign);
  const [paired,setPaired]=useState(true),[start,setStart]=useState('1');
  const [running,setRunning]=useState(false),[error,setError]=useState(''),[progress,setProgress]=useState('');
  const stop=useRef(false),input=useRef(null);
  const builtin=DirectoryTemplates.builtins.some(t=>t.id===currentChoice);
  const disabled=busy||running;
  useEffect(()=>()=>{stop.current=true},[]);
  const number=i=>DirectoryTemplates.number(i,Number(start),paired);
  function choose(list) {
    setProgress('');setError('');setFiles([]);
    const sorted=Array.from(list).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
    if(sorted.length>198||sorted.some(f=>!/[.]d64$/i.test(f.name)||detectFormat(f.size)!=='d64')){
      setError('Select up to 198 D64 images.');return;
    }
    setFiles(sorted);
  }
  async function build(){
    if(disabled||!files.length)return;
    const batch=[];
    setError('');setProgress('');stop.current=false;setRunning(true);
    let name='';
    try{
      number(files.length-1);
      const captured=design.slice();
      const last=captured.at(-1);
      // Replace only a recognized footer, never a hand-drawn bottom line.
      if(DirectoryTemplates.readFooter(last))captured.pop();
      for(const [i,file] of files.entries()){
        name=file.name;
        setProgress((i+1)+' / '+files.length+' · '+name);
        const data=new Uint8Array(await file.arrayBuffer());
        if(stop.current)return;
        const target=DirectoryArt.read(data,'d64');
        const pattern=builtin?DirectoryTemplates.preset(currentChoice,target.rows):captured;
        const tag=number(i);
        const bytes=DirectoryTemplates.series(target,pattern,tag,signature);
        const stem=name.slice(0,-4).replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,100);
        batch.push({name:tag.replace(' ','-')+'_'+stem+'.d64',bytes});
      }
      directoryDownload('C64-Directory-Art.zip',PcmPlayer.zip(batch),'application/zip');
      setProgress('ZIP download requested. All original images are unchanged.');
    }catch(e){setError((name?name+' · ':'')+CommandI18n.text(e.message));setProgress('')}
    finally{setRunning(false)}
  }
  return <div className="art-series">
    <h3>Disk series</h3>
    <p>Apply the current design to D64 copies in file name order. Each copy keeps its files, disk name and ID. Numbering appears in the footer and ZIP file names.</p>
    <div className="art-options">
      <label className="dw-field">Signature<input maxLength={8} disabled={disabled} value={signature} onChange={e=>setSignature(e.target.value.toUpperCase().slice(0,8))}/></label>
      <label className="dw-field">Start at<input type="number" min="1" max="99" disabled={disabled} value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label className="dw-field">Numbering<select disabled={disabled} value={paired?'paired':'single'} onChange={e=>setPaired(e.target.value==='paired')}>
        <option value="paired">01 A, 01 B, 02 A</option><option value="single">01, 02, 03</option>
      </select></label>
    </div>
    <input type="file" hidden ref={input} accept=".d64" multiple onChange={e=>{choose(e.target.files);e.target.value=''}}/>
    <div className="art-actions">
      <WorkspaceButton icon="folder" disabled={disabled} onClick={()=>input.current.click()}>Select D64 images…</WorkspaceButton>
      <WorkspaceButton icon="download" primary disabled={disabled||!files.length} onClick={build}>Save series as ZIP</WorkspaceButton>
      {running&&<WorkspaceButton onClick={()=>{stop.current=true;setProgress('')}}>Cancel</WorkspaceButton>}
    </div>
    {error&&<p role="alert" className="art-error">{error}</p>}
    {progress&&<p role="status">{progress}</p>}
    {!!files.length&&<ol>{files.map((file,i)=>{
      let tag;
      try{tag=number(i)}catch{tag='—'}
      return <li key={i}><strong>{tag}</strong><span data-literal="">{file.name}</span></li>;
    })}</ol>}
  </div>;
}
