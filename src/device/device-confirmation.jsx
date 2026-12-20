function DeviceConfirmation({action, available, onCancel, onConfirm}) {
  const modal = useRef(null);
  const submitted = useRef(false);
  React.useLayoutEffect(() => {
    const dialog = modal.current;
    dialog.showModal();
    dialog.querySelector('button').focus();
    return () => {
      dialog.close();
      if (action.opener?.isConnected && !action.opener.disabled) action.opener.focus({preventScroll:true});
    };
  }, [action]);

  function keepFocus(event) {
    if (event.key !== 'Tab') return;
    const buttons = modal.current.querySelectorAll('button:not(:disabled)');
    const first = buttons[0], last = buttons[buttons.length - 1];
    if ((event.shiftKey && event.target === first) || (!event.shiftKey && event.target === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  function confirm() {
    if (!available || submitted.current) return;
    submitted.current = true;
    onConfirm();
  }

  return ReactDOM.createPortal(<dialog ref={modal} className="c64-dialog-backdrop device-confirmation" role="alertdialog"
    aria-modal="true" aria-labelledby="device-confirm-title" aria-describedby="device-confirm-message"
    onCancel={event => { event.preventDefault(); onCancel(); }}
    onKeyDown={keepFocus} onClick={event => { if (event.target === modal.current) onCancel(); }}>
    <div className="c64-dialog compact-decision">
      <h2 className="c64-dialog-header" id="device-confirm-title">{CommandI18n.text(action.buttonLabel)}</h2>
      <div className="c64-dialog-body" id="device-confirm-message">{CommandI18n.text(action.message)}</div>
      <div className="c64-dialog-footer">
        <PixelButton fullWidth onClick={onCancel}>CANCEL</PixelButton>
        <PixelButton variant="danger" fullWidth disabled={!available} onClick={confirm}>{CommandI18n.text(action.buttonLabel)}</PixelButton>
      </div>
    </div>
  </dialog>,document.querySelector('.modern-shell') || document.body);
}
