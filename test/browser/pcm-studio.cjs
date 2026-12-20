'use strict';
const {chromium,_electron}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const output=path.resolve('test/results/pcm-studio');fs.mkdirSync(output,{recursive:true});
(async()=>{
 const electron = process.env.PCM_ELECTRON === '1';
 const browser=electron ? await _electron.launch({executablePath:process.env.ELECTRON_PATH || path.resolve('node_modules/electron/dist/Electron.app/Contents/MacOS/Electron'),args:[path.resolve('test/browser/pcm-electron-host.cjs')]}) : await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const page=electron ? await browser.firstWindow() : await browser.newPage({viewport:{width:1366,height:1000},acceptDownloads:true,reducedMotion:'reduce'});
 await page.setViewportSize({width:1366,height:1000});page.setDefaultTimeout(12000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64tool-ultimate-enabled','false');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,startPage:'pcm'}));});
 const wav=(seconds=2)=>{const count=8000*seconds,b=Buffer.alloc(44+count);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVE',8);b.write('fmt ',12);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(8000,28);b.writeUInt16LE(1,32);b.writeUInt16LE(8,34);b.write('data',36);b.writeUInt32LE(count,40);for(let i=0;i<count;i++)b[44+i]=128+Math.round(70*Math.sin(2*Math.PI*440*i/8000));return b;};
 const studio=page.locator('.pcm-studio');
 try{
  await page.goto('file://'+path.resolve('dist/index.html'));await page.locator('.cc-module-nav').waitFor();
  await studio.waitFor({state:'visible'});
  await studio.locator('summary').filter({hasText:'Eigenständiger Player'}).click();
  await studio.locator('.pcm-player-panel details summary').last().click();
  await studio.locator('.pcm-columns details summary').click();
  assert.equal(await studio.getByRole('button',{name:'Gerät prüfen',exact:true}).isDisabled(),true);
  assert.equal(await studio.getByRole('button',{name:'PCM exportieren',exact:true}).isDisabled(),true);
  await page.screenshot({path:path.join(output,'empty-de.png'),fullPage:true});
  await studio.evaluate((area,bytes)=>{
    const transfer=new DataTransfer();
    transfer.items.add(new File([new Uint8Array(bytes)],'first.wav',{type:'audio/wav'}));
    transfer.items.add(new File(['unsupported'],'second.txt',{type:'text/plain'}));
    area.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
  },Array.from(wav(1)));
  await studio.getByRole('status').filter({hasText:'Erste von 2 abgelegten Dateien ausgewählt: first.wav'}).waitFor();
  await studio.getByText('Sample bereit',{exact:true}).waitFor();
  await studio.locator('input[accept^=".wav"]').setInputFiles({name:'Testton.wav',mimeType:'audio/wav',buffer:wav()});
  await studio.getByText('Sample bereit',{exact:true}).waitFor();
  assert.equal(await studio.getByText(/Erste von 2/).count(),0);
  assert.equal(await studio.locator('svg path.pcm-wave-path').getAttribute('d').then(v=>v.length>1000),true);
  await studio.getByLabel('Start (Sekunden)').fill('0.5');await studio.getByLabel('Ende (Sekunden)').fill('1.5');await studio.getByText('Sample bereit',{exact:true}).waitFor();
  async function download(label,file){
   const destination=path.join(output,file);
   if(electron){
    const pending=browser.evaluate(({session},destination)=>new Promise(resolve=>session.defaultSession.once('will-download',(_event,item)=>{item.setSavePath(destination);item.once('done',(_event,state)=>resolve(state));})),destination);
    await browser.evaluate(()=>true);await studio.getByRole('button',{name:label,exact:true}).click();assert.equal(await pending,'completed');
   }else{const pending=page.waitForEvent('download');await studio.getByRole('button',{name:label,exact:true}).click();const dl=await pending;await dl.saveAs(destination);}
   return fs.readFileSync(destination);
  }
  const pcm=await download('PCM exportieren','test.pcm');assert.equal(pcm.length,11025);assert.ok(pcm.some(b=>b!==128));
  const reu=await download('REU-Abbild exportieren','test.reu');assert.equal(reu.length,512*1024);assert.equal(reu.at(-1),128);assert.ok(reu.subarray(0,pcm.length).equals(pcm));
  const info=JSON.parse(await download('Sample-Info exportieren','test.json'));assert.equal(info.sampleCount,11025);assert.equal(info.sampleRate,11025);
  const preview=await download('Vorschau als WAV speichern','test.wav');assert.equal(preview.readUInt32LE(40),11025);assert.equal(preview.length,11070);
  await studio.getByRole('button',{name:'PCM vorhören',exact:true}).click();await studio.getByText('PCM wird abgespielt',{exact:true}).waitFor();
  await page.keyboard.press('Meta+1');await studio.waitFor({state:'hidden'});await page.keyboard.press('Meta+8');await studio.waitFor();await page.waitForFunction(()=>Array.from(document.querySelectorAll('.pcm-studio button')).some(b=>b.textContent.trim()==='Stop'&&b.disabled));assert.equal(await studio.getByRole('button',{name:'Stop',exact:true}).isDisabled(),true);await studio.getByText('Testton.wav',{exact:true}).waitFor();
  await studio.getByLabel('Ende (Sekunden)').fill('0.1');await studio.getByRole('alert').waitFor();assert.equal(await studio.getByRole('button',{name:'PCM exportieren',exact:true}).isDisabled(),true);
  await studio.getByLabel('Ende (Sekunden)').fill('1.5');await studio.getByText('Sample bereit',{exact:true}).waitFor();
  await page.screenshot({path:path.join(output,'studio-de.png'),fullPage:true});
  await page.setViewportSize({width:800,height:1000});await page.screenshot({path:path.join(output,'studio-compact.png'),fullPage:true});
  assert.equal(await studio.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await studio.locator('input[accept^=".wav"]').setInputFiles({name:'Long.wav',mimeType:'audio/wav',buffer:wav(20)});await studio.getByText('Sample bereit',{exact:true}).waitFor();
  await studio.getByLabel('REU-Kapazität',{exact:true}).selectOption(String(128*1024));assert.equal(await studio.getByRole('button',{name:'REU-Abbild exportieren',exact:true}).isDisabled(),true);assert.equal(await studio.getByRole('button',{name:'PCM exportieren',exact:true}).isEnabled(),true);
  await studio.locator('input[accept^=".wav"]').setInputFiles({name:'Broken.wav',mimeType:'audio/wav',buffer:Buffer.alloc(50)});await studio.getByRole('alert').waitFor();await studio.getByText('Sample bereit',{exact:true}).waitFor();assert.equal(await studio.getByRole('button',{name:'PCM exportieren',exact:true}).isEnabled(),true);await studio.getByText('Long.wav',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);console.log('PASS PCM Studio: offline navigation, WAV import, trim, preview, stop on navigation, four exports, invalid trim/file, REU overflow, German labels and compact layout.');
 }catch(e){await page.screenshot({path:path.join(output,'failure.png'),fullPage:true});console.log(await page.locator('body').innerText());throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
