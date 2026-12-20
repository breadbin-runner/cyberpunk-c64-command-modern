'use strict';
const {chromium}=require('playwright');const path=require('node:path');const assert=require('node:assert/strict');const fs=require('node:fs');
async function checkStationColors(page){
  await page.getByLabel('Beleuchtung am C64').selectOption('programmatic');
  const button=(name)=>page.locator('.wr-station-color').getByRole('button',{name,exact:true});
  const select=name=>page.locator('.wr-station-select').filter({hasText:name}).click();
  await select('RADIO PARADISE');
  await button('Violett').click();
  await select('RADIO HAMBURG');
  const picker=page.getByLabel('Eigene Farbe');
  await picker.evaluate(el=>{
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'#1278ab');
    el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.reload();
  await page.locator('.cc-module-nav').waitFor();
  await page.keyboard.press('Meta+9');
  await select('RADIO HAMBURG');
  assert.equal(await picker.inputValue(),'#1278ab');
  await button('Standard').click();
  assert.ok(await button('Standard').isDisabled());
  await select('RADIO PARADISE');
  assert.equal(await button('Violett').getAttribute('aria-pressed'),'true');
}

async function checkLocalPlayback(page){
  await page.clock.install();
  await page.evaluate(()=>{
    window.testStreams=[];
    window.Audio=function(url){
      const audio=document.createElement('audio');
      Object.defineProperty(audio,'currentTime',{value:0,writable:true});
      audio.play=async()=>{};audio.pause=()=>{audio.testStopped=true;};audio.load=()=>{};
      window.testStreams.push({audio,url});return audio;
    };
  });
  await page.locator('#world-radio-output').selectOption('computer');
  const start=page.locator('.wr-start'),error=page.locator('.wr-error');
  await start.click();
  await page.evaluate(()=>window.testStreams.at(-1).audio.onplaying());
  await page.clock.fastForward(11000);
  await page.evaluate(()=>{const a=window.testStreams.at(-1).audio;a.currentTime=10;a.onwaiting();});
  await page.clock.fastForward(1000);
  await page.clock.fastForward(10000);
  assert.equal(await error.count(),0,'Actual playback progress extends the timeout');
  await page.evaluate(()=>window.testStreams.at(-1).audio.onwaiting());
  await page.clock.fastForward(5100);
  await error.getByText('Seit 15 Sekunden kommt kein Ton vom Sender.').waitFor();
  await page.getByRole('button',{name:'Sender erneut starten'}).click();
  assert.ok(await page.evaluate(()=>window.testStreams[0].audio.testStopped && window.testStreams[0].url===window.testStreams[1].url));
  await page.clock.fastForward(10000);
  await page.locator('.wr-station-select').filter({hasText:'RADIO HAMBURG'}).click();
  await page.clock.fastForward(6100);
  assert.equal(await error.count(),0,'Previous station timer is cancelled');
  assert.ok(await page.evaluate(()=>window.testStreams[1].audio.testStopped && window.testStreams[1].url!==window.testStreams[2].url));
  await start.click();
  await page.clock.fastForward(16000);
  assert.equal(await error.count(),0,'Manual stop cancels the watchdog');
  await start.click();
  await page.evaluate(()=>window.testStreams.at(-1).audio.onerror());
  await error.getByText('Der Sender ist gerade nicht erreichbar.').waitFor();
  await page.getByRole('button',{name:'Sender erneut starten'}).click();
  await page.locator('#world-radio-output').selectOption('ultimate');
  await page.clock.fastForward(16000);
  assert.ok(await page.evaluate(()=>window.testStreams.at(-1).audio.testStopped));
  assert.equal(await error.count(),0,'Changing the output cancels playback and its timer');
  console.log('PASS local stream progress, buffering timeout, retry, station change, manual stop, output change and network error');
}

(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});const page=await browser.newPage({viewport:{width:1366,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64u-host','192.168.1.25');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true}));window.__radioStarts=[];window.__requests=[];
 const configs={'C64 and Cartridge Settings':{'Command Interface':'Enabled','RAM Expansion Unit':'Enabled','REU Size':'16 MB','Map Ultimate Audio $DF20-DFFF':'Enabled'},'Audio Mixer':{'Vol Sampler L':'0 dB','Vol Sampler R':'0 dB','Vol Master':'0 dB'},'Network Settings':{'Ultimate DMA Service':'Enabled'}};
 window.c64Desktop={platform:'darwin',version:'test',credentials:{initial:{available:false,rest:'',ftp:''}},syncRadioPassword:()=>{},setLanguage:()=>{},cancel:()=>{},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},radioProfile:async action=>{if(action==='inspect-start')return {ok:true,changes:[],missing:[],approval:'ready'};if(action==='begin')return {ok:true,sessionId:'radio-session'};return {ok:true,autoActive:window.__radioStarts.length>0}},radioProgram:async o=>{window.__radioStarts.push(o);return {ok:true,bytes:new Uint8Array([1,8,0,0])}},request:async(_id,r)=>{window.__requests.push({url:r.url,method:r.method});let url=new URL(r.url),body={errors:[]};if(url.pathname==='/v1/configs')body.categories=Object.keys(configs);else if(url.pathname.startsWith('/v1/configs/')){const k=decodeURIComponent(url.pathname.slice('/v1/configs/'.length));body[k]=configs[k]}return {ok:true,status:200,headers:{'content-type':'application/json'},body:new TextEncoder().encode(JSON.stringify(body))};}};
 });
 try{await page.goto('file://'+path.resolve('dist/index.html'));await page.locator('.cc-module-nav').waitFor({timeout:20000});await page.keyboard.press('Meta+9');await page.locator('.world-radio').waitFor();assert.equal(await page.locator('.wr-station').count(),20);await checkStationColors(page);await checkLocalPlayback(page);await page.getByRole('combobox',{name:'Länderfilter'}).selectOption('JP');assert.equal(await page.locator('.wr-station').count(),4);await page.locator('.wr-station-select').filter({hasText:'FM SETAGAYA'}).click();await page.locator('#world-radio-quality').selectOption('T');await page.locator('.world-radio').getByLabel('Beleuchtung am C64').selectOption('sid');await page.getByRole('button',{name:'▶ AUF DEM C64 STARTEN'}).click();await page.getByRole('status').filter({hasText:'wurde an den C64 gesendet'}).waitFor();assert.deepEqual(await page.evaluate(()=>window.__radioStarts),[{station:18,quality:'T',light:true,sessionId:'radio-session'}]);assert.ok(await page.evaluate(()=>window.__requests.some(r=>r.url.endsWith('/v1/runners:run_prg')&&r.method==='POST')));fs.mkdirSync('test/results/world-radio',{recursive:true});await page.screenshot({path:'test/results/world-radio/panel.png',fullPage:true});assert.deepEqual(errors,[]);console.log('PASS World Radio: country filters, 20 stations, selection, stereo, lighting, device preflight and launch.');}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
