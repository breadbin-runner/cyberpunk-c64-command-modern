let activeCustomFont=null,customFontRule=null,customFontGeneration=0;
async function applyCustomFont(font){
  const generation=++customFontGeneration;
  let face=null;
  if(safeCustomFontURL(font?.url)){
    try{
      face=new FontFace('Command User',`url(${font.url})`);
      await face.load();
    }catch{face=null;}
  }
  if(generation!==customFontGeneration)return false;
  if(activeCustomFont)document.fonts.delete(activeCustomFont);
  customFontRule?.remove();customFontRule=null;
  activeCustomFont=face;
  if(activeCustomFont){
    document.fonts.add(face);
    customFontRule=document.createElement('style');
    // The bundled family has separate faces for German and Latin glyphs.
    // Replace each face centrally, including their unicode ranges and weights.
    customFontRule.textContent=customFontFaces(font.url);
    document.body.append(customFontRule);
    document.documentElement.style.setProperty('--custom-c64-font',"'Command User'");
  }
  else document.documentElement.style.removeProperty('--custom-c64-font');
  window.dispatchEvent(new CustomEvent('c64-custom-font-change',{detail:Boolean(activeCustomFont)}));
  return Boolean(activeCustomFont);
}
function CustomFontSettings({language}){
  const [custom,setCustom]=useState(Boolean(activeCustomFont)),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const t=(de,en)=>language==='de'?de:en;
  useEffect(()=>{const update=event=>setCustom(event.detail);window.addEventListener('c64-custom-font-change',update);return()=>window.removeEventListener('c64-custom-font-change',update);},[]);
  async function action(name){
    if(busy||!window.c64Desktop?.customFont)return;
    setBusy(true);setError('');
    try{
      const result=await window.c64Desktop.customFont(name);
      if(!result?.ok)throw Error(result?.error);
      if(result.canceled)return;
      if(!await applyCustomFont(result.font)&&name==='choose')throw Error('Font could not be loaded');
    }catch{setError(CommandI18n.message('pair.b42ccc67530a',language));}
    finally{setBusy(false);}
  }
  return <section className="cx-settings-section"><h3>{CommandI18n.message('pair.226614a53d1f',language)}</h3>
    <label className="dw-field">{CommandI18n.message('pair.220d0dabc793',language)}<select value={custom?'custom':'bundled'} disabled={busy} onChange={event=>action(event.target.value==='custom'?'choose':'reset')}>
      <option value="bundled">{CommandI18n.message('pair.0b6325114daf',language)}</option><option value="custom">{CommandI18n.message('pair.2d7377e4fc4f',language)}</option>
    </select></label>
    <div className="dw-toolbar"><WorkspaceButton disabled={busy} onClick={()=>action('choose')}>{CommandI18n.message('pair.7e375ffa97c2',language)}</WorkspaceButton><WorkspaceButton disabled={busy||!custom} onClick={()=>action('reset')}>{CommandI18n.message('pair.8f9611c33c7a',language)}</WorkspaceButton></div>
    <p className="dw-hint">{CommandI18n.message('pair.e4a6dacd215a',language)}</p>
    <p style={{fontFamily:custom?"'Command User',monospace":"'Command German','Command Latin','C64 Pro Mono',monospace"}}>READY. LOAD"*",8,1 · Ä Ö Ü ä ö ü ß</p>
    {error&&<p role="alert" className="dw-notice is-error">{error}</p>}
  </section>;
}
