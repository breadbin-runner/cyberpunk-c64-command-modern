'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const disk=fs.readFileSync('test/fixtures/test-disk-40t.d64');
  const sid=fs.readFileSync('assets/examples/SID-Check.sid');
  const data={disk,sid,prg:Buffer.from([1,8,0,0]),crt:Buffer.from('C64 CARTRIDGE   '),mod:Buffer.from('Song')};
  const extensions={disk:'d64',sid:'sid',prg:'prg',crt:'crt',mod:'mod'};
  const motions={disk:'deck-disk-land',sid:'deck-sid-land',prg:'deck-program-land',crt:'deck-cartridge-land',mod:'deck-module-land'};
  try{
    for (const mode of ['normal','system-reduced','app-reduced']){
      const page=await browser.newPage({viewport:{width:1100,height:800},reducedMotion:mode==='system-reduced'?'reduce':'no-preference'});
      page.setDefaultTimeout(10000);
      const errors=[];page.on('pageerror',error=>errors.push(error.message));
      await page.addInitScript(mode=>{
        localStorage.setItem('c64-command-language','en');
        localStorage.setItem('c64-command-setup-done','1');
        localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:true,reducedMotion:mode==='app-reduced',dropMode:'instant'}));
        localStorage.setItem('c64u-host','192.0.2.64');
        localStorage.setItem('c64tool-ultimate-enabled','true');
        window.__landings=[];window.__starts=[];
        document.addEventListener('animationstart',event=>{
          if(event.animationName.startsWith('deck-'))window.__landings.push(event.animationName);
        });
        window.c64Desktop={
          version:'QA',credentials:{initial:{available:false,rest:'',ftp:''}},
          request:async(_,request)=>{
            const url=new URL(request.url);
            if(url.pathname.includes('/v1/runners:'))window.__starts.push({route:url.pathname,bytes:Array.from(new Uint8Array(request.body))});
            const body=url.pathname==='/v1/info'?{firmware_version:'QA',errors:[]}:url.pathname==='/v1/drives'?{drives:[{a:{enabled:true,type:'1541',image_file:''}},{b:{enabled:false}}],errors:[]}:{errors:[],entries:[]};
            return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(body)};
          },cancel:()=>{},setLanguage:()=>{},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},
        };
      }, mode);
      await page.goto('file://'+path.resolve('dist/index.html'));
      const hero=page.locator('.modern-media-hero');
      const figure=hero.locator('.modern-media-figure');
      const actions=page.locator('.dw-media-actions');
      const picker=page.locator('.dw-media-card input[accept*=".c64set"]');
      await hero.waitFor();
      await page.keyboard.press('Escape');
      await hero.locator('.dw-media-pick button').first().click({trial:true,timeout:20000});
      await page.locator('.cc-header-device:not(.is-offline)').waitFor({timeout:15000});
      assert.equal(await hero.getAttribute('data-medium'),'empty');
      assert.equal(await hero.locator('button.is-primary').innerText(),'From computer…');
      assert.equal(await figure.evaluate(node=>getComputedStyle(node).animationName),'none');
      for(const kind of Object.keys(data)){
        await page.evaluate(()=>{window.__landings=[];});
        const filename='Arrival.'+extensions[kind];
        await picker.setInputFiles({name:filename,mimeType:'application/octet-stream',buffer:data[kind]});
        await hero.locator('.dw-media-selection strong').filter({hasText:filename}).waitFor();
        assert.equal(await hero.getAttribute('data-medium'),kind);
        const primaryAction=actions.locator('button.is-primary');
        assert.ok(await primaryAction.isEnabled());
        assert.equal(await primaryAction.innerText(),kind==='disk'?'Mount and start':['sid','mod'].includes(kind)?'Play':'Start');
        assert.equal(await figure.evaluate(node=>getComputedStyle(node).animationName),mode==='normal'?motions[kind]:'none');
        assert.equal(await figure.locator('[data-literal]').last().textContent(),'Arrival');
        assert.equal(await actions.getByRole('button',{name:'Mount only',exact:true}).count(),kind==='disk'?1:0);
        assert.equal(await actions.getByRole('button',{name:'View directory',exact:true}).count(),kind==='disk'?1:0);
        if(mode==='normal'){
          await page.waitForFunction(expected=>window.__landings.includes(expected),motions[kind]);
          await page.waitForFunction(()=>window.__landings.includes('deck-action-ready'));
          assert.equal(await figure.evaluate(node=>getComputedStyle(node).animationIterationCount),'1');
        }else{
          assert.equal(await actions.locator('.is-primary').evaluate(node=>getComputedStyle(node).animationName),'none');
        }
      }
      assert.deepEqual(await page.evaluate(()=>window.__starts),[],'file picker stays passive with instant drop enabled');
      await page.evaluate(()=>{window.__landings=[];});
      await picker.setInputFiles({name:'Arrival.mod',mimeType:'application/octet-stream',buffer:data.mod});
      if(mode==='normal')await page.waitForFunction(()=>window.__landings.includes('deck-module-land'));
      await picker.setInputFiles({name:'Bad.d64',mimeType:'application/octet-stream',buffer:Buffer.from([1])});
      await page.getByText('The disk image does not match its D64, D71 or D81 file type.',{exact:true}).waitFor();
      assert.equal(await hero.getAttribute('data-medium'),'mod','invalid image leaves the accepted file visible');
      const transfer=await page.evaluateHandle(()=>{
        const dt=new DataTransfer();dt.items.add(new File([new Uint8Array([1,8,5,0])],'Drop.prg'));return dt;
      });
      await page.locator('.dw-media-drop').dispatchEvent('drop',{dataTransfer:transfer});
      await transfer.dispose();
      await page.waitForFunction(()=>window.__starts.length>0);
      assert.deepEqual(await page.evaluate(()=>window.__starts),[{route:'/v1/runners:run_prg',bytes:[1,8,5,0]}]);
      assert.equal(await hero.getAttribute('data-medium'),'prg');
      await page.waitForFunction(()=>document.querySelector('.dw-media-drop').dataset.arriving==='false');
      await page.evaluate(()=>{window.__landings=[];});
      if(!await page.locator('.modern-nav-item[data-page="tools"]').isVisible())await page.locator('.studio-tools-toggle').click();
      await page.locator('.modern-nav-item[data-page="tools"]').click();await page.locator('.modern-tools-grid').waitFor();
      await page.locator('.modern-nav-item[data-page="home"]').click();await page.locator('.modern-nav-item[data-page="home"][aria-current=page]').waitFor();
      await page.waitForFunction(()=>{const art=document.querySelector('.modern-media-figure[data-kind=prg]');return art?.isConnected&&art.getClientRects().length;});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.ok(await figure.evaluate(node=>node.getAnimations().every(animation=>!animation.animationName?.startsWith('deck-'))),'opening the workspace again does not replay a landing');
      assert.deepEqual(await page.evaluate(()=>window.__landings),[]);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log('PASS '+mode+': five typed files, actual motion policy, repeat selection, invalid image, passive picker and one instant drop.');
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
