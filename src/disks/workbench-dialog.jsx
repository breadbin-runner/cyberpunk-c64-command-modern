function workbenchFieldError(type,value,format) {
  if (!value.trim()) return CommandI18n.message('pair.d3aff189cc6c');
  if (type === 'download') {
    if (/[\\/<>:"|?*\x00-\x1f\x7f]/.test(value) || /[. ]$/.test(value) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value))
      return CommandI18n.message('pair.e62dd9cab815');
    if (new TextEncoder().encode(value+'.'+format).length > 255)
      return CommandI18n.message('pair.cad8b922af67');
    return '';
  }
  const id = type === 'id';
  if (!/^[\x20-\x5fa-z]+$/.test(value) || (id ? value.trim().length !== 2 : value.trim().length > 16))
    return id ? CommandI18n.message('pair.aae6e059ec6e')
      : CommandI18n.message('pair.08a66939b038');
  return '';
}

function PixelDialog({ dialog, onCancel, onConfirm }) {
  const [value1, setValue1] = useState(dialog?.defaultValue ?? '');
  const [value2, setValue2] = useState(dialog?.defaultValue2 ?? '');
  const [submitted,setSubmitted] = useState(false);
  const nameInput = useRef(null), idInput = useRef(null);
  if (!dialog) return null;
  const {type} = dialog;
  const hasName = ['prompt','newdisk','download'].includes(type);
  const nameError = hasName && workbenchFieldError(type,value1,dialog.currentFormat);
  const idError = type === 'newdisk' && (value2.trim() ? workbenchFieldError('id',value2) : CommandI18n.message('pair.670010c50f32'));
  const actions = {
    'disk-replace':CommandI18n.message('pair.d8c558641cce'), confirm:CommandI18n.message('pair.6ab99542b9d2'),
    download:CommandI18n.message('pair.49ceba22b364'), prompt:CommandI18n.message('pair.9a21d75f8aa0'),
    newdisk:CommandI18n.message('pair.5d8dcd091705')
  };
  function submit(event) {
    event.preventDefault();
    if (nameError || idError) {
      setSubmitted(true);
      (nameError ? nameInput : idInput).current?.focus();
      return;
    }
    onConfirm(type === 'download' ? value1 : value1.trim(), value2.trim());
  }
  return (
    <WorkspaceDialog title={dialog.title} describedBy="workbench-dialog-message"
      opener={dialog.opener} fallbackFocus="#wb-tab-content" onCancel={onCancel} dismissOnBackdrop>
      <form className="wb-dialog-form" onSubmit={submit}>
        <div className="c64-dialog-body">
          {dialog.message && !['download','newdisk'].includes(type) && <p id="workbench-dialog-message">{dialog.message}</p>}
          {hasName && <label className="dw-field">
            {type === 'newdisk' ? CommandI18n.message('pair.113d5be8fc59') : type === 'download' ? CommandI18n.message('pair.797ac6baa66f') : CommandI18n.message('pair.4816d6b155c6')}
            <input ref={nameInput} data-dialog-start="" className="c64-input" value={value1}
              aria-invalid={submitted && Boolean(nameError)} aria-describedby={submitted && nameError?'wb-name-error':undefined}
              onChange={event=>setValue1(event.target.value)}/>
          </label>}
          {submitted && nameError && <p id="wb-name-error" className="dw-notice is-error" role="alert">{nameError}</p>}
          {type === 'newdisk' && <p id="workbench-dialog-message">{CommandI18n.message('pair.ce9a1083b001')}</p>}
          {type === 'newdisk' && <label className="dw-field">Disk-ID
            <input className="c64-input" ref={idInput} value={value2} aria-invalid={submitted && Boolean(idError)}
              aria-describedby={submitted && idError?'wb-id-error':undefined} onChange={event=>setValue2(event.target.value)}/>
          </label>}
          {submitted && idError && <p id="wb-id-error" className="dw-notice is-error" role="alert">{idError}</p>}
          {type === 'download' && <p id="workbench-dialog-message" className="wb-export-format">{CommandI18n.message('pair.49ff519293c0')} <strong>{dialog.currentFormat.toUpperCase()}</strong></p>}
        </div>
        <div className="c64-dialog-footer">
          <PixelButton onClick={onCancel}>{CommandI18n.message('pair.97fa910110de')}</PixelButton>
          {type === 'disk-replace' && <PixelButton onClick={dialog.onSave}>{CommandI18n.message('pair.250149723dcd')}</PixelButton>}
          <button type="submit" className={'c64-btn '+(['disk-replace','confirm'].includes(type)?'c64-btn-secondary c64-btn-danger':'c64-btn-primary')}>{actions[type]}</button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
