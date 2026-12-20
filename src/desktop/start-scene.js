(function launchController(){
  'use strict';
  const scene=document.getElementById('c64-start-fallback'),root=document.getElementById('root');
  const skip=scene.querySelector('.launch-skip'),reload=scene.querySelector('.launch-reload');
  const message=scene.querySelector('output');
  let ready=false,skipped=false,replay=false,failed=false,timer,slow,origin=performance.now(),returnTo=null;
  const system=window.matchMedia('(prefers-reduced-motion: reduce)');
  function german(){return window.CommandI18n?.language==='de';}
  const label=(de,en)=>window.CommandI18n?.pair(de,en,german()?'de':'en')??(german()?de:en);
  function still(){
    if(system.matches)return true;
    try{return localStorage.getItem('c64-command-motion')==='off'||JSON.parse(localStorage.getItem('c64-command-preferences')||'{}').reducedMotion===true;}
    catch{return false;}
  }
  function draw(state){
    scene.dataset.state=state;
    skip.firstElementChild.textContent=label('Überspringen','Skip');
    reload.textContent=label('Erneut laden','Reload');
    message.textContent=state==='loading'?label('App wird geöffnet …','Opening app …'):label('Bereit','Ready');
  }
  function end(){
    clearTimeout(timer);clearTimeout(slow);
    scene.remove();root.inert=Boolean(document.querySelector('[data-setup-overlay="true"]'));
    if(returnTo?.isConnected)returnTo.focus({preventScroll:true});
    else document.querySelector('.cx-fr-content h2')?.focus({preventScroll:true});
    returnTo=null;
  }
  function dismiss(){
    if(!scene.isConnected||failed)return;
    skipped=true;
    if(ready)end();
  }
  function schedule(){
    clearTimeout(timer);
    if(skipped||(!replay&&still())){end();return;}
    const hold=replay?2350:1800;
    timer=setTimeout(()=>{
      if(scene.dataset.motion==='off'){end();return;}
      scene.classList.add('is-leaving');timer=setTimeout(end,180);
    },Math.max(0,hold-(performance.now()-origin)));
  }
  function showError(text){
    if(!scene.isConnected||ready)return;
    failed=true;clearTimeout(slow);clearTimeout(timer);scene.dataset.state='error';scene.dataset.motion='off';
    message.textContent=label('Start fehlgeschlagen','Startup failed')+' · '+text;
    skip.hidden=true;reload.hidden=false;
  }
  scene.dataset.motion=still()?'off':'on';
  draw('loading');root.inert=true;
  skip.addEventListener('click',dismiss);reload.addEventListener('click',()=>location.reload());
  document.addEventListener('keydown',event=>{
    if(!scene.isConnected||failed)return;
    if(['Escape','Enter',' '].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();dismiss();}
    else if(event.key==='Tab'){event.preventDefault();skip.focus();}
  },true);
  scene.addEventListener('click',event=>{if(!event.target.closest('button'))dismiss();});
  system.addEventListener('change',()=>{if(scene.isConnected&&still()){scene.dataset.motion='off';if(ready&&!replay)end();}});
  window.addEventListener('error',event=>{
    if(event.target instanceof HTMLScriptElement)showError(label('Programmdatei konnte nicht geladen werden.','An application file could not be loaded.'));
    else if(event.message)showError(event.message);
  },true);
  window.addEventListener('unhandledrejection',event=>showError(event.reason?.message||label('Initialisierung fehlgeschlagen.','Initialization failed.')));
  slow=setTimeout(()=>{if(!ready&&!failed){message.textContent=label('Die App wird noch geladen.','The app is still loading.');reload.hidden=false;}},15000);
  window.CommandStartup=Object.freeze({
    dismiss,
    ready(){
      if(ready||failed)return;
      ready=true;clearTimeout(slow);reload.hidden=true;draw('ready');schedule();
    },
    preview(trigger,motion){
      if(!ready||failed||scene.isConnected)return;
      replay=true;skipped=false;origin=performance.now();returnTo=trigger||document.activeElement;
      scene.classList.remove('is-leaving');
      scene.dataset.motion=(motion?system.matches||motion==='off':still())?'off':'on';
      draw('ready');document.body.appendChild(scene);root.inert=true;skip.focus({preventScroll:true});schedule();
    }
  });
})();
