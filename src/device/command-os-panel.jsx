// The optional rejection code at $C00A is shared with the native PRG.
const CommandOsReply = {opened:0, dialog:1, disabled:2, unavailable:3};
const commandOsBytes = () => Uint8Array.from(atob(COMMAND_OS_IMAGE), char => char.charCodeAt(0));

function exportCommandOs() {
  const url = URL.createObjectURL(new Blob([commandOsBytes()], {type:'application/octet-stream'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'command-os.prg';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function commandOsLaunchBytes(music,directRadio=false) {
  const bytes=commandOsBytes();
  function patch(marker,value){
    const needle=Uint8Array.from(marker+'\0',c=>c.charCodeAt(0));
    const at=bytes.findIndex((v,i)=>v===needle[0]&&needle.every((n,j)=>bytes[i+j]===n));
    if(at<0)throw Error('Missing Command OS startup field.');
    bytes[at]=value;
  }
  if(music)patch('9907',directRadio?50:49);
  if(CommandI18n.language==='en')patch('9908',69);
  return bytes;
}

// $C040: receipt payload for the selection described or loaded by the Mac.
function studioSampleDescriptor(sample,tag) {
  const data=new Uint8Array(94),v=new DataView(data.buffer);
  if(tag)data.set(tag);
  const timing=PcmPlayer.timing(sample.rate);
  v.setUint32(16,sample.bytes.length,true);
  v.setUint16(19,sample.rate,true);v.setUint16(21,timing.divider,true);
  v.setUint32(23,Math.round(timing.actualRate*256/60),true);
  const name=String(sample.name||'Sample').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').slice(0,31);
  for(let i=0;i<name.length;i++){
    const c=name.charCodeAt(i);
    data[26+i]=c>=97&&c<=122?c-32:c>=65&&c<=90?c+128:c>=32&&c<=126?c:63;
  }
  data.set(PcmPlayer.envelope(sample.bytes,36,3),58);
  return data;
}

// The C64 opens the sender list itself. Profile inspection must never delay
// its catalogue reply or send RETURN on the user's behalf.
function useStudioRadioProfile(host,password,linked,view,link) {
  const [panel,setPanel]=useState(null);
  const radio=linked&&(view===2||view===3);
  const current=useRef(null);
  useEffect(()=>{
    const api=window.c64Desktop?.radioProfile;
    setPanel(null);
    if(!radio||!api)return;
    const owner=link.current;
    let closed=false,busy=false,sessionId=null;
    const notify=()=>window.dispatchEvent(new Event('radio-profile-changed'));
    const call=async(action,options={})=>{
      const result=await api(action,options);
      if(!result?.ok)throw Error(result?.error||CommandI18n.message('pair.f257e958f02e'));
      return result;
    };
    const finish=async id=>{
      try{await call('stop',{sessionId:id});}
      catch(e){owner?.reportProfileError(CommandI18n.error(e.message));}
      finally{notify();}
    };
    async function check(approval){
      if(closed||busy)return;
      busy=true;
      setPanel({busy:true});
      try{
        if(approval){
          // Recheck the selected device, the review fingerprint and the
          // C64 screen before making any change. An exit cancels late work.
          if(!await owner?.atRadioMenu())throw Error(modernText('Senderwahl am C64 erneut öffnen.','Reopen the station list on the C64.'));
          if(closed)return;
          const result=await call('begin-studio',{light:false,approval});
          sessionId=result.sessionId;
          if(closed){await finish(sessionId);return;}
          notify();
          await owner.redrawRadio();
          if(!closed)setPanel({active:true});
        }else{
          const status=await call('status');
          if(closed)return;
          if(status.autoActive){
            if(!sessionId||sessionId!==status.sessionId){setPanel(null);return;}
            const verified=await call('verify-studio',{sessionId});
            if(!closed)setPanel(verified.ready?{active:true}:{error:modernText(
              'Einstellungen am C64 geändert. Mit F7 zurück und Weltradio erneut öffnen.',
              'C64 settings changed. Return with F7 and reopen World Radio.')});
            return;
          }
          sessionId=null;
          const plan=await call('inspect-studio',{light:false});
          if(!closed)setPanel({plan});
        }
      }catch(e){
        if(!closed)setPanel({error:CommandI18n.error(e.message)});
      }finally{busy=false;}
    }
    const refresh=()=>void check();
    current.current=check;
    window.addEventListener('ultimate-settings-changed',refresh);
    window.addEventListener('radio-menu-open',refresh);
    window.addEventListener('radio-profile-changed',refresh);
    return ()=>{
      closed=true;current.current=null;
      window.removeEventListener('ultimate-settings-changed',refresh);
      window.removeEventListener('radio-menu-open',refresh);
      window.removeEventListener('radio-profile-changed',refresh);
      if(sessionId)void finish(sessionId);
    };
  },[radio,host,password,link]);
  useEffect(()=>{if(radio&&view===2)void current.current?.();},[radio,view,host,password]);
  return radio&&view===2&&panel ? {...panel,check:approval=>current.current?.(approval)} : null;
}

function StudioRadioStatus({profile,onAction}){
  if(!profile)return null;
  const t=modernText,{plan,active,busy,error,check}=profile;
  const changes=plan?.changes||[],missing=plan?.missing||[];
  const review=!!plan&&changes.length>0&&!missing.length;
  const memory=changes.some(c=>['REU Size','RAM Expansion Unit'].includes(c.key));
  const field=c=>c.key==='REU Size'?'REU':c.key==='Map Ultimate Audio $DF20-DFFF'?'Ultimate Audio':c.key;
  const value=v=>v==='Enabled'?t('Ein','On'):v==='Disabled'?t('Aus','Off'):v;
  const title=busy?t('Radioprofil wird geprüft …','Checking radio profile…'):
    active?t('Radioprofil aktiv · Mit RETURN oder 1–4 starten.','Radio profile active · Press RETURN or 1–4 to start.'):
    error||missing.length?t('Radioprofil prüfen','Check radio profile'):
    review?t('Weltradio benötigt Änderungen','World Radio needs changes'):t('Weltradio bereit','World Radio ready');
  return <div className="studio-radio-check" data-review={review||!!error||!!missing.length}>
    <div role="status"><strong>{title}</strong>
      {review&&<><span data-literal="">{changes.map(c=>field(c)+' '+value(c.before)+' → '+value(c.after)).join(' · ')}</span>
        <span>{memory&&t('REU-Daten können verloren gehen. ','REU data may be lost. ')}{t('Beim Verlassen des Radios werden die Einstellungen zurückgestellt.','Settings are restored when you leave the radio.')}</span></>}
      {active&&<span>{t('F7 oder P stellt die Einstellungen zurück.','F7 or P restores the settings.')}</span>}
      {error&&<span>{error}</span>}
      {missing.length>0&&<span>{t('Nicht verfügbar','Unavailable')} · {missing.map(field).join(', ')}</span>}
    </div>
    {!busy&&!active&&<button type="button" className={review?'studio-radio-enable':''}
      onClick={()=>{onAction?.();void check(review?plan.approval:undefined);}}>
      {review?t('Radioprofil aktivieren','Enable radio profile'):t('Neu prüfen','Check again')}
    </button>}
  </div>;
}

function useCommandOs(host,password,musicSample,openTool) {
  const currentOpen=useRef(openTool);
  currentOpen.current=openTool;
  const [state,setState]=useState('stopped'),[detail,setDetail]=useState(''),[studioView,setStudioView]=useState(null);
  const link=useRef(null);
  const radioProfile=useStudioRadioProfile(host,password,state==='linked',studioView,link);
  const preference='c64u-studio-light:'+String(host||'').trim().toLowerCase();
  const savedZones=()=>Number(appLocalStorage.getItem(preference))&3;
  const [lightZones,setLightZones]=useState(savedZones);
  const [lightError,setLightError]=useState('');
  function selectLights(zones){
    appLocalStorage.setItem(preference,String(zones));
    setLightZones(zones);
    link.current?.lights(zones);
  }
  const [pcmScreen,setPcmScreen]=useState(0),[originalPlayer,setOriginalPlayer]=useState(false);
  React.useLayoutEffect(()=>{
    let origin;
    try{origin=diskSetHost(host);}catch{return;}
    const headers=password?{'X-Password':password}:{};
    const binary={...headers,'Content-Type':'application/octet-stream'};
    let preview=null,studioActive=false,zones=savedZones(),mounted=true,directLaunch=null,radioSessionId=null;
    setLightZones(zones);setLightError('');
    const write=(address,body,signal,timeout=3500)=>fetchData(origin+'/v1/machine:writemem?address='+address,{method:'POST',body,headers:binary,signal},readRestResponse,timeout);
    let catalogRows=WORLD_RADIO_STATIONS, extendedRadio=false;
    async function writeCatalog(signal){
      const data=await radioLibrary('image');
      if(!data)throw Error(CommandI18n.text('Station catalog unavailable.'));
      await write('8400',new Uint8Array(data.image),signal);
      catalogRows=data.stations;
    }
    async function musicRequest(id,signal,parameter,reportProgress) {
      if(id===5){
        const direct=parameter===126;
        const launch=direct?directLaunch:null;
        if(direct&&!launch)return CommandOsReply.unavailable;
        const info=launch?.connection||await window.c64Desktop?.studioRadioAddress?.();
        if(!info?.ok||!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(info.address)){
          if(direct)throw Error(CommandI18n.message('pair.946db716afd8'));
          return CommandOsReply.unavailable;
        }
        extendedRadio=direct||parameter===127;
        if(extendedRadio){
          await initializeRadioLibrary();
          await writeCatalog(signal);
          await write('c0a0',stationLightTable(catalogRows),signal);
        }
        if(direct){
          const index=catalogRows.findIndex(station=>station.id===launch.stationId);
          if(index<0||index>=64)throw Error(CommandI18n.message('pair.e04c378c8ef0'));
          await lights.setZones(zones);
          signal.throwIfAborted();
          const {armed,failure}=lights.readiness();
          if(!zones||armed!==zones)throw Error(failure||CommandI18n.message('pair.96ba891c7d8e'));
          const descriptor=Uint8Array.of(index,launch.quality.charCodeAt(0),...new TextEncoder().encode(info.ticket));
          await write('c040',descriptor,signal);
          return {address:'c020',data:new TextEncoder().encode(info.address+'\0'),launch};
        }
        if(parameter===128)await write('c0a0',stationLightTable(),signal);
        return {address:'c020',data:new TextEncoder().encode(info.address+'\0')};
      }
      if(id===10){
        const {stations}=await radioLibrary('list');
        const station=stations[parameter];
        if(!station)return CommandOsReply.unavailable;
        const data=await radioLibrary('favorite',{id:station.id});
        await writeCatalog(signal);
        window.dispatchEvent(new CustomEvent('radio-library-change',{detail:data}));
        return CommandOsReply.opened;
      }
      if(id===9){
        const indexInCatalog=parameter-128;
        const rows=(await radioLibrary('list'))?.stations||WORLD_RADIO_STATIONS;
        const station=rows[indexInCatalog];
        if(!station)return CommandOsReply.unavailable;
        const color=stationLightValue(stationLights(),station.id);
        const index=stationPalette.findIndex(entry=>entry[0]===color);
        const next=stationPalette[(Math.max(0,index)+1)%stationPalette.length];
        signal.throwIfAborted();
        saveStationLight(station.id,next[0]);
        return {address:(0xc0a0+indexInCatalog*4).toString(16),data:stationLightTable([station])};
      }
      const sample=id===6 ? await musicSample.wait(signal) : musicSample.getSnapshot().sample;
      if(!sample){preview=null;return 4;}
      const changed=preview&&preview!==sample;
      preview=sample;
      if(id===6||(changed&&id===7))return {address:'c040',data:studioSampleDescriptor(sample),code:changed&&id!==6?8:0};
      const device=await PcmDevice.read(path=>fetchData(origin+path,{headers,signal},readRestResponse,10000),signal);
      if(!device.ok)return 5;
      const bridge=window.c64Desktop,job=crypto.randomUUID(),tag=PcmPlayer.marker(job.replace(/-/g,'').slice(0,16));
      const cancel=()=>bridge.cancel(job);
      signal.throwIfAborted();signal.addEventListener('abort',cancel,{once:true});
      let unsubscribe;
      try{
        const player=id===8?PcmPlayer.studioPlayer(sample.bytes,sample.rate,tag,sample.name,!!sample.studioBytes):[];
        const audio=(id===8 && sample.studioBytes) || sample.bytes;
        const total=audio.length+player.reduce((sum,segment)=>sum+segment.data.length,0);
        if(reportProgress)unsubscribe=bridge.onPcmReuProgress(job,sent=>reportProgress(sent,total));
        const result=await bridge.loadPcmReu(job,origin,password||'',audio,tag);
        let sent=audio.length;
        signal.throwIfAborted();
        if(!result?.ok)return /REU_BUSY/.test(result?.error)?6:7;
        for(const segment of player){
          signal.throwIfAborted();
          try{await write(segment.address,segment.data,signal,30000);}
          catch(error){signal.throwIfAborted();return 9;}
          sent+=segment.data.length;
          reportProgress?.(sent,total);
        }
        return {address:'c040',data:studioSampleDescriptor(sample,tag)};
      }finally{unsubscribe?.();signal.removeEventListener('abort',cancel);}
    }
    const read=signal=>fetchData(origin+'/v1/machine:readmem?address=c000&length=14',{headers,signal},async response=>{
        if([404,405,501].includes(response.status))return new Uint8Array();
        if(!response.ok)throw Error('HTTP '+response.status);
        return new Uint8Array(await response.arrayBuffer());
      },3500);
    const lights=createStudioLightLink({
      acquire:zones=>window.c64Desktop?.studioLighting?.('acquire',{host,password,zones}),
      release:sessionId=>window.c64Desktop?.studioLighting?.('release',{sessionId}),
      read,write,notify:message=>{if(mounted)setLightError(message);},
    });
    const controller=createCommandOsLink({
      run:(body,signal)=>fetchData(origin+'/v1/runners:run_prg',{method:'POST',body,signal,headers:{...binary,'Content-Disposition':'attachment; filename="command-os.prg"'}},readRestResponse,30000),
      read,
      lighting:active=>{studioActive=active;void lights.setZones(active?zones:0);},
      reply:async(seq,result,wantsReason,signal)=>{
        if(result?.data)await write(result.address,result.data,signal);
        const code=typeof result==='number'?result:result.code||0;
        await write(code?'c009':'c007',code&&wantsReason?Uint8Array.of(seq,code):Uint8Array.of(seq),signal);
        if(result?.launch && result.launch===directLaunch)directLaunch.finish(result.error);
      },
      open:(id,signal,parameter,reportProgress)=>{
        const gate=currentOpen.current(id);
        if(id===5 && parameter===126 && directLaunch){
          const launch=directLaunch;
          if(gate!==CommandOsReply.opened)return {code:gate,launch,error:CommandI18n.message('pair.7b507fe67545')};
          return musicRequest(id,signal,parameter).catch(error=>({code:3,launch,error:CommandI18n.error(error.message)}));
        }
        if(id<=4||gate!==CommandOsReply.opened)return gate;
        return musicRequest(id,signal,parameter,reportProgress);
      },
      writeProgress:(percent,signal)=>write('c09e',Uint8Array.of(percent),signal),
      keepAlive:(ping,signal)=>write('c00d',Uint8Array.of(ping),signal),
      view:(view,screen=0,original=false)=>{setStudioView(view);setPcmScreen(screen);setOriginalPlayer(original);},
      status:(next,reason='')=>{
        if(next!=='linked')preview=null;
        if(['lost','stopped','error'].includes(next)){
          radioSessionId=null;
          directLaunch?.finish(reason||CommandI18n.message('pair.12ac0d86536d'));
        }
        setState(next);setDetail(reason);
      },
    });
    async function startRadio(connection,stationId,quality,sessionId,signal){
      signal.throwIfAborted();
      if(!/^1[0-9a-f]{15}$/.test(connection.ticket)||!['T','H','S','L'].includes(quality))
        throw Error(CommandI18n.message('pair.c56a4eb72afc'));
      controller.stop();
      await lights.setZones(0);
      signal.throwIfAborted();
      if(lights.readiness().failure)throw Error(lights.readiness().failure);
      if(!mounted)throw Error(CommandI18n.message('pair.b72004abe018'));
      const deadline=AbortSignal.any([signal,AbortSignal.timeout(30000)]);
      try{
        await new Promise((resolve,reject)=>{
          const finish=error=>{
            if(directLaunch?.finish!==finish)return;
            deadline.removeEventListener('abort',cancel);
            directLaunch=null;
            if(error)reject(Error(error));else resolve();
          };
          const cancel=()=>finish(CommandI18n.message('pair.8edf03b06df9'));
          directLaunch={stationId,quality,connection,finish};
          deadline.addEventListener('abort',cancel,{once:true});
          controller.start(commandOsLaunchBytes(true,true)).catch(error=>finish(error.message));
        });
        radioSessionId=sessionId;
      }catch(error){controller.stop();await lights.setZones(0);throw error;}
    }
    link.current={controller,startRadio,
      reportProfileError:message=>{if(mounted)setDetail(message);},
      atRadioMenu:()=>controller.atRadioMenu(),
      redrawRadio:()=>controller.refreshStationColors((signal,parameter)=>write(parameter===127?'c1a1':'c0f1',Uint8Array.of(1),signal)),
      startPcm:(confirmed,signal)=>controller.startPcm({
      confirmed,signal,program:()=>commandOsLaunchBytes(true),
      press:async(key,signal)=>{
        const typist=createC64Typist({request:fetchData,origin,password,signal});
        if(await typist.pending()!==0)throw Error(CommandI18n.message('pair.2175a9dcd571'));
        await typist.press(key);
      },
      load:(code,signal)=>write('c00c',Uint8Array.of(code),signal),
      errors:{screen:CommandI18n.message('pair.2175a9dcd571'),link:CommandI18n.message('pair.fb89567b388f'),
        timeout:CommandI18n.message('pair.221990c16696'),load:CommandI18n.message('pair.ea8071b0023a')},
    }),endRadio:async id=>{
      if(!radioSessionId || (id && id!==radioSessionId))return;
      controller.stop();
      await lights.setZones(0);
    },lights:value=>{zones=value;void lights.setZones(studioActive?zones:0);},load:()=>controller.loadMusic(signal=>{
      const sample=musicSample.getSnapshot().sample;
      if(!sample)throw Error(CommandI18n.message('pair.4574b1b5dc97'));
      preview=sample;
      return write('c00c',Uint8Array.of(65),signal);
    }),enter:()=>controller.enterMusic(signal=>write('c00c',Uint8Array.of(1),signal))};
    let pendingColorWrite=Promise.resolve();
    const refresh=()=>{
      pendingColorWrite=pendingColorWrite.then(()=>controller.refreshStationColors(async (signal,parameter)=>{
        const extended=parameter===127;
        if(extended&&!extendedRadio){await initializeRadioLibrary();catalogRows=(await radioLibrary('list')).stations;extendedRadio=true;}
        await write('c0a0',stationLightTable(extended?catalogRows:WORLD_RADIO_STATIONS),signal);
        await write(extended?'c1a1':'c0f1',Uint8Array.of(1),signal);
      })).catch(error=>{if(mounted)setLightError(error.message);});
    };
    window.addEventListener('station-light-change',refresh);
    return ()=>{window.removeEventListener('station-light-change',refresh);mounted=false;controller.stop();link.current=null;};
  },[host,password,musicSample]);
  return {state,detail,studioView,radioProfile,originalPlayer,lightZones,lightError,selectLights,pcmCanLoad:[64,66].includes(pcmScreen),pcmLoaded:pcmScreen===66,
    load:async()=>{
      setPcmScreen(0);
      try{
        const sent=await link.current?.load();
        setDetail(sent?'':CommandI18n.message('pair.fb154966e0fc'));
      }catch(error){setDetail(error.message);}
    },
    startPcm:(confirmed,signal)=>{if(!link.current)throw Error(CommandI18n.message('pair.fb89567b388f'));return link.current.startPcm(confirmed,signal);},
    endRadio:id=>link.current?.endRadio(id),
    startRadio:(...args)=>{if(!link.current)throw Error(CommandI18n.message('pair.61c425d2441c'));return link.current.startRadio(...args);},
    start:(launch,music=false)=>link.current?.controller.start(launch?commandOsLaunchBytes(music):null),
    attachMusicIfRunning:signal=>link.current?.controller.attachMusicIfRunning(signal),
    enter:async()=>{try{if(!await link.current?.enter())setDetail(CommandI18n.message('pair.246de6dac191'));}catch(error){setDetail(error.message);}},
    stop:()=>link.current?.controller.stop()};
}

function StudioLightZones({model,disabled=false}) {
  const hint = CommandI18n.message('pair.b86c1911e88c');
  return <fieldset className="studio-light-zones" disabled={disabled}>
        <legend>{CommandI18n.message('pair.fcb95b0e5296')}</legend>
        {[[1,CommandI18n.message('pair.a4ec40798e63')],[2,CommandI18n.message('pair.f8071646270b')]].map(([bit,label])=>
          <label key={bit} className="studio-switch"><input type="checkbox" checked={Boolean(model.lightZones&bit)} onChange={event=>model.selectLights(event.target.checked?model.lightZones|bit:model.lightZones&~bit)}/> {label}</label>)}
        <small>{hint.split(/(\bB\b)/).map((part,i) =>
          part === 'B' ? <strong key={i}>{part}</strong> : part)}</small>
      </fieldset>;
}

function CommandOsPanel({model,ready}) {
  const [confirm,setConfirm] = useState(null);
  const t=modernText;
  const compact=useCompactDriveWindow();
  const active=['starting','waiting','linked'].includes(model.state);
  const musicLabel=CommandI18n.message('pair.4d926d299386');
  const messages={
    starting:CommandI18n.message('pair.77d1f5839c9e'),
    waiting:CommandI18n.message('pair.ba3d9bf9e91f'),
    linked:CommandI18n.message('pair.970aedaea4a2'),
    lost:CommandI18n.message('pair.8cbff6e49b0c'),
    error:CommandI18n.message('pair.c78f9cb20012'),
  };
  const linked=model.state==='linked';
  const page=linked && ({1:'studio',2:'radio',3:'radio',4:'pcm',6:'pcm'})[model.studioView] || 'os';
  const sectionName={
    os:CommandI18n.message('pair.f21a12189cb6'),studio:t('Musikstudio','Music Studio'),
    radio:t('Weltradio','World Radio'),pcm:'PCM/REU',
  }[page];
  return <section className="command-os-panel" aria-label="Command OS">
    <details className="studio-os-details" open={!compact||active}>
      <summary aria-label="Command OS" aria-describedby="studio-caption">
        <img className="neon-title" src={'assets/neon-'+page+'.png'} alt={sectionName}/>
        <span className="studio-caption" id="studio-caption" data-linked={linked}>
          {linked ? <span role="status"><span>{messages.linked}</span>
            {model.studioView!==null&&model.studioView!==5&&<span className="studio-section">{sectionName}</span>}
          </span> : CommandI18n.message('pair.94737e83b0e0')}
        </span>
        <span className="studio-chevron" aria-hidden="true"/>
      </summary>
      <div className="device-inline-actions studio-actions">
        {!active && <WorkspaceButton icon="play" primary disabled={!ready} onClick={event=>setConfirm({
          opener:event.currentTarget, buttonLabel:CommandI18n.message('pair.0da3bec33e93'),
          message:CommandI18n.message('pair.623c5cccbb7d'),
        })}>{CommandI18n.message('pair.0da3bec33e93')}</WorkspaceButton>}
        {(!active||model.state==='linked'&&model.studioView===0)&&<WorkspaceButton icon="music" aria-label={musicLabel} title={musicLabel} disabled={!ready} onClick={event=>{
          if(active){model.enter();return;}
          setConfirm({music:true,opener:event.currentTarget,buttonLabel:musicLabel,
            message:CommandI18n.message('pair.6b36ab9d8164')});
        }}>{t('Musikstudio öffnen','Open Music Studio')}</WorkspaceButton>}
        {active ? <WorkspaceButton icon="close" onClick={model.stop}>{CommandI18n.message('pair.9904c5a7503a')}</WorkspaceButton> :
          <WorkspaceButton icon="device" disabled={!ready} onClick={()=>model.start(false)}>{CommandI18n.message('pair.6477020affea')}</WorkspaceButton>}
        <WorkspaceButton icon="save" onClick={exportCommandOs}>{CommandI18n.message('pair.a81280666815')}</WorkspaceButton>
      </div>
      <StudioRadioStatus profile={model.radioProfile}/>
      <StudioLightZones model={model}/>
      {model.lightError&&<div role="status">{CommandI18n.message('pair.bdf73c0d4214')} · {model.lightError}</div>}
      {(!linked&&messages[model.state]||!ready||model.detail)&&<div className="command-os-status" role="status">
        {!linked&&(messages[model.state] || (!ready?CommandI18n.message('pair.2e1e5bb1a4fd'):''))} {model.detail}
      </div>}
    </details>
    {confirm && <DeviceConfirmation action={confirm} available={ready && !active}
      onCancel={()=>setConfirm(null)} onConfirm={()=>{setConfirm(null); model.start(true,confirm.music);}}/>}
  </section>;
}
