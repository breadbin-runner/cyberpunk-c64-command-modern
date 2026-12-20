'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {checkCompactDecision}=require('./compact-decision-layout.cjs');

async function visibleBeforeScroll(element) {
  const visible=await element.evaluate(node=>{
    const r=node.getBoundingClientRect();
    return [[r.left+4,r.top+4],[r.right-4,r.bottom-4]].every(([x,y])=>
      x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&node.contains(document.elementFromPoint(x,y)));
  });
  assert.ok(visible,'Control should be fully visible before scrolling');
}

async function exercise(browser,language) {
  const de=language==='de', page=await browser.newPage({viewport:{width:720,height:480},deviceScaleFactor:1.25,reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5500);
  try {
    await page.route(/^https?:/,r=>r.abort());
    await page.addInitScript(language=>{
      localStorage.setItem('c64-command-language',language);localStorage.setItem('c64u-host','ultimate.local');
      localStorage.setItem('c64tool-ultimate-enabled','true');localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64u-ftp-user','player');
      sessionStorage.setItem('c64u-ftp-password','fixture-ftp');sessionStorage.setItem('c64u-rest-password','fixture-rest');
      const test=window.jiffyTest={state:'unconfigured',calls:[],delay:false};
      const result=()=>({ok:true,state:test.state,revision:'revision-'+test.state,reason:test.reason, nextAction:{unconfigured:'import',off:'enable',on:'disable',partial:'disable'}[test.state],canImport:true,deviceId:'test-c64',drives:[{id:'a',bus:8,rom:'1541.rom'}],targets:{kernal:'Jiffy-C64.bin',drives:[{id:'a',bus:8,rom:'Jiffy-1541.bin'}]},originals:{kernal:'',drives:[{id:'a',bus:8,rom:'1541.rom'}]}});
      window.c64Desktop={
        platform:'darwin',version:'test',setLanguage(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},cancel(){},
        request:async(id,r)=>{
          const route=new URL(r.url).pathname;
          const body=route==='/v1/info'?{product:'C64 Ultimate',firmware_version:'test',unique_id:'test-c64'}:
            route==='/v1/drives'?{drives:[{a:{enabled:true,bus_id:8,type:'1541',rom:'1541.rom'}},{b:{enabled:false}}]}:{};
          return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify({...body,errors:[]})};
        },
        jiffy:async(action,opts)=>{
          test.calls.push(action);test.options={host:opts.host,user:opts.ftpUser,authenticated:opts.ftpPassword==='fixture-ftp'&&opts.password==='fixture-rest',deviceId:opts.deviceId};
          if(action!=='status' && (opts.deviceId!=='test-c64'||opts.revision!=='revision-'+test.state))return {ok:false,code:'stale-selection'};
          if(action==='import'){
            if(!opts.files?.every(f=>f.bytes instanceof Uint8Array))throw Error('invalid bytes');
            if(opts.files.some(f=>f.name==='broken.zip'))return {ok:false,code:'JIFFY_ZIP'};
            if(opts.files.some(f=>f.name==='kernal-only.bin')){test.reason='missing-drive';test.state='partial';}
            else{test.reason=null;test.state='off';}
          }
          if(action==='enable'||action==='disable'){
            if(test.delay)await new Promise(resolve=>test.finish=resolve);
            if(test.fail){test.fail=false;return {ok:false,code:'verify-failed'};}
            test.state=action==='enable'?'on':'off';
          }
          return {...result(),recovery:test.recovery};
        }
      };
    },language);
    await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
    await page.locator('.cc-module-nav').waitFor();await page.keyboard.press('Meta+5');
    const row=page.getByRole('region',{name:'JiffyDOS'}),dialog=page.getByRole('dialog');
    const setup=row.getByRole('button',{name:de?'Einrichten …':'Set up…',exact:true});
    const on=row.getByRole('button',{name:de?'Einschalten …':'Turn on…',exact:true});
    const off=row.getByRole('button',{name:de?'Ausschalten …':'Turn off…',exact:true});
    const events=()=>page.evaluate(()=>window.jiffyTest.calls);
    await setup.waitFor();await visibleBeforeScroll(setup);await visibleBeforeScroll(row.getByRole('status'));
    const calls=await events();assert.deepEqual(calls,['status']);
    await setup.click();await dialog.waitFor();await page.keyboard.press('Meta+6');assert.ok(await dialog.isVisible());
    await checkCompactDecision(dialog,'jiffy-einrichten-'+language);
    const picker=dialog.locator('input[type=file]');
    await picker.setInputFiles({name:'broken.zip',mimeType:'application/zip',buffer:Buffer.from('fixture')});
    await dialog.getByRole('alert').getByText(de?/ZIP konnte nicht gelesen/:/ZIP could not be read/).waitFor();
    await checkCompactDecision(dialog,'jiffy-importfehler-'+language);
    await picker.setInputFiles({name:'kernal-only.bin',mimeType:'application/octet-stream',buffer:Buffer.from('fixture')});
    await dialog.getByText(de?/1541-Laufwerk fehlt noch/:/1541 drive is still missing/).waitFor();
    if(de){
      const data=await page.evaluateHandle(()=>{const dt=new DataTransfer();dt.items.add(new File(['fixture'],'original.bin'));return dt;});
      await dialog.locator('.jiffy-drop').dispatchEvent('drop',{dataTransfer:data});await data.dispose();
    }else{
      await picker.setInputFiles([{name:'original.bin',mimeType:'application/octet-stream',buffer:Buffer.from('fixture')}]);
    }
    const confirmOn=dialog.getByRole('button',{name:de?'Einschalten und C64 neu starten':'Turn on and restart C64'});
    const confirmOff=dialog.getByRole('button',{name:de?'Ausschalten und C64 neu starten':'Turn off and restart C64'});
    await confirmOn.waitFor();await dialog.getByText('Jiffy-1541.bin',{exact:true}).waitFor();await visibleBeforeScroll(confirmOn);assert.ok(!(await events()).includes('enable'));
    await checkCompactDecision(dialog,'jiffy-einschalten-'+language);
    assert.deepEqual(await page.evaluate(()=>window.jiffyTest.options),{host:'ultimate.local',user:'player',authenticated:true,deviceId:'test-c64'});
    await page.keyboard.press('Escape');await on.waitFor();
    await on.click();await page.evaluate(()=>window.jiffyTest.delay=true);await confirmOn.click();
    await page.waitForFunction(()=>typeof jiffyTest.finish==='function');assert.ok(await confirmOn.isDisabled());
    await page.keyboard.press('Escape');
    assert.ok(await dialog.isVisible(),'An in-progress ROM switch keeps its confirmation open');
    assert.equal((await events()).filter(x=>x==='enable').length,1);
    await page.evaluate(()=>{jiffyTest.delay=false;jiffyTest.finish();});await off.waitFor();await visibleBeforeScroll(off);
    await off.click();await visibleBeforeScroll(confirmOff);
    await checkCompactDecision(dialog,'jiffy-ausschalten-'+language);
    await dialog.getByRole('button',{name:de?'Abbrechen':'Cancel'}).click();assert.ok(!(await events()).includes('disable'));
    await off.click();await page.evaluate(()=>jiffyTest.fail=true);await confirmOff.click();await row.getByRole('alert').waitFor();await off.waitFor();
    await off.click();await confirmOff.click();await on.waitFor();await row.getByRole('status').getByText(de?'Aus':'Off',{exact:true}).waitFor();
    await page.evaluate(()=>{
      jiffyTest.state='partial';jiffyTest.reason='rollback-pending';
      jiffyTest.recovery={kernal:'C64.rom',drives:[{id:'a',bus:8,rom:'1541.rom'},
        {id:'b',bus:9,rom:'1541-II_Original_ROM_vor_dem_Wechsel_gesicherte_Laufwerkskonfiguration.bin'}]};
    });
    await page.keyboard.press('Meta+1');await row.waitFor({state:'hidden'});await page.keyboard.press('Meta+5');
    await row.getByRole('button',{name:de?'Vorherigen Zustand wiederherstellen …':'Restore previous state…'}).click();
    await dialog.getByText(/^1541-II_Original_ROM/).waitFor();
    await checkCompactDecision(dialog,'jiffy-wiederherstellen-'+language);
    await page.keyboard.press('Escape');
    await page.evaluate(()=>{jiffyTest.state='unknown';jiffyTest.reason='unknown-kernal';});
    await page.keyboard.press('Meta+1');await row.waitFor({state:'hidden'});await page.keyboard.press('Meta+5');
    await row.getByText(de?/BASIC-Startbildschirm wechseln/:/Return to the BASIC startup screen/).waitFor();
    await row.getByRole('button',{name:de?'Status prüfen':'Check status'}).click();
    assert.equal((await events()).at(-1),'status');
    assert.deepEqual(errors,[]);console.log('PASS JiffyDOS '+language+', 900×600 at 125%, file picker/drop, import without reset, confirmation, cancel, verified switch, retry and restore.');
  } finally {await page.close();}
}
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});try{for(const lang of ['de','en'])await exercise(browser,lang);}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
