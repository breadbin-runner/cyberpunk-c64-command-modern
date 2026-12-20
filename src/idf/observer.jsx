// Same two immutable ROM atlases used by Directory Art. Get the masks once
// at activation, then transfer a single packed copy per sample to a worker.
async function flipBanks(){
  return Promise.all([false,true].map(async lower=>{
    const canvas=await C64DirectoryGlyphs.atlas(lower);
    const rgba=canvas.getContext('2d').getImageData(0,0,128,128).data;
    return Uint8Array.from({length:16384},(_,i)=>+(rgba[i*4+3]>0));
  }));
}
function useFlipObserver({enabled,observer,session,state,patterns,accept,onLearn,onError}){
  const job=useRef(null),last=useRef(null),incoming=useRef(null),latest=useRef({});
  latest.current={accept,onLearn,onError,patterns};
  function fresh(){
    const s=session.current,f=last.current;
    return !!(state.current?.valid&&s&&!s.stopping&&!s.failed&&!s.space&&
      f&&f.s===s&&performance.now()-f.now<390&&Date.now()-f.stamp<720&&
      !document.hidden&&!document.querySelector('dialog.uc-dialog[open],.device-key-dialog[open]'));
  }
  React.useLayoutEffect(()=>{
    if(!enabled)return;
    let closed=false,worker,started=false,inFlight=false,seq=0,next=0,lastCount=-1,lastNumber=-1;
    const shutdown=()=>{
      closed=true;observer.current=null;last.current=null;incoming.current=null;job.current=null;
      worker?.terminate();
    };
    const fail=()=>{if(!closed){shutdown();latest.current.onError();}};
    try{worker=new Worker('idf-worker.js',{name:'Disk Flip OCR'});}catch{fail();return;}
    worker.onerror=fail;
    worker.onmessage=({data})=>{
      if(closed)return;
      if(data.kind==='error'){fail();return;}
      if(data.kind==='init'){started=true;return;}
      if(data.kind==='learn'){latest.current.onLearn(data);return;}
      inFlight=false;
      const frame=incoming.current;
      if(!frame||data.seq!==frame.seq||!fresh()||performance.now()-frame.now>450)return;
      latest.current.accept(data,frame.now);
    };
    flipBanks().then(banks=>{if(!closed)worker.postMessage({kind:'init',banks});}).catch(fail);
    observer.current=(frame,s,now)=>{
      if(!state.current?.valid||frame.composite||!Number.isFinite(frame.receivedAt)||
        Date.now()-frame.receivedAt>600||frame.receivedAt>Date.now()+100||
        !Number.isInteger(frame.count)||frame.count<=lastCount||!Number.isInteger(frame.number)||lastNumber===frame.number)return;
      lastCount=frame.count;lastNumber=frame.number;
      last.current={s,now,stamp:frame.receivedAt};
      if(!started||inFlight||now<next||!fresh())return;
      next=now+320;inFlight=true;
      try{
        const bytes=new Uint8Array(frame.bytes);
        incoming.current={seq:++seq,now};
        worker.postMessage({kind:'scan',seq,bytes,h:frame.height,patterns:latest.current.patterns},[bytes.buffer]);
      }catch{fail();}
    };
    job.current=(box,frame)=>{
      if(!started||!fresh()||!frame)return false;
      const bytes=new Uint8Array(frame.bytes);
      worker.postMessage({kind:'learn',box,h:frame.height,bytes},[bytes.buffer]);
      return true;
    };
    return shutdown;
  },[enabled]);
  return {fresh,learn:(box,frame)=>job.current?.(box,frame)};
}

// The binding key covers this set and Ultimate. Remote items survive reimport
// by path. Local images use their reconciled Disk Flip identity, never basename.
function flipStorage(model,deviceId){
  const keyOf=item=>item.source==='ultimate'?[item.host,item.path]:[item.id,item.name,item.bytes?.length];
  const key='modern-idf-1/'+JSON.stringify([deviceId,model.name,model.items.map(keyOf)]);
  const empty={patterns:[],bindings:{}};
  const get=()=>{
    try{
      const data=JSON.parse(appLocalStorage.getItem(key));
      if(data&&Array.isArray(data.patterns)&&data.bindings&&typeof data.bindings==='object')
        return {patterns:data.patterns.filter(p=>p&&typeof p.id==='string'&&/^[a-f0-9]{384}$/.test(p.bits)&&Number.isInteger(p.to)).slice(0,12),bindings:data.bindings};
    }catch{}
    return empty;
  };
  return {get,save:data=>appLocalStorage.setItem(key,JSON.stringify(data))};
}
