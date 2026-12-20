'use strict';
const {chromium,_electron}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const output=path.resolve('test/results/pcm-project');fs.mkdirSync(output,{recursive:true});
(async()=>{
 const electron=process.env.PCM_ELECTRON==='1';
 const browser=electron?await _electron.launch({executablePath:process.env.ELECTRON_PATH||path.resolve('node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),args:[path.resolve('test/browser/pcm-electron-host.cjs')]}):await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const page=electron?await browser.firstWindow():await browser.newPage({acceptDownloads:true});
 await page.setViewportSize({width:1366,height:1000});page.setDefaultTimeout(12000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64tool-ultimate-enabled','false');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,startPage:'pcm',reducedMotion:true}));});
 const studio=page.locator('.pcm-studio'),projectInput=studio.locator('input[accept=".pcmstudio"]');
 const ready=()=>studio.getByText('Sample bereit',{exact:true}).waitFor();
 async function download(label,file){
  const target=path.join(output,file);
  if(electron){const pending=browser.evaluate(({session},target)=>new Promise(resolve=>session.defaultSession.once('will-download',(_event,item)=>{item.setSavePath(target);item.once('done',(_event,state)=>resolve(state));})),target);await browser.evaluate(()=>true);await studio.getByRole('button',{name:label,exact:true}).click();assert.equal(await pending,'completed');}
  else{const pending=page.waitForEvent('download');await studio.getByRole('button',{name:label,exact:true}).click();await(await pending).saveAs(target);}
  return fs.readFileSync(target);
 }
 try{
  await page.goto('file://'+path.resolve('dist/index.html'));await studio.waitFor({state:'visible'});
  await studio.locator('.pcm-project summary').click();await studio.locator('.pcm-columns details summary').click();
  assert.equal(await studio.getByRole('button',{name:'Audio-Projekt speichern',exact:true}).isDisabled(),true);
  const frames=96000,wav=Buffer.alloc(44+frames*4);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVE',8);wav.write('fmt ',12);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);wav.writeUInt32LE(48000,24);wav.writeUInt32LE(192000,28);wav.writeUInt16LE(4,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*4,40);for(let i=0;i<frames;i++){wav.writeInt16LE(Math.round(Math.sin(i/17)*18000),44+i*4);wav.writeInt16LE(Math.round(Math.sin(i/31)*12000),46+i*4);}
  await studio.locator('input[accept^=".wav"]').setInputFiles({name:'Quelle 🎵.wav',mimeType:'audio/wav',buffer:wav});await ready();
  await studio.getByLabel('Start (Sekunden)').fill('0.125');await studio.getByLabel('Ende (Sekunden)').fill('1.375');await studio.getByLabel('Abtastrate',{exact:true}).selectOption('16000');await studio.getByLabel('REU-Kapazität',{exact:true}).selectOption(String(256*1024));await studio.getByLabel('Spitzenpegel auf 98 % normalisieren',{exact:true}).uncheck();
  await ready();
  const before=await download('PCM exportieren','before.pcm');assert.equal(before.length,20000);
  const project=await download('Audio-Projekt speichern','roundtrip.pcmstudio');assert.equal(project.subarray(0,8).toString(),'PCMSTUD1');
  await page.reload();await studio.waitFor({state:'visible'});await studio.locator('.pcm-project summary').click();await studio.locator('.pcm-columns details summary').click();assert.equal(await studio.getByRole('button',{name:'PCM exportieren',exact:true}).isDisabled(),true);
  await projectInput.setInputFiles({name:'roundtrip.pcmstudio',mimeType:'application/octet-stream',buffer:project});await ready();await studio.getByText('Audio-Projekt geöffnet.',{exact:true}).waitFor();
  assert.equal(await studio.getByLabel('Start (Sekunden)').inputValue(),'0.125');assert.equal(await studio.getByLabel('Ende (Sekunden)').inputValue(),'1.375');assert.equal(await studio.getByLabel('Abtastrate',{exact:true}).inputValue(),'16000');assert.equal(await studio.getByLabel('REU-Kapazität',{exact:true}).inputValue(),String(256*1024));assert.equal(await studio.getByLabel('Spitzenpegel auf 98 % normalisieren',{exact:true}).isChecked(),false);
  await studio.getByText('Quelle 🎵.wav',{exact:true}).waitFor();assert.ok((await download('PCM exportieren','after.pcm')).equals(before));
  const damaged=Buffer.from(project);damaged[damaged.length-1]^=1;
  await projectInput.setInputFiles({name:'broken.pcmstudio',mimeType:'application/octet-stream',buffer:damaged});await studio.getByText('Ungültiges oder beschädigtes Audio-Projekt.',{exact:true}).waitFor();await ready();assert.ok((await download('PCM exportieren','after-rejection.pcm')).equals(before));
  // No autosave is assumed: the portable project contains the full source.
  await studio.getByLabel('Start (Sekunden)').fill('0');await studio.getByLabel('Ende (Sekunden)').fill('2');await ready();assert.equal((await download('PCM exportieren','full-source.pcm')).length,32000);
  // Dropping a project takes the same validated import path and restores settings.
  const data=await page.evaluateHandle(bytes=>{const transfer=new DataTransfer();transfer.items.add(new File([new Uint8Array(bytes)],'drop.pcmstudio',{type:'application/octet-stream'}));return transfer;},Array.from(project));await studio.dispatchEvent('drop',{dataTransfer:data});await data.dispose();await ready();assert.equal(await studio.getByLabel('Start (Sekunden)').inputValue(),'0.125');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:path.join(output,'project-restored.png'),fullPage:true});
  await page.setViewportSize({width:800,height:1000});assert.equal(await studio.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await page.evaluate(()=>{const original=File.prototype.arrayBuffer;File.prototype.arrayBuffer=function(){const pending=original.call(this);return this.name==='delayed.pcmstudio'?new Promise(resolve=>{window.__finishProjectRead=()=>pending.then(resolve);}):pending;};});
  await projectInput.setInputFiles({name:'delayed.pcmstudio',mimeType:'application/octet-stream',buffer:project});await studio.getByText('Audiodatei wird gelesen…',{exact:true}).waitFor();
  await studio.locator('input[accept^=".wav"]').setInputFiles({name:'Newest.wav',mimeType:'audio/wav',buffer:wav});await ready();await page.evaluate(()=>window.__finishProjectRead());await studio.getByText('Newest.wav',{exact:true}).waitFor();assert.equal(await studio.getByLabel('Start (Sekunden)').inputValue(),'0');
  await projectInput.setInputFiles({name:'delayed.pcmstudio',mimeType:'application/octet-stream',buffer:project});await studio.getByText('Audiodatei wird gelesen…',{exact:true}).waitFor();await studio.getByRole('button',{name:'Audio entfernen',exact:true}).click();await page.evaluate(()=>window.__finishProjectRead());assert.equal(await studio.getByRole('button',{name:'Audio-Projekt speichern',exact:true}).isDisabled(),true);assert.equal(await studio.locator('.pcm-wave').count(),0);
  // Open the German-created project under English and export it through the normal UI.
  await page.getByRole('button',{name:'Einstellungen',exact:true}).click();
  const settings=page.locator('.cx-settings');
  await settings.getByRole('button',{name:'Darstellung',exact:true}).click();
  await settings.locator('.cx-language button').last().click();
  await page.keyboard.press('Escape');
  await projectInput.setInputFiles({name:'german-project.pcmstudio',mimeType:'application/octet-stream',buffer:project});
  await studio.getByText('Sample ready',{exact:true}).waitFor();
  await studio.locator('summary').filter({hasText:'Standalone player'}).click();
  const player=studio.locator('.pcm-player-panel');
  await player.locator('.pcm-advanced summary').last().click();
  const englishPackage=await download('Save manual REU+PRG package','language-check.zip');
  const contains=text=>englishPackage.includes(Buffer.from(text,'ascii'));
  assert.ok(contains('CHECKING REU SAMPLE...')&&!contains('PRUEFE REU-SAMPLE...'));
  const light=player.getByRole('checkbox',{name:'Music-reactive lighting'});
  await light.check();
  const litPackage=await download('Save manual REU+PRG package','light-check.zip');
  // The ZIP stores the player uncompressed. The two graphic fields are generated from the actual player font.
  const field=await page.evaluate(()=>Array.from(PcmGraphics.create('SAMPLE',16000,1,Array(68).fill(0),'en',true).bitmap.slice((6*40+12)*8,(6*40+21)*8)));
  assert.ok(litPackage.includes(Buffer.from(field))&&!englishPackage.includes(Buffer.from(field)),'The light-enabled manual player shows SID LIGHT on its C64 screen');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await settings.getByRole('button',{name:'Appearance',exact:true}).click();
  await settings.locator('.cx-language button').first().click();
  await page.keyboard.press('Escape');
  const germanLight=player.getByRole('checkbox',{name:'Musikreaktive Beleuchtung'});
  assert.equal(await germanLight.isChecked(),true);
  const germanExport='Manuelles REU+PRG-Paket speichern';
  if(!await player.getByRole('button',{name:germanExport}).isVisible())await player.locator('.pcm-advanced summary').last().click();
  const germanLit=await download(germanExport,'light-check.zip');
  const germanField=await page.evaluate(()=>Array.from(PcmGraphics.create('SAMPLE',16000,1,Array(68).fill(0),'de',true).bitmap.slice((6*40+12)*8,(6*40+21)*8)));
  assert.ok(germanLit.includes(Buffer.from(germanField))&&germanLit.includes(Buffer.from('PRUEFE REU-SAMPLE...')));
  await germanLight.uncheck();
  const germanUnlit=await download(germanExport,'language-check.zip');
  assert.equal(germanUnlit.includes(Buffer.from(germanField)),false);
  fs.unlinkSync(path.join(output,'light-check.zip'));
  fs.unlinkSync(path.join(output,'language-check.zip'));
  assert.deepEqual(errors,[]);console.log('PASS portable project: German-created project exports English standalone PRG after the Modern language switch; save, reload, restore every setting, identical PCM, full source retained, corrupt file preserves work, drag/drop and compact layout');
 }catch(error){await page.screenshot({path:path.join(output,'failure.png'),fullPage:true});console.log(await page.locator('body').innerText());throw error;}finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
