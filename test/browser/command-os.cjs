'use strict';
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

async function main() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const image = await fs.readFile('assets/command-os/command-os.prg');
  const page = await browser.newPage({viewport:{width:1440,height:1000}, reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript(() => {
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64u-host','192.0.2.64');
      localStorage.setItem('c64tool-ultimate-enabled','true');
      sessionStorage.setItem('c64u-rest-password','os-test');
      const u = window.osDevice = {mail:new Uint8Array(14), payloads:{}, loads:0, runs:[], reads:0, replies:[], stops:0};
      u.select=(id,extended=true)=>{
        u.mail[7]=0; u.mail[9]=extended?255:0;
        u.mail[6]=u.mail[6]%254+1; u.mail[5]=id;
        return u.mail[6];
      };
      u.profiles=[];
      window.c64Desktop = {
        async radioProfile(action,options){
          u.profiles.push([action,options]);
          if(action==='status')return {ok:true,autoActive:!!u.profileId,sessionId:u.profileId};
          if(action==='inspect-studio')return {ok:true,approval:'review-1',missing:[],changes:[
            {key:'REU Size',before:'512 KB',after:'16 MB'},
            {key:'Command Interface',before:'Disabled',after:'Enabled'},
            {key:'Map Ultimate Audio $DF20-DFFF',before:'Disabled',after:'Enabled'},
          ]};
          if(action==='begin-studio'&&options.approval==='review-1'&&options.light===false){
            u.profileId='test-selection';return {ok:true,sessionId:u.profileId};
          }
          if(action==='verify-studio'&&options.sessionId===u.profileId)return {ok:true,ready:true};
          if(action==='stop'&&options.sessionId===u.profileId){u.profileId=null;return {ok:true};}
          throw Error('Unexpected radio profile action');
        },
        platform:'darwin', cancel(id){if(id===u.vic?.id)u.vic.stop({ok:true});}, setLanguage(){}, designProfile:{version:1,tokens:{},layout:{}},
        startVic:id=>new Promise(stop=>{u.vic={id,stop};}),
        nextVic:async(_id,count)=>({count:count+1,height:272,bytes:new Uint8Array(384*272/2),incomplete:0,late:0}),
        captureVic:async()=>({ok:true}),
        onDesignProfile:()=>()=>{},
        studioRadioAddress:async()=>({ok:true,address:'192.0.2.5'}),
        onPcmReuProgress:(_id,report)=>{u.report=report;return ()=>{u.report=null;};},
        loadPcmReu:async(_id,_host,_pw,sample,tag)=>{
          u.loads++;u.tag=Array.from(tag);
          if(u.mail[12]===67){
            u.report(sample.length/2,sample.length);
            await new Promise(resolve=>{u.finishUpload=resolve;});
          }
          return {ok:true};
        },
        async liveKeyboard(action,payload) {
          if(action==='start')return 'keyboard-session';
          if(action==='stop')u.stops++;
          if(action==='input' && u.mail[4]===3){
            const key=payload.keys[0];
            if(key==='cursor_left_right')u.stationStep=payload.stepStation;
            if(u.mail[11]===1 && key==='1'){u.mail[11]=2;u.select(5);}
            else if(u.mail[11]===2 && key==='p'){u.mail[11]=4;u.select(6);}
            else if(u.mail[11]===4 && key==='return')u.select(8);
            else if(key==='f7')u.mail[11]=1;
          }
          if(action==='input' && u.mail[4]===1 && /^[1-4]$/.test(payload.keys[0]))u.select(Number(payload.keys[0]));
        },
        async request(_id,r) {
          const url = new URL(r.url);
          const json = data => ({ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)});
          if (url.hostname==='127.0.0.1') return json({path:'/',entries:[],ok:true});
          if(url.pathname==='/v1/configs')return json({categories:['C64 and Cartridge Settings','Audio Mixer']});
          if(decodeURIComponent(url.pathname)==='/v1/configs/C64 and Cartridge Settings')
            return json({'C64 and Cartridge Settings':{'RAM Expansion Unit':'Enabled','REU Size':'16 MB','Map Ultimate Audio $DF20-DFFF':'Enabled'}});
          if(decodeURIComponent(url.pathname)==='/v1/configs/Audio Mixer')return json({'Audio Mixer':{'Vol Sampler L':'0 dB'}});
          // This flow needs a working live monitor. firmware-live.cjs covers unsupported versions.
          if (url.pathname === '/v1/info') return json({info:{product:'C64 Ultimate',firmware_version:'1.2.1'}});
          if (url.pathname === '/v1/drives') return json({drives:[]});
          if (url.pathname === '/v1/runners:run_prg') {
            u.runs.push({method:r.method, bytes:Array.from(r.body), password:r.headers['x-password']});
            u.mail.set([67,77,79,83,1,0,0,0,0,0]);
          }
          if (url.pathname === '/v1/machine:readmem') {
            if (url.searchParams.get('address') !== 'c000' || url.searchParams.get('length') !== '14') throw Error('Invalid read address');
            u.reads++; u.mail[8]++;
            return {ok:true,status:200,headers:{'content-type':'application/octet-stream'},body:u.mail.slice()};
          }
          if (url.pathname === '/v1/machine:writemem') {
            const address=url.searchParams.get('address');
            if(['c020','c040','c00d','c09e','c00c','8400','c200'].includes(address)){u.payloads[address]=Array.from(r.body);if(address==='c00c'){if(r.body[0]===1)u.mail[11]=1;else if(r.body[0]===65){u.mail[12]=67;u.select(8);}}return json({errors:[]});}
            const accepted = address === 'c007';
            if (!accepted && url.searchParams.get('address') !== 'c009') throw Error('Invalid reply address');
            const seq = r.body[0]; u.replies.push({seq,accepted,bytes:Array.from(r.body)}); u.mail[accepted?7:9]=seq;
          }
          return json({errors:[]});
        }
      };
    });
    await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    await page.locator('[data-page="remote"]').click();
    const os = page.getByRole('region',{name:'Command OS'});
    const banner=async name=>{
      await page.waitForFunction(name=>document.querySelector('.studio-os-details img.neon-title')
        ?.getAttribute('src')==='assets/neon-'+name+'.png',name,{timeout:5000});
      const visible=await page.locator('.studio-os-details img.neon-title').evaluate(async img=>{
        await img.decode();
        return img.naturalWidth===320&&img.naturalHeight===80&&getComputedStyle(img).clipPath==='none';
      });
      assert.ok(visible,'The C64 artwork must not inherit the keyboard silhouette');
    };
    await banner('os');
    const lightHint = os.locator('.studio-light-zones small');
    assert.equal(await lightHint.textContent(),'Drücke am C64 die Taste B, um zwischen den Lichtmodi Stereo und Bass/Höhen zu wechseln. Beim Verlassen des Musikstudios wird die vorherige Beleuchtung wiederhergestellt.');
    assert.equal(await lightHint.locator('strong').textContent(),'B');
    assert.equal(await os.getByRole('checkbox').count(),2);
    for (const zone of await os.getByRole('checkbox').all()){
      await zone.check();assert.equal(await zone.isChecked(),true);
      await zone.uncheck();assert.equal(await zone.isChecked(),false);
    }
    const save = page.waitForEvent('download');
    await os.getByRole('button',{name:'PRG speichern'}).click();
    const download = await save;
    assert.equal(download.suggestedFilename(),'command-os.prg');
    assert.deepEqual(await fs.readFile(await download.path()),image);
    const start = os.getByRole('button',{name:'Command OS starten',exact:true});
    await start.click();
    await page.getByRole('alertdialog').getByRole('button',{name:'Abbrechen'}).click();
    assert.equal(await page.evaluate(()=>osDevice.runs.length),0);
    await start.click();
    await page.getByRole('alertdialog').getByRole('button',{name:'Command OS starten'}).click();
    await os.getByText('Modern Link verbunden').waitFor();
    const [launch] = await page.evaluate(()=>osDevice.runs);
    assert.equal(launch.method,'POST');
    assert.deepEqual(Buffer.from(launch.bytes),image);
    assert.equal(launch.password,'os-test');
    for (const [i,destination] of ['files','disk','radio','remote'].entries()) {
      await page.evaluate(id=>{osDevice.mail[5]=id; osDevice.mail[6]=id;},i+1);
      await page.locator('main[data-workspace="'+destination+'"]').waitFor({timeout:5000});
      await page.waitForFunction(id=>osDevice.mail[7]===id,i+1);
    }
    // A hidden native dialog is irrelevant. The keyboard is the input source,
    // including when the requested destination is the current device page.
    await page.evaluate(()=>{
      const hidden=document.createElement('div');
      hidden.hidden=true;hidden.innerHTML='<dialog open></dialog>';document.body.appendChild(hidden);
    });
    for (const [id,destination] of [[4,'remote'],[1,'files'],[2,'disk'],[3,'radio']]) {
      if(destination!=='remote')await page.locator('[data-page="remote"]').click();
      await page.getByRole('button',{name:'Live-Tastatur'}).click();
      await page.getByText('Eingabe aktiv',{exact:true}).waitFor();
      const stops=await page.evaluate(()=>osDevice.stops);
      await page.keyboard.press(String(id));
      await page.waitForFunction(()=>osDevice.mail[7]===osDevice.mail[6]);
      await page.locator('main[data-workspace="'+destination+'"]').waitFor();
      await page.waitForFunction(before=>osDevice.stops===before+1,stops);
      assert.equal(await page.locator('.device-key-backdrop').count(),0);
    }
    await page.locator('[data-page="remote"]').click();
    await page.getByRole('button',{name:'C64 zurücksetzen'}).click();
    for (const extended of [true,false]) {
      const seq=await page.evaluate(extended=>osDevice.select(2,extended),extended);
      await page.waitForFunction(seq=>osDevice.mail[9]===seq,seq);
      assert.deepEqual(await page.evaluate(()=>osDevice.replies.at(-1).bytes),extended?[seq,1]:[seq]);
      assert.ok(await page.getByRole('alertdialog').isVisible());
    }
    await page.getByRole('alertdialog').getByRole('button',{name:'Abbrechen'}).click();
    await os.getByRole('button',{name:'Link trennen'}).click();
    const before = await page.evaluate(()=>osDevice.reads);
    await page.waitForTimeout(800);
    assert.equal(await page.evaluate(()=>osDevice.reads),before);
    await os.getByRole('button',{name:'Laufendes OS verbinden'}).click();
    await os.getByText('Modern Link verbunden').waitFor();
    await page.evaluate(()=>{osDevice.mail[0]=0;});
    await os.getByText(/Kein Signal/).waitFor();
    assert.equal(await page.evaluate(()=>osDevice.runs.length),1);
    await page.evaluate(()=>localStorage.setItem('c64-command-preferences',JSON.stringify({modules:{radio:false}})));
    await page.reload();
    await page.locator('[data-page="remote"]').click();
    await page.evaluate(()=>osDevice.mail.set([67,77,79,83,1]));
    await os.getByRole('button',{name:'Laufendes OS verbinden'}).click();
    await os.getByText('Modern Link verbunden').waitFor();
    const disabledSeq=await page.evaluate(()=>osDevice.select(3));
    await page.waitForFunction(seq=>osDevice.mail[9]===seq,disabledSeq);
    assert.deepEqual(await page.evaluate(()=>osDevice.replies.at(-1).bytes),[disabledSeq,2]);
    await page.evaluate(()=>localStorage.removeItem('c64-command-preferences'));
    await page.reload();await page.locator('.modern-navigation').waitFor();
    await page.keyboard.press('Meta+8');
    const wav=Buffer.alloc(8044,128);
    wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);
    wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(8000,40);
    const file={name:'Pulse.wav',mimeType:'audio/wav',buffer:wav};
    await page.keyboard.press('Meta+5');
    const direct=os.getByRole('button',{name:'Musikstudio auf dem C64 öffnen'});
    await direct.click();await page.getByRole('alertdialog').getByRole('button',{name:'Musikstudio auf dem C64 öffnen'}).click();
    await page.waitForFunction(()=>osDevice.runs.length===1);
    const launched=Buffer.from(await page.evaluate(()=>osDevice.runs[0].bytes)),at=image.indexOf(Buffer.from('9907\0'));
    assert.equal(launched[at],49);launched[at]=57;assert.deepEqual(launched,image);
    await page.evaluate(()=>{osDevice.mail[4]=3;osDevice.mail[11]=0;});
    await os.getByText('Modern Link verbunden').waitFor();
    await direct.click();await page.waitForFunction(()=>osDevice.mail[11]===1);
    await banner('studio');
    await page.getByRole('button',{name:'Live-Tastatur'}).click();
    const keyboard=page.getByRole('dialog',{name:'Live-Tastatur'});
    await keyboard.getByRole('button',{name:'1 Weltradio'}).waitFor();
    const stops=await page.evaluate(()=>osDevice.stops);
    async function music(key,id){
      await page.keyboard.press(key);
      await page.waitForFunction(id=>osDevice.mail[5]===id&&osDevice.mail[7]===osDevice.mail[6],id,{timeout:5000});
      assert.ok(await keyboard.isVisible());
    }
    await music('1',5);
    await banner('radio');
    assert.equal(Buffer.from(await page.evaluate(()=>osDevice.payloads.c020)).toString(),'192.0.2.5\0');
    const offer=keyboard.getByRole('button',{name:'Radioprofil aktivieren'});
    await offer.waitFor();
    assert.match(await keyboard.locator('.studio-radio-check').innerText(),/512 KB.*16 MB.*Command Interface.*Ultimate Audio/s);
    assert.deepEqual(await page.evaluate(()=>osDevice.profiles.map(([a])=>a)),['status','inspect-studio']);
    await page.evaluate(()=>{osDevice.mail[5]=0;});
    await offer.click();
    await keyboard.getByText(/Radioprofil aktiv ·/).waitFor();
    assert.ok(await keyboard.locator('.device-key-status').evaluate(el=>document.activeElement===el),'Profile activation must return focus to the keyboard');
    await page.evaluate(()=>{osDevice.mail[11]=3;});
    await keyboard.locator('.studio-radio-check').waitFor({state:'hidden'});
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(()=>osDevice.stationStep),true);
    await page.evaluate(()=>{osDevice.mail[11]=2;});
    await keyboard.getByText(/Radioprofil aktiv ·/).waitFor();
    assert.equal(await page.evaluate(()=>osDevice.profileId),'test-selection');
    await page.keyboard.press('p');
    await page.waitForFunction(()=>osDevice.profileId===null);
    const pick=keyboard.getByRole('button',{name:'WAV oder Audioprojekt wählen'});
    await pick.waitFor();await page.waitForFunction(()=>osDevice.payloads.c00d?.length);
    await banner('pcm');
    assert.equal(await page.evaluate(()=>osDevice.mail[7]),0);
    const cancelDialog=page.waitForEvent('filechooser');await pick.click();
    await cancelDialog;
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await keyboard.locator('input[type=file]').dispatchEvent('cancel');
    await keyboard.getByText('Eingabe aktiv',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>osDevice.loads),0);
    const dialogPromise=page.waitForEvent('filechooser');await pick.click();
    await (await dialogPromise).setFiles(file);
    await keyboard.getByText('Eingabe aktiv',{exact:true}).waitFor();
    await page.waitForFunction(()=>osDevice.mail[5]===6&&osDevice.mail[7]===osDevice.mail[6]);
    assert.equal(await page.evaluate(()=>osDevice.loads),0);
    await keyboard.getByRole('button',{name:'Laden',exact:true}).waitFor();
    await music('Enter',8);
    assert.equal(await page.evaluate(()=>osDevice.payloads['8400'].length),0x3b40);
    await page.evaluate(()=>{osDevice.mail[5]=0;osDevice.mail[11]=6;});
    await keyboard.getByRole('button',{name:'DE/EN'}).waitFor();
    assert.equal(await keyboard.getByRole('button',{name:'Laden',exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>osDevice.loads),1);
    const descriptor=Buffer.from(await page.evaluate(()=>osDevice.payloads.c040));
    assert.equal(descriptor.length,94);
    assert.deepEqual([...descriptor.subarray(0,16)],await page.evaluate(()=>osDevice.tag));
    assert.ok(descriptor.readUIntLE(16,3)>0);
    assert.equal(await page.evaluate(()=>osDevice.runs.length),1);
    assert.equal(await page.evaluate(()=>osDevice.stops),stops+2,'each of the two file sheets releases held keys once');
    assert.ok(await page.locator('main[data-workspace="remote"]').isVisible());
    await page.keyboard.press('F7');await keyboard.getByRole('button',{name:'1 Weltradio'}).waitFor();
    await page.keyboard.press('Escape');await keyboard.waitFor({state:'hidden'});
    await page.keyboard.press('Meta+8');
    await page.locator('.pcm-studio .pcm-source button').filter({hasText:/Clear audio|Audio leeren|Audio löschen|Audio entfernen/i}).click();
    await page.keyboard.press('Meta+5');
    const pending=await page.evaluate(()=>{osDevice.mail[11]=4;return osDevice.select(6);});
    await page.locator('main[data-workspace="pcm"]').waitFor();
    await page.getByText(/Der C64 wartet auf deine Auswahl/).waitFor();
    assert.equal(await page.locator('.pcm-play-actions').count(),0);
    await page.locator('.pcm-studio input[accept^=".wav"]').setInputFiles(file);
    await page.waitForFunction(seq=>osDevice.mail[7]===seq,pending);
    await page.evaluate(()=>{osDevice.mail[5]=0;osDevice.mail[12]=64;});
    await page.getByRole('button',{name:'In die C64-REU laden'}).click();
    await page.waitForFunction(()=>osDevice.payloads.c09e?.[0]>0 && osDevice.payloads.c09e[0]<50);
    await page.evaluate(()=>osDevice.finishUpload());
    await page.waitForFunction(()=>osDevice.loads===2 && osDevice.mail[7]===osDevice.mail[6]);
    assert.equal(await page.evaluate(()=>osDevice.runs.length),1);
    await page.evaluate(()=>{osDevice.mail[5]=0;osDevice.mail[11]=1;});
    await page.locator('.pcm-studio .pcm-source button').filter({hasText:/Clear audio|Audio leeren|Audio löschen|Audio entfernen/i}).click();
    await page.keyboard.press('Meta+5');
    await page.locator('.vic-launch').click();
    const monitor=page.locator('dialog.vic-monitor[open][data-studio-active]');
    await monitor.waitFor();
    // Tool navigation stays blocked. Radio and PCM may answer while the
    // live monitor stays open, even when no disk set has been selected.
    const blocked=await page.evaluate(()=>{osDevice.mail[11]=5;return osDevice.select(3);});
    await page.waitForFunction(seq=>osDevice.mail[9]===seq,blocked);
    const radio=await page.evaluate(()=>{osDevice.mail[11]=2;return osDevice.select(5);});
    await page.waitForFunction(seq=>osDevice.mail[7]===seq,radio);
    await monitor.getByRole('button',{name:'Radioprofil aktivieren'}).waitFor();
    assert.equal(await page.evaluate(()=>osDevice.profiles.filter(([a])=>a==='begin-studio').length),1);
    const pcm=await page.evaluate(()=>{osDevice.mail[11]=4;return osDevice.select(6);});
    await monitor.locator('input[accept^=".wav"]').setInputFiles(file);
    await page.waitForFunction(seq=>osDevice.mail[7]===seq,pcm);
    assert.ok(await monitor.isVisible());
    assert.ok(await page.locator('main[data-workspace="remote"]').isVisible());
    await page.evaluate(()=>{osDevice.mail[5]=0;});
    await monitor.locator('.vic-close').click();
    await page.locator('dialog.vic-monitor[open]').waitFor({state:'hidden'});
    assert.deepEqual(errors,[]);
    console.log('PASS Command OS export, confirmed upload, four physical and live-keyboard tool requests, legacy/extended rejection, disconnect, reattach, direct Music Studio start, keyboard continuity through radio and PCM, verified transfer and exit.');
  } catch (error) {
    console.error('Renderer diagnostics', errors, await page.evaluate(()=>({
      workspace:document.querySelector('main')?.dataset.workspace,
      reads:osDevice.reads,replies:osDevice.replies,
      dialogs:[...document.querySelectorAll('dialog[open],.c64-dialog-backdrop,.cx-firstrun-backdrop')].filter(el=>el.getClientRects().length).map(el=>el.className),
    })));
    throw error;
  } finally {
    await browser.close();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
