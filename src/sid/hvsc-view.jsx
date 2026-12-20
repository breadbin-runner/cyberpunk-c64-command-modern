/* The HVSC module.
 *
 * A browsing module for the local HVSC and the user's own SID files:
 * search, listen, collect. It never copies anything onto the Ultimate - a tune
 * is a few kilobytes, so playing means handing over that one file. What you
 * collect goes into the basket unchanged, as a .sid file, and what happens to
 * it there is the basket's business, not this module's.
 *
 * The texts are wrapped in CommandI18n.text() here so the same file serves the
 * source build and the packaged bundle. */

/** The C64 typeface has no star, so the glyph would fall back to a system
 *  font and look like a thin asterisk. Drawn as a shape it stays in the
 *  pixel style and in the app's own colours. */
function HvscStar({filled}) {
  return <svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" focusable="false"
    className={`hvsc-star-mark ${filled ? 'is-filled' : ''}`}>
    <path d="M8 1.5 10 6l4.8.4-3.6 3.2 1.1 4.7L8 11.8 3.7 14.3l1.1-4.7L1.2 6.4 6 6z"
      fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
  </svg>;
}

/** Five stars. Read-only in the list, clickable in the details panel.
 *  Clicking the star a tune already has removes the rating again. */
function HvscStars({stars, onRate, label}) {
  const full = Math.max(0, Math.min(HVSC_MAX_STARS, stars || 0));
  const values = [];
  for (let value = 1; value <= HVSC_MAX_STARS; value++) values.push(value);
  if (!onRate) {
    return <span className="hvsc-stars is-static" aria-label={CommandI18n.text(`${full} of ${HVSC_MAX_STARS} stars`)}>
      {values.map(value => <HvscStar key={value} filled={value <= full} />)}
    </span>;
  }
  return <span className="hvsc-stars" role="group" aria-label={label}>
    {values.map(value => <button
      key={value}
      type="button"
      className={`hvsc-star ${value <= full ? 'is-on' : ''}`}
      aria-pressed={value <= full}
      title={CommandI18n.text(value === full ? 'Click again to remove the rating' : `Rate ${value} of ${HVSC_MAX_STARS}`)}
      onClick={() => onRate(value)}
    ><HvscStar filled={value <= full} /></button>)}
  </span>;
}

const HVSC_SCENE_LABELS = {
  arcade: 'ARCADE', space: 'SPACE', cyberpunk: 'CYBERPUNK',
  dungeon: 'DUNGEON', 'high-score': 'HIGH SCORE',
};
const HVSC_CUSTOM_SCENE_KEY='c64-sid-custom-scene';
function hvscSceneLabel(id,customScene) {
  return id==='custom' ? customScene?.name||CommandI18n.text('Own scene') : CommandI18n.text(HVSC_SCENE_LABELS[id]);
}
const SID_MOTIFS=['Arcade','Neon City','Spacecraft','Dungeon','High Score','Home Computer','Demo Sphere','Console','SID Chip','Synthesizer','Shooter','Pixel Landscape','Plasma Tunnel','Tape & Disk','Moonlit City'];
function sidMotifStyle(index){
  const column=index%5,row=Math.floor(index/5);
  return {backgroundImage:'url("assets/sid-motifs-15.png")',backgroundSize:'500% 300%',backgroundPosition:`${column*25}% ${row*50}%`};
}
function SceneArtwork({scene,art,className}){
  const choice=art?.[scene];
  if(choice?.kind==='preset')return <span className={`${className} hvsc-motif-image`} style={sidMotifStyle(choice.index)} aria-hidden="true"/>;
  return <img className={className} src={choice?.kind==='custom'?choice.url:scene&&scene!=='custom'?`assets/sid-scene-${scene}.png`:'assets/sid-unassigned.png'} alt="" aria-hidden="true"/>;
}

function HvscSceneIcon({scene,art}) {
  return <SceneArtwork scene={scene} art={art} className="hvsc-scene-icon"/>;
}

// Scene coordinates refer to the five 320 × 320 pixel compositions. The base
// artwork remains visible underneath. Light and travel distances follow PCM.
function paintSidScene(ctx,image,scene,time,level,edge,song){
  const size=320;
  if(level<.006||!image.complete||!image.naturalWidth)return;
  const energy=Math.min(1,Math.sqrt(level)*1.55), treble=Math.min(1,edge*5);
  const pixel=(x,y,w,h,color,alpha=1)=>{
    ctx.globalAlpha=alpha;ctx.fillStyle=color;
    ctx.fillRect(Math.round(x),Math.round(y),Math.max(1,Math.round(w)),Math.max(1,Math.round(h)));
  };
  const glint=(x,y,r,color,alpha)=>{
    const scale=Math.max(2,Math.round(r));
    pixel(x-scale,y-1,scale*2+2,3,color,alpha);
    pixel(x-1,y-scale,3,scale*2+2,color,alpha);
    pixel(x-1,y-1,3,3,'#fffbdc',alpha);
  };
  const fraction=n=>n-Math.floor(n);
  ctx.save();ctx.imageSmoothingEnabled=false;
  switch(scene){
    case 'high-score': {
      // Follow the two gold handles of the cup. The second subtune carries
      // two counter-moving comet trails in the original cyan/magenta palette.
      const dual=song===2;
      const phase=time*(.95+.25*treble);
      for(let side=-1;side<=1;side+=2){
        for(let trail=dual?4:1;trail>=0;trail--){
          const angle=(dual&&side===1?-phase:phase)+side*.65-trail*.14;
          const x=160+side*(77+23*Math.cos(angle)),y=105+43*Math.sin(angle);
          if(!trail)glint(x,y,3+6*energy,side===1&&dual?'#f876df':'#ffd950',energy);
          else pixel(x,y,2+energy*2,2+energy*2,side===1?'#ff6eca':'#53e2ff',energy*(1-trail/7));
        }
      }
      // A diagonal sweep lights only the metal bowl. Keep the original
      // highlights, rim, stem and plinth in place.
      ctx.save();
      ctx.beginPath();ctx.moveTo(101,52);ctx.lineTo(217,52);ctx.lineTo(209,138);ctx.lineTo(163,180);ctx.lineTo(121,147);ctx.closePath();ctx.clip();
      const x=60+fraction(time*.45)*205;
      for(let row=50;row<181;row+=3){
        const beam=x-(row-50)*.32;
        pixel(beam-9,row,17,3,'#ffe788',.31*energy);
        pixel(beam-2,row,4,3,'#fffbdc',.8*energy);
      }
      ctx.restore();
      const lit=1+Math.floor(energy*7);
      for(let i=0;i<lit;i++){
        pixel(157-i*8,269,5,3,'#6deaff',energy*(1-i/11));
        pixel(166+i*8,269,5,3,'#ffc35c',energy*(1-i/11));
      }
      break;
    }
    case 'arcade': {
      // Joystick fire rises past the sprite in stepped, two-pixel volleys.
      for(let lane=0;lane<3;lane++){
        const flight=fraction(time*.8+lane/3);
        const side=lane===1?-1:1;
        const x=172+side*Math.min(1,flight*2)*(82+lane*9);
        const y=242-204*flight;
        for(let k=3;k>=0;k--)pixel(x-1,y+k*4,3,4,k?'#35d7e8':'#fff380',energy*(1-k*.22));
      }
      pixel(195,251,8,4,'#ffe360',energy);
      for(let i=0;i<4;i++)pixel(32+i*10,254,6,2+treble*5,'#5cabff',energy*(1-i*.12));
      break;
    }
    case 'space': {
      // Exhaust follows the three existing engine trails toward lower left.
      for(const [x,y] of [[94,200],[107,208],[123,217]]){
        const length=8+energy*30+treble*9;
        for(let k=0;k<length;k+=4)
          pixel(x-k,y+k*.94,3+energy,3+energy,k<8?'#d3ffff':'#51c8ff',energy*(1-k/(length+1)));
      }
      for(let i=0;i<26;i++){
        const x=fraction(i*.618-time*(.018+(i%4)*.011))*size;
        const y=fraction(i*.377+time*(.012+(i%4)*.007))*size;
        if((x>34&&x<225&&y>118&&y<274)||(x>151&&y<155))continue;
        const length=2+Math.floor(energy*(i%4+1));
        for(let k=0;k<length;k+=2)pixel(x-k,y+k,2,2,i%4?'#a0ccff':'#ffe396',energy*(1-k/(length+1)));
      }
      break;
    }
    case 'dungeon': {
      const x=160,y=204;
      const glow=ctx.createRadialGradient(x,y,2,x,y,20+energy*35);
      glow.addColorStop(0,'rgba(255,223,88,.8)');glow.addColorStop(1,'rgba(255,129,9,0)');
      ctx.globalAlpha=energy;ctx.fillStyle=glow;ctx.fillRect(x-55,y-55,110,110);
      for(let i=0;i<12;i++){
        const height=fraction(i*.618+time*(.2+(i%3)*.04));
        const dx=Math.sin(i+height*4)*(6+height*21);
        pixel(x+dx,224-height*(25+energy*57),2,2+i%3,i%2?'#ffb74f':'#ffe181',energy*(1-height));
      }
      for(const [wx,wy] of [[157,93],[97,146],[219,145]])
        pixel(wx,wy,3,7,'#ffe792',energy*(.4+treble*.5));
      break;
    }
    case 'cyberpunk': {
      // The reflections move horizontally beneath the elevated track.
      for(let y=258;y<size;y+=3){
        const dx=Math.round(energy*6*Math.sin(y*.21+time*3));
        ctx.globalAlpha=energy;
        ctx.drawImage(image,0,y*image.naturalHeight/size,image.naturalWidth,3*image.naturalHeight/size,dx,y,size,3);
      }
      const train=fraction(time*.22)*size;
      const trackY=195+train*.19;
      for(let car=0;car<4;car++){
        const x=train-car*7;
        if(x>=0)pixel(x,trackY-car*1.33,5,2,car?'#f09ed5':'#fff698',energy);
      }
      for(let i=0;i<12;i++){
        const x=14+fraction(i*.618)*289;
        const y=fraction(i*.331+time*.40)*125;
        pixel(x,y,1,3+7*treble,'#69dfff',energy*.73);
      }
      break;
    }
  }
  ctx.restore();
}

