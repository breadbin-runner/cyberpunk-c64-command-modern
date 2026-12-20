'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {checkCompactDecision}=require('./compact-decision-layout.cjs');

async function openRadio(browser,language){
  const page=await browser.newPage({viewport:{width:720,height:480},deviceScaleFactor:1.25});
  page.setDefaultTimeout(6500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(language=>{
    localStorage.setItem('c64-command-setup-done','1');
    localStorage.setItem('c64-command-language',language);
    localStorage.setItem('c64-command-motion','off');
    localStorage.setItem('c64-command-preferences',JSON.stringify({startPage:'radio',autoConnect:false,reducedMotion:true}));
    localStorage.setItem('c64u-host','studio.local');
    localStorage.setItem('c64tool-ultimate-enabled','true');
    const changes=[{category:'C64',key:'REU Size',before:'2 MB',after:'16 MB'}];
    const configs={
      'C64 and Cartridge Settings':{'Command Interface':'Enabled','RAM Expansion Unit':'Enabled','REU Size':'16 MB','Map Ultimate Audio $DF20-DFFF':'Enabled'},
      'Audio Mixer':{'Vol Sampler L':'0 dB','Vol Sampler R':'0 dB','Vol Master':'0 dB'},
      'Network Settings':{'Ultimate DMA Service':'Enabled'}
    };
    const state=window.radioTest={calls:[],manual:false,session:false,changes,missing:[],lastOutcome:null};
    const status=()=>({ok:true,autoActive:state.session,autoPending:!!state.autoPending,pending:state.manual||state.autoPending,origin:'http://studio.local',changes:state.manual?changes:[],lastOutcome:state.lastOutcome});
    window.c64Desktop={platform:'darwin',designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},cancel:()=>{},syncRadioPassword:()=>{},
      request:async(_id,r)=>{
        const route=decodeURIComponent(new URL(r.url).pathname);
        let body={errors:[]};
        if(route==='/v1/configs'){
          state.calls.push('preflight');
          body.categories=state.fail==='preflight'?[]:Object.keys(configs);
        }else if(route.startsWith('/v1/configs/')){
          const k=route.slice('/v1/configs/'.length);body[k]=configs[k];
        }else if(route==='/v1/runners:run_prg'){
          state.calls.push('run');
          if(state.fail==='run')body.errors=['Upload failed'];
        }
        return {ok:true,status:200,headers:{'content-type':'application/json'},body:new TextEncoder().encode(JSON.stringify(body))};
      },
      radioProgram:async options=>{
        state.calls.push('program');state.launchedOptions=options;
        return state.fail==='program'?{ok:false,error:'PRG failed'}:{ok:true,bytes:[1,8,0,0]};
      },
      radioProfile:async(action,options={})=>{
        if(action==='status')return status();
        state.calls.push(action);
        if(action==='inspect'||action==='inspect-start'){
          const preview={ok:true,missing:state.missing,changes:state.changes,source:options.source,sources:['UltiSID1-A','UltiSID2-A'],approval:'verified',reuseManual:state.manual};
          state.inspected=options;return preview;
        }
        if(action==='apply'&&options.approval==='verified'){state.manual=true;return status();}
        if(action==='restore'){if(state.autoPending)state.autoPending=false;else state.manual=false;return {...status(),restored:1};}
        if(action==='begin'&&options.approval==='verified'){state.lastOutcome=null;return {ok:true,sessionId:'session'};}
        if(action==='launched'&&options.sessionId==='session'){state.session=true;return status();}
        if(action==='stop'||(action==='abort'&&options.sessionId==='session')){
          state.session=false;state.lastOutcome={restored:state.changes.length,preserved:0};return {...status(),...state.lastOutcome};
        }
        return {ok:false,error:'unexpected action '+action};
      }
    };
  },language);
  await page.goto(pathToFileURL(path.join(path.resolve(process.argv[2]||'dist'),'index.html')).href);
  await page.locator('.world-radio').waitFor();
  return {page,radio:page.locator('.world-radio'),errors};
}
async function review(browser){
  const {page,radio,errors}=await openRadio(browser,'de');
  const branch=radio.locator('.wr-profile'),start=radio.getByRole('button',{name:'▶ AUF DEM C64 STARTEN'}),stop=radio.getByRole('button',{name:'Weltradio stoppen'});
  const dialog=page.getByRole('dialog',{name:'Weltradio starten'});
  const calls=()=>page.evaluate(()=>window.radioTest.calls);
  const reset=()=>page.evaluate(()=>{window.radioTest.calls=[];});
  await branch.getByRole('button',{name:'Einstellungen prüfen'}).click();
  await branch.getByText('2 MB → 16 MB',{exact:true}).waitFor();
  assert.deepEqual(await calls(),['inspect']);
  await branch.getByRole('button',{name:'Angezeigte Änderungen anwenden'}).click();
  const restore=branch.getByRole('button',{name:'Vorherige Werte wiederherstellen'});
  await restore.waitFor();
  await radio.locator('#world-radio-output').selectOption('computer');
  await radio.getByRole('button',{name:'Sender anhören'}).waitFor();
  assert.equal(await branch.count(),0);
  await radio.locator('#world-radio-output').selectOption('ultimate');
  await restore.waitFor();
  await radio.getByLabel('Beleuchtung am C64').selectOption('sid');

  await reset();
  await start.click();
  await dialog.getByText('Das manuell vorbereitete Profil bleibt anschließend aktiv.').waitFor();
  await dialog.getByText('2 MB → 16 MB').waitFor();
  await checkCompactDecision(dialog,'weltradio-de');
  assert.deepEqual(await calls(),['inspect-start']);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.activeElement?.classList.contains('wr-start'));
  assert.equal(await dialog.count(),0);
  assert.deepEqual(await calls(),['inspect-start']);

  await reset();
  await start.click();
  await dialog.getByRole('button',{name:'Anwenden und starten'}).click();
  await stop.waitFor();
  assert.deepEqual(await calls(),['inspect-start','begin','preflight','program','run','launched']);
  const options=await page.evaluate(()=>window.radioTest.launchedOptions);
  assert.equal(options.light,true);assert.equal(options.sessionId,'session');
  await radio.getByText(/Am C64:.*wechselt den Sender/).waitFor();
  assert.ok(await radio.locator('#world-radio-quality').isDisabled());
  await stop.click();
  await radio.getByText(/Die vorherigen Einstellungen sind wiederhergestellt/).waitFor();
  await restore.click();
  await branch.getByText('Vorherige Werte wiederhergestellt.',{exact:true}).waitFor();

  await page.evaluate(()=>{window.radioTest.changes=[];});
  await reset();
  await start.click();
  await stop.waitFor();
  assert.equal(await dialog.count(),0);
  assert.equal(await page.evaluate(()=>window.radioTest.calls.filter(action=>action==='begin').length),1);
  await page.evaluate(()=>{window.radioTest.session=false;window.radioTest.lastOutcome={restored:1,preserved:1};});
  await radio.getByText(/Zwischenzeitlich geänderte Werte wurden beibehalten/).waitFor();
  await start.waitFor();

  await page.evaluate(()=>{window.radioTest.session=true;window.radioTest.lastOutcome=null;});
  await stop.waitFor();
  await radio.getByText('Weltradio ist auf dem C64 aktiv.').waitFor();
  await page.evaluate(()=>{window.radioTest.session=false;window.radioTest.autoPending=true;window.radioTest.manual=true;window.radioTest.lastOutcome={error:'Restore interrupted'};});
  await radio.getByRole('button',{name:'Einstellungen wiederherstellen',exact:true}).click();
  await radio.getByText('Die Einstellungen der letzten Radiositzung sind wiederhergestellt.').waitFor();
  await restore.click();
  await branch.getByText('Vorherige Werte wiederhergestellt.',{exact:true}).waitFor();

  for(const fail of ['preflight','program','run']){
    await page.evaluate(fail=>{window.radioTest.fail=fail;window.radioTest.calls=[];},fail);
    await start.click();
    await page.waitForFunction(()=>window.radioTest.calls.includes('abort'));
    await radio.getByRole('alert').waitFor();
    assert.equal((await calls()).at(-1),'abort');
    assert.ok(!(await calls()).includes('launched'));
  }
  await page.evaluate(()=>{window.radioTest.fail=null;window.radioTest.calls=[];window.radioTest.missing=[{category:'LED',key:'LedStrip Mode'}];});
  await start.click();
  await radio.getByRole('alert').filter({hasText:'LED · LedStrip Mode'}).waitFor();
  assert.deepEqual(await calls(),['inspect-start']);
  assert.deepEqual(errors,[]);await page.close();
}

