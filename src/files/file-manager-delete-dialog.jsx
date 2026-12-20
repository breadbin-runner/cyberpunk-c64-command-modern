    {deleteTarget && ReactDOM.createPortal(<div className="c64-dialog-backdrop" onClick={closeRemoteDelete}>
      <div className="c64-dialog dw-delete-selection" ref={deleteDialogRef} role="dialog" aria-modal="true" aria-label="Delete selected items" onClick={event=>event.stopPropagation()} onKeyDown={deleteDialogKeys}>
        <div className="c64-dialog-header">DELETE FROM ULTIMATE</div>
        <div className="c64-dialog-body">
          <p><strong>{deleteTarget.entries.length} {CommandI18n.text('items selected')}</strong></p>
          <p className="dw-delete-path">{deleteTarget.path}</p>
          <ul className="dw-delete-files">{deleteTarget.entries.map(entry=><li key={entry.name}><span>{entry.name}</span>{entry.directory&&<small>Empty folder only</small>}</li>)}</ul>
          <p>This permanently deletes the listed items. There is no recycle bin on the Ultimate.</p>
          {deleteTarget.entries.some(entry=>entry.directory)&&<p>Only empty folders can be deleted. Folder contents are never deleted recursively.</p>}
          <p>If an item fails, deletion stops. Remaining items stay selected.</p>
          {deleteProgress&&<div role="status"><p>{deleteProgress.completed} / {deleteProgress.total} · {deleteProgress.name}</p><progress max={deleteProgress.total} value={deleteProgress.completed} aria-label="Deletion progress"/></div>}
        </div>
        <div className="c64-dialog-footer"><PixelButton fullWidth onClick={closeRemoteDelete} disabled={busy}>CANCEL</PixelButton><PixelButton variant="danger" fullWidth onClick={removeRemoteSelection} disabled={busy||transferBusy||deleteTarget.configKey!==configKey||deleteTarget.path!==path}>Delete selected items</PixelButton></div>
      </div>
    </div>,document.querySelector('.c64-root')||document.body)}