function SidSceneMotion({scene,audio,remoteStart,visible,song}) {
  const ref=useRef(null);
  useEffect(()=>{
    if(!visible||(!audio&&!remoteStart))return;
    const canvas=ref.current,ctx=canvas.getContext('2d'),image=canvas.parentElement.querySelector('img');
    if(!ctx||!image)return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const samples=new Float32Array(256);
    let frame=0,last=-50,notificationStart=null;
    function draw(now){
      if(now-last<42){frame=requestAnimationFrame(draw);return;}
      last=now;ctx.clearRect(0,0,320,320);
      if(audio){
        let level=0,edge=0;
        if(audio.readWaveform(samples)){
          for(let i=0;i<samples.length;i++){
            level+=samples[i]*samples[i];
            if(i)edge+=Math.abs(samples[i]-samples[i-1]);
          }
        }
        paintSidScene(ctx,image,scene,audio.playbackSeconds(),Math.sqrt(level/samples.length)*4,edge/samples.length,song);
      }else{
        // Only acknowledge completed delivery. The Ultimate supplies no audio
        // return here, so its image never shows sound-derived movement.
        if(notificationStart===null)notificationStart=now;
        const alpha=1-(now-notificationStart)/520;
        if(alpha<=0)return;
        ctx.save();ctx.globalAlpha=alpha*.8;ctx.strokeStyle='#79e1d7';ctx.lineWidth=3;
        for(const [x,y,dx,dy] of [[9,9,1,1],[311,9,-1,1],[9,311,1,-1],[311,311,-1,-1]]){
          ctx.beginPath();ctx.moveTo(x+13*dx,y);ctx.lineTo(x,y);ctx.lineTo(x,y+13*dy);ctx.stroke();
        }
        ctx.restore();
      }
      frame=requestAnimationFrame(draw);
    }
    function sync(){
      cancelAnimationFrame(frame);ctx.clearRect(0,0,320,320);
      if(!document.hidden&&!reduced.matches&&document.documentElement.dataset.reducedMotion!=='true')frame=requestAnimationFrame(draw);
    }
    const observer=new MutationObserver(sync);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-reduced-motion']});
    reduced.addEventListener('change',sync);document.addEventListener('visibilitychange',sync);sync();
    return ()=>{cancelAnimationFrame(frame);reduced.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync);observer.disconnect();ctx.clearRect(0,0,320,320);};
  },[scene,audio,remoteStart,visible,song]);
  return <canvas ref={ref} className="hvsc-scene-motion" width="320" height="320" aria-hidden="true"/>;
}

function HvscTuneArt({tags, art, large=false,audio,remoteStart,visible=false,song=1}) {
  const scene = tags?.[0];
  return <span className={`hvsc-art ${large ? 'is-large' : ''} ${scene ? `is-${scene}` : 'is-unassigned'}`} aria-hidden="true">
    <SceneArtwork scene={scene} art={art} className="hvsc-art-image"/>
    {large && visible && (audio||remoteStart) && !art?.[scene] && HVSC_SCENE_LABELS[scene] && <SidSceneMotion scene={scene} song={song} audio={audio} remoteStart={remoteStart} visible={visible}/>}
  </span>;
}

