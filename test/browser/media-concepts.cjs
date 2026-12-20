'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {launchPackaged}=require('./launch-packaged.cjs');

// Use the real preload, sandbox, SID worker and on-disk imports in a new profile.
(async()=>{
  const profile=fs.mkdtempSync(path.join(os.tmpdir(),'c64-media-concepts-'));
  fs.writeFileSync(path.join(profile,'install-counter.json'),'{"counted":true}');
  let app;
  try{
    app=await launchPackaged(process.env.MAC_PACKAGE_EXECUTABLE,profile);
    const page=await app.firstWindow(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.waitForFunction(()=>location.protocol==='app:'&&!!window.c64Desktop?.hvsc);
    await app.evaluate(({BrowserWindow})=>{BrowserWindow.getAllWindows()[0].webContents.setAudioMuted(true);});
    await page.evaluate(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64tool-ultimate-enabled','false');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64-command-preferences',JSON.stringify({startPage:'hvsc',autoConnect:false}));
    });
    await page.reload({waitUntil:'load'});
    await page.keyboard.press('Meta+4');
    await page.getByRole('button',{name:'Zu eigenen SIDs hinzufügen'}).click();
    await page.locator('.hvsc-detail-art .is-cyberpunk').waitFor();
    assert.match(await page.locator('.hvsc-subtune-value').innerText(),/1 von 2/);
    assert.deepEqual(fs.readdirSync(path.join(profile,'own-sids')),['SID Check.sid']);
    assert.ok(fs.readFileSync(path.join(profile,'own-sids','SID Check.sid')).equals(fs.readFileSync('assets/examples/SID-Check.sid')));
    const listen=page.locator('.cx-local-sid .dw-button').first(), baseline='0,18 255,18';
    await listen.click();
    await page.waitForFunction(()=>document.querySelector('.media-signal polyline')?.points.length>64);
    await page.waitForFunction(()=>Array.from(document.querySelector('.media-signal polyline').points).some(point=>Math.abs(point.y-18)>.05));
    await page.waitForFunction(()=>document.querySelector('.media-signal-caption span:last-child').textContent!=='0:00');
    await page.getByRole('button',{name:'Szene anhalten'}).click();
    await page.locator('.hvsc-detail-art .hvsc-scene-motion').waitFor({state:'detached'});
    assert.equal(await page.locator('.cx-local-sid .dw-toolbar').first().getByRole('button').count(),1);
    await page.getByRole('button',{name:'Szene fortsetzen'}).click();
    await page.locator('.hvsc-detail-art .hvsc-scene-motion').waitFor({state:'visible'});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(line=>document.querySelector('.media-signal polyline')?.getAttribute('points')===line,baseline);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.locator('.cx-local-sid .dw-toolbar').first().getByRole('button').click();
    assert.equal(await page.locator('.media-signal polyline').getAttribute('points'),baseline);
    const shotDir=process.env.MEDIA_CONCEPT_SHOTS;
    if(shotDir){fs.mkdirSync(shotDir,{recursive:true});await page.screenshot({path:path.join(shotDir,'SID-Cyberpunk.png')});}

    await page.keyboard.press('Meta+8');
    const pcm=page.locator('.pcm-studio');await pcm.waitFor();
    const count=8000*5,wav=Buffer.alloc(44+count);
    wav.write('RIFF');wav.writeUInt32LE(36+count,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
    wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);
    wav.writeUInt16LE(1,32);wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(count,40);
    for(let i=0;i<count;i++)wav[44+i]=Math.round(127+105*Math.sin(i/10));
    await pcm.locator('input[accept^=".wav"]').setInputFiles({name:'Waveform.wav',mimeType:'audio/wav',buffer:wav});
    const start=pcm.locator('.pcm-wave-start'),end=pcm.locator('.pcm-wave-end');
    await start.focus();await start.press('ArrowRight');
    assert.ok(Number(await pcm.getByLabel('Start (Sekunden)').inputValue())>0);
    await end.focus();await end.press('ArrowLeft');
    assert.ok(Number(await pcm.getByLabel('Ende (Sekunden)').inputValue())<5);
    await pcm.getByText('Sample bereit',{exact:true}).waitFor();
    await pcm.getByRole('button',{name:'PCM vorhören'}).click();
    await page.waitForFunction(()=>parseFloat(document.querySelector('.pcm-playhead')?.getAttribute('transform')?.slice(10))>4);
    await page.emulateMedia({reducedMotion:'reduce'});await pcm.locator('.pcm-playhead').waitFor({state:'hidden'});
    await pcm.getByRole('button',{name:'Stop',exact:true}).click();
    await page.emulateMedia({reducedMotion:'no-preference'});
    await pcm.locator('.pcm-playhead').waitFor({state:'detached'});

    await page.keyboard.press('Meta+9');
    const radio=page.locator('.world-radio');
    assert.equal(await radio.locator('#world-radio-output').inputValue(),'computer','offline setup opens the local radio');
    await radio.getByRole('combobox',{name:'Länderfilter'}).selectOption('DE');
    await radio.locator('.wr-station-select').filter({hasText:'RADIO HAMBURG'}).click();
    assert.equal(await radio.locator('.wr-station-head img').evaluate(async img=>{await img.decode();return img.naturalWidth>0;}),true);
    const fav=radio.locator('.wr-station.selected .wr-star');
    await fav.click();await radio.getByRole('button',{name:/Favoriten$/}).click();
    assert.equal(await radio.locator('.wr-station').count(),1);
    if(shotDir)await page.screenshot({path:path.join(shotDir,'Weltradio.png')});
    if(process.env.MEDIA_TEST_LIVE_RADIO==='1'){
      await radio.getByRole('button',{name:/Favoriten$/}).click();
      await radio.getByRole('combobox',{name:'Länderfilter'}).selectOption('US');
      await radio.locator('.wr-station-select').filter({hasText:'RADIO PARADISE'}).click();
      await radio.getByRole('button',{name:'Sender anhören'}).click();
      await page.waitForFunction(()=>Array.from(document.querySelector('.wr-deck .media-signal polyline')?.points||[]).some(point=>Math.abs(point.y-18)>.01),null,{timeout:25000});
      await radio.getByRole('button',{name:'Wiedergabe stoppen'}).click();
      assert.equal(await radio.locator('.media-signal polyline').getAttribute('points'),baseline);
      console.log('PASS genuine Mac Radio Paradise audio in waveform, stopped to baseline');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS native sample import, Cyberpunk subtune 1, real SID waveform and time, reduced motion and stop, PCM trim/playhead, radio country and favorite paths');
  }finally{
    if(app)await app.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
