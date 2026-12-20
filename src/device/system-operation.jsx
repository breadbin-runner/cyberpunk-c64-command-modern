function SystemOperationIndicator({animation, title, detail}) {
  const state=animation.status||'running';
  const icon={ultimate:'device',media:'play',disk:'disk',light:'light'}[animation.type]||'device';
  return <aside className={'system-operation op-'+state+' op-'+animation.type+(animation.reducedMotion?' op-still':'')+(animation.exiting?' op-exit':'')} role={state==='error'?'alert':'status'}>
    <div className="operation-symbol" aria-hidden="true"><WorkspaceIcon name={icon} size={24}/></div>
    <div className="operation-copy"><strong className="system-animation-title">{CommandI18n.text(title)}</strong><small className="system-animation-detail">{CommandI18n.text(detail)}</small></div>
    <span className="operation-state" aria-hidden="true">{state==='running'?<i/>:animation.resultDetail==='DOWNLOAD CANCELLED'?'–':state==='success'?'✓':'!'}</span>
  </aside>;
}
