const LIGHT_CASE_CATEGORY='LED Strip Settings';
const LIGHT_KEY_CATEGORY='Keyboard Lighting';

function emptyLightZone(){
  return {values:{},choices:{},range:{},ready:false,loading:false,saving:false,error:'',notice:''};
}
function lightFieldLabel(key){
  const names={
    mode:['Modus','Mode'],music:['Musikerkennung','Music detection'],pattern:['Muster','Pattern'],
    brightness:['Helligkeit','Brightness'],color:['Farbe','Color'],tint:['Farbton','Tint']
  };
  return modernText(...names[key]);
}
function lightZoneName(category){
  return category===LIGHT_CASE_CATEGORY?CommandI18n.message('pair.a4ec40798e63'):CommandI18n.message('pair.f8071646270b');
}
function parseLightFields(fields,metadata){
  const values={},choices={},range={};
  for(const [key,item] of Object.entries(LED_ITEMS)){
    const field=fields?.[item],details=metadata[item];
    const current=field&&typeof field==='object'?(field.current??field.value):field;
    if(current==null||current==='')continue;
    if(key==='brightness'){
      if(!Number.isFinite(Number(current)))continue;
      values[key]=Number(current);
      const min=Number(field?.min??details?.min),max=Number(field?.max??details?.max);
      range.brightness=Number.isInteger(min)&&Number.isInteger(max)&&min<=max?{min,max}:{min:1,max:31};
    }else{
      values[key]=String(current);
      const options=field?.values??details?.values;
      if(Array.isArray(options))choices[key]=options.map(String);
    }
  }
  return {values,choices,range};
}
function lightZoneMatches(zone,expected){
  return zone.ready&&Object.entries(expected).every(([key,value])=>zone.values[key]===value);
}
function unsupportedLightField(zone,expected){
  return Object.entries(expected).find(([key,value])=>{
    if(!Object.hasOwn(zone.values,key))return true;
    if(zone.choices[key]&&!zone.choices[key].includes(String(value)))return true;
    const bounds=zone.range[key];
    return bounds&&(!Number.isInteger(value)||value<bounds.min||value>bounds.max);
  })?.[0];
}

