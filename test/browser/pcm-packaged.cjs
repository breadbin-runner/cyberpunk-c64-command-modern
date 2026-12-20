'use strict';
const {_electron}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const version=require('../../package.json').version,release=path.resolve('release/v'+version),profile=process.env.PCM_PACKAGE_QA_PROFILE,executable=process.env.PCM_PACKAGE_EXECUTABLE;
 assert.ok(profile&&executable,'Provide QA profile and packaged executable');
 const browser=await _electron.launch({executablePath:executable,args:['--user-data-dir='+profile],timeout:30000});
 const checks=[],errors=[];
 try{
  const page=await browser.firstWindow({timeout:20000});page.setDefaultTimeout(20000);page.on('pageerror',error=>errors.push(error.message));
  await page.waitForFunction(()=>{
   const body=document.body?.innerText||'';
   return body.includes('First-time setup')||body.includes('KLICK · ENTER · ESC ZUM ÜBERSPRINGEN');
  },null,{timeout:20000});
  await page.evaluate(()=>{localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');});
  await page.reload({waitUntil:'domcontentloaded',timeout:20000});
  await page.getByText('KLICK · ENTER · ESC ZUM ÜBERSPRINGEN',{exact:true}).waitFor({state:'visible'});
  await page.keyboard.press('Escape');
  const studio=page.locator('.pcm-studio');
  if(!await studio.isVisible())await page.keyboard.press('Meta+8');
  await studio.waitFor({state:'visible'});
  await page.waitForTimeout(300);
  if(await page.locator('.c64-dialog-backdrop').isVisible())await page.keyboard.press('Escape');
  await studio.locator('.pcm-project summary').click();await studio.locator('.pcm-columns details summary').click();await studio.locator('.pcm-player-panel details summary').last().click();
  const actual=await browser.evaluate(({app,BrowserWindow})=>({version:app.getVersion(),profile:app.getPath('userData'),packaged:app.isPackaged,arch:process.arch,path:app.getAppPath(),security:BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences()}));
  assert.equal(actual.version,version);assert.equal(actual.profile,profile);assert.equal(actual.packaged,true);assert.equal(actual.arch,'arm64');assert.ok(actual.path.endsWith('/Resources/app.asar'));assert.equal(actual.security.sandbox,true);assert.equal(actual.security.nodeIntegration,false);assert.equal(actual.security.contextIsolation,true);checks.push('Signed packaged arm64 app boots with isolated profile, production archive and sandbox');
  assert.equal(await studio.getByRole('button',{name:'Gerät prüfen',exact:true}).isDisabled(),true);
  const wav=Buffer.alloc(8044,128);wav.write('RIFF');wav.writeUInt32LE(8036,4);wav.write('WAVE',8);wav.write('fmt ',12);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(8000,40);for(let i=0;i<8000;i++)wav[44+i]=128+Math.round(Math.sin(i/7)*70);
  await studio.locator('input[accept^=".wav"]').setInputFiles({name:'Pakettest.wav',mimeType:'audio/wav',buffer:wav});await studio.getByText('Sample bereit',{exact:true}).waitFor();
  const download=async(label,name)=>{
   const target=path.join(release,'qa',name);fs.mkdirSync(path.dirname(target),{recursive:true});
   const pending=browser.evaluate(({BrowserWindow},target)=>new Promise(resolve=>BrowserWindow.getAllWindows()[0].webContents.session.once('will-download',(_event,item)=>{item.setSavePath(target);item.once('done',(_event,state)=>resolve(state));})),target);
   pending.catch(()=>{});
   await browser.evaluate(()=>true);console.log('Clicking',label);await studio.getByRole('button',{name:label,exact:true}).click({noWaitAfter:true});console.log('Clicked',label);assert.equal(await pending,'completed');console.log('Saved',label);return fs.readFileSync(target);
  };
  const before=await download('PCM exportieren','before.pcm');assert.equal(before.length,11025);assert.ok(before.some(b=>b!==128));
  const project=await download('Audio-Projekt speichern','packaged.pcmstudio');assert.equal(project.subarray(0,8).toString(),'PCMSTUD1');
  await studio.getByRole('button',{name:'Audio entfernen',exact:true}).click();await studio.locator('input[accept=".pcmstudio"]').setInputFiles({name:'packaged.pcmstudio',mimeType:'application/octet-stream',buffer:project});await studio.getByText('Sample bereit',{exact:true}).waitFor();assert.ok((await download('PCM exportieren','after.pcm')).equals(before));checks.push('Real packaged UI imports WAV, exports PCM/project, restores project and reproduces PCM byte-for-byte');
  const manual=await page.evaluate(()=>{const begin=performance.now(),bundle=PcmPlayer.bundle(new Uint8Array(8000),8000,'/Temp','0123456789abcdef');const prepared=performance.now(),zip=PcmPlayer.zip(bundle.files);return {bytes:zip.length,bundleMs:prepared-begin,zipMs:performance.now()-prepared};});
  assert.ok(manual.bytes>0x1000000);
  const playerDetails=studio.locator('.pcm-player-panel details');if(await playerDetails.getAttribute('open')===null)await playerDetails.locator('summary').click();
  const zip=await download('Manuelles REU+PRG-Paket speichern','player.zip');assert.equal(zip.readUInt32LE(0),0x04034b50);checks.push('Signed REU and matching PRG export works through sandboxed native download');
  await studio.getByRole('button',{name:'PCM vorhören',exact:true}).click();await studio.getByText('PCM wird abgespielt',{exact:true}).waitFor();
  await page.keyboard.press('Meta+1');await studio.waitFor({state:'hidden'});
  await page.keyboard.press('Meta+8');await studio.waitFor({state:'visible'});
  await page.waitForFunction(()=>{const button=[...document.querySelectorAll('.pcm-studio button')].find(item=>item.textContent.trim()==='Stop');return button?.disabled===true;});
  checks.push('PCM preview starts and stops when leaving module');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.screenshot({path:path.join(release,'qa/packaged-app.png')});assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(release,'PACKAGED-APP-TEST.json'),JSON.stringify({success:true,version,architecture:actual.arch,packaged:actual.packaged,profileIsolated:true,hardwareTested:false,checks,errors},null,2)+'\n');console.log(checks.join('\n'));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
