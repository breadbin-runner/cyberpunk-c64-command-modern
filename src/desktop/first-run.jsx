const FIRST_RUN_KEY = 'c64-command-setup-done';
const MOTION_KEY = 'c64-command-motion';

// First-run and settings use the same discovery interaction. The short cache
// transfers an automatic startup search into the open panel without a second
// broadcast. A deliberate retry always requests fresh results.
let ultimateScanPromise=null, ultimateScanResult=null, ultimateScanTime=0;
function findLocalUltimates(retry=false) {
  if (ultimateScanPromise) return ultimateScanPromise;
  if (!retry && ultimateScanResult && Date.now()-ultimateScanTime<5000) return Promise.resolve(ultimateScanResult);
  ultimateScanPromise=window.c64Desktop.discoverUltimate().then(devices=>{
    ultimateScanResult=devices;ultimateScanTime=Date.now();return devices;
  }).finally(()=>{ultimateScanPromise=null;});
  return ultimateScanPromise;
}

function UltimateFinder({onChoose,host,autoSearch=true}) {
  const [result,setResult]=useState({state:'ready',devices:[]});
  const generation=useRef(0);
  const available=typeof window.c64Desktop?.discoverUltimate==='function';
  function search(retry) {
    const id=++generation.current;
    setResult({state:'searching',devices:[]});
    findLocalUltimates(retry).then(devices=>{
      if(id===generation.current)setResult({state:devices.length?'found':'empty',devices});
    }).catch(()=>{if(id===generation.current)setResult({state:'error',devices:[]});});
  }
  useEffect(()=>{
    if(available && autoSearch)search(false);
    return ()=>{generation.current++;};
  },[]);
  if(!available)return null;
  const t=CommandI18n.text;
  const messages={
    searching:'Searching your local network…',
    found:'Choose your Ultimate to use its address.',
    empty:CommandI18n.message('pair.b9d100805c36'),
    error:CommandI18n.message('pair.3188501908c0')
  };
  return <div className="cx-ultimate-finder">
    {result.devices.length>0 && <ul aria-label={t('Discovered devices')}>{result.devices.map(device=><li key={device.ip}>
      <button type="button" className="dw-button" aria-pressed={host.trim().toLowerCase()===device.host.toLowerCase()} onClick={()=>onChoose(device.host,device.deviceId)}>
        <strong data-literal="">{device.hostname||device.product}</strong><span data-literal="">{device.ip}</span>
      </button>
    </li>)}</ul>}
    <WorkspaceButton icon="search" disabled={result.state==='searching'} onClick={()=>search(true)}>{t('Find Ultimate devices')}</WorkspaceButton>
    <p className="dw-hint" role="status">{messages[result.state] ? t(messages[result.state]) : ''}</p>
  </div>;
}

/** Reads the stored motion preference and puts it where CSS can see it.
 *  Called at startup too, not just from the wizard, so the choice survives
 *  restarts. Storage failures fall back to motion on - the app must start. */
function applyMotionPreference() {
  let motion = 'on';
  try { motion = appLocalStorage.getItem(MOTION_KEY) === 'off' ? 'off' : 'on'; } catch (_) {}
  if (typeof document === 'object') document.documentElement.dataset.motion = motion;
  return motion;
}

function SetupChoice({value,selected,label,detail,onSelect}){
  return <button type="button" className={'cx-choice'+(selected?' is-selected':'')} aria-pressed={selected} aria-label={label} onClick={()=>onSelect(value)}>
    <span className="cx-fr-choice-copy"><strong>{label}</strong>{detail&&<small>{detail}</small>}</span>
    <span className="cx-fr-check" aria-hidden="true">{selected?'✓':'○'}</span>
  </button>;
}

