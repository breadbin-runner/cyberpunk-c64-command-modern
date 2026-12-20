'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH,
    args:['--allow-file-access-from-files'],
  });
  try{
    const errors=[];
    const dist=path.resolve(process.argv[2]||'dist');
    async function openProfile(language,startPage,host='',emptyOwn=false){
      const page=await browser.newPage({viewport:{width:1280,height:800},reducedMotion:'reduce'});
      // file:// fetch is blocked in Chromium; model the app's same-origin resource protocol.
      await page.route('http://c64-test.invalid/**',route=>{
        const resource=path.resolve(dist,'.'+decodeURIComponent(new URL(route.request().url()).pathname));
        if(!resource.startsWith(dist+path.sep)||!fs.existsSync(resource))return route.abort();
        return route.fulfill({path:resource});
      });
      page.on('pageerror',error=>errors.push(error.message));
      await page.addInitScript(({language,startPage,host,emptyOwn})=>{
        localStorage.setItem('c64-command-language',language);
        localStorage.setItem('c64-command-setup-done','1');
        localStorage.setItem('c64tool-ultimate-enabled',JSON.stringify(Boolean(host)));
        if(host)localStorage.setItem('c64u-host',host);
        localStorage.setItem('c64-command-preferences',JSON.stringify({startPage,autoConnect:false,reducedMotion:true}));
        window.c64Desktop={platform:'darwin',setLanguage(){},cancel(){},onDesignProfile:()=>()=>{},
          designProfile:{version:1,tokens:{},layout:{}},request:async()=>({ok:false,status:0,error:'offline test'}),
          radioProfile:async action=>action==='status'?{ok:true,pending:false,autoActive:false}:{ok:false,error:'offline test'},
          radioProgram:async()=>({ok:false,error:'offline test'}),
          ...(emptyOwn?{hvsc:{loadIndex:async()=>({version:1,items:[],builtAt:Date.now(),root:'/test/HVSC'}),listOwn:async()=>[]}}:{}),
        };
      },{language,startPage,host,emptyOwn});
      await page.goto('http://c64-test.invalid/index.html');
      return page;
    }
    const page=await openProfile('de','hvsc');
    const sample=page.locator('.hvsc-welcome');
    const play=sample.getByRole('button',{name:'Beispiel anhören'});
    await play.click();
    // The compact player reveals the volume only once the real SID engine has started.
    await sample.getByRole('slider',{name:'Lautstärke'}).waitFor();
    await page.keyboard.press('Meta+8');
    const globalStop=page.getByRole('button',{name:'SID stoppen · SID Check'});
    await globalStop.waitFor();
    await page.setViewportSize({width:900,height:600});
    assert.ok(await globalStop.isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await globalStop.click();
    assert.equal(await globalStop.count(),0);
    assert.ok(await page.locator('main').evaluate(main=>main===document.activeElement));

    const pcm=page.locator('.pcm-studio');
    await pcm.locator('details > summary').filter({hasText:'Eigenständiger Player und Export'}).click();
    await pcm.getByRole('button',{name:'Verbindung einrichten'}).click();
    const settings=page.locator('.cx-settings');
    assert.equal(await settings.getByRole('button',{name:'Verbindung',exact:true}).getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Meta+4');
    assert.ok(await play.isVisible(),'stopping in another workspace resets the example player');
    assert.ok(await sample.getByText('SID Check',{exact:true}).isVisible(),'preview requires no library import');

    await page.keyboard.press('Meta+9');
    const radio=page.locator('.world-radio');
    const output=radio.locator('#world-radio-output');
    assert.equal(await output.inputValue(),'computer');
    assert.equal(await output.locator('option:checked').innerText(),'Dieser Mac');
    assert.ok(await radio.getByRole('button',{name:'Sender anhören'}).isEnabled());
    assert.ok(await output.locator('option[value="ultimate"]').isDisabled());
    await radio.getByRole('combobox',{name:'Länderfilter'}).selectOption('JP');
    assert.equal(await radio.locator('.wr-station-select').count(),4);
    assert.equal(await radio.locator('.wr-station-head h3').innerText(),'RADIO PARADISE');
    assert.ok(await radio.getByText('Durch den Listenfilter ausgeblendet.').isVisible());
    await radio.getByRole('button',{name:'Filter zurücksetzen'}).click();
    assert.equal(await radio.locator('.wr-station-select').count(),20);
    assert.equal(await radio.locator('.wr-hidden-selection').count(),0);
    await radio.getByRole('combobox',{name:'Länderfilter'}).selectOption('JP');
    await radio.locator('.wr-station-select').filter({hasText:'FM SETAGAYA'}).click();
    assert.equal(await radio.locator('.wr-station-head h3').innerText(),'FM SETAGAYA');
    assert.equal(await radio.locator('.wr-hidden-selection').count(),0);

    const english=await openProfile('en','home');
    const deck=english.locator('.dw-media-drop');
    await deck.locator('input[type=file]').setInputFiles(path.join(dist,'assets/SID-Check.sid'));
    await deck.getByRole('button',{name:'Play on this computer'}).click();
    await deck.getByRole('button',{name:'Stop playback'}).waitFor();
    await english.keyboard.press('Meta+4');
    const deckStop=english.getByRole('button',{name:'Stop SID · SID-Check.sid'});
    await deckStop.waitFor();
    await english.getByRole('button',{name:'Listen to example'}).click();
    await english.locator('.hvsc-welcome').getByRole('slider',{name:'Volume'}).waitFor();
    assert.equal(await deckStop.count(),0,'the library player takes over from the launch deck');
    await english.keyboard.press('Meta+9');
    await english.getByRole('button',{name:'Stop SID · SID Check'}).click();
    const englishRadio=english.locator('.world-radio');
    assert.equal(await englishRadio.getByLabel('Output').locator('option:checked').innerText(),'This Mac');
    await englishRadio.getByText('Ready to listen').waitFor();
    await englishRadio.getByLabel('Country filter').selectOption('JP');
    await englishRadio.getByText('Hidden by the list filter.').waitFor();
    await englishRadio.getByRole('button',{name:'Clear filters'}).click();
    // Control the media events locally and deterministically, without internet radio access.
    await english.evaluate(()=>{
      const NativeAudio=window.Audio;
      window.Audio=function(url){
        const receiver=new NativeAudio();
        receiver.stationUrl=url;
        receiver.play=()=>Promise.resolve();
        window.testRadioReceiver=receiver;
        return receiver;
      };
    });
    const listen=englishRadio.getByRole('button',{name:'Listen to station'});
    await listen.click();
    await englishRadio.getByRole('button',{name:'Cancel connection'}).click();
    await listen.click();
    await english.evaluate(()=>window.testRadioReceiver.onplaying());
    await englishRadio.getByText('RADIO PARADISE is playing on this computer.').waitFor();
    const firstUrl=await english.evaluate(()=>window.testRadioReceiver.stationUrl);
    const second=englishRadio.locator('.wr-station-select').nth(1);
    const secondName=await second.locator('strong').innerText();
    await second.click();
    assert.notEqual(await english.evaluate(()=>window.testRadioReceiver.stationUrl),firstUrl);
    await english.evaluate(()=>window.testRadioReceiver.onplaying());
    await englishRadio.getByText(secondName+' is playing on this computer.').waitFor();
    await englishRadio.locator('.wr-station-select').nth(2).click();
    await english.evaluate(()=>{const receiver=window.testRadioReceiver;receiver.onwaiting();receiver.onerror();});
    await englishRadio.getByRole('alert',{name:''}).filter({hasText:'unavailable'}).waitFor();
    assert.equal(await englishRadio.getByText('Buffering station…').count(),0);
    await englishRadio.getByRole('button',{name:'Retry station'}).click();
    await english.evaluate(()=>window.testRadioReceiver.onplaying());
    await englishRadio.getByRole('button',{name:'Stop playback'}).click();
    await listen.click();
    await english.evaluate(()=>window.testRadioReceiver.onerror());
    await englishRadio.getByRole('alert').filter({hasText:'This station is currently unavailable.'}).waitFor();

    const empty=await openProfile('en','hvsc','',true);
    await empty.getByRole('tab',{name:'OWN SIDS'}).click();
    const library=empty.locator('.hvsc-layout');
    await library.getByText('No own SIDs yet. Drop .sid files anywhere in this module.').waitFor();
    assert.equal(await library.locator('.hvsc-detail-empty:visible, .hvsc-own-toolbar .dw-hint:visible').count(),0);
    assert.equal(await library.getByRole('checkbox',{name:'SELECT ALL'}).count(),0);
    assert.equal(await library.getByRole('button',{name:'ADD OWN SIDS',exact:true}).isEnabled(),true);
    await empty.close();

    const withDevice=await openProfile('en','radio','mock-device.invalid');
    await withDevice.getByLabel('Audio quality').waitFor();
    assert.ok(await withDevice.getByRole('button',{name:'▶ START ON THE C64'}).isEnabled());
    assert.deepEqual(errors,[]);
    console.log('PASS German and English media flows, SID preview and player handover, global stop, PCM connection shortcut, local radio controls and station filters');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