async function reviewProgrammatic(browser){
  const {page,radio,errors}=await openRadio(browser,'de');
  await page.setViewportSize({width:900,height:570});
  const base=require('../../weltradio/stations.json');
  const stations=[...base,{id:'user-qa',name:'QA Extrakanal',genre:'Demo',country:'DE'}].map((s,i)=>({...s,index:i+1}));
  const image=Array.from(require('../../src/radio/radio-catalog.cjs').catalogImage(stations));
  await page.evaluate(({stations,image})=>{
    const state=window.radioTest,bridge=window.c64Desktop;
    state.changes=[];state.writes={};state.mail=new Uint8Array(14);state.zoneCalls=[];state.runs=[];
    bridge.radioCatalog=async()=>({ok:true,stations,image,packs:[],favorites:[]});
    bridge.studioLighting=async(action,options)=>{
      state.zoneCalls.push([action,options.zones]);
      if(state.fail===action)return {ok:false,error:'Lichtzone nicht verfügbar'};
      return {ok:true,mask:options.zones,caseIntensity:16,keyboardIntensity:12,sessionId:'studio-test'};
    };
    const baseRequest=bridge.request,baseProgram=bridge.radioProgram;
    bridge.radioProgram=async options=>{
      if(!options.programmatic)return baseProgram(options);
      state.launchedOptions=options;
      return {ok:true,address:'192.0.2.5',ticket:'1234567890abcdef'};
    };
    bridge.request=async(id,r)=>{
      const url=new URL(r.url),ok=body=>({ok:true,status:200,headers:{},body});
      if(url.pathname==='/v1/runners:run_prg'){
        state.runs.push({name:new Headers(r.headers).get('content-disposition'),bytes:Array.from(new Uint8Array(r.body))});
        if(new Headers(r.headers).get('content-disposition').includes('command-os')){
          state.mail.set([67,77,79,83,4,5,1,0,1,255,0,1,126,0]);
        }
      }
      if(url.pathname==='/v1/machine:readmem'){
        state.mail[8]++;return ok(state.mail.slice());
      }
      if(url.pathname==='/v1/machine:writemem'){
        const addr=url.searchParams.get('address'),bytes=Array.from(new Uint8Array(r.body));
        state.writes[addr]=bytes;
        if(addr==='c007'||addr==='c009'){state.mail[5]=0;state.mail[11]=2;state.mail[12]=127;}
        return ok(JSON.stringify({errors:[]}));
      }
      return baseRequest(id,r);
    };
  },{stations,image});
  const mode=radio.getByLabel('Beleuchtung am C64'),start=radio.locator('.wr-start');
  assert.equal(await mode.inputValue(),'device');
  await start.click();await radio.getByRole('button',{name:'Weltradio stoppen'}).waitFor();
  assert.equal(await page.evaluate(()=>window.radioTest.launchedOptions.light),false);
  assert.deepEqual(await page.evaluate(()=>window.radioTest.zoneCalls),[]);
  await start.click();await radio.getByRole('button',{name:'▶ AUF DEM C64 STARTEN'}).waitFor();
  await mode.selectOption('programmatic');
  assert.ok(await start.isDisabled());
  await radio.getByRole('checkbox',{name:'Gehäuse',exact:true}).check();
  const navigate=async id=>{
    const button=page.locator('.modern-navigation button[data-page="'+id+'"]');
    if(!await button.isVisible())await page.locator('.modern-nav-toggle:visible,.studio-tools-toggle:visible').click();
    await button.click();await page.locator('main[data-workspace="'+id+'"]').waitFor();
  };
  await navigate('remote');
  const device=page.locator('.command-os-panel');
  const details=device.locator('.studio-os-details');
  if(await details.getAttribute('open')===null)await details.locator('summary').click();
  assert.ok(await device.getByLabel('Gehäuse',{exact:true}).isChecked());
  await device.getByLabel('Tastatur',{exact:true}).check();await navigate('radio');
  assert.ok(await radio.getByLabel('Tastatur',{exact:true}).isChecked());
  await radio.locator('.wr-station-select').filter({hasText:'QA Extrakanal'}).click();
  await radio.locator('#world-radio-quality').selectOption('T');
  await radio.getByRole('button',{name:'Violett',exact:true}).click();
  await page.evaluate(()=>{window.radioTest.fail='check';});
  await start.click();await radio.getByRole('alert').filter({hasText:'Lichtzone nicht verfügbar'}).waitFor();
  assert.equal(await page.evaluate(()=>window.radioTest.runs.length),1);
  await page.evaluate(()=>{window.radioTest.fail=null;});
  await start.click();
  const confirm=page.getByRole('dialog',{name:'Sender im C64-Musikstudio starten'});
  await confirm.getByRole('button',{name:'Abbrechen'}).click();
  assert.equal(await page.evaluate(()=>window.radioTest.runs.length),1);
  await start.click();await confirm.getByRole('button',{name:'Anwenden und starten'}).click();
  await radio.getByRole('button',{name:'Weltradio stoppen'}).waitFor();
  const sent=await page.evaluate(()=>({writes:window.radioTest.writes,runs:window.radioTest.runs,zones:window.radioTest.zoneCalls,options:window.radioTest.launchedOptions}));
  assert.deepEqual(sent.writes.c040,[20,84,...Buffer.from('1234567890abcdef')]);
  assert.deepEqual(sent.writes.c010,[3]);assert.deepEqual(sent.writes.c013,[16,12]);
  assert.deepEqual(sent.writes['8400'],image);
  assert.deepEqual(sent.writes.c0a0.slice(80,84),[1,171,54,255]);
  assert.deepEqual(sent.writes.c007,[1]);
  assert.deepEqual(sent.options,{station:21,quality:'T',light:false,sessionId:'session',programmatic:true});
  assert.equal(sent.runs.length,2);
  assert.ok(sent.runs[1].name.includes('command-os.prg'));
  const original=await require('node:fs/promises').readFile(path.join(__dirname,'../../assets/command-os/command-os.prg'));
  const patched=Buffer.from(original);patched[patched.indexOf(Buffer.from('9907\0'))]=50;
  assert.ok(Buffer.from(sent.runs[1].bytes).equals(patched));
  await start.click();
  await page.waitForFunction(()=>window.radioTest.zoneCalls.some(([action])=>action==='release'));
  // A failure after a successful preflight must not let the C64 tune or keep a radio reservation.
  await page.evaluate(()=>{window.radioTest.fail='acquire';window.radioTest.writes={};window.radioTest.calls=[];});
  await start.click();await confirm.getByRole('button',{name:'Anwenden und starten'}).click();
  await page.waitForFunction(()=>window.radioTest.calls.includes('abort'));
  assert.ok(!(await page.evaluate(()=>window.radioTest.writes)).c007);
  assert.ok(!(await page.evaluate(()=>window.radioTest.calls)).includes('launched'));
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS three radio routes, bidirectional zone sync, custom station/color, studio PRG, approval, unavailable zones and rollback');
}

