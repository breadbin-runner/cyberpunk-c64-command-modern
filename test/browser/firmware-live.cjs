'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

async function check(browser,lang,firmware){
  const page=await browser.newPage({viewport:{width:1360,height:840},reducedMotion:'reduce'});
  page.setDefaultTimeout(7500);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route(/^https?:/,request=>request.abort());
  await page.addInitScript(({lang,firmware})=>{
    localStorage.setItem('c64-command-language',lang);
    localStorage.setItem('c64-command-setup-done','1');
    localStorage.setItem('c64-command-motion','off');
    localStorage.setItem('c64u-host','ultimate.test.invalid');
    localStorage.setItem('c64tool-ultimate-enabled','true');
    localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:true,reducedMotion:true}));
    window.qa={checks:[],starts:[]};
    window.c64Desktop={platform:'darwin',setLanguage(){},cancel(){},designProfile:{version:1,tokens:{},layout:{}},
      onDesignProfile:()=>()=>{},vicWifiPause:true,
      async checkWifiRecovery(id,base,pw,deviceId,version){window.qa.checks.push([deviceId,version]);return {};},
      async startVic(id,base,pw,options){window.qa.starts.push(options.pause);return {ok:false,wifiError:'VIC_LAN',untouched:true};},
      async captureVic(){return {};},async nextVic(){return null;},
      request:async(_id,request)=>{
        const route=new URL(request.url).pathname;
        const data=route==='/v1/info'?{product:'C64 Ultimate',unique_id:'qa-64',firmware_version:firmware}:
          route==='/v1/drives'?{drives:[]}:{};
        return {ok:true,status:200,body:JSON.stringify({...data,errors:[]}),headers:{'content-type':'application/json'}};
      }};
  },{lang,firmware});
  await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
  await page.locator('.studio-topbar').waitFor();
  await page.keyboard.press('Meta+5');
  await page.getByText('Firmware '+firmware,{exact:false}).first().waitFor();
  await page.locator('.vic-launch').click();
  const panel=page.locator('dialog.vic-monitor');
  const alert=panel.getByRole('alert');
  await alert.waitFor();
  if(firmware==='1.2.1'){
    assert.deepEqual(await page.evaluate(()=>window.qa),{checks:[['qa-64','1.2.1']],starts:[false]});
    await panel.locator('.vic-wifi label').first().click();
    await panel.locator('.vic-start').click();
    await page.waitForFunction(()=>window.qa.starts.length===2);
    assert.deepEqual(await page.evaluate(()=>window.qa.starts),[false,true]);
  }else{
    assert.match(await alert.innerText(),lang==='de'?/1\.2\.1 geprüft.*1\.2\.2.*App-Update/:/tested.*1\.2\.1.*1\.2\.2.*app update/);
    assert.equal(await panel.locator('.vic-wifi,.vic-start').count(),0);
    const notice=await page.locator('.device-console .dw-notice').filter({hasText:'JiffyDOS'}).first().textContent();
    for(const text of (lang==='de'?['SID-Licht','Studio-Licht','WLAN-Pause']:['SID lighting','Studio lighting','Wi-Fi pause']))
      assert.ok(notice.includes(text),text);
    assert.deepEqual(await page.evaluate(()=>window.qa),{checks:[],starts:[]});
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS',lang,firmware);
}
(async()=>{
  const browser=await chromium.launch();
  try{for(const lang of ['de','en'])for(const v of ['1.2.1','1.2.2'])await check(browser,lang,v);}
  finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