function SidSceneArtDialog({scene,opener,art,customScene,onCustomSceneChange,onClose,onChange}){
  const bridge=window.c64Desktop?.sceneArt;
  const creatingCustom=scene==='custom'&&!customScene;
  const [currentScene,setCurrentScene]=useState(scene||HVSC_SCENES[0]);
  const [draft,setDraft]=useState(art?.[scene]||(creatingCustom?{kind:'preset',index:8}:null));
  const [nameDraft,setNameDraft]=useState(customScene?.name||'');
  const [pending,setPending]=useState(null);
  const [previewUrl,setPreviewUrl]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const input=useRef(null);
  useEffect(()=>{setDraft(art?.[currentScene]||(currentScene==='custom'&&!customScene?{kind:'preset',index:8}:null));setNameDraft(customScene?.name||'');setPending(null);setPreviewUrl('');setError('');},[currentScene,art,customScene]);
  useEffect(()=>{
    if(!pending)return;
    const url=URL.createObjectURL(pending);setPreviewUrl(url);
    return()=>URL.revokeObjectURL(url);
  },[pending]);
  const chooseFile=file=>{
    if(!file)return;
    if(!/\.(png|jpe?g|webp)$/i.test(file.name)){setError('Choose a PNG, JPG or WEBP image.');return;}
    if(file.size>10*1024*1024){setError('The image must be smaller than 10 MB.');return;}
    setPending(file);setDraft({kind:'pending'});setError('');
  };
  const apply=async()=>{
    if(!bridge)return;
    const ownName=currentScene==='custom'?validateHvscCustomScene({name:nameDraft})?.name:null;
    if(currentScene==='custom'&&!ownName){setError('Enter a scene name with up to 24 characters.');return;}
    if(currentScene==='custom'&&HVSC_SCENES.filter(id=>id!=='custom').some(id=>
      [HVSC_SCENE_LABELS[id],CommandI18n.text(HVSC_SCENE_LABELS[id])].some(label=>label.toLocaleLowerCase()===ownName.toLocaleLowerCase()))){
      setError('Choose a name different from the five existing scenes.');return;
    }
    setBusy(true);setError('');
    try{
      let result;
      if(draft?.kind==='pending')result=await bridge.custom(currentScene,pending);
      else if(draft?.kind==='preset')result=await bridge.preset(currentScene,draft.index);
      else if(draft?.kind==='custom')result=art;
      else result=await bridge.restore(currentScene);
      if(currentScene==='custom')onCustomSceneChange(ownName);
      onChange(result||{});onClose();
    }catch(failure){setError(CommandI18n.error(failure.message||'Could not save the scene image.'));}
    finally{setBusy(false);}
  };
  const displayed=draft?.kind==='pending'?{kind:'custom',url:previewUrl}:draft;
  const sceneOptions=customScene||creatingCustom?HVSC_SCENES:HVSC_SCENES.filter(id=>id!=='custom');
  return <LargeWorkspaceDialog title={CommandI18n.text(creatingCustom?'Create own scene':'Scene images')} titleId="hvsc-art-title"
    className="hvsc-art-dialog" opener={opener} fallbackFocus=".hvsc-browse-options > summary" closeLabel={CommandI18n.text('Close')} busy={busy} onClose={onClose}
    onDragOver={event=>{event.preventDefault();event.stopPropagation();event.dataTransfer.dropEffect=busy?'none':'copy';}}
    onDrop={event=>{event.preventDefault();event.stopPropagation();if(!busy)chooseFile(event.dataTransfer.files?.[0]);}}>
    <div className="c64-dialog-body">
      <div className="hvsc-art-top">
        <div className="hvsc-art-scene-settings"><label className="dw-field hvsc-art-scene-field">{CommandI18n.text('Scene')}<select value={currentScene} onChange={event=>setCurrentScene(event.target.value)} disabled={busy||creatingCustom}>{sceneOptions.map(id=><option key={id} value={id}>{hvscSceneLabel(id,customScene)}</option>)}</select></label>
          {currentScene==='custom'&&<label className="dw-field">{CommandI18n.text('Scene name')}<input className="hvsc-custom-name-input" data-dialog-start={creatingCustom || undefined} value={nameDraft} maxLength={24} placeholder={CommandI18n.text('e.g. Retro Arcade')} onChange={event=>setNameDraft(event.target.value)} disabled={busy}/></label>}
        </div>
        <div className="hvsc-art-preview"><SceneArtwork scene={currentScene} art={{[currentScene]:displayed}} className="hvsc-art-preview-image"/><span className="hvsc-art-preview-label">{CommandI18n.text('Preview for this scene')}<strong>{currentScene==='custom'?nameDraft.trim()||CommandI18n.text('Own scene'):hvscSceneLabel(currentScene,customScene)}</strong></span></div>
      </div>
      <h3 className="hvsc-art-grid-title">{CommandI18n.text('Choose one of 15 motifs')}</h3>
      <div className="hvsc-motif-grid" role="group" aria-label={CommandI18n.text('Choose one of 15 motifs')}>
        {SID_MOTIFS.map((name,index)=><button key={name} type="button" className={`hvsc-motif-choice ${draft?.kind==='preset'&&draft.index===index?'is-active':''}`} aria-pressed={draft?.kind==='preset'&&draft.index===index} title={CommandI18n.text(name)} onClick={()=>{setPending(null);setDraft({kind:'preset',index});}} disabled={busy}><span className="hvsc-motif-thumb" style={sidMotifStyle(index)}/><span className="hvsc-motif-name">{CommandI18n.text(name)}</span></button>)}
      </div>
      <p className="dw-hint hvsc-art-format-note">{CommandI18n.text('Own images: PNG, JPG or WEBP, up to 10 MB. Square images of at least 512 × 512 px are recommended. The preview shows the square crop.')}</p>
      <input ref={input} type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" hidden onChange={event=>{chooseFile(event.target.files?.[0]);event.target.value='';}}/>
      {error&&<div className="dw-notice is-error" role="alert">{CommandI18n.text(error)}</div>}
    </div>
    <footer className="c64-dialog-footer hvsc-art-actions">
      <div className="hvsc-art-action-group"><WorkspaceButton icon="folder" onClick={()=>input.current?.click()} disabled={busy}>{CommandI18n.text('Choose own image')}</WorkspaceButton><WorkspaceButton onClick={()=>{setPending(null);setDraft(null);}} disabled={busy}>{CommandI18n.text('Restore original')}</WorkspaceButton></div>
      <div className="hvsc-art-action-group"><WorkspaceButton onClick={onClose} disabled={busy}>{CommandI18n.text('Cancel')}</WorkspaceButton><WorkspaceButton primary onClick={apply} disabled={busy||draft?.kind==='pending'&&!pending}>{CommandI18n.text(busy?'Saving…':'Apply')}</WorkspaceButton></div>
    </footer>
  </LargeWorkspaceDialog>;
}