function FirstRunSetup({onDone,onCancel}) {
  const editing=Boolean(onCancel);
  const [initial]=useState(()=>({
    language:CommandI18n.language,host:appLocalStorage.getItem('c64u-host')||'',
    prefs:readAppPreferences(),motion:applyMotionPreference(),enabled:appLocalStorage.getItem('c64tool-ultimate-enabled')!=='false'
  }));
  const [step,setStep]=useState(editing?5:1),[furthest,setFurthest]=useState(editing?5:1),[reviewing,setReviewing]=useState(false);
  const [language,setLanguage]=useState(initial.language);
  const [originalConsent]=useState(()=>window.c64Desktop?.getCounterConsent?.()===true);
  const [counterAllowed,setCounterAllowed]=useState(originalConsent);
  const [counterFailed,setCounterFailed]=useState(false);
  const [motion,setMotion]=useState(initial.prefs.reducedMotion?'off':initial.motion);
  const [host,setHost]=useState(initial.host),[enabled,setEnabled]=useState(initial.enabled&&Boolean(initial.host));
  const [password,setPassword]=useState(''),[passwordChanged,setPasswordChanged]=useState(false);
  const [confirming,setConfirming]=useState(false),[hostError,setHostError]=useState('');
  const [startPage,setStartPage]=useState(()=>modernStartPages(initial.prefs.modules).includes(initial.prefs.startPage)?initial.prefs.startPage:'home');
  const heading=useRef(null),deviceIdentity=useRef(''),confirmLock=useRef(false),opener=useRef(document.activeElement);
  const t=(de,en)=>CommandI18n.pair(de,en,language);
  const titles=[CommandI18n.message('pair.6f869b92a7c9',language),CommandI18n.message('pair.67797e04a123',language),'C64 Ultimate',CommandI18n.message('pair.1ddf08e3e089',language),CommandI18n.message('pair.9c5b3f5c1c66',language)];
  const hints=[
    CommandI18n.message('pair.89d5b6d2d3ea',language),
    CommandI18n.message('pair.eb59cde1aee1',language),
    CommandI18n.message('pair.12e5c23cb946',language),
    CommandI18n.message('pair.e5b875f990ff',language),
    CommandI18n.message('pair.2927a56ea29d',language)
  ];

  React.useLayoutEffect(()=>{
    if(!editing)return;
    const root=document.getElementById('root');
    root.inert=true;
    return ()=>{root.inert=false;queueMicrotask(()=>{if(opener.current?.isConnected)opener.current.focus({preventScroll:true});});};
  },[editing]);
  React.useLayoutEffect(()=>{
    const content=heading.current?.closest('.cx-fr-content');
    if(content)content.scrollTop=0;
    const firstControl=content?.querySelector('button:enabled,input:enabled,select:enabled');
    (firstControl||heading.current)?.focus({preventScroll:true});
  },[step]);

  function move(to){
    setStep(to);setFurthest(last=>Math.max(last,to));
  }
  function editStep(to){
    if(confirmLock.current||to===step)return;
    setReviewing(furthest===5 && to<5);
    move(to);
  }
  function advance(){
    move(reviewing?5:step+1);setReviewing(false);
  }
  function chooseLanguage(next){
    setLanguage(next);CommandI18n.setLanguage(next,!editing);
  }
  function chooseMotion(next){
    setMotion(next);document.documentElement.dataset.motion=next;
  }
  function chooseHost(value,id=''){
    if(value.trim().toLowerCase()!==host.trim().toLowerCase()){setPassword('');setPasswordChanged(false);}
    deviceIdentity.current=id;setFurthest(last=>Math.min(last,3));setHostError('');setHost(value);setEnabled(Boolean(value.trim()));
  }
  function offline(){
    setEnabled(false);setHostError('');
    if(!modernLocalPage(startPage))setStartPage('home');
    advance();
  }
  async function confirmDevice(){
    if(confirmLock.current)return;
    if(!host.trim()){offline();return;}
    confirmLock.current=true;setConfirming(true);setHostError('');
    try{
      if(window.c64Desktop?.confirmUltimateHost){
        const result=await window.c64Desktop.confirmUltimateHost(host.trim(),deviceIdentity.current);
        if(!result.ok)throw Error(result.error||CommandI18n.message('pair.325b0be8ccc8',language));
      }
      setEnabled(true);advance();
    }catch(error){setHostError(error.message);}
    finally{confirmLock.current=false;setConfirming(false);}
  }
  function cancel(){
    if(confirmLock.current)return;
    CommandI18n.setLanguage(initial.language,false);
    document.documentElement.dataset.motion=initial.motion;
    if(editing)onCancel();
    else onDone({enabled:initial.enabled,address:initial.host,changed:false,passwordChanged:false,language:initial.language});
  }
  function finish(localLaunch=false){
    // Changing a draft or cancelling the wizard never authorizes a request.
    if(!localLaunch&&counterAllowed!==originalConsent&&window.c64Desktop?.setCounterConsent?.(counterAllowed)!==true){
      setCounterFailed(true);
      move(4);
      return;
    }
    const useDevice=!localLaunch&&enabled;
    const address=useDevice?host.trim():(editing||localLaunch?initial.host:'');
    const changed=address.toLowerCase()!==initial.host.toLowerCase();
    CommandI18n.setLanguage(language);
    appLocalStorage.setItem(MOTION_KEY,motion);document.documentElement.dataset.motion=motion;
    let stored={};
    try{stored=JSON.parse(appLocalStorage.getItem('c64-command-preferences')||'{}');}catch{}
    appLocalStorage.setItem('c64-command-preferences',JSON.stringify({...stored,startPage:localLaunch?'home':startPage,reducedMotion:motion==='off'}));
    if(changed){
      appLocalStorage.setItem('c64u-credential-host',initial.host||'-');
      appLocalStorage.removeItem('c64u-ftp-user');appLocalStorage.removeItem('c64u-ftp-password-mode');
      appSessionStorage.removeItem('c64u-rest-password');appSessionStorage.removeItem('c64u-ftp-password');
    }
    if(address)appLocalStorage.setItem('c64u-host',address);else appLocalStorage.removeItem('c64u-host');
    appLocalStorage.setItem('c64tool-ultimate-enabled',String(useDevice));
    if(useDevice&&passwordChanged){
      appLocalStorage.setItem('c64u-ftp-password-mode','shared');
      appSessionStorage.setItem('c64u-rest-password',password);
      appSessionStorage.setItem('c64u-ftp-password',password);
    }
    appLocalStorage.setItem(FIRST_RUN_KEY,String(Date.now()));
    onDone({enabled:useDevice,address,changed,passwordChanged:useDevice&&passwordChanged,language});
  }
  function keys(event){
    if(closeDialogOnEscape(event,cancel))return;
    if(/^F\d+$/.test(event.key)){event.preventDefault();event.stopPropagation();return;}
    if(event.key!=='Tab')return;
    const buttons=Array.from(event.currentTarget.querySelectorAll('button:enabled,input:enabled,select:enabled')).filter(el=>el.getClientRects().length);
    if(!buttons.length)return;
    if(event.shiftKey&&document.activeElement===buttons[0]){event.preventDefault();buttons.at(-1).focus();}
    else if(!event.shiftKey&&document.activeElement===buttons.at(-1)){event.preventDefault();buttons[0].focus();}
  }
  const pageIds=modernStartPages(initial.prefs.modules).filter(id=>enabled||modernLocalPage(id));
  const motionLabel=motion==='off'?CommandI18n.message('pair.6654bf819717',language):CommandI18n.message('pair.b908a66f79fb',language);
  const review=[
    ['language',titles[0],language==='de'?'Deutsch':'English',CommandI18n.message('pair.19312d567711',language)],
    ['motion',titles[1],motionLabel,CommandI18n.message('pair.785ceecf05df',language)],
    ['device',CommandI18n.message('pair.f1cbc02c6a46',language),enabled?host.trim():CommandI18n.message('pair.2a054ef9e383',language),CommandI18n.message('pair.0d0946e85273',language)],
    ['startPage',titles[3],modernPageName(startPage),CommandI18n.message('pair.7f80c3ba5809',language)]
  ];
  const styles=[C64_STYLES,DISK_WORKSPACE_STYLES,EXPERIENCE_STYLES].join('\n');
  const view=<div className="c64-root c64-desktop-only cx-firstrun-backdrop" data-setup-overlay={editing?'true':undefined} role="dialog" tabIndex={-1} aria-modal="true" aria-label={CommandI18n.message('pair.d792f1d7746d',language)} onKeyDown={keys}>
    <style>{styles}</style>
    <main className="cx-firstrun"><div className="cx-fr-shell">
      <aside className="cx-fr-rail">
        <img className="cx-fr-brand" src="assets/modern-logo.png" alt="Cyberpunk C64 Command Modern" width="301" height="95"/>
        <h1 className="cx-fr-rail-title">{CommandI18n.message('pair.d792f1d7746d',language)}</h1>
        <ol className="cx-fr-steps" aria-label={CommandI18n.message('pair.93be23f07834',language)}>{titles.map((title,i)=><li key={i} data-state={step===i+1?'current':i+1<=furthest?'done':'next'}>
          <button type="button" disabled={confirming||i+1>furthest} aria-current={step===i+1?'step':undefined} onClick={()=>editStep(i+1)}>
            <span className="cx-fr-number" aria-hidden="true">{i+1<furthest && step!==i+1?'✓':String(i+1).padStart(2,'0')}</span><span>{title}</span>
          </button></li>)}</ol>
        <div className="cx-fr-visual" aria-hidden="true"><img src="assets/originals/c64-keyboard.webp" alt="" draggable={false}/></div>
      </aside>
      <section className="cx-firstrun-card" aria-labelledby="setup-title">
        <div className="cx-fr-content"><div className="cx-firstrun-step">
          <p className="cx-fr-stepmeta">{CommandI18n.message('pair.3efda29c6472',language)} {step} {CommandI18n.message('pair.9248b59b99e5',language)} 5</p>
          <h2 id="setup-title" ref={heading} tabIndex={-1}>{titles[step-1]}</h2><p className="dw-hint cx-fr-intro">{hints[step-1]}</p>
          <div className="cx-firstrun-body">
            {step===1&&<div className="cx-firstrun-choice" role="group" aria-label={titles[0]}>
              <SetupChoice value="de" label="Deutsch" onSelect={chooseLanguage} selected={language==='de'}/>
              <SetupChoice value="en" label="English" onSelect={chooseLanguage} selected={language==='en'}/>
            </div>}
            {step===2&&<>
              <div className="cx-firstrun-choice" role="group" aria-label={titles[1]}>
                <SetupChoice value="on" label={CommandI18n.message('pair.b908a66f79fb',language)} detail={CommandI18n.message('pair.62a09aea85fb',language)} selected={motion==='on'} onSelect={chooseMotion}/>
                <SetupChoice value="off" label={CommandI18n.message('pair.6654bf819717',language)} detail={CommandI18n.message('pair.942b802cbd78',language)} selected={motion==='off'} onSelect={chooseMotion}/>
              </div>
              <div className="cx-firstrun-demo"><WorkspaceButton icon="play" onClick={event=>window.CommandStartup?.preview(event.currentTarget,motion)}>{CommandI18n.message('pair.858979166878',language)}</WorkspaceButton></div>
            </>}
            {step===3&&<div className="cx-fr-device-form">
              <fieldset className="cx-fr-finder" disabled={confirming}><UltimateFinder host={host} onChoose={chooseHost}/></fieldset>
              <div className="cx-fr-address"><label className="dw-field">{CommandI18n.message('pair.7db6e60c70b4',language)}<input className="cx-firstrun-input" type="text" autoCapitalize="none" spellCheck={false} disabled={confirming} placeholder="ultimate.local" value={host} onChange={e=>chooseHost(e.target.value)}/></label>
              {host.trim()&&<label className="dw-field">{CommandI18n.message('pair.1ad1d7263380',language)}<input type="password" autoComplete="off" value={password} disabled={confirming} onChange={e=>{setPassword(e.target.value);setPasswordChanged(true);}}/></label>}
              {hostError&&<p role="alert" className="dw-notice is-error">{hostError}</p>}
              </div>
            </div>}
            {step===4&&<label className="dw-field">{CommandI18n.message('pair.cb7b95e6746b',language)}<select value={startPage} onChange={e=>setStartPage(e.target.value)}>{pageIds.map(id=><option key={id} value={id}>{modernPageName(id)}</option>)}</select></label>}
            {step===4&&<>
              <CounterSwitch language={language} checked={counterAllowed} onChange={v=>{setCounterFailed(false);setCounterAllowed(v);}}/>
              {counterFailed&&<p role="alert" className="dw-notice is-error">{CommandI18n.message('pair.4179c7081d04',language)}</p>}
            </>}
            {step===5&&<dl className="cx-fr-review">{review.map(([key,label,value,edit],i)=><div key={key} data-review={key}><dt>{label}</dt><dd data-literal="">{value}</dd><button type="button" aria-label={edit} onClick={()=>editStep(i+1)}>{CommandI18n.message('pair.6e22d0997ad9',language)}</button></div>)}</dl>}
          </div>
        </div></div>
        <footer className="cx-firstrun-actions">
          {editing&&<button className="cx-fr-cancel" type="button" disabled={confirming} onClick={cancel}>{CommandI18n.message('pair.97fa910110de',language)}</button>}
          {!editing&&step===1&&<button type="button" onClick={()=>finish(true)}>{CommandI18n.message('pair.be1d0d550cb5',language)}</button>}
          {step>1&&(!editing||furthest<5)&&<button className="cx-fr-back" type="button" disabled={confirming} onClick={()=>{setReviewing(false);move(step-1);}}>{CommandI18n.message('pair.b77ea68e76fc',language)}</button>}
          {step===3&&enabled&&host.trim()&&<button className="cx-fr-offline" type="button" disabled={confirming} onClick={offline}>{CommandI18n.message('pair.32cc683af4d7',language)}</button>}
          {step===3&&!enabled&&host.trim()&&<button className="cx-fr-connect" type="button" disabled={confirming} onClick={confirmDevice}>{CommandI18n.message('pair.73fadb0abaea',language)}</button>}
          <button type="button" className="cx-fr-primary" disabled={confirming} onClick={step===5?()=>finish():step===3?(enabled?confirmDevice:offline):advance}>
            {confirming?CommandI18n.message('pair.368cfec678d7',language):step===5?(editing?CommandI18n.message('pair.a049bc1ac1bf',language):CommandI18n.message('pair.9d75d9719c50',language)):step===3&&(!enabled||!host.trim())?CommandI18n.message('pair.32cc683af4d7',language):reviewing?CommandI18n.message('pair.56c6165b3fe2',language):CommandI18n.message('pair.31745e77b7b3',language)}
          </button>
        </footer>
      </section>
    </div></main>
  </div>;
  return editing?ReactDOM.createPortal(view,document.body):view;
}

function firstRunPending() {
  try { return !appLocalStorage.getItem(FIRST_RUN_KEY); } catch (_) { return false; }
}
