'use strict';
const {checkCompactDecision}=require('./compact-decision-layout.cjs');
const {chromium,_electron}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const output=path.resolve('test/results/pcm-player');fs.mkdirSync(output,{recursive:true});
(async()=>{
 const electron=process.env.PCM_ELECTRON==='1';
 const browser=electron?await _electron.launch({executablePath:process.env.ELECTRON_PATH||path.resolve('node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),args:[path.resolve('test/browser/pcm-electron-host.cjs')]}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const page=electron?await browser.firstWindow():await browser.newPage({viewport:{width:1366,height:900},reducedMotion:'reduce',acceptDownloads:true});
 page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(()=>{
  localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');
  localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64u-host','192.168.1.64');
  localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,startPage:'pcm'}));
  localStorage.setItem('c64tool-ultimate-enabled','true');
  window.__lightCalls=[];window.__lightState={autoActive:false,monitoring:false};window.__lightChanges=[{category:'LED Strip Settings',key:'LedStrip Mode',before:'Rainbow',after:'SID Music'}];
  window.__requests=[];window.__reu=[];window.__configFail=false;window.__dmaFail=false;
  window.__config={'C64 and Cartridge Settings':{'RAM Expansion Unit':'Enabled','REU Size':'16 MB','Command Interface':'Disabled','Map Ultimate Audio $DF20-DFFF':'Enabled'},'Audio Mixer':{'Vol Sampler L':'0 dB','Vol Sampler R':'0 dB','Vol Master':'0 dB'},'Network Settings':{'Ultimate DMA Service':'Enabled'}};
  window.c64Desktop={version:'QA',credentials:{delete:async()=>{},save:async()=>{}},setLanguage:()=>{},uploadFile:()=>null,saveRemoteFile:async()=>({ok:true}),cancel:id=>{if(id===window.__heldId)window.__finishTransfer?.();},onTransferProgress:()=>()=>{},onPcmReuProgress:()=>()=>{},
   pcmLightProfile:async(action,opts)=>{
    if(action==='status')return {ok:true,...window.__lightState};
    window.__lightCalls.push([action,opts]);
    if(action==='inspect-start')return {ok:true,changes:window.__lightChanges,missing:[],source:'UltiSID1-A',approval:'approved-plan'};
    if(action==='begin')return {ok:true,sessionId:'pcm-session'};
    if(action==='launched'){window.__lightState={autoActive:true,monitoring:true,sessionId:'pcm-session'};}
    if(['stop','abort','restore'].includes(action)){window.__lightState={autoActive:false,monitoring:false,lastOutcome:{restored:1}};}
    return {ok:true,...window.__lightState};
   },
   loadPcmReu:async(id,host,password,sample,marker)=>{window.__lightCalls.push(['dma']);window.__reu.push({host,password,sample:[...sample],marker:[...marker]});if(window.__holdTransfer)await new Promise(resolve=>{window.__heldId=id;window.__finishTransfer=resolve;});return window.__dmaFail?{ok:false,error:'DMA service unavailable'}:{ok:true,bytes:sample.length};},
   request:async(id,request)=>{
    const url=new URL(request.url);if(url.pathname.endsWith('run_prg')){window.__lightCalls.push(['prg']);if(window.__prgFail)return {ok:true,status:500,headers:{},body:JSON.stringify({errors:['PRG error']})};}window.__requests.push({url:request.url,method:request.method,body:request.body?Array.from(request.body):null});
    let data={errors:[]};
    if(url.pathname.startsWith('/v1/configs')){
      if(window.__configFail)return {ok:true,status:403,headers:{},body:JSON.stringify({errors:['Access denied']})};
      const category=decodeURIComponent(url.pathname.slice('/v1/configs/'.length));
      data=url.pathname==='/v1/configs'?{categories:Object.keys(window.__config),errors:[]}:{[category]:window.__config[category],errors:[]};
    }
    if(url.pathname==='/v1/info')data={firmware_version:'QA',errors:[]};
    if(url.pathname==='/v1/drives')data={drives:[],errors:[]};
    return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
   },designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},getInstallCount:async()=>0,hvsc:{loadIndex:async()=>null,listOwn:async()=>[]},sceneArt:{list:async()=>({})}};
 });
 const studio=page.locator('.pcm-studio'),panel=studio.locator('.pcm-player-panel'),start=()=>panel.getByRole('button',{name:'Übertragen & abspielen',exact:true});
 try{
  await page.goto('file://'+path.resolve('dist/index.html'));await studio.waitFor({state:'visible'});
  await studio.locator('summary').filter({hasText:'Eigenständiger Player'}).click();
  const checkbox=panel.getByRole('checkbox',{name:'Musikreaktive Beleuchtung'});
  assert.equal(await checkbox.isChecked(),false);
  assert.doesNotMatch(await panel.innerText(),/experimentell|Licht testen/i);
  await checkbox.check();
  assert.equal(await panel.getByText('Lichtreaktion anpassen',{exact:true}).count(),0);
  assert.equal(await panel.getByLabel(/Lichterkennung|Empfindlichkeit|Leuchtdauer/).count(),0);
  await panel.screenshot({path:path.join(output,'led-controls.png')});
  await checkbox.uncheck();
  const wav=Buffer.alloc(44+8000,128);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVE',8);wav.write('fmt ',12);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(8000,40);
  await studio.locator('input[accept^=".wav"]').setInputFiles({name:'silence.wav',mimeType:'audio/wav',buffer:wav});
  await studio.getByText('Sample bereit',{exact:true}).waitFor();assert.equal(await start().isEnabled(),true);
  await page.evaluate(()=>window.__config['C64 and Cartridge Settings']['RAM Expansion Unit']='Disabled');
  await start().click();await panel.locator('.pcm-error').filter({hasText:'REU'}).waitFor();
  assert.equal(await page.evaluate(()=>window.__reu.length),0);
  await page.evaluate(()=>{window.__config['C64 and Cartridge Settings']['RAM Expansion Unit']='Enabled';window.__config['Network Settings']['Ultimate DMA Service']='Disabled';});
  await start().click();await panel.locator('.pcm-error').filter({hasText:'Ultimate DMA Service'}).waitFor();
  assert.equal(await page.evaluate(()=>window.__reu.length),0);
  await page.evaluate(()=>{window.__config['Network Settings']['Ultimate DMA Service']='Enabled';window.__configFail=true;});
  await start().click();await panel.locator('.pcm-error').filter({hasText:'HTTP 403'}).waitFor();
  await page.evaluate(()=>{window.__configFail=false;window.__dmaFail=true;});
  await start().click();await panel.locator('.pcm-error').filter({hasText:'DMA service unavailable'}).waitFor();
  assert.equal(await page.evaluate(()=>window.__requests.some(item=>item.url.includes('run_prg'))),false);
  await page.evaluate(()=>window.__dmaFail=false);
  await start().click();await panel.getByText('Player gestartet.',{exact:false}).waitFor();
  const result=await page.evaluate(()=>({reu:window.__reu.at(-1),runs:window.__requests.filter(item=>item.url.includes('run_prg')),uploads:window.__requests.filter(item=>item.url.includes('/upload'))}));
  assert.equal(result.reu.sample.length,11025);assert.equal(result.reu.sample.every(byte=>byte===128),true);
  assert.equal(result.reu.marker.length,16);assert.equal(result.runs.length,1);assert.equal(result.runs[0].method,'POST');
  assert.deepEqual(result.runs[0].body.slice(0,2),[1,8]);assert.equal(result.uploads.length,0);
  assert.ok(Buffer.from(result.runs[0].body).includes(Buffer.from('PRUEFE REU-SAMPLE...')));
  assert.equal(Buffer.from(result.runs[0].body).includes(Buffer.from('PCML'+Buffer.from(result.reu.marker).toString('ascii'))),false);
  const titleAddress=0x2000+(8*40+3)*8,prgOffset=2+titleAddress-0x0801;
  const title=await page.evaluate(()=>Array.from(PcmGraphics.create('SILENCE',11025,1,new Array(68).fill(0)).bitmap.slice((8*40+3)*8,(8*40+10)*8)));
  assert.deepEqual(result.runs[0].body.slice(prgOffset,prgOffset+title.length),title,'The generated C64 bitmap includes SILENCE from silence.wav');
  if(electron){
    await browser.evaluate(({BrowserWindow})=>{
      const window=BrowserWindow.getAllWindows()[0];
      window.setSize(900,600);window.webContents.setZoomFactor(1.25);
    });
    await page.waitForFunction(()=>innerWidth===720&&innerHeight<=480);
  }else await page.setViewportSize({width:720,height:454});
  await checkbox.check();await start().click();
  const germanDialog=page.getByRole('dialog',{name:'PCM-Player mit Beleuchtung starten'});
  const germanConfirm=germanDialog.getByRole('button',{name:'Anwenden und starten'});
  await germanConfirm.waitFor();const germanBounds=await germanConfirm.boundingBox();
  if(!electron)await checkCompactDecision(germanDialog,'pcm-de');
  assert.ok(germanBounds.y>=0&&germanBounds.y+germanBounds.height<=await page.evaluate(()=>innerHeight));
  await germanDialog.getByRole('button',{name:'Abbrechen'}).click();
  await start().click();await germanConfirm.click();
  await panel.getByRole('button',{name:'Lichtprofil beenden'}).click();
  await start().waitFor();
  await checkbox.uncheck();
  await panel.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(output,'player-connected.png')});
  const longWav=Buffer.alloc(44+8000*181,128);wav.copy(longWav,0,0,44);
  longWav.writeUInt32LE(longWav.length-8,4);longWav.writeUInt32LE(longWav.length-44,40);
  await studio.locator('input[accept^=".wav"]').setInputFiles({name:'long.wav',mimeType:'audio/wav',buffer:longWav});
  await studio.getByText('Sample bereit',{exact:true}).waitFor();
  await checkbox.check();
  assert.equal(await start().isEnabled(),true,'lighting remains available for excerpts longer than three minutes');
  await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
  const settings=page.locator('.cx-settings');
  await settings.getByRole('button',{name:'Darstellung',exact:true}).click();
  await settings.locator('.cx-language button').last().click();
  await page.keyboard.press('Escape');
  const beatWav=Buffer.from(wav);
  for(let n=0;n<8000;n+=2000)beatWav.fill(220,44+n,44+n+160);
  await studio.locator('input[accept^=".wav"]').setInputFiles({name:'beat.wav',mimeType:'audio/wav',buffer:beatWav});
  await studio.getByText('Sample ready',{exact:true}).waitFor();
  const light=panel.getByRole('checkbox',{name:'Music-reactive lighting'});
  await light.check();
  assert.equal(await panel.getByText('Adjust light response',{exact:true}).count(),0);
  assert.equal(await panel.getByLabel(/Light detection|Sensitivity|Pulse duration/).count(),0);
  const transfer=panel.getByRole('button',{name:'Transfer & play',exact:true});
  const dialog=page.getByRole('dialog',{name:'Start PCM player with lighting'});
  const approve=dialog.getByRole('button',{name:'Apply and start'});
  const events=()=>page.evaluate(()=>window.__lightCalls.map(c=>c[0]));
  const clear=()=>page.evaluate(()=>{window.__lightCalls=[]});
  if(!electron)await page.setViewportSize({width:720,height:454});
  await clear();await transfer.click();await dialog.waitFor();
  await dialog.getByText('Rainbow → SID Music').waitFor();
  if(!electron)await checkCompactDecision(dialog,'pcm-en');
  await page.keyboard.press('Escape');assert.equal(await dialog.count(),0);
  await page.waitForFunction(()=>document.activeElement?.textContent.includes('Transfer & play'));
  assert.deepEqual(await events(),['inspect-start']);
  await transfer.click();await dialog.waitFor();const r=await approve.boundingBox();
  const viewport=await page.evaluate(()=>({width:innerWidth,height:innerHeight}));
  assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=viewport.width&&r.y+r.height<=viewport.height);
  const shot=path.join(output,'light-confirmation.png');
  if(electron){
    const png=await browser.evaluate(async({BrowserWindow})=>{
      const image=await BrowserWindow.getAllWindows()[0].webContents.capturePage();
      return image.toPNG().toString('base64');
    });
    fs.writeFileSync(shot,Buffer.from(png,'base64'));
  }else await page.screenshot({path:shot});

  await page.evaluate(()=>{window.__dmaFail=true});await clear();await approve.click();
  await panel.getByRole('alert').filter({hasText:'DMA service unavailable'}).waitFor();
  assert.deepEqual(await events(),['begin','dma','abort']);
  await page.evaluate(()=>{window.__dmaFail=false;window.__prgFail=true;});await clear();await transfer.click();await approve.click();
  await panel.getByRole('alert').filter({hasText:'HTTP 500'}).waitFor();
  assert.deepEqual(await events(),['inspect-start','begin','dma','prg','abort']);
  await page.evaluate(()=>{window.__prgFail=false;window.__holdTransfer=true;});await clear();await transfer.click();await approve.click();
  await page.waitForFunction(()=>!!window.__finishTransfer);
  await panel.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.waitForFunction(()=>window.__lightCalls.some(c=>c[0]==='abort'));
  assert.deepEqual(await events(),['inspect-start','begin','dma','abort']);
  await page.evaluate(()=>{window.__holdTransfer=false;delete window.__finishTransfer;});await clear();await transfer.click();await approve.click();
  const stop=panel.getByRole('button',{name:'End light profile'});
  await stop.waitFor();assert.deepEqual(await events(),['inspect-start','begin','dma','prg','launched']);
  const args=await page.evaluate(()=>[window.__lightCalls.find(c=>c[0]==='begin')[1],window.__reu.at(-1).marker]);
  assert.equal(args[0].tag,Buffer.from(args[1]).toString());assert.equal(args[0].approval,'approved-plan');
  const ledRun=await page.evaluate(()=>window.__requests.filter(item=>item.url.includes('run_prg')).at(-1).body);
  assert.ok(Buffer.from(ledRun).includes(Buffer.from('CHECKING REU SAMPLE...')));
  const expectedLightPlayer=await page.evaluate(tag=>{
    const sample=Uint8Array.from(window.__reu.at(-1).sample);
    const expected=PcmPlayer.direct(sample,11025,tag,'beat.wav',{language:'en',light:true,ledMode:'rhythm',ledSensitivity:'normal',ledHold:2});
    return {prg:Array.from(expected.prg),beats:expected.beatCount};
  },args[0].tag);
  assert.ok(expectedLightPlayer.beats>0);
  assert.deepEqual(ledRun,expectedLightPlayer.prg,'Light playback uses the existing automatic rhythm response');
  await stop.click();await transfer.waitFor();assert.equal((await events()).at(-1),'stop');
  await page.evaluate(()=>{window.__lightChanges=[];});await clear();await transfer.click();await stop.waitFor();
  assert.deepEqual(await events(),['inspect-start','begin','dma','prg','launched']);
  await page.evaluate(()=>{window.__lightState={autoActive:false,monitoring:true,sessionId:'pcm-session',lastOutcome:{restored:1}};});
  await transfer.waitFor();await panel.getByRole('status').filter({hasText:'Your previous device settings have been restored.'}).waitFor();
  await page.evaluate(()=>{window.__lightState={autoActive:false,autoPending:true,monitoring:false,error:{code:'PCM_LIGHT_RESTORE',message:'test'}};});
  const restore=panel.getByRole('button',{name:'Restore settings'});await restore.waitFor();
  await panel.getByRole('alert').filter({hasText:'Reconnect the same Ultimate'}).waitFor();
  await restore.click();await transfer.waitFor();
  await light.uncheck();
  await page.evaluate(()=>{window.__holdTransfer=true;});
  await panel.getByRole('button',{name:'Transfer & play'}).click();
  await page.waitForFunction(()=>!!window.__finishTransfer);
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await settings.getByRole('button',{name:'Appearance',exact:true}).click();
  await settings.locator('.cx-language button').first().click();
  await page.keyboard.press('Escape');
  await page.evaluate(()=>window.__finishTransfer());
  await panel.getByText('Player gestartet.',{exact:false}).waitFor();
  const switchRun=await page.evaluate(()=>window.__requests.filter(item=>item.url.includes('run_prg')).at(-1).body);
  assert.ok(Buffer.from(switchRun).includes(Buffer.from('PRUEFE REU-SAMPLE...')));
  console.log('PASS PCM lighting at narrow viewport: preview/cancel, DMA and PRG rollback, automatic and manual profile end, ordinary and bilingual starts.');
  assert.deepEqual(errors,[]);
 }catch(error){await page.screenshot({path:path.join(output,'failure.png'),fullPage:true});console.log(await page.locator('body').innerText());throw error;}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
