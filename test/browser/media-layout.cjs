'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {PNG}=require('playwright-core/lib/utilsBundle');

const dist=path.resolve(process.argv[2]||'dist');
const sid=Array.from(fs.readFileSync(path.join(dist,'assets/SID-Check.sid')));
const wav=Buffer.alloc(44+8000*8);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);
wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);wav.fill(128,44);

async function assertGripsAlign(editor,scale){
  const image=PNG.sync.read(await editor.screenshot());
  for(const [fraction,top] of [[1.25/8,true],[6.75/8,false]]){
    const expected=Math.round(image.width*fraction);
    const pinkRun=y=>{
      const pixels=[];
      for(let x=expected-Math.ceil(18*scale);x<=expected+Math.ceil(18*scale);x++){
        const i=(image.width*y+x)*4;
        const [red,green,blue]=image.data.subarray(i,i+3);
        if(red>180&&green<155&&blue>130&&red>green*1.3)pixels.push(x);
      }
      assert.ok(pixels.length,'expected pink handle or selection boundary');
      return (pixels[0]+pixels.at(-1))/2;
    };
    const thumb=pinkRun(top?Math.round(5*scale):image.height-Math.round(6*scale));
    const line=pinkRun(Math.floor(image.height/2));
    assert.ok(Math.abs(thumb-line)<=1.1,'handle and cut line must agree within one physical pixel: '+[thumb,line]);
  }
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--allow-file-access-from-files']});
  try{
    // CSS viewport and DPR corresponding to a 900 × 600 content area at each zoom.
    for(const zoom of [1,1.25,1.5]){
      const width=Math.round(900/zoom),height=Math.round(600/zoom);
      const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:zoom,reducedMotion:'reduce'});
      const errors=[];page.on('pageerror',error=>errors.push(error.message));
      await page.addInitScript(bytes=>{
        localStorage.setItem('c64-command-language','de');
        localStorage.setItem('c64-command-setup-done','1');
        localStorage.setItem('c64tool-ultimate-enabled','true');
        localStorage.setItem('c64u-host','radio-test.invalid');
        localStorage.setItem('c64-command-preferences',JSON.stringify({startPage:'hvsc',autoConnect:false,reducedMotion:true}));
        const titles=['Aurora','Blue Monday','Circuit Breaker','SID Check','Night Drive','Space Traveller'];
        const files=titles.map(title=>({path:'/test/'+title+'.sid',title,author:'Scene demo',size:bytes.length}));
        window.c64Desktop={platform:'darwin',setLanguage(){},cancel(){},onDesignProfile:()=>()=>{},
          designProfile:{version:1,tokens:{},layout:{}},request:async()=>({ok:false,status:0,error:'offline test'}),
          radioProgram:async()=>({ok:false}),radioProfile:async()=>({ok:true,pending:false}),
          hvsc:{loadIndex:async()=>null,listOwn:async()=>files.slice(),read:async()=>bytes,chooseOwnFiles:async()=>{
            const added={path:'/test/New.sid',title:'New import',author:'Scene demo',size:bytes.length};
            files.push(added);
            return {added:1,addedPaths:[added.path],rejected:0};
          }},
        };
      },sid);
      await page.goto(pathToFileURL(path.join(dist,'index.html')).href);
      const visibleAtTop=async control=>{
        const rect=await control.boundingBox();
        assert.ok(rect&&rect.y>=0&&rect.y+rect.height<=height+1,'expected full '+await control.textContent()+' in initial viewport at '+zoom+'×: '+JSON.stringify(rect));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      };
      const resetScroll=()=>page.evaluate(()=>window.scrollTo(0,0));
      await page.getByRole('tab',{name:'EIGENE SIDS'}).click();
      await page.locator('.hvsc-results .c64-file-main').filter({hasText:'SID Check'}).click();
      await page.getByRole('button',{name:'Computer',exact:true}).click();
      await resetScroll();
      await visibleAtTop(page.locator('.hvsc-results .hvsc-row-play').first());
      await visibleAtTop(page.getByRole('button',{name:'Auf diesem Computer abspielen'}));
      await page.locator('.hvsc-own-toolbar').getByRole('button',{name:'EIGENE SIDS HINZUFÜGEN'}).click();
      await page.locator('.hvsc-tune-row.is-selected .c64-file-name').filter({hasText:'New import'}).waitFor();
      assert.equal(await page.getByRole('tab',{name:'EIGENE SIDS'}).getAttribute('aria-selected'),'true');
      await page.getByRole('status').getByText('1 SID hinzugefügt.',{exact:true}).waitFor();
      const sceneTools=page.locator('.hvsc-scene-tools');await sceneTools.locator('summary').click();
      assert.equal(await sceneTools.getByRole('button').count(),3);
      await page.locator('main').focus();await page.keyboard.press('Meta+9');
      const radio=page.locator('.world-radio');
      if(zoom===1.25){
        const presets=radio.locator('.wr-station-select');
        assert.equal(await presets.count(),20);
        for(const preset of await presets.all()) await visibleAtTop(preset);
        await presets.last().click();
        assert.equal(await radio.locator('.wr-station-head h3').innerText(),'MOON MISSION');
        await presets.first().click();
      }
      await radio.getByLabel('Länderfilter').selectOption('DE');
      assert.equal(await radio.locator('.wr-station-head h3').innerText(),'RADIO PARADISE');
      const remoteStart=radio.getByRole('button',{name:'▶ AUF DEM C64 STARTEN'});
      await resetScroll();
      await visibleAtTop(remoteStart);
      assert.equal(await remoteStart.getAttribute('aria-describedby'),'wr-program-replacement wr-filter-note');
      await radio.getByLabel('Ausgabe').selectOption('computer');
      await visibleAtTop(radio.getByRole('button',{name:'Sender anhören'}));
      assert.ok(await radio.getByText('Durch den Listenfilter ausgeblendet.').isVisible());
      await radio.getByLabel('Ausgabe').selectOption('ultimate');
      await radio.locator('.wr-station-select').filter({hasText:'RADIO HAMBURG'}).click();
      await resetScroll();
      await visibleAtTop(radio.locator('.wr-station.selected .wr-station-select'));
      await visibleAtTop(radio.getByRole('button',{name:'▶ AUF DEM C64 STARTEN'}));
      await radio.getByLabel('Ausgabe').selectOption('computer');
      await visibleAtTop(radio.getByRole('button',{name:'Sender anhören'}));
      await page.locator('main').focus();await page.keyboard.press('Meta+8');
      const studio=page.locator('.pcm-studio');
      await studio.locator('input[accept^=".wav"]').setInputFiles({name:'Intro.wav',mimeType:'audio/wav',buffer:wav});
      await studio.getByLabel('Start (Sekunden)').fill('1.25');
      await studio.getByLabel('Ende (Sekunden)').fill('6.75');
      await studio.getByText('Sample bereit',{exact:true}).waitFor();await resetScroll();
      await visibleAtTop(studio.locator('.pcm-wave-editor'));
      await visibleAtTop(studio.getByRole('button',{name:'PCM vorhören'}));
      await visibleAtTop(studio.getByRole('button',{name:'PCM exportieren'}));
      if(zoom===1.25){
        for(const name of ['Vorschau als WAV speichern','REU-Abbild exportieren','Sample-Info exportieren']){
          await visibleAtTop(studio.getByRole('button',{name,exact:true}));
        }
        await visibleAtTop(studio.getByLabel('REU-Kapazität',{exact:true}));
      }
      await visibleAtTop(studio.getByLabel('Start (Sekunden)'));
      await visibleAtTop(studio.getByLabel('Ende (Sekunden)'));
      await assertGripsAlign(studio.locator('.pcm-wave-editor'),zoom);
      await studio.getByRole('button',{name:'PCM vorhören'}).click();
      const stop=studio.getByRole('button',{name:'Stop',exact:true});
      assert.ok(await stop.isEnabled());assert.equal(await stop.locator('svg path').getAttribute('d'),'M5 5h14v14H5z');
      await stop.click();
      assert.deepEqual(errors,[]);await page.close();
    }
    console.log('PASS filled SID, radio (Mac and Ultimate), PCM transport, rendered handle alignment and stop icon at 100%, 125% and 150%');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