async function reviewStationForm(browser,language){
  const {page,errors}=await openRadio(browser,language);
  const de=language==='de';
  const base=require('../../weltradio/stations.json');
  await page.evaluate(stations=>{
    const library={ok:true,stations:stations.map((s,i)=>({...s,index:i+1})),packs:[],favorites:[]};
    window.radioTest.additions=[];
    window.c64Desktop.radioCatalog=async(action,{stations})=>{
      if(action==='add'){
        window.radioTest.additions.push(stations);
        const additions=stations.map(s=>({...s,custom:true,id:s.id||s.name,index:library.stations.length+1}));
        library.stations=library.stations.concat(additions);
      }
      return {...library};
    };
    window.dispatchEvent(new CustomEvent('radio-library-change',{detail:library}));
  },base);
  const discovery=page.locator('.wr-discovery');
  await discovery.locator(':scope > summary').click();
  await discovery.locator('.wr-pack:last-of-type > summary').click();
  const form=discovery.locator('form'), toggle=form.getByRole('switch');
  const picker=form.locator('input[type=color]');
  assert.equal(await toggle.getAttribute('aria-checked'),'false');
  assert.ok(await picker.isDisabled());
  const label=form.locator('label.cx-setting-label');
  const [labelBox,switchBox]=await Promise.all([label.boundingBox(),toggle.boundingBox()]);
  assert.ok(labelBox.x+labelBox.width<=switchBox.x && labelBox.y<switchBox.y+switchBox.height && switchBox.y<labelBox.y+labelBox.height);
  await toggle.focus();await page.keyboard.press('Space');assert.ok(await picker.isEnabled());
  await form.locator('[name=name]').fill('Local station');
  await form.locator('[name=url]').fill('https://example.test/stream');
  await form.locator('button[type=submit]').click();
  await page.waitForFunction(()=>window.radioTest.additions.length===1);
  assert.equal(await toggle.getAttribute('aria-checked'),'false');
  assert.ok(await picker.isDisabled());
  const pack=discovery.getByRole('button',{name:de?'Senderpaket laden…':'Load station pack…',exact:true});
  await discovery.getByText(de?'Keine Datei gewählt':'No file chosen',{exact:true}).waitFor();
  assert.ok(await discovery.locator('input[type=file]').isHidden());
  const chooser=page.waitForEvent('filechooser');await pack.click();
  const imported={name:'Station from JSON',country:'DE',genre:'Demo',url:'https://example.test/json'};
  await (await chooser).setFiles({name:'Stations.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({stations:[imported]}))});
  await discovery.getByText('Stations.json',{exact:true}).waitFor();
  await page.waitForFunction(()=>window.radioTest.additions.length===2);
  assert.deepEqual(await page.evaluate(()=>window.radioTest.additions[1]),[imported]);
  assert.deepEqual(errors,[]);await page.close();
}
async function reviewEnglishLayout(browser){
  const {page,radio,errors}=await openRadio(browser,'en');
  await page.evaluate(()=>{
    window.radioTest.changes=Array.from({length:15},(_,index)=>({category:'Test',key:'Setting '+index,before:'Disabled',after:'Enabled'}));
  });
  const start=radio.getByRole('button',{name:'▶ START ON THE C64'});
  await start.click();
  const dialog=page.getByRole('dialog',{name:'Start World Radio'});
  const confirm=dialog.getByRole('button',{name:'Apply and start'});
  await confirm.waitFor();
  await checkCompactDecision(dialog,'weltradio-lange-liste-en',{scrolls:true});
  assert.ok(await confirm.evaluate(button=>{
    const r=button.getBoundingClientRect();
    const list=document.querySelector('.media-profile-confirmation .c64-dialog-body');
    return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.top>=0&&
      button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))&&list.scrollHeight>list.clientHeight;
  }),'Confirmation stays visible while a long preview scrolls at 900×600 / 125%.');
  await dialog.getByRole('button',{name:'Cancel'}).click();
  await page.waitForFunction(()=>document.activeElement?.classList.contains('wr-start'));
  assert.deepEqual(await page.evaluate(()=>window.radioTest.calls),['inspect-start']);
  assert.deepEqual(errors,[]);await page.close();
}

(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  try{
    await review(browser);await reviewEnglishLayout(browser);await reviewProgrammatic(browser);
    for(const language of ['de','en'])await reviewStationForm(browser,language);
    console.log('PASS custom station switch, submit/reset, JSON picker, filename and import in German and English');
    console.log('Weltradio: manuelles und automatisches Profil, Abbrechen, Startfehler, Desktop- und C64-Stopp, DE/EN und 900×600 bei 125 % geprüft.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
