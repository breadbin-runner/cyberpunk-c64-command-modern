'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const index=pathToFileURL(path.join(path.resolve(process.argv[2]||'dist'),'index.html')).href;

(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:850}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true}));
      localStorage.setItem('c64u-host','vorher.local');
      window.discoverySearches=0;window.approvedTarget=null;
      window.c64Desktop={
        confirmUltimateHost:async(host,deviceId)=>{window.approvedTarget={host,deviceId};return {ok:true};},
        discoverUltimate:async()=>{
          window.discoverySearches++;
          return [
            {hostname:'STUDIO',ip:'192.168.2.67',host:'studio.local',product:'Ultimate 64 Elite',deviceId:'device-a'},
            {hostname:'ARCADE',ip:'192.168.2.69',host:'192.168.2.69',product:'Ultimate 64',deviceId:'device-b'}
          ];
        },
        credentials:{initial:{available:true,rest:'previous-secret',ftp:'previous-ftp'},save:async()=>true,delete:async()=>true},
        designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},setLanguage:()=>{},
        request:async()=>({ok:false,status:0,error:'offline in test'}),cancel:()=>{},
      };
    });
    await page.goto(index);
    const wizard=page.locator('.cx-firstrun'), next=()=>wizard.locator('.cx-firstrun-actions button').last().click();
    await next();await next();
    const finder=wizard.locator('.cx-ultimate-finder');
    await finder.getByText('192.168.2.69').waitFor();
    assert.equal(await page.evaluate(()=>window.discoverySearches),1);
    await finder.getByText('192.168.2.67').click();
    assert.equal(await wizard.locator('.cx-firstrun-input').inputValue(),'studio.local');
    await wizard.locator('input[type=password]').fill('test-session-password');
    await finder.getByText('192.168.2.69').click();
    assert.equal(await wizard.locator('input[type=password]').inputValue(),'');
    await finder.getByRole('button',{name:'Ultimate-Geräte suchen'}).click();
    assert.equal(await page.evaluate(()=>window.discoverySearches),2);
    await next();await next();await next();
    await wizard.waitFor({state:'hidden'});
    assert.deepEqual(await page.evaluate(()=>window.approvedTarget),{host:'192.168.2.69',deviceId:'device-b'});
    const settings=page.locator('.cx-settings');
    await page.locator('button[title*="instellungen"],button[aria-label*="instellungen"],button[title*="Settings"],button[aria-label*="Settings"]').first().click();
    await settings.waitFor();
    assert.equal(await settings.locator('input[type=password]').first().inputValue(),'');
    assert.equal(await settings.locator('input[type=password]').last().inputValue(),'');
    const host=settings.locator('input[placeholder*="Hostname"],input[placeholder*="host name"]').first();
    assert.equal(await host.inputValue(),'192.168.2.69');
    await settings.locator('input[type=password]').first().fill('for-arcade-only');
    await settings.locator('.cx-ultimate-finder').getByText('192.168.2.67').click();
    assert.equal(await host.inputValue(),'studio.local');
    assert.equal(await settings.locator('input[type=password]').first().inputValue(),'');
    assert.equal(await page.evaluate(()=>localStorage.getItem('c64u-host')),'192.168.2.69');
    assert.deepEqual(errors,[]);
    const recovery=await browser.newPage();
    await recovery.addInitScript(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','true');
      localStorage.setItem('c64tool-ultimate-enabled','true');
      localStorage.setItem('c64u-host','192.168.2.3');
      localStorage.setItem('c64-command-motion','off');
      localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:true,reducedMotion:true}));
      window.recoveryCalls=[];window.recoveryScans=0;
      window.c64Desktop={
        discoverUltimate:async()=>{window.recoveryScans++;return [{hostname:'MOVED',ip:'192.168.2.72',host:'moved.local',product:'Ultimate'}];},
        credentials:{initial:{available:true,rest:'existing-password',ftp:'existing-ftp'}},
        designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},cancel:()=>{},
        request:async(_id,req)=>{window.recoveryCalls.push(req);return {ok:false,status:0,error:'Offline'};}
      };
    });
    await recovery.goto(index);
    // On subsequent launches the app leaves the offline workspace open.
    // The device status opens the connection tab and starts discovery.
    await recovery.waitForFunction(()=>window.recoveryCalls.length>0);
    assert.equal(await recovery.locator('.cx-settings:visible').count(),0);
    await recovery.locator('.cc-header-device').click();
    await recovery.locator('.cx-settings .cx-ultimate-finder').getByText('192.168.2.72').waitFor({timeout:22000});
    assert.equal(await recovery.evaluate(()=>window.recoveryScans),1);
    assert.equal(await recovery.evaluate(()=>localStorage.getItem('c64u-host')),'192.168.2.3');
    assert.equal(await recovery.evaluate(()=>JSON.stringify(window.recoveryCalls).includes('moved.local')),false);
    console.log('Discovery UI: first-run search, two devices, DNS/IP selection, retry, passwords, settings drafts and recovery via device status after address change verified.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
