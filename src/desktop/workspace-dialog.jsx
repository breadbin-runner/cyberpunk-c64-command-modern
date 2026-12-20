function closeDialogOnEscape(event,close) {
  if(event.key!=='Escape'||event.defaultPrevented)return false;
  const select=event.target?.closest?.('select');
  if(select){try{if(select.matches(':open'))return false;}catch{}}
  event.preventDefault();event.stopPropagation();close();return true;
}
function wrapDialogTab(event, dialog) {
  if (event.key !== 'Tab') return;
  const controls = Array.from(dialog.querySelectorAll('button:enabled,input:enabled:not([type="hidden"]),select:enabled,textarea:enabled,summary,a[href],[tabindex]'))
    .filter(el=>el.tabIndex >= 0 && el.checkVisibility() && !el.closest('[inert]'));
  const first = controls[0], last = controls.at(-1);
  if (!controls.includes(document.activeElement) ||
      (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first)?.focus();
  }
}

function WorkspaceDialog({title, describedBy, className='', opener, fallbackFocus, onCancel, dismissOnBackdrop=false, busy=false, children}) {
  const panel = useRef(null);
  const titleId = React.useId();
  function focusStart(dialog) {
    const first = dialog.querySelector('[data-dialog-start]:enabled') ||
      dialog.querySelector('.c64-dialog-footer button:enabled');
    (first || dialog).focus({preventScroll:true});
  }
  React.useLayoutEffect(()=>{
    const dialog = panel.current;
    const previous = document.activeElement;
    dialog.showModal();
    focusStart(dialog);
    return ()=>{
      dialog.close();
      // React can remove the opener, or mount a follow-up dialog, in this same commit.
      queueMicrotask(()=>{
        if (document.querySelector('dialog:modal')) return;
        const fallback = fallbackFocus && document.querySelector(fallbackFocus);
        for (const target of [opener,previous,fallback]) {
          if (!(target instanceof HTMLElement) || !target.isConnected || target === document.body || target.matches(':disabled')) continue;
          const menu = target.closest('details:not([open])');
          if (menu?.querySelector(':scope > summary')?.checkVisibility()) menu.open = true;
          if (!target.checkVisibility()) continue;
          target.focus({preventScroll:true});
          if (document.activeElement === target) break;
        }
      });
    };
  },[opener,fallbackFocus]);

  React.useLayoutEffect(()=>{
    const dialog = panel.current;
    if (busy) dialog.focus({preventScroll:true});
    else if (document.activeElement===dialog) focusStart(dialog);
  },[busy]);

  function handleKeys(event) {
    if(closeDialogOnEscape(event,onCancel))return;
    wrapDialogTab(event,panel.current);
  }

  return ReactDOM.createPortal(
    <dialog ref={panel} className="c64-dialog-backdrop workspace-dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={describedBy} aria-busy={busy || undefined}
      tabIndex={-1} onKeyDown={handleKeys} onCancel={event=>{event.preventDefault();onCancel();}}
      onClick={event=>{if(dismissOnBackdrop && event.target===panel.current) onCancel();}}>
      <div className={'c64-dialog '+className}>
        <h2 className="c64-dialog-header" id={titleId}>{title}</h2>
        {children}
      </div>
    </dialog>,document.querySelector('.modern-shell') || document.body);
}

function LargeWorkspaceDialog({title, titleId, icon, closeLabel, onClose, opener, fallbackFocus, className, backdropClass='', busy=false,
  dismissOnBackdrop=true, children, onDragOver, onDrop}) {
  const panel=useRef(null);
  const host=opener?.closest('.c64-root') || document.querySelector('.modern-shell') || document.body;
  React.useLayoutEffect(()=>{
    const dialog=panel.current, previous=opener || document.activeElement;
    const siblings=Array.from(host.children).filter(el=>el!==dialog.parentElement && !el.inert);
    siblings.forEach(el=>{el.inert=true;});
    (dialog.querySelector('[data-dialog-start]') || dialog.querySelector('.large-dialog-close')).focus({preventScroll:true});
    return ()=>{
      siblings.forEach(el=>{el.inert=false;});
      queueMicrotask(()=>{
        if(!document.hasFocus() || document.querySelector('.large-workspace-dialog,dialog:modal'))return;
        const target=previous instanceof HTMLElement && previous!==document.body && previous.isConnected &&
          previous.checkVisibility() && !previous.matches(':disabled') ? previous : fallbackFocus && host.querySelector(fallbackFocus);
        target?.focus({preventScroll:true});
      });
    };
  },[host,opener,fallbackFocus]);
  React.useLayoutEffect(()=>{
    if(busy)panel.current.focus({preventScroll:true});
    else if(document.activeElement===panel.current)panel.current.querySelector('.large-dialog-close').focus({preventScroll:true});
  },[busy]);
  function handleKeys(event) {
    // The setup assistant and the startup preview have their own focus scopes.
    if(!panel.current.contains(event.target) || event.target.closest('[aria-modal="true"],dialog[open]')!==panel.current)return;
    if(closeDialogOnEscape(event,()=>{if(!busy)onClose();}))return;
    wrapDialogTab(event,panel.current);
  }
  return ReactDOM.createPortal(
    <div className={'c64-dialog-backdrop large-dialog-backdrop '+backdropClass}
      onClick={event=>{if(dismissOnBackdrop && !busy && event.target===event.currentTarget)onClose();}}>
      <section ref={panel} className={'c64-dialog large-workspace-dialog '+className} role="dialog" aria-modal="true"
        aria-labelledby={titleId} aria-busy={busy || undefined} tabIndex={-1} onKeyDown={handleKeys} onDragOver={onDragOver} onDrop={onDrop}>
        <header className="c64-dialog-header large-dialog-header">
          <h2 id={titleId}>{icon}{title}</h2>
          <button type="button" className="dw-button large-dialog-close" aria-label={closeLabel} title={closeLabel} disabled={busy} onClick={onClose}>
            <WorkspaceIcon name="close"/>
          </button>
        </header>
        {children}
      </section>
    </div>,host);
}

function CompactDecisionDialog({title, describedBy, className='', opener, fallbackFocus, busy=false, onCancel, confirmLabel, onConfirm, danger=false, scrollLabel, children}) {
  return <WorkspaceDialog title={title} describedBy={describedBy} className={'compact-decision '+className} opener={opener} fallbackFocus={fallbackFocus}
    busy={busy} onCancel={()=>{if(!busy)onCancel();}}>
    <div className="c64-dialog-body" role={scrollLabel?'region':undefined} aria-label={scrollLabel} tabIndex={scrollLabel?0:undefined}>
      {children}
    </div>
    <div className="c64-dialog-footer">
      <PixelButton disabled={busy} onClick={onCancel}>{CommandI18n.message('pair.97fa910110de')}</PixelButton>
      {confirmLabel&&<PixelButton variant={danger?'danger':'primary'} disabled={busy} onClick={onConfirm}>{confirmLabel}</PixelButton>}
    </div>
  </WorkspaceDialog>;
}