function useLightStudioController({host,password,activePage,request,restSupported,busy,connectionEpoch,ledReads,ledWriteLock,setLedWriting}){
  const [caseLed,setCaseLed]=useState(emptyLightZone),[keyboardLed,setKeyboardLed]=useState(emptyLightZone);
  const [scene,setScene]=useState({kind:'idle',text:''});
  const [ledPresetBank,setLedPresetBank]=useState(()=>{
    const bank=Number(appLocalStorage.getItem('c64u-led-preset-bank'));
    return [1,2,3].includes(bank)?bank:1;
  });
  const endpoint=React.useMemo(()=>({metadata:new Map()}),[host,password]);
  const activeEndpoint=useRef(null);
  React.useLayoutEffect(()=>{
    activeEndpoint.current=endpoint;
    setCaseLed(emptyLightZone());setKeyboardLed(emptyLightZone());setScene({kind:'idle',text:''});
    ledWriteLock.current=false;setLedWriting(false);
    return ()=>{activeEndpoint.current=null;};
  },[endpoint]);

  const online=restSupported();
  useEffect(()=>{
    if(online)return;
    setCaseLed(emptyLightZone());setKeyboardLed(emptyLightZone());setScene({kind:'idle',text:''});
  },[online]);
  const matches=p=>lightZoneMatches(caseLed,p.case)&&lightZoneMatches(keyboardLed,p.keyboard);
  const chosen=scene.name&&LED_PRESETS.find(p=>p.name===scene.name&&matches(p));
  const activeLedPreset=online?(chosen||LED_PRESETS.find(matches))?.name||'':'';
  const lightSceneStatus=scene.kind==='success'&&scene.name!==activeLedPreset?{kind:'idle',text:''}:scene;
  const current=epoch=>activeEndpoint.current===endpoint&&connectionEpoch.current===epoch;
  function stale(){return new Error(CommandI18n.message('pair.4c626b1b02fe'));}
  function assertCurrent(epoch){if(!current(epoch))throw stale();}

  async function fetchLightZone(category,epoch){
    const route='/v1/configs/'+encodeURIComponent(category);
    const data=await request(route);
    assertCurrent(epoch);
    const fields=data?.[category];
    if(!fields||typeof fields!=='object'||!Object.hasOwn(fields,LED_ITEMS.mode)){
      throw Error(CommandI18n.message('pair.cfa7b11c9703'));
    }
    // The category lists current values. Some firmware versions put enumerations
    // and numeric bounds only in the individual field responses.
    let metadata=endpoint.metadata.get(category);
    if(!metadata&&activePage==='light'){
      metadata={};
      await Promise.all(Object.entries(LED_ITEMS).map(async ([key,item])=>{
        const field=fields[item];
        if(field==null||Array.isArray(field.values)||(key==='brightness'&&field.min!=null&&field.max!=null))return;
        const detail=await request(route+'/'+encodeURIComponent(item)).catch(()=>null);
        if(detail?.[category]?.[item])metadata[item]=detail[category][item];
      }));
      assertCurrent(epoch);
      endpoint.metadata.set(category,metadata);
    }
    const parsed=parseLightFields(fields,metadata||{});
    if(!Object.hasOwn(parsed.values,'mode'))throw Error(CommandI18n.message('pair.74c4fb672582'));
    return parsed;
  }
  function readLed(category,setLed,{announce=false}={}){
    const epoch=connectionEpoch.current,readKey=epoch+':'+category;
    const previous=ledReads.current.get(readKey);
    if(previous&&previous.endpoint===endpoint)return previous.promise;
    const entry={endpoint};
    entry.promise=(async()=>{
      setLed(old=>({...old,loading:true,error:'',notice:''}));
      try{
        const next=await fetchLightZone(category,epoch);
        assertCurrent(epoch);
        setLed(old=>({...old,...next,ready:true,loading:false,error:'',notice:announce?CommandI18n.message('pair.775bb0e037c1'):''}));
        return next;
      }catch(error){
        if(current(epoch))setLed(old=>({...emptyLightZone(),saving:old.saving,error:CommandI18n.error(error.message)}));
        return null;
      }finally{if(ledReads.current.get(readKey)===entry)ledReads.current.delete(readKey);}
    })();
    ledReads.current.set(readKey,entry);
    return entry.promise;
  }
  const readCaseLed=(announce=true)=>readLed(LIGHT_CASE_CATEGORY,setCaseLed,{announce}).then(Boolean);
  const readKeyboardLed=(announce=true)=>readLed(LIGHT_KEY_CATEGORY,setKeyboardLed,{announce}).then(Boolean);
  useEffect(()=>{
    if(activePage!=='light')return;
    const readVisible=()=>{
      if(!document.hidden&&restSupported()&&!ledWriteLock.current){
        void readCaseLed(false);void readKeyboardLed(false);
      }
    };
    readVisible();
    window.addEventListener('focus',readVisible);
    return ()=>window.removeEventListener('focus',readVisible);
  },[activePage,endpoint,online]);

  function checkZone(zone,expected){
    if(!zone.ready)throw Error(CommandI18n.message('pair.96b5e295de0c'));
    const key=unsupportedLightField(zone,expected);
    if(key)throw Error(lightFieldLabel(key)+CommandI18n.message('pair.8c361fb3df6d'));
  }
  async function sendValues(category,setLed,zone,expected,epoch){
    let sent=false,readBack=false;
    setLed(old=>({...old,saving:true,error:'',notice:''}));
    try{
      // Write only from current, complete observations. Do not race a concurrent refresh.
      const pending=ledReads.current.get(epoch+':'+category);
      if(pending?.endpoint===endpoint){
        const observed=await pending.promise;
        assertCurrent(epoch);
        zone=observed?{...observed,ready:true}:emptyLightZone();
      }
      checkZone(zone,expected);
      for(const [key,value] of Object.entries(expected)){
        assertCurrent(epoch);
        if(zone.values[key]===value)continue;
        sent=true;
        await request('/v1/configs/'+encodeURIComponent(category)+'/'+encodeURIComponent(LED_ITEMS[key])+'?value='+encodeURIComponent(value),{method:'PUT'});
      }
      assertCurrent(epoch);
      readBack=true;
      const verified=await readLed(category,setLed);
      assertCurrent(epoch);
      if(!verified||!lightZoneMatches({...verified,ready:true},expected)){
        throw Error(CommandI18n.message('pair.e24154652d30'));
      }
      setLed(old=>({...old,notice:CommandI18n.message('pair.163287867238')}));
    }catch(error){
      if(current(epoch)){
        // A rejected multi-field change may already have applied earlier fields.
        if(sent&&!readBack)await readLed(category,setLed);
        if(current(epoch))setLed(old=>({...old,error:CommandI18n.error(error.message),notice:''}));
      }
      throw error;
    }finally{if(current(epoch))setLed(old=>({...old,saving:false}));}
  }
  function acquire(){
    if(activeEndpoint.current!==endpoint||busy||!restSupported()||ledWriteLock.current)return null;
    const operation={epoch:connectionEpoch.current};
    ledWriteLock.current=operation;setLedWriting(true);
    return operation;
  }
  function release(operation){
    if(ledWriteLock.current===operation){ledWriteLock.current=false;setLedWriting(false);}
  }
  async function writeLed(category,setLed,key,value){
    const operation=acquire();if(!operation)return;
    try{
      setScene({kind:'idle',text:''});
      await sendValues(category,setLed,category===LIGHT_CASE_CATEGORY?caseLed:keyboardLed,{[key]:value},operation.epoch);
    }catch{/* The selected zone displays the device error. */}
    finally{release(operation);}
  }
  async function applyLedPreset(preset){
    const operation=acquire();if(!operation)return;
    const zones=[[LIGHT_CASE_CATEGORY,caseLed,setCaseLed,preset.case],[LIGHT_KEY_CATEGORY,keyboardLed,setKeyboardLed,preset.keyboard]];
    let confirmed=0,category='';
    try{
      setScene({kind:'pending',text:CommandI18n.message('pair.7ea75224a101')});
      // Check both zones before sending anything to either zone.
      for(const [name,zone,,values] of zones){category=name;checkZone(zone,values);}
      for(const [name,zone,setLed,values] of zones){
        assertCurrent(operation.epoch);category=name;
        await sendValues(name,setLed,zone,values,operation.epoch);confirmed++;
      }
      assertCurrent(operation.epoch);
      setScene({kind:'success',name:preset.name,text:lightSceneName(preset)+CommandI18n.message('pair.0dca9ad7f3ce')});
    }catch(error){
      if(current(operation.epoch))setScene({kind:'error',text:(confirmed?CommandI18n.message('pair.6e429d550f6d'):'')+lightZoneName(category)+': '+error.message});
    }finally{release(operation);}
  }
  return {caseLed,setCaseLed,keyboardLed,setKeyboardLed,readCaseLed,readKeyboardLed,writeLed,applyLedPreset,
    ledPresetBank,setLedPresetBank,activeLedPreset,lightSceneStatus};
}
