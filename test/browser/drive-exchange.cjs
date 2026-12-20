'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const dist=path.resolve(process.argv[2]||'dist');
const proof=process.env.DRIVE_STORY_FRAMES;
const lang=process.env.DRIVE_STORY_LANGUAGE==='de'?'de':'en';
const insert=(lang==='de'?'Auswahl einlegen':'Insert selected')+' Quest • Side B.d64';
const confirmed=lang==='de'?'Vom Ultimate bestätigt':'Confirmed by Ultimate';
const fixture=fs.readFileSync('test/fixtures/test-disk-40t.d64');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    for(const setting of ['full','system','app','compact']){
      const compact=setting==='compact';
      const quiet=setting==='system'||setting==='app';
      const page=await browser.newPage({viewport:compact?{width:720,height:454}:{width:1320,height:860},reducedMotion:setting==='system'?'reduce':'no-preference'});
      page.setDefaultTimeout(8000);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(({setting,lang})=>{
        localStorage.setItem('c64-command-language',lang);
        localStorage.setItem('c64-command-setup-done','1');
        localStorage.setItem('c64-command-motion',setting==='app'?'off':'on');
        localStorage.setItem('c64u-host','192.168.77.64');
        localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:setting==='app',startPage:'home'}));
        const mock=window.driveMock={mounted:'Quest • Side A.d64',behavior:'hold',writes:[],sent:''};
        const json=data=>({ok:true,status:200,headers:{'content-type':'application/json'},body:new TextEncoder().encode(JSON.stringify(data))});
        window.c64Desktop={platform:'darwin',version:'test',credentials:{initial:{available:false,rest:'',ftp:''}},
          setLanguage(){},syncRadioPassword(){},cancel(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},
          request:async(id,r)=>{
            const url=new URL(r.url);
            if(url.pathname==='/v1/drives')return json({drives:[{a:{enabled:true,type:'1541',bus_id:8,image_file:mock.mounted,image_path:'/Temp'}}],errors:[]});
            if(url.pathname==='/v1/info')return json({product:'Ultimate',errors:[]});
            if(url.pathname==='/v1/drives/a:mount'){
              mock.writes.push(r.method+' '+url.pathname+url.search);
              mock.sentSide=new Uint8Array(r.body)[32];
              mock.sent=/filename="([^"]+)"/.exec(r.headers['content-disposition'])[1];
              if(mock.behavior==='hold'){await new Promise(resolve=>mock.release=resolve);mock.mounted=mock.sent;}
              if(mock.behavior==='error')return {...json({errors:['Disk image rejected']}),status:500};
              if(mock.behavior==='mismatch')mock.mounted='Different disk.d64';
              return json({errors:[]});
            }
            if((r.method||'GET')!=='GET')mock.writes.push(r.method+' '+url.pathname);
            return json({errors:[]});
          }};
      },{setting,lang});
      await page.goto('file://'+path.join(dist,'index.html'));
      await page.locator('.cc-module-nav').waitFor();
      await page.keyboard.press('Escape');await page.keyboard.press('Meta+3');
      const flip=page.locator('.dw-flip-body'),card=page.locator(compact?'.cx-exchange-inline':'.cx-exchange-overlay');
      await flip.locator('.dw-toolbar button:enabled').first().waitFor();
      const sides=['A','B'].map(side=>{
        const buffer=Buffer.from(fixture);buffer[32]=side.charCodeAt(0);
        return {name:'Quest • Side '+side+'.d64',buffer,mimeType:'application/octet-stream'};
      });
      await flip.locator('input[accept=".d64,.d71,.d81"]').setInputFiles(sides);
      await flip.locator('.dw-set-select').filter({hasText:'Quest • Side B.d64'}).click();
      assert.ok(await flip.getByRole('button',{name:insert,exact:true}).evaluate(el=>el.classList.contains('is-primary')));
      const listTop=await flip.locator('.dw-set-list').evaluate(el=>el.getBoundingClientRect().top);
      await flip.getByRole('button',{name:insert,exact:true}).click();
      await card.waitFor();
      const waitState=state=>card.filter({visible:true}).locator('xpath=self::*[@data-state="'+state+'"]').waitFor();
      const verifyClear=async()=>{
        if(!compact)return;
        const metrics=await card.evaluate(el=>{
          const r=el.getBoundingClientRect();
          const controls=document.querySelectorAll('button,select,.dw-set-list li');
          const overlaps=[...controls].filter(control=>{
            const b=control.getBoundingClientRect();
            return b.width>0&&b.height>0&&r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top;
          });
          return {width:r.width,height:r.height,listTop:document.querySelector('.dw-set-list').getBoundingClientRect().top,
            overlaps:overlaps.map(control=>control.getAttribute('aria-label')||control.textContent.trim())};
        });
        assert.ok(metrics.width>40&&metrics.height>=30,'The compact scene must remain visible');
        assert.deepEqual(metrics.overlaps,[],'The painted scene must not cover a control');
        assert.equal(await page.locator('.cx-exchange-overlay').count(),0,'Only the inline scene is painted');
        return metrics;
      };
      if(compact)assert.equal((await verifyClear()).listTop,listTop,'Showing the scene must not move the list');
      await page.waitForFunction(()=>window.driveMock.sentSide===66);
      if(!compact){
        assert.equal(await card.locator('.cx-exchange-address').innerText(),(lang==='de'?'Laufwerk':'Drive')+' A · IEC 8');
        assert.ok((await card.innerText()).includes('Quest • Side A.d64'));
      }
      if(!compact)assert.ok((await card.innerText()).includes('Quest • Side B.d64'));
      const picture=async name=>{
        if(!proof)return;
        fs.mkdirSync(proof,{recursive:true});await card.screenshot({path:path.join(proof,name+(compact?'-compact':setting==='app'?'-app':'')+'.png'),timeout:2000});
      };
      if(!quiet){
        await waitState('remove');await verifyClear();
        if(compact)assert.match(await card.innerText(),/Quest • Side A\.d64/);
        const out=await card.locator('.physical-disk').getAttribute('transform');
        await picture('01-remove');
        await waitState('insert');await verifyClear();
        if(compact)assert.match(await card.innerText(),/Quest • Side B\.d64/);
        await picture('02-insert');
        await waitState('wait');await verifyClear();
        assert.notEqual(await card.locator('.physical-disk').getAttribute('transform'),out);
        assert.equal(await card.locator('.open-latch-photo').isVisible(),true);
      }else{
        assert.equal(await card.getAttribute('data-state'),'wait');
        const a=await card.locator('svg').innerHTML();await page.waitForTimeout(230);
        assert.equal(await card.locator('svg').innerHTML(),a);
        assert.equal(await card.locator('.cx-exchange-steps').count(),0);
        await picture('05-reduced');
      }
      await page.evaluate(()=>window.driveMock.release());
      await waitState('done');await verifyClear();
      await page.waitForTimeout(275);assert.equal(await card.locator('.open-latch-photo').isVisible(),false);
      assert.ok((await card.innerText()).includes(confirmed));
      await picture(quiet?'06-reduced-confirmed':'03-confirmed');
      if(!quiet){
        for(const [behavior,state] of [['mismatch','accepted'],['error','failed']]){
          await page.evaluate(behavior=>window.driveMock.behavior=behavior,behavior);
          await flip.getByRole('button',{name:insert,exact:true}).click();
          await waitState(state);await verifyClear();
          assert.ok(!(await card.innerText()).includes(confirmed));
          assert.equal(await card.locator('.moving-latch').count(),0);
          if(state==='failed')assert.match(await card.innerText(),/Disk image rejected/);
          await page.waitForTimeout(250);
          await picture(state==='failed'?'04-error':'04-unverified');
        }
      }
      const writes=await page.evaluate(()=>window.driveMock.writes);
      assert.equal(writes.length,quiet?1:3);assert.ok(writes.every(s=>s==='POST /v1/drives/a:mount?type=d64&mode=readonly'));
      assert.deepEqual(errors,[]);await page.close();
    }
    console.log('PASS Drive A / IEC 8, old/new filenames, 1541 latch and disk phases, confirmed, mismatched and failed readback, stationary reduced motion, compact animation clears all controls at 720×454, and no extra device writes.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
