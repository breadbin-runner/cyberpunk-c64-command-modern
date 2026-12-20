/* CMOS v1 navigation and Music Studio v2/v3 share the same request/receipt bytes.
   Keep polling during a transfer so leaving its C64 screen cancels that work. */
function createStudioSampleSource() {
  let snapshot={sample:null,message:''};
  const events=new EventTarget();
  function subscribe(listener) {
    events.addEventListener('change',listener);
    return ()=>events.removeEventListener('change',listener);
  }
  return {
    getSnapshot:()=>snapshot,subscribe,
    publish(sample,message='') {
      if(snapshot.sample===sample && snapshot.message===message)return;
      snapshot={sample,message};events.dispatchEvent(new Event('change'));
    },
    wait(signal) {
      signal.throwIfAborted();
      if(snapshot.sample)return Promise.resolve(snapshot.sample);
      return new Promise((resolve,reject)=>{
        const unsubscribe=subscribe(()=>{
          if(snapshot.sample){cleanup();resolve(snapshot.sample);}
        });
        function aborted(){cleanup();reject(signal.reason);}
        function cleanup(){unsubscribe();signal.removeEventListener('abort',aborted);}
        signal.addEventListener('abort',aborted,{once:true});
      });
    }
  };
}
function isMusicOs(bytes) {
  return bytes.length>=14 && [67,77,79,83].every((v,i)=>bytes[i]===v) && [2,3,4].includes(bytes[4]);
}
function createCommandOsLink({run,read,reply,open,status,view=()=>{},keepAlive,writeProgress,lighting=()=>{},interval=550,timeout=15000}) {
  let active;
  function clearRequest(session) {
    session.request?.abort.abort();
    session.request=null;
  }
  function stop(state='stopped',detail='') {
    if(active) {
      clearRequest(active);
      active.abort.abort();
      clearTimeout(active.timer);
      active=undefined;
    }
    lighting(false);view(null);status(state,detail);
  }
  function beginRequest(session,id,seq,parameter) {
    clearRequest(session);
    const request={id,seq,abort:new AbortController(),done:false,lastPing:0,ping:0};
    session.request=request;
    const finish=result=>{if(!request.abort.signal.aborted){request.result=result;request.done=true;}};
    try {
      const reportProgress=id===8 && parameter===67 && writeProgress
        ? (sent,total)=>{if(total>0)request.percent=Math.min(99,Math.floor(100*sent/total));}
        : undefined;
      if(reportProgress)reportProgress(0,1);
      const result=open(id,request.abort.signal,parameter,reportProgress);
      if(result&&typeof result.then==='function')result.then(finish,()=>finish(3));
      else finish(result);
    } catch {finish(3);}
    return request;
  }
  async function poll(session) {
    if(session!==active)return;
    try {
      const bytes=await read(session.abort.signal);
      if(session!==active)return;
      const valid=bytes.length>=10 && bytes[0]===67 && bytes[1]===77 && bytes[2]===79 && bytes[3]===83 &&
        (bytes[4]===1 || isMusicOs(bytes));
      if(!valid&&session.live)return stop('lost');
      if(valid && bytes[8]!==session.beat) {
        const advanced=session.beat!==undefined;
        session.beat=bytes[8];
        if(advanced) {
          session.lastSeen=Date.now();
          if(!session.live){session.live=true;status('linked');}
          const id=bytes[5],seq=bytes[6],extended=isMusicOs(bytes);
          session.music=extended;view(extended?bytes[11]:null,extended&&bytes[11]===4&&!id?bytes[12]:0,bytes[4]>=3);
          lighting(bytes[4]===4 && [1,2,3,4,6].includes(bytes[11]));
          if(!id || session.request&&(session.request.seq!==seq||session.request.id!==id))clearRequest(session);
          if(id>=1 && id<=(bytes[4]===4?10:bytes[4]===3?8:extended?7:4) && seq && seq!==bytes[7] && seq!==bytes[9]) {
            const req=session.request||beginRequest(session,id,seq,bytes[12]);
            if(!req.done && req.percent!==undefined && req.percent!==req.shown){
              const value=req.percent;
              await writeProgress(value,req.abort.signal);
              req.shown=value;
            }
            if(req.done)await reply(seq,req.result,bytes[9]===255,session.abort.signal);
            else if((id>=6||id===5&&bytes[12]===126)&&keepAlive&&Date.now()-req.lastPing>2000){
              req.lastPing=Date.now();req.ping=req.ping%254+1;
              await keepAlive(req.ping,req.abort.signal);
            }
          }
        }
      }
      session.error='';
    } catch(error) {
      if(session!==active)return;
      session.error=error.message;
    }
    if(session!==active)return;
    if(Date.now()-session.lastSeen>=timeout)return stop('lost',session.error);
    session.timer=setTimeout(()=>poll(session),interval);
  }
  async function start(program) {
    if(active)return;
    const session={abort:new AbortController()};
    active=session;
    try{
      if(program){status('starting');await run(program,session.abort.signal);if(session!==active)return;}
      status('waiting');session.lastSeen=Date.now();void poll(session);
    }catch(error){if(session===active)stop('error',error.message);}
  }
  async function sendScreenCommand(write,screen,canSend) {
    const session=active;
    if(!session?.live)return false;
    const bytes=await read(session.abort.signal);
    if(session!==active||!isMusicOs(bytes)||bytes[11]!==screen||!canSend(bytes))return false;
    await write(session.abort.signal);
    return true;
  }
  const enterMusic=write=>sendScreenCommand(write,0,()=>true);
  const loadMusic=write=>sendScreenCommand(write,4,bytes=>[64,66].includes(bytes[12])&&!bytes[5]);
  // Check for a resident OS before the standalone player replaces C64 memory.
  async function attachMusicIfRunning(signal) {
    if(active)return !active.live||active.music;
    const first=await read(signal);
    if(!isMusicOs(first))return false;
    await new Promise(resolve=>setTimeout(resolve,150));
    signal.throwIfAborted();
    const next=await read(signal);
    if(!isMusicOs(next)||first[8]===next[8])return false;
    await start(null);
    return true;
  }
  async function startPcm({program,confirmed,press,load,signal,errors}) {
    if(!await attachMusicIfRunning(signal)){
      if(!confirmed)return 'confirm';
      signal.throwIfAborted();
      if(active)stop();
      await start(program());
    }
    const session=active;
    if(!session)throw Error(errors.link);
    const operation=AbortSignal.any([signal,session.abort.signal]);
    async function waitFor(match,timeout=15000){
      const until=Date.now()+timeout;
      do{
        operation.throwIfAborted();
        const mail=await read(operation);
        if(session.live){
          if(!isMusicOs(mail)||mail[4]<3)throw Error(errors.link);
          if(match(mail))return mail;
        }
        await new Promise(resolve=>setTimeout(resolve,150));
      }while(Date.now()<until);
      throw Error(errors.timeout);
    }
    let mail=await waitFor(()=>true);
    if(mail[11]===0 && !mail[5]){
      if(!await enterMusic(s=>load(1,s)))throw Error(errors.screen);
      mail=await waitFor(m=>m[11]!==0);
    }
    if(mail[11]===1 && !mail[5]){
      await press('2',operation);
      mail=await waitFor(m=>m[11]!==1);
    }
    if(mail[11]!==4)throw Error(errors.screen);
    mail=await waitFor(m=>{
      if(m[11]!==4)throw Error(errors.screen);
      return !m[5]&&[64,66].includes(m[12]);
    });
    const previous=mail[6];
    if(!await loadMusic(()=>load(65,operation)))throw Error(errors.screen);
    await waitFor(m=>{
      if(m[11]!==4)throw Error(errors.screen);
      if(m[6]===previous)return false;
      if(m[9]===m[6])throw Error(errors.load);
      if(m[5])return false;
      if(m[12]===64)throw Error(errors.load);
      return m[7]===m[6]&&m[12]===66;
    },180000);
    await press(' ',operation);
    await waitFor(m=>m[11]===6);
    return 'playing';
  }
  async function refreshStationColors(write) {
    const session=active;
    if(!session?.live)return;
    const mail=await read(session.abort.signal);
    if(session===active&&isMusicOs(mail)&&mail[4]===4&&[2,3].includes(mail[11])&&[127,128].includes(mail[12])&&!mail[5])
      await write(session.abort.signal,mail[12]);
  }
  function atRadioMenu(){
    return sendScreenCommand(()=>{},2,bytes=>!bytes[5]);
  }
  return {start,stop,startPcm,enterMusic,loadMusic,attachMusicIfRunning,refreshStationColors,atRadioMenu};
}
// Configure each visit once. A slow firmware request may finish after F7 or
// after another zone was chosen. Only arm a PRG that is still in the studio.
function createStudioLightLink({acquire,release,read,write,notify}) {
  let wanted=0,revision=0,lease=null,armed=0,failure='',work=Promise.resolve();
  function setZones(mask) {
    if(mask===wanted)return work;
    wanted=mask;armed=0;failure='';
    const generation=++revision;
    work=work.then(async()=>{
      if(generation!==revision)return;
      if(lease){
        await drop();
      }
      notify('');
      if(!mask||generation!==revision)return;
      const result=await acquire(mask);
      if(!result?.ok)throw Error(result?.error||'Programmatic lighting unavailable.');
      lease=result;
      if(generation!==revision)return;
      const mail=await read();
      if(generation!==revision)return;
      if(!isMusicOs(mail)||mail[4]!==4||![1,2,3,4,6].includes(mail[11])){
        await drop();
        return;
      }
      await write('c013',Uint8Array.of(result.caseIntensity,result.keyboardIntensity));
      if(generation===revision){
        await write('c010',Uint8Array.of(result.mask));
        if(generation===revision)armed=result.mask;
      }
    }).catch(async error=>{
      if(lease)await drop().catch(()=>{});
      if(generation===revision){failure=error.message;notify(failure);}
    });
    return work;
  }
  async function drop(){
    const result=await release(lease.sessionId);
    if(!result?.ok)throw Error(result?.error||'Could not restore studio lighting.');
    lease=null;
  }
  return {setZones, readiness:()=>({armed,failure})};
}
if (typeof module !== 'undefined' && module.exports) module.exports = {createCommandOsLink,createStudioSampleSource,createStudioLightLink};