function HvscModule({active, enabled, host, password, onMessage, onSystemAnimation, onCollect}) {
  const compactQuery='(max-width:1000px), (max-height:650px)';
  const [compact,setCompact]=useState(()=>window.matchMedia(compactQuery).matches);
  useEffect(()=>{
    const media=window.matchMedia(compactQuery);
    const changed=()=>setCompact(media.matches);
    media.addEventListener('change',changed);
    return ()=>media.removeEventListener('change',changed);
  },[]);
  const bridge = typeof window === 'object' ? window.c64Desktop : null;
  const [hvscIndex, setHvscIndex] = useState(null);
  const [ownFiles, setOwnFiles] = useState([]);
  const [ownSelection, setOwnSelection] = useState([]);
  const sidDrag = useWorkspaceDropGuide(active, false, workspaceSidDrag);
  const [lastImport, setLastImport] = useState(null);
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [settledQuery,setSettledQuery] = useState('');
  const [collection, setCollection] = useState('');
  const [composerLetter,setComposerLetter] = useState('');
  const [composer,setComposer] = useState('');
  const [visibleCount,setVisibleCount] = useState(120);
  const [scanProgress,setScanProgress] = useState(null);
  const [selected, setSelected] = useState(null);
  const [header, setHeader] = useState(null);
  const [song, setSong] = useState(1);
  const [localAudio,setLocalAudio]=useState(null),[remoteStart,setRemoteStart]=useState(null);
  const [scenePaused,setScenePaused]=useState(false);
  const [preferredOutput,setPreferredOutput]=useState(()=>localStorage.getItem('c64-sid-output')||'ultimate');
  const output=enabled?preferredOutput:'computer';
  const [quickRequest,setQuickRequest]=useState(null);
  const quickSequence=useRef(0),exampleLock=useRef(false);
  const language=(de,en)=>CommandI18n.language==='de'?de:en;
  function chooseOutput(value){
    setQuickRequest(null);setPreferredOutput(value);localStorage.setItem('c64-sid-output',value);
  }
  const selectGeneration=useRef(0),remoteTimer=useRef(null);
  useEffect(()=>()=>{selectGeneration.current++;clearTimeout(remoteTimer.current);},[]);
  const [ratings, setRatings] = useState(() => {
    try { return validateHvscRatings(JSON.parse(localStorage.getItem('c64-sid-ratings') || '{}')); } catch { return {}; }
  });
  const [ratedOnly, setRatedOnly] = useState(false);
  const [view, setView] = useState('discover');
  const [activeScene, setActiveScene] = useState('');
  const [featured, setFeatured] = useState(null);
  const [scenes, setScenes] = useState(() => {
    try { return validateHvscScenes(JSON.parse(localStorage.getItem('c64-sid-scenes') || '{}')); } catch { return {}; }
  });
  const [customScene,setCustomScene]=useState(()=>{
    try{return validateHvscCustomScene(JSON.parse(localStorage.getItem(HVSC_CUSTOM_SCENE_KEY)||'null'));}catch{return null;}
  });
  const [sceneMessage, setSceneMessage] = useState('');
  const [sceneSaveMessage, setSceneSaveMessage] = useState(null);
  const [sceneArt,setSceneArt]=useState({});
  const [editingArtScene,setEditingArtScene]=useState(null);

  useEffect(()=>{
    const timer=setTimeout(()=>setSettledQuery(query),180);
    return ()=>clearTimeout(timer);
  },[query]);
  useEffect(()=>setVisibleCount(120),[settledQuery,collection,composerLetter,composer,ratedOnly,view,activeScene]);
  useEffect(()=>bridge?.hvsc?.onScanProgress?.(setScanProgress),[]);

  useEffect(() => {
    // A stored index means the module is ready the moment it is opened.
    bridge?.hvsc?.loadIndex().then(stored => { if (isHvscIndex(stored)) setHvscIndex(stored); }).catch(() => {});
    const own = bridge?.hvsc?.listOwn?.();
    own?.then(files => setOwnFiles(Array.isArray(files) ? files : [])).catch(() => {});
    bridge?.sceneArt?.list?.().then(value=>setSceneArt(value||{})).catch(()=>{});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!sceneSaveMessage) return;
    const timer = setTimeout(() => setSceneSaveMessage(null), 2500);
    return () => clearTimeout(timer);
  }, [sceneSaveMessage]);

  useEffect(() => {
    if (!active) return;
    const over = event => {
      if (!event.target?.closest?.('.hvsc-layout') || !workspaceDragKind(event.dataTransfer) || workspaceModalOpen()) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = workspaceSidDrag(event.dataTransfer)==='unsupported' ? 'none' : 'copy';
    };
    const drop = event => {
      if (!event.target?.closest?.('.hvsc-layout') || !workspaceDragKind(event.dataTransfer) || workspaceModalOpen()) return;
      event.preventDefault();
      workspaceDroppedFiles(event.dataTransfer).then(addOwnFiles).catch(failure=>notifyImport('error',CommandI18n.text(failure.message)));
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [active]);

  const index = React.useMemo(() => {
    const own = ownFiles.map(file => ({p:file.path,t:file.title,g:file.author,
      c:'OWN',s:file.size,k:hvscNormalize(`${file.title} ${file.author} ${CommandI18n.text('OWN SIDS')}`)}));
    if (!isHvscIndex(hvscIndex) && !own.length) return null;
    const base = isHvscIndex(hvscIndex) ? hvscIndex : {version:HVSC_INDEX_VERSION,root:'',builtAt:Date.now(),items:[]};
    const items = [...base.items, ...own];
    return {...base,items,count:items.length};
  }, [hvscIndex, ownFiles]);

  const results = React.useMemo(() => {
    if (!isHvscIndex(index)) return [];
    let found = settledQuery.trim()
      ? searchHvsc(index, settledQuery, {limit:index.items.length})
      : browseHvsc(index,{collection:view==='collection'?collection:'',
        letter:view==='collection'?composerLetter:'',composer:view==='collection'?composer:'',ratings});
    if (view === 'collection' && settledQuery.trim() && collection) found = found.filter(item => item.collection === collection);
    if (view === 'collection' && settledQuery.trim() && composerLetter) found = found.filter(item =>
      item.collection==='MUSICIANS' && (/^[A-Z]$/.test(item.group?.[0]?.toUpperCase()||'')?item.group[0].toUpperCase():'#')===composerLetter);
    if (view === 'collection' && settledQuery.trim() && composer) found = found.filter(item => item.group === composer);
    if (view === 'collection' && ratedOnly) found = found.filter(item => (ratings[hvscRatingKey(item.path)]||0) > 0);
    if (view === 'discover' && activeScene) found = found.filter(item => hvscSceneTags(scenes, item.path).includes(activeScene));
    if (view === 'own') found = found.filter(item => item.collection === 'OWN');
    if (featured && view === 'collection' && !settledQuery.trim() && !collection && !ratedOnly && !composerLetter) {
      found = [featured, ...found.filter(item => item.path !== featured.path)];
    }
    // Sort the full result before rendering a page: late ratings remain visible.
    return settledQuery.trim() ? sortByHvscRating(found,ratings) : found;
  }, [index, settledQuery, collection, composerLetter, composer, ratings, ratedOnly, view, activeScene, scenes, featured]);
  const visibleResults=results.slice(0,visibleCount);
  const composerGroups=React.useMemo(()=>hvscComposerGroups(index,composerLetter),[index,composerLetter]);
  const composerLetters=React.useMemo(()=>{
    const counts={};
    for(const group of hvscComposerGroups(index)){
      const first=(group.name[0]||'').toUpperCase();
      const letter=/^[A-Z]$/.test(first)?first:'#';
      counts[letter]=(counts[letter]||0)+group.count;
    }
    return counts;
  },[index]);

  const sceneCounts = React.useMemo(() => {
    const counts = Object.fromEntries(HVSC_SCENES.map(id => [id, 0]));
    for (const item of index?.items || []) for (const id of hvscSceneTags(scenes, item.p)) counts[id]++;
    return counts;
  }, [index, scenes]);

  function persistScenes(next) {
    const clean = validateHvscScenes(next);
    localStorage.setItem('c64-sid-scenes', JSON.stringify(clean));
    setScenes(clean);
    return clean;
  }

  function saveCustomScene(name) {
    const clean=validateHvscCustomScene({name});
    if(!clean)throw Error('Enter a scene name with up to 24 characters.');
    localStorage.setItem(HVSC_CUSTOM_SCENE_KEY,JSON.stringify(clean));
    setCustomScene(clean);
  }

  async function refreshOwnFiles() {
    const files = await bridge.hvsc.listOwn();
    const own=Array.isArray(files) ? files : [];
    setOwnFiles(own);
    return own;
  }

  function notifyImport(kind,text) {
    const result={operation:'import',kind,text};
    setLastImport(result);setToast(result);onMessage?.(text);
  }

  async function afterOwnImport(result,{example=false}={}) {
    if (!result) return;
    const added = Number(result.added) || 0;
    const rejected = Number(result.rejected) || 0;
    if (!added&&!rejected&&!result.error) return;
    const counts=[];
    if(added)counts.push(CommandI18n.text(added===1?'1 SID added.':`${added} SIDs added.`));
    if(rejected)counts.push(CommandI18n.text(rejected===1?'1 file rejected.':`${rejected} files rejected.`));
    if(result.error)counts.push(CommandI18n.text(`Saving stopped: ${result.error}`));
    if(!added){
      if(!result.error)counts.push(CommandI18n.text('Only valid .sid files can be added here.'));
      notifyImport('error',counts.join(' '));
      return;
    }
    const summary=counts.join(' ');
    notifyImport(rejected||result.error?'partial':'success',summary);
    let own;
    try { own=await refreshOwnFiles(); }
    catch(failure){setError(CommandI18n.text(`Could not refresh own SIDs: ${hvscReason(failure)}`));return;}
    setView('own');
    setQuery('');setSettledQuery('');
    const first=own.find(file=>file.path===result.addedPaths?.[0]) ||
      (example&&own.find(file=>/[/\\]SID Check\.sid$/i.test(file.path))) || (own.length===1?own[0]:null);
    if(!first)return;
    if(example){
      const key=hvscSceneKey(first.path);
      if(!scenes[key])persistScenes({...scenes,[key]:['cyberpunk']});
      chooseOutput('computer');
    }
    await select({...first,collection:'OWN',group:first.author},example?1:undefined);
  }

  async function addOwnFiles(files) {
    if (!files?.length) return;
    try { await afterOwnImport(await bridge.hvsc.importFiles(files)); }
    catch (failure) { notifyImport('error',CommandI18n.text(`Could not add SID files: ${hvscReason(failure)}`)); }
  }

  async function chooseOwnFiles() {
    try { await afterOwnImport(await bridge.hvsc.chooseOwnFiles()); }
    catch (failure) { notifyImport('error',CommandI18n.text(`Could not add SID files: ${hvscReason(failure)}`)); }
  }

  async function deleteOwnSelected() {
    if (!ownSelection.length) return;
    try {
      const result = await bridge.hvsc.deleteOwn(ownSelection);
      const deleted = result?.deleted || [];
      await refreshOwnFiles();
      if (!deleted.length) return;
      const removed = new Set(deleted);
      const nextScenes = {...scenes};
      const nextRatings = {...ratings};
      for (const file of deleted) { delete nextScenes[hvscSceneKey(file)]; delete nextRatings[hvscRatingKey(file)]; }
      persistScenes(nextScenes);
      setRatings(nextRatings);
      localStorage.setItem('c64-sid-ratings',JSON.stringify(nextRatings));
      setOwnSelection(ownSelection.filter(file => !removed.has(file)));
      if (selected && removed.has(selected.path)) { setSelected(null); setHeader(null); }
      setToast({operation:'delete',kind:'success',text:CommandI18n.text(deleted.length === 1 ? '1 own SID deleted.' : `${deleted.length} own SIDs deleted.`)});
    } catch (failure) {
      await refreshOwnFiles().catch(() => {});
      setToast({operation:'delete',kind:'error',text:CommandI18n.text(`Could not delete own SIDs: ${hvscReason(failure)}`)});
    }
  }

  function chooseScene(id) {
    if (!selected) return;
    const key = hvscSceneKey(selected.path);
    const next = {...scenes};
    const chosen = hvscSceneTags(scenes, selected.path)[0] === id ? '' : id;
    if (chosen) next[key] = [chosen];
    else delete next[key];
    try {
      persistScenes(next);
      setSceneSaveMessage({text:CommandI18n.text(chosen ? 'Scene saved.' : 'Scene removed.'),time:Date.now()});
      setError('');
    } catch { setSceneSaveMessage(null); setError(CommandI18n.text('Could not save the scene on this computer.')); }
  }

  async function importScenes() {
    try {
      const imported = await bridge.hvsc.importScenes();
      if (!imported) return;
      const incomingCustom=validateHvscCustomScene(imported.customScene);
      if(incomingCustom&&customScene&&incomingCustom.name.toLocaleLowerCase()!==customScene.name.toLocaleLowerCase()){
        setError(CommandI18n.text('The imported own scene has a different name. Rename your own scene first, then import again.'));
        return;
      }
      if(incomingCustom&&!customScene)saveCustomScene(incomingCustom.name);
      persistScenes({...(imported.scenes||imported),...scenes});
      setSceneMessage(CommandI18n.text('Scenes imported. Existing local tags were kept.'));
    } catch (failure) { setError(CommandI18n.text(`Could not import scenes: ${hvscReason(failure)}`)); }
  }

  async function exportScenes() {
    try {
      if (await bridge.hvsc.exportScenes({scenes,customScene})) setSceneMessage(CommandI18n.text('Scenes exported.'));
    } catch (failure) { setError(CommandI18n.text(`Could not export scenes: ${hvscReason(failure)}`)); }
  }

  function surprise() {
    if (!index?.items?.length) return;
    const raw = index.items[Math.floor(Math.random() * index.items.length)];
    const item = {path: raw.p, title: raw.t, group: raw.g, collection: raw.c, size: raw.s};
    setView('collection'); setCollection(''); setRatedOnly(false); setQuery(''); setFeatured(item);
    select(item);
  }

  function rate(item, stars) {
    const next = setHvscRating(ratings, item.path, stars);
    setRatings(next);
    try { localStorage.setItem('c64-sid-ratings', JSON.stringify(next)); } catch {}
  }

  async function chooseFolder() {
    setError('');
    try {
      const chosen = await bridge.hvsc.choose();
      if (chosen?.root) await scanFolder(chosen.root);
    } catch (failure) { setError(CommandI18n.text(`Could not open that folder: ${hvscReason(failure)}`)); }
  }

  async function scanFolder(root) {
    const activity = onSystemAnimation?.('disk', {detail: 'HVSC INDEX'});
    setBusy(CommandI18n.text('Reading the folder'));
    setScanProgress({files:0,folders:0});
    setError('');
    try {
      const scanned = await bridge.hvsc.scan(root);
      const built = buildHvscIndex(scanned.files, {root: scanned.root});
      if (!built.count) throw new Error(CommandI18n.text('No SID files found in that folder.'));
      await bridge.hvsc.saveIndex(built);
      setHvscIndex(built);
      setSelected(null);
      setHeader(null);
      onMessage?.(CommandI18n.text(`${built.count} tunes indexed.`));
      if(scanned.truncated)setError(CommandI18n.text('The scan reached the 200,000-file limit. Some tunes were not indexed.'));
      activity?.finish(true, 'HVSC INDEXED');
    } catch (failure) {
      setError(CommandI18n.text(`Reading failed: ${hvscReason(failure)}`));
      activity?.finish(false, failure.message);
    } finally { setBusy('');setScanProgress(null); }
  }

  const libraryPanel=useRef(null);
  function focusLibrary(){
    if(window.matchMedia('(min-width:1001px)').matches)requestAnimationFrame(()=>{
      libraryPanel.current?.focus({preventScroll:true});
      libraryPanel.current?.scrollIntoView({block:'start'});
    });
  }

  async function select(item,preferredSong) {
    setQuickRequest(null);
    const revision=++selectGeneration.current;
    setSelected(item);
    setSceneMessage('');
    setSceneSaveMessage(null);
    setHeader(null);
    setSong(1);
    try {
      const bytes = new Uint8Array(await bridge.hvsc.read(item.path));
      if(revision!==selectGeneration.current)return;
      const parsed = parseHvscSidHeader(bytes);
      setHeader(parsed);
      setSong(preferredSong&&preferredSong<=parsed?.songs?preferredSong:parsed?.startSong||1);
      return parsed;
    } catch (failure) { if(revision===selectGeneration.current)setError(CommandI18n.text(`Could not read that tune: ${hvscReason(failure)}`)); }
  }

  async function playFromList(item) {
    if(output==='ultimate'){await play(item,1);return;}
    if(selected?.path!==item.path && !(await select(item)))return;
    setQuickRequest({path:item.path,sequence:++quickSequence.current});
  }

  async function readExample(){
    const response=await fetch('assets/SID-Check.sid');
    if(!response.ok)throw Error(CommandI18n.message('pair.01fd381af0bc'));
    return new Uint8Array(await response.arrayBuffer());
  }

  async function addExample(){
    if(exampleLock.current)return;
    exampleLock.current=true;setBusy(CommandI18n.message('pair.79c825624c06'));setError('');
    try{
      const bytes=await readExample();
      const result=await bridge.hvsc.importFiles([new File([bytes],'SID Check.sid',{type:'application/octet-stream'})]);
      if(!result?.added)throw Error(CommandI18n.message('pair.d6263f49aba5'));
      await afterOwnImport(result,{example:true});
    }catch(failure){notifyImport('error',failure.message);}
    finally{exampleLock.current=false;setBusy('');}
  }

  async function play(item = selected, subtune = song) {
    if (!item || !enabled) return;
    const activity = onSystemAnimation?.('ultimate', {detail: `SID · ${item.title.toUpperCase()}`});
    setError('');
    try {
      const bytes = new Uint8Array(await bridge.hvsc.read(item.path));
      const origin = diskSetHost(host);
      // The tune travels as the request body; nothing is stored on the device.
      const query_ = subtune > 1 ? `?songnr=${subtune}` : '';
      await fetchData(`${origin}/v1/runners:sidplay${query_}`, {
        method: 'POST',
        headers: {
          ...(password ? {'X-Password': password} : {}),
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${item.title.replace(/[^A-Za-z0-9_.-]/g, '_')}.sid"`,
        },
        body: bytes,
      }, readRestResponse, 60000);
      onMessage?.(CommandI18n.text(`Playing ${item.title}.`));
      activity?.finish(true, 'SID PLAYING');
      clearTimeout(remoteTimer.current);setRemoteStart({path:item.path,subtune});
      remoteTimer.current=setTimeout(()=>setRemoteStart(null),3500);
    } catch (failure) {
      setError(CommandI18n.text(`Could not play that tune: ${hvscReason(failure)}`));
      activity?.finish(false, failure.message);
    }
  }

  async function collect(item = selected) {
    if (!item) return;
    try {
      const bytes = new Uint8Array(await bridge.hvsc.read(item.path));
      onCollect?.({name: item.title.slice(0, 16).toUpperCase(), data: bytes, kind: 'sid'});
      onMessage?.(CommandI18n.text(`${item.title} added to the collection basket.`));
    } catch (failure) { setError(CommandI18n.text(`Could not read that tune: ${hvscReason(failure)}`)); }
  }

  // The date follows the app's language, not the browser's default locale.
  const stamp = index?.builtAt
    ? new Date(index.builtAt).toLocaleDateString(CommandI18n.language === 'de' ? 'de-DE' : 'en-GB')
    : '';
  const filters = [['', 'ALL'], ['MUSICIANS', 'MUSICIANS'], ['GAMES', 'GAMES'], ['DEMOS', 'DEMOS'], ['OWN', 'OWN SIDS']];
  const availableScenes=customScene?HVSC_SCENES:HVSC_SCENES.filter(id=>id!=='custom');
  const savedTags = selected ? hvscSceneTags(scenes, selected.path) : [];
  const inlineDeletion=index&&toast?.operation==='delete'&&toast.kind==='success';
  const importTitles={success:'SID import successful',partial:'Partial SID import',error:'SID import failed'};
  const persistentImport=!toast && lastImport && lastImport.kind!=='success' ? lastImport : null;
  const importNotice=(notice,inline=false)=><div className={`hvsc-import-toast is-${notice.kind}${inline?' is-inline':''}`} role={notice.kind==='error'?'alert':'status'} aria-atomic="true">
    <WorkspaceIcon name={{success:'check',partial:'warning',error:'close'}[notice.kind]} size={24}/>
    <div>{notice.operation==='import'&&<strong>{CommandI18n.text(importTitles[notice.kind])}</strong>}
      <span className="hvsc-notice-text">{notice.text}</span></div>
  </div>;
  const feedback = <>
    {sidDrag&&<WorkspaceDropGuide title={CommandI18n.text('ADD OWN SIDS')} hint={sidDrag==='unsupported'
      ? CommandI18n.message('pair.f43124d00698')
      : CommandI18n.text('Drop .sid files anywhere in this module or add them with the button.')}/>}
    {toast && !inlineDeletion && importNotice(toast)}
    {!index && persistentImport && importNotice(persistentImport,true)}
  </>;
  
  if (!index) {
    return <div className="hvsc-layout hvsc-welcome">{feedback}
    <section className="hvsc-example-card c64-panel"><img src="assets/sid-scene-cyberpunk.png" alt=""/><div>
      <h2>SID Check</h2><p>{CommandI18n.message('pair.a005c638d7b1')}</p>
      <LocalSidPlayer compact active={active} tuneTitle="SID Check" song={1} getBytes={readExample} label={CommandI18n.message('pair.02cb042ac1e6')}/>
      <PixelButton onClick={addExample} disabled={Boolean(busy)||!bridge?.hvsc?.importFiles}>{CommandI18n.message('pair.d980832fe469')}</PixelButton>
    </div></section>
    <div className="c64-panel"><div className="c64-panel-body">
      <p className="dw-hint">{CommandI18n.message('pair.6e60a0dfb0cc')}</p>
      <PixelButton variant="primary" onClick={chooseFolder} disabled={Boolean(busy)}>
        {busy ? CommandI18n.text(busy) : CommandI18n.text('CHOOSE HVSC FOLDER')}
      </PixelButton>
      {busy&&<><p className="dw-hint" role="status">{scanProgress?.files?.toLocaleString()||'0'} {CommandI18n.text('SID files found')} · {scanProgress?.folders?.toLocaleString()||'0'} {CommandI18n.text('folders checked')}</p><PixelButton onClick={()=>bridge.hvsc.cancelScan()}>{CommandI18n.text('CANCEL SCAN')}</PixelButton></>}
      <p className="dw-hint">{CommandI18n.text('You can also drop your own .sid files anywhere in this module.')}</p>
      <PixelButton onClick={chooseOwnFiles}>{CommandI18n.text('ADD OWN SIDS')}</PixelButton>
      {error && <p className="dw-notice is-error" role="alert">{error}</p>}
    </div></div></div>;
  }

  const collectionStatus=<div className="c64-panel hvsc-status">
      <div className="c64-panel-body hvsc-status-body">
        <span className="dw-caption">{hvscIndex ? CommandI18n.text(`${index.count} tunes · index of ${stamp}`) : CommandI18n.text(`${index.count} own SIDs`)}</span>
        <span className="dw-caption hvsc-root">{index.root || CommandI18n.text('OWN SIDS')}</span>
        <PixelButton onClick={chooseFolder} disabled={Boolean(busy)}>
          {busy ? CommandI18n.text(busy) : CommandI18n.text('READ AGAIN')}
        </PixelButton>
        {busy&&<PixelButton onClick={()=>bridge.hvsc.cancelScan()}>{CommandI18n.text('CANCEL SCAN')}</PixelButton>}
      </div>
    </div>;

  return <div className="hvsc-layout">{feedback}
    {busy&&collectionStatus}
    {busy&&<p className="dw-hint" role="status">{scanProgress?.files?.toLocaleString()||'0'} {CommandI18n.text('SID files found')} · {scanProgress?.folders?.toLocaleString()||'0'} {CommandI18n.text('folders checked')}</p>}

    {sceneMessage && !selected && <p className="dw-caption" role="status">{sceneMessage}</p>}

    <div className="hvsc-navigation">
      <div className="hvsc-tabs" role="tablist" aria-label={CommandI18n.text('SID navigation')}>
        <button type="button" role="tab" aria-selected={view === 'discover'} className={view === 'discover' ? 'is-active' : ''} onClick={() => {setView('discover');if(selected)focusLibrary();}}>{CommandI18n.text('DISCOVER')}</button>
        <button type="button" role="tab" aria-selected={view === 'collection'} className={view === 'collection' ? 'is-active' : ''} onClick={() => {setView('collection');if(selected)focusLibrary();}}>{CommandI18n.text('COLLECTION')}</button>
        <button type="button" role="tab" aria-selected={view === 'own'} className={view === 'own' ? 'is-active' : ''} onClick={() => {setView('own');setSelected(null);}}>{CommandI18n.text('OWN SIDS')}</button>
      </div>

    </div>
    <div className="hvsc-search-row">
      <label className="hvsc-search-label">
        <span className="hvsc-search-symbol" aria-hidden="true">⌕</span>
        <input className="hvsc-search" type="search" value={query}
          placeholder={CommandI18n.text('Search title or composer…')}
          aria-label={CommandI18n.text('Search the collection')} onKeyDown={event=>{if(event.key==='Enter')focusLibrary();}}
          onChange={event => { setQuery(event.target.value); if (event.target.value) setView('collection'); }}/>
      </label>
      <PixelButton variant="primary" onClick={surprise}>{CommandI18n.text('RANDOM TUNE')}</PixelButton>
    </div>
    <div className="hvsc-columns" data-has-selection={Boolean(selected)} data-has-results={Boolean(results.length)} data-searching={Boolean(query.trim())}>
      <section ref={libraryPanel} className="c64-panel studio-sid-library" tabIndex={-1} aria-label={CommandI18n.message('pair.20fc60741045')}>
        <div className="c64-panel-body">
          {view!=='own'&&<details className="hvsc-browse-options" key={view} open={!compact}>
            <summary>{view==='discover'?CommandI18n.message('pair.0e562bb9f4fe'):CommandI18n.message('pair.adbaac89e287')}</summary>
          {view === 'discover' && <>
            <h3 className="hvsc-section-title">{CommandI18n.text('BROWSE BY SCENE')}</h3>
            <div className="hvsc-scene-browser" role="group" aria-label={CommandI18n.text('Browse by scene')}>
              {availableScenes.map(id => <button key={id} type="button"
                className={`hvsc-scene-tile ${activeScene === id ? 'is-active' : ''}`}
                aria-pressed={activeScene === id}
                disabled={!sceneCounts[id]}
                onClick={() => setActiveScene(activeScene === id ? '' : id)}>
                <HvscSceneIcon scene={id} art={sceneArt}/><span>{hvscSceneLabel(id,customScene)}</span><strong>{sceneCounts[id]}</strong>
              </button>)}
              {!customScene&&<button type="button" className="hvsc-scene-tile hvsc-scene-add" onClick={event=>setEditingArtScene({scene:'custom',opener:event.currentTarget})}>
                <span className="hvsc-scene-add-icon" aria-hidden="true">+</span><span>{CommandI18n.text('Add own scene')}</span>
              </button>}
            </div>
            {!Object.keys(scenes).length && <p className="hvsc-empty-hint">{CommandI18n.text('No scenes assigned yet. Choose a tune below and add your first scene.')}</p>}
          </>}
          {view === 'collection' && <div className="hvsc-filters">
            {filters.map(([id, label]) => (
              <PixelButton key={id || 'all'} variant={collection === id ? 'primary' : 'secondary'} onClick={() => {setCollection(id);if(id!=='MUSICIANS'){setComposerLetter('');setComposer('');}}}>
                {CommandI18n.text(label)}
              </PixelButton>
            ))}
            <PixelButton variant={ratedOnly ? 'primary' : 'secondary'} pressed={ratedOnly}
              onClick={() => setRatedOnly(!ratedOnly)}
              title={CommandI18n.text('Show only tunes you have rated')}>
              {CommandI18n.text('\u2605 RATED')}
            </PixelButton>
          </div>}
          {view==='collection'&&<div className="hvsc-composer-browser">
            <h3 className="hvsc-section-title">{CommandI18n.text('COMPOSERS A–Z')}</h3>
            <div className="hvsc-alphabet" role="group" aria-label={CommandI18n.text('Composer initial')}>
              <button type="button" className={!composerLetter?'is-active':''} aria-pressed={!composerLetter} onClick={()=>{setComposerLetter('');setComposer('');}}>{CommandI18n.text('ALL')}</button>
              {[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ','#'].map(letter=><button key={letter} type="button" className={composerLetter===letter?'is-active':''} aria-pressed={composerLetter===letter} disabled={!composerLetters[letter]} onClick={()=>{setComposerLetter(letter);setComposer('');setCollection('MUSICIANS');}}>{letter}</button>)}
            </div>
            {composerLetter&&<label className="dw-field hvsc-composer-select">{CommandI18n.text('Composer')}
              <select value={composer} onChange={event=>setComposer(event.target.value)}>
                <option value="">{CommandI18n.text('All composers with this initial')}</option>
                {composerGroups.map(group=><option key={group.name} value={group.name}>{group.name} ({group.count})</option>)}
              </select>
            </label>}
          </div>}
          </details>}
          <p className="dw-caption" role="status">{CommandI18n.text('Showing')} {visibleResults.length.toLocaleString()} {CommandI18n.text('of')} {results.length.toLocaleString()} {CommandI18n.text('tunes')}{inlineDeletion && <> · <strong>{toast.text}</strong></>}</p>
          {persistentImport && importNotice(persistentImport,true)}
          <div className="hvsc-results">
            {visibleResults.map(item => (
              <div key={item.path} className={`c64-file-card hvsc-tune-row ${selected?.path === item.path ? 'is-selected' : ''}`}>
                {view === 'own' && <input className="hvsc-own-check" type="checkbox" checked={ownSelection.includes(item.path)}
                  aria-label={CommandI18n.text(`Select ${item.title}`)}
                  onChange={event=>setOwnSelection(event.target.checked
                    ? [...new Set([...ownSelection,item.path])]
                    : ownSelection.filter(file=>file!==item.path))} />}
                <HvscTuneArt tags={hvscSceneTags(scenes, item.path)} art={sceneArt}/>
                <button
                  className="c64-file-main"
                  onClick={() => {
                    select(item);
                    if(window.matchMedia('(min-width:1001px)').matches)requestAnimationFrame(()=>{
                      document.querySelector('.hvsc-layout .studio-sid-stage')?.focus();
                    });
                  }}
                  onDoubleClick={() => playFromList(item)}
                  aria-pressed={selected?.path === item.path}
                >
                  <span className="c64-file-name">{item.title}</span>
                  <span className="c64-file-meta">{`${item.group || '—'} · ${item.collection === 'OWN' ? CommandI18n.text('OWN SIDS') : item.collection}`}</span>
                  {hvscRating(ratings, item.path) > 0 && <HvscStars stars={hvscRating(ratings, item.path)} />}
                </button>
                <button type="button" className="hvsc-row-play" onClick={() => playFromList(item)} title={CommandI18n.text('Play this tune')}>▶</button>
              </div>
            ))}
            {!results.length && <p className="hvsc-empty-hint">{CommandI18n.text(view === 'own' && !ownFiles.length ? 'No own SIDs yet. Drop .sid files anywhere in this module.' : activeScene ? 'No tunes in this scene yet. Assign this scene to a tune in your collection.' : 'No tunes found. Try another search or filter.')}</p>}
          </div>
          {visibleCount<results.length&&<PixelButton onClick={()=>setVisibleCount(count=>count+120)}>{CommandI18n.text('SHOW 120 MORE')} · {(results.length-visibleCount).toLocaleString()} {CommandI18n.text('remaining')}</PixelButton>}
          {view === 'own' && <div className="hvsc-own-toolbar">
            {ownFiles.length>0&&<p className="dw-hint">{CommandI18n.text('Drop .sid files anywhere in this module or add them with the button.')}</p>}
            <div className="hvsc-own-actions">
              <PixelButton onClick={chooseOwnFiles}>{CommandI18n.text('ADD OWN SIDS')}</PixelButton>
              {results.length>0&&<label><input type="checkbox" checked={results.length>0&&results.every(item=>ownSelection.includes(item.path))}
                onChange={event=>setOwnSelection(event.target.checked
                  ? [...new Set([...ownSelection,...results.map(item=>item.path)])]
                  : ownSelection.filter(file=>!results.some(item=>item.path===file)))} />{CommandI18n.text('SELECT ALL')}</label>}
              {ownFiles.length>0&&<PixelButton onClick={deleteOwnSelected} disabled={!ownSelection.length}>
                {CommandI18n.text('DELETE SELECTED')} ({ownSelection.length})
              </PixelButton>}
            </div>
          </div>}
        </div>
      </section>

      <div className="c64-panel" hidden={!results.length && !selected}>
        <div className="c64-panel-body">
          {!selected && <div className="hvsc-detail-empty"><HvscTuneArt tags={[]} art={sceneArt} large/><p className="dw-hint">{CommandI18n.text('Choose a tune to see its details and assign a scene.')}</p></div>}
          {selected && <>
            <div className="studio-sid-stage" tabIndex={-1}><div className="hvsc-listening-head"><div className="hvsc-detail-art"><HvscTuneArt tags={savedTags} art={sceneArt} large visible={active&&!scenePaused} song={song} audio={localAudio} remoteStart={remoteStart?.path===selected.path&&remoteStart.subtune===song?remoteStart:null}/></div>
            <div className="hvsc-detail-meta"><h3>{header?.name || selected.title}</h3>
            <p className="dw-caption">{header?.author || selected.group}</p>
            {header?.released && <p className="dw-caption">{header.released}</p>}
            {localAudio && HVSC_SCENE_LABELS[savedTags[0]] && !sceneArt?.[savedTags[0]] &&
              <button className="c64-btn" type="button" aria-pressed={scenePaused} onClick={()=>setScenePaused(!scenePaused)}>
                {scenePaused?CommandI18n.message('pair.f83a0a1be1c4'):CommandI18n.message('pair.c12aa66f3f16')}
              </button>}

            </div></div>
            <fieldset className="sid-output-picker"><legend>{CommandI18n.message('pair.9b32767591f7')}</legend>
              <button type="button" aria-pressed={output==='computer'} onClick={()=>chooseOutput('computer')}>{CommandI18n.message('pair.6cd21a6cef65')}</button>
              <button type="button" disabled={!enabled} aria-pressed={output==='ultimate'} onClick={()=>chooseOutput('ultimate')}>C64 Ultimate</button>
            </fieldset>
            {output==='computer'?
              <LocalSidPlayer key={selected.path} active={active} tuneTitle={header?.name||selected.title} onPlayback={setLocalAudio} song={song} request={quickRequest?.path===selected.path?quickRequest.sequence:0} getBytes={async()=>new Uint8Array(await bridge.hvsc.read(selected.path))}/>:
              <PixelButton variant="success" onClick={()=>play()} disabled={!enabled} title={CommandI18n.text('Send this tune to the Ultimate and play it')}>{CommandI18n.text('Play on Ultimate')}</PixelButton>}
            {header && header.songs > 1 && <div className="hvsc-subtune">
              <span className="dw-caption">{CommandI18n.text('Subtune')}</span>
              <PixelButton onClick={() => setSong(Math.max(1, song - 1))} disabled={song <= 1} title={CommandI18n.text('Previous subtune')}>◀</PixelButton>
              <span className="hvsc-subtune-value">{CommandI18n.text(`${song} of ${header.songs}`)}</span>
              <PixelButton onClick={() => setSong(Math.min(header.songs, song + 1))} disabled={song >= header.songs} title={CommandI18n.text('Next subtune')}>▶</PixelButton>
            </div>}
            </div>
            {output==='computer'&&<MediaSignal source={localAudio} visible={active} label={localAudio?CommandI18n.message('pair.9580d83befaf'):CommandI18n.message('pair.e6579b9ec439')}/>}
            <button type="button" className="studio-library-link" onClick={focusLibrary}>{CommandI18n.message('pair.be797b9e1016')} ↓</button>
            <div className="hvsc-scene-editor">
              <details className="hvsc-scene-details">
                <summary>
                  <HvscSceneIcon scene={savedTags[0]} art={sceneArt}/>
                  <span className="hvsc-scene-summary-text"><strong>{CommandI18n.text('MY SCENE')}</strong><span>{savedTags[0] ? hvscSceneLabel(savedTags[0],customScene) : CommandI18n.text('No scene')}</span></span>
                  <span className="hvsc-scene-expand" aria-hidden="true"/>
                </summary>
                <div className="hvsc-scene-editor-body">
                  <p className="dw-hint">{CommandI18n.text('Choose one scene. Click it again to remove it. Changes save immediately.')}</p>
                  <div className="hvsc-scene-choices" role="group" aria-label={CommandI18n.text('Scene for this tune')}>
                    {availableScenes.map(id => <button key={id} type="button" className={`hvsc-scene-choice ${savedTags[0] === id ? 'is-active' : ''}`}
                      aria-pressed={savedTags[0] === id} onClick={() => chooseScene(id)}>
                      <HvscSceneIcon scene={id} art={sceneArt}/><span>{hvscSceneLabel(id,customScene)}</span>
                    </button>)}
                  </div>
                  <p className="dw-hint">{CommandI18n.text('Your scene stays private on this computer.')}</p>
                </div>
              </details>
              {sceneSaveMessage && <p className="hvsc-scene-feedback" role="status">{sceneSaveMessage.text}</p>}
              {sceneMessage && <p className="dw-caption" role="status">{sceneMessage}</p>}
            </div>
            <div className="hvsc-rating">
              <span className="dw-caption">{CommandI18n.text('MY RATING')}</span>
              <HvscStars
                stars={hvscRating(ratings, selected.path)}
                onRate={value => rate(selected, value)}
                label={CommandI18n.text('Rate this tune')}
              />
            </div>
            <dl className="hvsc-facts">
              <div><dt>{CommandI18n.text('Format')}</dt><dd>{header ? `${header.magic} v${header.version}` : '—'}</dd></div>
              <div><dt>{CommandI18n.text('SID chip')}</dt><dd>{header?.model || CommandI18n.text('not stated')}</dd></div>
              <div><dt>{CommandI18n.text('Clock')}</dt><dd>{header?.clock || CommandI18n.text('not stated')}</dd></div>
              <div><dt>{CommandI18n.text('Size')}</dt><dd>{`${selected.size} Bytes`}</dd></div>
            </dl>
            <div className="c64-utility-row"><PixelButton onClick={() => collect()}>{CommandI18n.text('ADD TO BASKET')}</PixelButton></div>
            <p className="hvsc-path">{selected.collection === 'OWN' ? hvscSceneKey(selected.path) : selected.path.replace(index.root, '').replace(/^\//, '')}</p>
          </>}
          {error && <p className="dw-notice is-error" role="alert">{error}</p>}
        </div>
      </div>
    </div>
          <details className="hvsc-scene-tools" open={!compact}>
        <summary>{CommandI18n.message('pair.52555c4bcd67')}</summary>
      <div className="hvsc-scene-actions" role="group" aria-label={CommandI18n.message('pair.52555c4bcd67')}>
      <PixelButton onClick={importScenes}>{CommandI18n.text('IMPORT SCENES')}</PixelButton>
      <PixelButton onClick={exportScenes} disabled={!Object.keys(scenes).length}>{CommandI18n.text('EXPORT SCENES')}</PixelButton>
      <PixelButton onClick={event=>setEditingArtScene({scene:activeScene||HVSC_SCENES[0],opener:event.currentTarget})}>{CommandI18n.text('SCENE IMAGES')}</PixelButton>
      </div>
      </details>
    {!busy&&collectionStatus}
    {editingArtScene&&<SidSceneArtDialog scene={editingArtScene.scene} opener={editingArtScene.opener} art={sceneArt} customScene={customScene} onCustomSceneChange={saveCustomScene} onClose={()=>setEditingArtScene(null)} onChange={setSceneArt}/>} 
  </div>;
}
