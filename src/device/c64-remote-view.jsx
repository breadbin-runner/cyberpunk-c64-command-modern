{state==='ONLINE'&&<WifiRecoveryCheck info={info} base={origin()} password={password} onReconnect={ip=>onVicReconnect(host,ip)}/>}
{<LiveKeyboardControl key={keyboardSessionKey} diskFlip={diskFlip} base={origin()} password={password} ready={isReady && !!onOpenDevice}
    workspace={activePage} radioProfile={osLink.radioProfile} studioView={osLink.studioView} originalPlayer={osLink.originalPlayer} musicSample={musicSample} onShortcutError={onMessage}>
{launcher=>activePage === "remote" && <UltimateMenuView base={origin()} password={password} ready={isReady}>
{openMenuView => <UltimateHardware host={origin()} password={password} id={info?.unique_id} ready={isReady} studioView={osLink.studioView}>
{hardware=><div className="device-console">
  <section className="device-hero" aria-label={CommandI18n.text('Device control')}>
    <figure><img src="assets/originals/c64-keyboard.webp" alt={CommandI18n.text('Transparent C64 Ultimate with blue lighting and red function keys')}/></figure>
    <div><h2 data-literal="">{info?.product || 'C64 Ultimate'}</h2>
      <p data-literal="">{info?.firmware_version ? 'Firmware '+info.firmware_version+' · '+host.trim() : CommandI18n.text('Status unknown')}</p>
      <div className="device-primary-actions">
        {launcher}
        {window.c64Desktop?.startVic && <VicMonitor hardware={hardware} diskFlip={diskFlip} base={origin()} password={password} ready={isReady} deviceId={info?.unique_id} firmware={info?.firmware_version}
          radioProfile={osLink.radioProfile} studioView={osLink.studioView} musicSample={musicSample} onReconnect={ip=>onVicReconnect(host,ip)}/>}
        <PixelButton icon={<WorkspaceIcon name="device"/>} onClick={openMenuView} disabled={!isReady}>ULTIMATE MENU</PixelButton>
        {state!=='ONLINE'&&<WorkspaceButton icon="settings" onClick={onOpenSettings}>Connection</WorkspaceButton>}
      </div>
      <CommandOsPanel model={osLink} ready={isReady}/>
    </div>
  </section>
  <HardwarePanel model={hardware}/>
  <section className="device-system cx-remote-control" aria-label={CommandI18n.text('System')}><h3>{CommandI18n.text('System')}</h3>
    <div className="device-inline-actions">
      <PixelButton icon={<WorkspaceIcon name="pause"/>} onClick={()=>run('C64 PAUSE','/v1/machine:pause')} disabled={!isReady}>PAUSE</PixelButton>
      <PixelButton icon={<WorkspaceIcon name="play"/>} onClick={()=>run('C64 RESUME','/v1/machine:resume')} disabled={!isReady}>RESUME</PixelButton>
      <PixelButton icon={<WorkspaceIcon name="refresh"/>} onClick={event=>setConfirmAction({opener:event.currentTarget,buttonLabel:'Reset C64',label:'C64 RESET',path:'/v1/machine:reset',message:'Reset the C64? Unsaved work and the current game may be lost.'})} disabled={!isReady}>RESET C64</PixelButton>
    </div>
  </section>
  <JiffyControl key={host+'|'+(info?.unique_id||'')} host={host} password={password} ftpUser={ftpUser} ftpPassword={ftpPassword}
    online={restSupported()} available={isReady}/>
  <FirmwareNotice info={state==='ONLINE'?info:null}/>
  <section className="device-drives" aria-label={CommandI18n.text('Drives')}>
    <h3>{CommandI18n.text('Drives')}</h3>
    {['a','b'].map(key=>{
      const item=drives[key], enabled=driveEnabledState(item), label=driveLabel(item);
      const fullPath=diskMountedPath(item)||diskMountedName(item);
      const displayName=diskDisplayName(item,host,key);
      const bus=item?.bus_id;
      const hasBus=bus!==undefined && bus!==null && String(bus).trim()!=='';
      const name=CommandI18n.text('Drive')+' '+(hasBus?bus:key.toUpperCase());
      return <div className={'cx-drive-card device-drive'+(enabled===true&&fullPath?' has-disk':'')} key={key}>
        <div className="device-drive-main">
          <span className="device-drive-icon" aria-hidden="true"><WorkspaceIcon name="disk" size={26}/></span>
          <strong>{name}</strong>
          <div className="cx-drive-image"><span title={(isInternalDiskPath(fullPath)?displayName:fullPath)||undefined} data-literal="">{enabled===true ? displayName||CommandI18n.text('EMPTY') : CommandI18n.text(label)}</span></div>
          {fullPath&&enabled===true&&<PixelButton onClick={()=>run('DRIVE '+key.toUpperCase()+' EJECT','/v1/drives/'+key+':remove')} disabled={!isReady} icon={<WorkspaceIcon name="eject"/>}>EJECT</PixelButton>}
        </div>
        <details className="device-drive-details"><summary>{CommandI18n.message('pair.d77fd087debe')}</summary>
          <div className="device-drive-options">
            <div className="device-drive-meta">
              <span data-literal="">{'Ultimate '+key.toUpperCase()}{item?.type?' · '+item.type:''}</span>
              <span className="cx-drive-rom">{CommandI18n.text('Drive ROM')} · <b data-literal="">{item?.rom||CommandI18n.text('Not reported')}</b></span>
              <AppSwitch label={name+' · '+CommandI18n.text('Enabled')} checked={enabled===true} disabled={!isReady||enabled===null} onChange={value=>run('DRIVE '+key.toUpperCase()+' '+(value?'ENABLE':'DISABLE'),'/v1/drives/'+key+':'+(value?'on':'off'))}/>
            </div>
            <div className="device-inline-actions">
              <PixelButton icon={<WorkspaceIcon name="disk"/>} onClick={()=>mountImage(key)} disabled={!isReady||!imageBytes}>MOUNT IMAGE</PixelButton>
              <PixelButton icon={<WorkspaceIcon name="refresh"/>} onClick={()=>run('DRIVE '+key.toUpperCase()+' RESET','/v1/drives/'+key+':reset')} disabled={!isReady}>Reset drive</PixelButton>
            </div>
            <p className="u64-note">Mount Image transfers the image currently open in Disk Workbench as a read-only test copy.</p>
          </div>
        </details>
      </div>;
    })}
  </section>
  <details className="device-management">
    <summary>{CommandI18n.message('pair.b3eb2ab2feab')}</summary>
    <div className="device-management-grid">
      <section><h3>{CommandI18n.text('Configuration')}</h3>
        <div className="device-inline-actions">
          <PixelButton icon={<WorkspaceIcon name="save"/>} onClick={()=>run('SAVE CONFIGURATION PERMANENTLY','/v1/configs:save_to_flash')} disabled={!isReady}>Save on Ultimate</PixelButton>
          <PixelButton icon={<WorkspaceIcon name="folder"/>} onClick={event=>setConfirmAction({opener:event.currentTarget,buttonLabel:'Load saved values',label:'LOAD SAVED CONFIGURATION',path:'/v1/configs:load_from_flash',message:'Unsaved changes will be discarded.'})} disabled={!isReady}>LOAD SAVED VALUES</PixelButton>
        </div>
      </section>
      <section><h3>{CommandI18n.text('Ultimate system')}</h3>
        <div className="device-inline-actions">
          <PixelButton icon={<WorkspaceIcon name="refresh"/>} onClick={event=>setConfirmAction({opener:event.currentTarget,buttonLabel:'Restart Ultimate',label:'REBOOT ULTIMATE',path:'/v1/machine:reboot',message:'Reboot the Ultimate? The connection will be interrupted briefly.'})} disabled={!isReady}>Restart Ultimate</PixelButton>
          <PixelButton icon={<WorkspaceIcon name="power"/>} variant="danger" onClick={event=>setConfirmAction({opener:event.currentTarget,buttonLabel:'Power off Ultimate',label:'POWER OFF ULTIMATE',path:'/v1/machine:poweroff',message:'Power off the C64 Ultimate? It must then be switched on again at the device.'})} disabled={!isReady}>Power off Ultimate</PixelButton>
        </div>
      </section>
    </div>
  </details>
</div>}
</UltimateHardware>}
</UltimateMenuView>}
</LiveKeyboardControl>}
