'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'c64-dialog-folder-'));
  const root=path.resolve(__dirname,'../..');
  try {
    const page=await browser.newPage({viewport:{width:900,height:570},reducedMotion:'reduce'});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.clock.install();
    await page.addInitScript(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64-command-motion','off');
      localStorage.setItem('c64u-host','device.test');
      localStorage.setItem('c64tool-ultimate-enabled','true');
      localStorage.setItem('c64-command-preferences',JSON.stringify({startPage:'files',autoConnect:true,reducedMotion:true}));
      const waitForLed=new Promise(resolve=>window.finishLedRead=resolve);
      window.testRequests=[];
      window.c64Desktop={platform:'darwin',cancel(){},request:async(id,request)=>{
        const url=new URL(request.url);window.testRequests.push(url.pathname);
        let value={errors:[]};
        if(url.pathname==='/v1/info') value={firmware_version:'Audit',product:'C64 Ultimate',errors:[]};
        if(url.pathname==='/v1/drives') value={drives:[{a:{enabled:true,image_file:'A.d64',image_path:'/'}}],errors:[]};
        if(url.pathname.startsWith('/v1/configs/')) await waitForLed;
        if(url.pathname.endsWith(':remove')) {
          await new Promise(resolve=>window.finishEject=resolve);
          return {ok:false,status:503,headers:{},body:JSON.stringify({error:'Device unavailable'})};
        }
        if(url.pathname==='/list') value={path:'/',entries:[{name:'A.d64',size:174848,directory:false}]};
        return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(value)};
      }};
    });
    const site='http://127.0.0.1:39751';
    const dist=path.join(root,'dist');
    await page.route(site+'/**',route=>{
      const file=path.resolve(dist,'.'+decodeURIComponent(new URL(route.request().url()).pathname));
      return file.startsWith(dist+path.sep) && fs.existsSync(file) ? route.fulfill({path:file}) : route.abort();
    });
    await page.goto(site+'/index.html');
    const fixture=path.join(root,'test/fixtures/test-disk-40t.d64');
    const modal=page.locator('dialog.workspace-dialog:modal');
    const button=(area,name)=>area.getByRole('button',{name,exact:true});
    const isFocused=locator=>locator.evaluate(el=>document.activeElement===el);
    const activate=async trigger=>{await trigger.focus();await page.keyboard.press('Enter');};
    const withFile=async(trigger,file)=>{
      const picker=page.waitForEvent('filechooser');
      await activate(trigger);
      await (await picker).setFiles(file);
    };
    async function keyboard(label,opener,initial) {
      await modal.waitFor();
      assert.ok(await modal.evaluate(el=>document.getElementById(el.getAttribute('aria-describedby'))?.textContent.trim()),label+' description');
      const controls=modal.locator('button:enabled,input:enabled');
      const count=await controls.count();
      assert.ok(count>=2,label);
      assert.ok(await isFocused(initial),label+' initial focus');
      const start=await controls.evaluateAll(els=>els.indexOf(document.activeElement));
      for(const direction of [1,-1]) {
        for(let i=1;i<=count;i++) {
          await page.keyboard.press(direction===1?'Tab':'Shift+Tab');
          const index=(start+direction*i+count*2)%count;
          assert.ok(await isFocused(controls.nth(index)),label+' Tab order '+index);
        }
      }
      await page.keyboard.press('Escape');
      await modal.waitFor({state:'detached'});
      assert.ok(await isFocused(opener),label+' return focus');
      console.log('PASS',label,'start, Tab, Shift+Tab, Escape, opener');
    }
    const local=button(page,'Lokale Dateien wählen');
    await local.focus();
    await page.waitForFunction(()=>[...document.querySelectorAll('.dw-manager-primary > button')].some(el=>el.textContent==='Ordner hochladen'&&!el.disabled));
    await page.locator('.dw-manager .dw-file-list[aria-label]').filter({visible:true}).last().evaluate(el=>{
      const data=new DataTransfer();
      data.items.add(new File([new Uint8Array([1,2,3])],'A.d64'));
      el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));
    });
    await modal.waitFor();
    // Hold the notice at its normal on-screen position for the two image captures.
    await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now())+100));
    await page.evaluate(()=>window.finishLedRead());
    await page.clock.runFor(35);
    const toast=page.locator('.system-operation.op-success').filter({hasText:/ULTIMATE.VERBINDUNG BEREIT/i});
    await toast.waitFor({state:'attached'});
    const replace=button(modal,'Datei ersetzen');
    const bounds=await replace.boundingBox();
    assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=900&&bounds.y+bounds.height<=570);
    assert.ok(await toast.evaluate(el=>getComputedStyle(el).visibility==='hidden'));
    const rect=await toast.evaluate(el=>el.getBoundingClientRect().toJSON());
    assert.ok(rect.x<bounds.x+bounds.width&&rect.y<bounds.y+bounds.height&&rect.right>bounds.x&&rect.bottom>bounds.y,
      'Connection notice occupies the original collision area');
    const before=await page.screenshot({clip:bounds});
    await toast.evaluate(el=>el.style.display='none');
    assert.deepEqual(await page.screenshot({clip:bounds}),before,'Every pixel of Replace file is unchanged with the notice removed');
    await toast.evaluate(el=>el.style.removeProperty('display'));
    if(process.env.DIALOG_SCREENSHOT)await page.screenshot({path:process.env.DIALOG_SCREENSHOT});
    console.log('PASS 900 × 570, actual connection notice and upload conflict, full button pixel comparison');
    await keyboard('Upload conflict after drop',local,modal.getByRole('textbox'));
    assert.ok(await toast.isVisible(),'An active notice is visible again after the decision');
    await page.clock.resume();
    await page.keyboard.press('Meta+7');
    const add=button(page,'Uploads hinzufügen');
    await withFile(add,{name:'A.d64',mimeType:'application/octet-stream',buffer:Buffer.from([1,2,3])});
    await keyboard('Upload conflict from file picker',add,modal.getByRole('textbox'));
    assert.equal(await page.evaluate(()=>window.testRequests.includes('/upload')),false);
    await page.keyboard.press('Meta+2');
    async function menuItem(menu,name) {
      if(!await menu.evaluate(el=>el.open))await activate(menu.locator('summary'));
      return button(menu,name);
    }
    const eject=button(page.locator('.dw-disk-tools'),'Laufwerk A auswerfen');
    await activate(eject);await keyboard('Eject drive A',eject,modal.locator('button').first());
    assert.equal(await page.evaluate(()=>window.testRequests.some(p=>p.endsWith(':remove'))),false);
    await activate(eject);await modal.locator('button').last().click();
    await page.waitForFunction(()=>typeof window.finishEject==='function');
    await page.keyboard.press('Tab');await page.keyboard.press('Escape');
    assert.ok(await isFocused(modal),'Busy eject keeps focus in its open dialog');
    await page.evaluate(()=>window.finishEject());
    await modal.getByRole('alert').waitFor();
    assert.ok(await isFocused(modal.locator('button').first()),'Failed eject returns to Cancel');
    await page.keyboard.press('Escape');
    await modal.waitFor({state:'detached'});
    assert.ok(await isFocused(eject));
    fs.writeFileSync(path.join(folder,'A.d64'),'fixture');
    const upload=button(page.locator('.dw-manager-primary'),'Ordner hochladen');
    await withFile(upload,folder);await keyboard('Folder preview',upload,modal.locator('button').first());

    await page.keyboard.press('Meta+3');
    const flip=page.locator('.dw-flip:visible');
    const load=button(flip,'Set laden');
    const set={format:'c64-command-disk-set',version:1,name:'Dialog test',disks:[
      {source:'ultimate',name:'A.d64',host:'http://device.test',path:'/A.d64'}]};
    const setFile={name:'test.c64set',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(set))};
    await withFile(load,setFile);await keyboard('Disk set from file',load,modal.locator('button').first());
    await withFile(load,setFile);await button(modal,'Set laden').click();
    await modal.waitFor({state:'detached'});assert.ok(await isFocused(load));
    await activate(button(flip,'Session speichern'));
    const session=button(flip,'Session laden');
    await activate(session);await keyboard('Saved disk set',session,modal.locator('button').first());

    await page.keyboard.press('Meta+6');
    const hero=page.locator('.wb-image-actions');
    const manage=hero.locator('details');
    const blank=await menuItem(manage,'Neue D64 anlegen');
    await activate(blank);await keyboard('New disk',blank,modal.getByRole('textbox').first());
    await activate(blank);
    const diskName=modal.getByRole('textbox',{name:'Disk-Name',exact:true});
    const diskId=modal.getByRole('textbox',{name:'Disk-ID',exact:true});
    await diskId.fill('123');
    await diskId.press('Enter');
    assert.ok(await isFocused(diskId));
    assert.equal(await diskId.getAttribute('aria-invalid'),'true');
    assert.equal(await diskName.inputValue(),'NEW DISK');
    await modal.getByRole('alert').filter({hasText:'2 darstellbaren PETSCII-Zeichen'}).waitFor();
    await page.keyboard.press('Escape');
    await withFile(button(hero,'Disk-Image öffnen'),fixture);
    const save=button(hero,'Kopie speichern …');
    await activate(save);await keyboard('Export disk',save,modal.getByRole('textbox'));
    await page.evaluate(()=>{window.c64Desktop.saveDiskImage=async name=>{window.qaExportName=name;return 'saved';};});
    await activate(save);
    const exportName=modal.getByRole('textbox',{name:'Dateiname ohne Endung',exact:true});
    for(const invalid of ['','../disk','LPT1','Ü'.repeat(126)]){
      await exportName.fill(invalid);await exportName.press('Enter');
      await modal.getByRole('alert').waitFor();
      assert.equal(await exportName.inputValue(),invalid);
      assert.ok(await isFocused(exportName));
      assert.equal(await page.evaluate(()=>window.qaExportName),undefined);
    }
    const longName='Meine Disk-Sicherung – Dezember';
    await exportName.fill(longName);await exportName.press('Enter');
    await modal.waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>window.qaExportName),longName+'.d64');
    const row=page.locator('.dw-disk-pane .c64-file-main').filter({hasText:'FORTY TRACK'}).first();
    await row.click();
    const rename=page.locator('button[title="Verzeichniseintrag umbenennen"]');
    await activate(rename);await keyboard('Rename entry',rename,modal.getByRole('textbox'));
    await activate(rename);
    const newName=modal.getByRole('textbox',{name:'Neuer Dateiname',exact:true});
    for(const invalid of ['   ','Z'.repeat(17),'SCHÖN']){
      await newName.fill(invalid);await newName.press('Enter');
      assert.ok(await isFocused(newName));
      assert.equal(await newName.getAttribute('aria-invalid'),'true');
      assert.equal(await newName.inputValue(),invalid);
      await modal.getByRole('alert').waitFor();
    }
    await page.keyboard.press('Escape');assert.ok(await isFocused(rename));
    console.log('PASS invalid disk IDs, PETSCII entry names and host filenames retain input; long Unicode exports keep their exact name');
    const remove=page.locator('button[title="Verzeichniseintrag löschen"]');
    await activate(remove);await keyboard('Delete entry',remove,modal.locator('button').first());
    await activate(rename);
    await modal.getByRole('textbox').fill('CHANGED');await modal.locator('.c64-dialog-footer button').last().click();
    const close=await menuItem(manage,'Disk schließen');
    await activate(close);await keyboard('Close modified disk',close,modal.locator('button').first());
    await page.locator('.wb-changed').waitFor();
    await activate(blank);
    await button(modal,'Verwerfen').click();
    await keyboard('New disk after discard prompt',blank,modal.getByRole('textbox').first());
    await page.locator('.dw-disk-pane .c64-file-main').filter({hasText:'CHANGED'}).click();
    await activate(remove);await modal.locator('.c64-dialog-footer button').last().click();
    await modal.waitFor({state:'detached'});
    assert.ok(await isFocused(page.locator('#wb-tab-content')),'Deleted entry returns to the workbench tab');
    assert.deepEqual(errors,[]);
  } finally {await browser.close();fs.rmSync(folder,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
