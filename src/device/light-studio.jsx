const LIGHT_COLORS=['#ff5458','#ff4654','#ff883e','#ffb64a','#f4de48','#d4ea49','#a7ed50','#83de53','#45c76c','#39c698','#5be7a2','#56dece','#55e0ed','#58baf8','#529df5','#697fe9','#6478ff','#9473e5'];
function lightSceneName(preset){
  const name=preset.name.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()).replace(/\bSid\b/g,'SID');
  return CommandI18n.text(name);
}
function lightSwatch(values){
  const mode=values.mode;
  if(mode==='Fixed Color')return LIGHT_COLORS[LED_COLORS.indexOf(values.color)]||'var(--text-secondary)';
  if(mode?.includes('Rainbow'))return 'linear-gradient(115deg,#ee819e,#f4cf68 40%,#67d7cd 65%,#968bea)';
  if(mode==='SID Music')return 'linear-gradient(115deg,#ff6eaa,#946fee)';
  if(mode==='Sparkle')return 'linear-gradient(115deg,#69b0df,#f0edff)';
  return mode==='Off'?'#283041':'var(--border-light)';
}
function LightBrightness({value,range,disabled,onWrite}){
  const [draft,setDraft]=useState(null),changed=useRef(false);
  const shown=draft??value;
  const min=Number(range?.min??1),max=Number(range?.max??31);
  const title=CommandI18n.message('pair.57f2c2f3c637');
  function commit(event){
    if(!changed.current||disabled)return;
    changed.current=false;
    const next=Number(event.currentTarget.value);
    if(next===Number(value)){setDraft(null);return;}
    Promise.resolve(onWrite(next)).finally(()=>setDraft(null));
  }
  return <label className="ls-control ls-brightness">
    <span>{title}<b aria-hidden="true">{shown} / {max}</b></span>
    <input type="range" aria-label={title} aria-valuetext={modernText(shown+' von '+max,shown+' of '+max)}
      min={min} max={max} value={shown} disabled={disabled}
      onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onChange={e=>{changed.current=true;setDraft(Number(e.target.value));}}
      onPointerCancel={()=>{changed.current=false;setDraft(null);}} onPointerUp={commit} onLostPointerCapture={commit}
      onKeyUp={e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(e.key))commit(e);}} onBlur={commit}/>
  </label>;
}
function LightZoneControls({kind,zone,onWrite,disabled}){
  const values=zone.values,mode=values.mode;
  const isCase=kind==='case';
  const modes=['Default','Off','Fixed Color','SID Music','Rainbow','Rainbow Sparkle',...(isCase?['Sparkle']:[])];
  const patterns=isCase?['SingleColor','Left to Right','Right to Left','Serpentine','Outward']:
    ['Single Color','Left to Right','Right to Left','Outward','Circular'];
  function field(key,title,defaults){
    if(values[key]==null)return null;
    const options=Array.from(new Set([...(zone.choices?.[key]||defaults),values[key]]));
    return <label className="ls-control"><span>{title}</span>
      <span className={'ls-select'+(key==='color'?' ls-color-select':'')}>
        {key==='color'&&<i aria-hidden="true" style={{background:lightSwatch(values)}}/>}
        <select aria-label={title} value={values[key]} disabled={disabled} onChange={e=>onWrite(key,e.target.value)}>
          {options.map(option=><option key={option} value={option}>{CommandI18n.text(option)}</option>)}
        </select>
      </span></label>;
  }
  return <div className="ls-controls">
    {field('mode',CommandI18n.message('pair.ed5c2c99d9f3'),modes)}
    {mode!=='Off'&&values.brightness!=null&&<LightBrightness value={values.brightness} range={zone.range?.brightness} disabled={disabled} onWrite={value=>onWrite('brightness',value)}/>}
    {mode==='Fixed Color'&&field('color',CommandI18n.message('pair.f4b2c9db939e'),LED_COLORS)}
    {!['Off','Fixed Color','Sparkle','Default'].includes(mode)&&field('pattern',CommandI18n.message('pair.da7bc35328f8'),patterns)}
    {!['Off','SID Music','Sparkle','Default'].includes(mode)&&field('tint',CommandI18n.message('pair.490908e9b13d'),LED_TINTS)}
    {values.music!=null&&<div className="ls-music"><AppSwitch label={CommandI18n.message('pair.56048f9d454a')}
      checked={values.music==='Enabled'} disabled={disabled} onChange={v=>onWrite('music',v?'Enabled':'Disabled')}/></div>}
  </div>;
}
function LightScenes({bank,onBank,onPreset,activePreset,sceneStatus,unavailable,disabled}){
  return <section className="ls-card ls-scenes" aria-labelledby="ls-scenes-title">
    <div className="ls-card-head"><h3 id="ls-scenes-title">{CommandI18n.message('pair.84ce2d55e683')}</h3>
      <div className="ls-banks" role="group" aria-label={CommandI18n.message('pair.3f01ecb052b8')}>
        {[1,2,3].map(n=><button type="button" key={n} aria-pressed={bank===n} onClick={()=>onBank(n)}>{'Bank '+n}</button>)}
      </div></div>
    <p className="ls-hint">{CommandI18n.message('pair.f1603ccdc438')}</p>
    {sceneStatus?.text&&<p role={sceneStatus.kind==='error'?'alert':'status'} className={'ls-notice '+(sceneStatus.kind==='error'?'is-error':'')}>{sceneStatus.text}</p>}
    {unavailable&&<p role="status" className="ls-notice">{CommandI18n.message('pair.6d76021a535b')}</p>}
    <div className="ls-scene-grid">{LED_PRESETS.filter(p=>p.bank===bank).map(p=>{
      const active=activePreset===p.name;
      const name=lightSceneName(p),caseMode=CommandI18n.text(p.case.mode),keyMode=CommandI18n.text(p.keyboard.mode);
      return <button type="button" key={p.name} className="ls-scene" disabled={disabled} aria-pressed={active} aria-label={name} onClick={()=>onPreset(p)}>
        <span className="ls-scene-colors" aria-hidden="true"><i style={{background:lightSwatch(p.case)}}/><i style={{background:lightSwatch(p.keyboard)}}/></span>
        <span className="ls-scene-name">{name}</span>
        {active?<small className="ls-scene-active">✓ {CommandI18n.message('pair.f224606314f2')}</small>:<small>{caseMode===keyMode?caseMode:caseMode+' · '+keyMode}</small>}
      </button>;
    })}</div>
  </section>;
}
function LightStudio({caseLed,keyboardLed,connected,connecting,busy,onSettings,onReadCase,onReadKeyboard,onWriteCase,onWriteKeyboard,bank,onBank,activePreset,sceneStatus,onPreset}){
  const [view,setView]=useState('case');
  const isCase=view==='case',isScenes=view==='scenes';
  const zone=isCase?caseLed:keyboardLed;
  const wait=busy||zone.loading||zone.saving;
  const names={case:CommandI18n.message('pair.a4ec40798e63'),keyboard:CommandI18n.message('pair.f8071646270b'),scenes:CommandI18n.message('pair.bb6b5fe537c2')};
  const icons={case:'device',keyboard:'keyboard',scenes:'scenes'};
  const status=zone.saving?CommandI18n.message('pair.107b6dde08c8'):
    zone.loading?CommandI18n.message('pair.89ea56ecb3d6'):zone.notice;
  return <section className="ls-studio light-zone-picker" aria-label={CommandI18n.message('pair.30b3b9f262d6')}>
    <div className="ls-navigation light-zone-buttons" role="group" aria-label={CommandI18n.message('pair.da826be10abb')}>
      {Object.keys(names).map(key=><button key={key} type="button" aria-pressed={view===key} onClick={()=>setView(key)}>
        <WorkspaceIcon name={icons[key]} size={18}/><span>{names[key]}</span></button>)}
    </div>
    {!connected&&<div className="ls-offline">
      <span>{connecting?CommandI18n.message('pair.26facbf4d709'):CommandI18n.message('pair.49bacd301c0c')}</span>
      {!connecting&&<button type="button" onClick={onSettings}><WorkspaceIcon name="settings" size={16}/>{CommandI18n.message('pair.a1484188ea3b')}</button>}
    </div>}
    {isScenes?<LightScenes bank={bank} onBank={onBank} onPreset={onPreset} activePreset={activePreset} sceneStatus={sceneStatus}
      unavailable={connected&&!caseLed.loading&&!keyboardLed.loading&&(!caseLed.ready||!keyboardLed.ready)}
      disabled={!connected||busy||caseLed.loading||keyboardLed.loading||caseLed.saving||keyboardLed.saving||!caseLed.ready||!keyboardLed.ready}/>:
      <div className="ls-workspace">
        <section className="ls-card ls-editor" aria-labelledby="ls-zone-title">
          <div className="ls-card-head"><h3 id="ls-zone-title">{isCase?CommandI18n.message('pair.49eff0240786'):CommandI18n.message('pair.f8c0f99e78e3')}</h3>
            <button className="ls-refresh" type="button" disabled={!connected||wait} onClick={isCase?onReadCase:onReadKeyboard}><WorkspaceIcon name="refresh" size={15}/>{CommandI18n.message('pair.0fa5b82876bf')}</button>
          </div>
          {zone.ready&&<LightZoneControls key={view} kind={view} zone={zone} onWrite={isCase?onWriteCase:onWriteKeyboard} disabled={!connected||wait}/>}
          {zone.error?<p role="alert" className="ls-notice is-error">{zone.error}</p>:
            <p role="status" className="ls-notice">{status||(zone.ready?CommandI18n.message('pair.bebb8d9d28c0'):
              CommandI18n.message('pair.febaffe2c266'))}</p>}
        </section>
        <LightStudioPhoto caseValues={caseLed.values} keyboardValues={keyboardLed.values}/>
      </div>}
  </section>;
}
