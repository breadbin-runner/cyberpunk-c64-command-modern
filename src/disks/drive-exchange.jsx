function useCompactDriveWindow() {
  const [query]=useState(()=>window.matchMedia('(max-height:650px)'));
  const [matches,setMatches]=useState(()=>query.matches);
  useEffect(()=>{
    const sync=()=>setMatches(query.matches);
    query.addEventListener('change',sync);
    sync();
    return ()=>query.removeEventListener('change',sync);
  },[query]);
  return matches;
}
function DriveExchangeScene({animation,compact=false}) {
  const media=animation.drive1541;
  const quiet=Boolean(animation.reducedMotion);
  const state=animation.status||'running';
  const accepted=state==='success'&&animation.resultDetail==='MOUNT ACCEPTED · VERIFY DRIVE STATUS';
  const error=state==='error';
  const confirmed=state==='success'&&!accepted;
  const [phase,setPhase]=useState(media.previous?'release':'insert');
  const step=quiet?'wait':phase;
  const words={
    release:CommandI18n.message('pair.bfd574dd2ff9'),
    remove:CommandI18n.message('pair.bc248950fc1c'),
    insert:CommandI18n.message('pair.ac1b82803b5f'),
    wait:CommandI18n.message('pair.9e8a6729a617'),
    done:CommandI18n.message('pair.9de21ad5934c'),
    accepted:CommandI18n.message('pair.18d86e96b80b'),
    failed:CommandI18n.message('pair.f34a456e708f')
  };
  const visual=error?'failed':accepted?'accepted':confirmed?'done':step;
  const drive=CommandI18n.message('pair.e27bb7874625')+' '+String(media.drive||'').toUpperCase();
  const message=error?CommandI18n.text(animation.resultDetail):
    accepted?CommandI18n.message('pair.7baf6c945d59'):
    confirmed?CommandI18n.message('pair.1d52d4f26ace'):'';
  const phases=media.previous?['release','remove','insert','wait']:['insert','wait'];
  const artwork=error||accepted?<img src="assets/originals/disk.webp" alt="" className="cx-exchange-uncertain"/>:
    <Drive1541Artwork media={media} status={state} stationary={quiet} onPhase={setPhase}/>;
  const phaseDisk=(visual==='release'||visual==='remove')?media.previous:media.next;
  if(compact)return <aside className="cx-exchange-inline" data-state={visual} aria-label={CommandI18n.message('pair.abce2ab64eb3')}>
    <span className="cx-exchange-thumbnail" aria-hidden="true">{artwork}</span>
    <span className="cx-exchange-summary" role={error?'alert':'status'}>
      <strong>{words[visual]}</strong>
      <small title={message||phaseDisk}>{message||<span data-literal="">{phaseDisk}</span>}</small>
    </span>
  </aside>;
  return <aside className={'cx-exchange-overlay'+(quiet?' cx-exchange-quiet':'')+(animation.exiting?' cx-exchange-exit':'')}
    data-state={visual} aria-label={CommandI18n.message('pair.abce2ab64eb3')}>
    <div className="cx-exchange-card">
      <div className="cx-exchange-top">
        <span className="cx-exchange-ident">Commodore <b>1541</b></span>
        <span className="cx-exchange-address">{drive}{Number.isInteger(media.iec)?' · IEC '+media.iec:''}</span>
      </div>
      <div className="cx-exchange-body">
        <div className="cx-exchange-figure">
          {artwork}
        </div>
        <div className="cx-exchange-copy">
          {media.previous&&<div className="cx-exchange-origin"><span>{CommandI18n.message('pair.4958d64a2eda')}</span><b data-literal="">{media.previous}</b></div>}
          <strong className="cx-exchange-filename" data-literal="">{media.next}</strong>
          <div className="cx-exchange-current" role={error?'alert':'status'} aria-live="polite">
            <span aria-hidden="true">{error||accepted?'!':confirmed?'✓':'→'}</span>
            <b>{words[visual]}</b>
          </div>
          {message&&<small className="cx-exchange-result">{message}</small>}
        </div>
      </div>
      {!quiet&&<div className="cx-exchange-steps" aria-hidden="true">{phases.map((p,i)=>
        <span key={p} className={confirmed?'complete':error||accepted?'stopped':i<=phases.indexOf(step)?'complete':''}/>)}</div>}
    </div>
  </aside>;
}
