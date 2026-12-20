            <section className={`c64-panel dw-local-pane ${localDropActive?'is-drop-active':''}`}
              onDragOver={event=>{workspaceAllowDrop(event);if(workspaceDragKind(event.dataTransfer))setLocalDropActive(true);}}
              onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget))setLocalDropActive(false);}}
              onDrop={dropOnLocal} aria-label="Mac files">
              <div className="c64-panel-header"><div className="c64-panel-title">MAC FILES</div>
                <WorkspaceButton icon="folder" onClick={()=>localFilesInputRef.current?.click()}>Choose files</WorkspaceButton>
              </div>
              <div className="c64-panel-body">
                <input ref={localFilesInputRef} type="file" multiple accept={WORKBENCH_ENTRY_ACCEPT} hidden
                  onChange={event=>{stageLocalFiles(event.target.files);event.target.value='';}}/>
                <p className="dw-hint">Choose PRG, SEQ, USR or SID files, or drop them here. Drag selected files to the disk directory.</p>
                {!localFiles.length&&<div className="dw-empty">No Mac files selected.</div>}
                <div className="dw-local-list">{localFiles.map((file,index)=><div key={index} className="dw-local-file" draggable
                  onDragStart={event=>{
                    const indexes=selectedLocal.includes(index)?selectedLocal:[index];
                    workspaceBeginDrag(event,indexes.map(index=>localFiles[index]).filter(Boolean));
                  }}>
                  <label><input type="checkbox" checked={selectedLocal.includes(index)} onChange={event=>setSelectedLocal(old=>event.target.checked?[...old,index]:old.filter(item=>item!==index))}/>
                    <WorkspaceLocalFile file={file}/></label>
                  <div className="dw-row-actions"><WorkspaceButton icon="download" aria-label="Save to Mac" title="Save to Mac" onClick={()=>saveLocalFile(file)}>Save</WorkspaceButton></div>
                </div>)}</div>
                <div className="dw-toolbar"><WorkspaceButton primary icon="next" onClick={()=>importToDisk(selectedLocal.map(index=>localFiles[index]).filter(Boolean))}
                  disabled={workbenchWriteBusy||format!=='d64'||!selectedLocal.length}>Copy selected to disk</WorkspaceButton>
                  <WorkspaceButton icon="close" onClick={()=>{setLocalFiles([]);setSelectedLocal([]);}} disabled={!localFiles.length}>Clear list</WorkspaceButton></div>
              </div>
            </section>
