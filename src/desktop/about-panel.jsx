function AboutPanel({open,onClose}) {
  const dialogRef=useRef(null);
  React.useLayoutEffect(()=>{
    if(!open)return;
    const dialog=dialogRef.current,previous=document.activeElement;
    dialog.showModal();
    dialog.querySelector('button:enabled')?.focus({preventScroll:true});
    return ()=>{
      dialog.close();
      const target=previous instanceof HTMLElement&&previous!==document.body&&previous.isConnected&&previous.checkVisibility()
        ?previous:Array.from(document.querySelectorAll('.modern-info,.modern-nav-toggle,main')).find(el=>el.checkVisibility());
      target?.focus({preventScroll:true});
    };
  },[open]);

  if(!open)return null;
  function onKeyDown(event){
    if(closeDialogOnEscape(event,onClose))return;
    if(event.key!=='Tab')return;
    event.stopPropagation();
    const controls=Array.from(dialogRef.current.querySelectorAll('button:not(:disabled),summary')).filter(el=>el.checkVisibility());
    const first=controls[0],last=controls.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
    if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  }
  function onBackdrop(event){
    if(event.target!==event.currentTarget)return;
    const r=event.currentTarget.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)onClose();
  }
  const close=CommandI18n.text('Close');
  return <dialog ref={dialogRef} className="cx-about-dialog" data-about-overlay="" aria-labelledby="cx-about-title"
    onKeyDown={onKeyDown} onCancel={event=>{event.preventDefault();onClose();}} onClick={onBackdrop}>
    <header className="cx-about-bar">
      <div className="cx-about-bar-title"><WorkspaceIcon name="device" size={17}/><h2 id="cx-about-title">{CommandI18n.message('pair.8085163abd49')}</h2></div>
      <span className="cx-app-version">Version {(window.c64Desktop?.version||'—').replace(/^(\d+\.\d+)\.0-beta\.(\d+)$/,'$1 Beta $2')}</span>
      <button type="button" className="cx-about-close" aria-label={close} title={close} onClick={onClose}><WorkspaceIcon name="close" size={16}/></button>
    </header>
    <div className="cx-about-scroll">
      <div className="cx-about-hero">
        <div className="cx-about-brand">
          <p className="cx-about-edition">Community Edition</p>
          <h3><img className="cx-about-wordmark" width="301" height="95" src="assets/modern-logo.png" alt="Cyberpunk C64 Command Modern"/></h3>
          <p className="cx-about-description">{CommandI18n.message('pair.f85bc7ae9532')}</p>
          <InstallCountLine/>
        </div>
        <figure className="cx-about-author">
          <div className="cx-about-portrait-frame"><img width="240" height="240" className="cx-about-portrait" src="assets/breadbin-runner.jpg" alt="Breadbin Runner"/></div>
          <figcaption><small>{CommandI18n.message('pair.1ffc8972013e')}</small><strong>Breadbin Runner</strong></figcaption>
        </figure>
      </div>
      <section className="cx-about-contact" aria-labelledby="cx-about-contact-title">
        <div><h3 id="cx-about-contact-title">{CommandI18n.message('pair.5887eab37e4c')}</h3>
          <div className="cx-about-actions">
            <button type="button" onClick={()=>window.c64Desktop?.openFeedbackEmail?.()}><WorkspaceIcon name="mail" size={16}/>{CommandI18n.text('Email feedback')}</button>
            <button type="button" onClick={()=>window.c64Desktop?.openIssues?.()}><WorkspaceIcon name="warning" size={16}/>{CommandI18n.text('Report an issue')}</button>
          </div>
        </div>
      </section>
      <details className="cx-about-credits"><summary>{CommandI18n.message('pair.14d10709be58')}</summary>
        <div>
          <p>{CommandI18n.message('pair.68b22cb18a6f')}</p>
          <p>{CommandI18n.message('pair.1cb79b0c73a6')}</p>
          <p>{CommandI18n.message('pair.9b0c613bc303')} <button type="button" onClick={()=>window.c64Desktop?.openLibrary?.('ffmpeg')}>FFmpeg</button> (LGPL-2.1-or-later) · <button type="button" onClick={()=>window.c64Desktop?.openLibrary?.('sid')}>libsidplayfp</button> (GPL-2.0-or-later) {CommandI18n.message('pair.87084a457b70')}</p>
          <ManualActions/>
        </div>
      </details>
    </div>
  </dialog>;
}
