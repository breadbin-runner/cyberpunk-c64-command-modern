'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');

if (process.versions.electron) {
  const {app} = require('electron');
  app.setPath('userData',process.env.WORKBENCH_TEST_PROFILE);
  app.on('window-all-closed',()=>{}); // Keep the test host alive to verify the final on-close export.
  const {createDesktopWindow,setMenu} = require('../../src/main.cjs');
  app.whenReady().then(()=>{
    setMenu();
    createDesktopWindow({persistBounds:false,partition:'workbench-save-test'});
  });
} else {
  verify().catch(error=>{console.error(error);process.exitCode=1;});
}

async function verify() {
  const { _electron } = require('playwright');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(),'c64-workbench-save-'));
  const desktop = await _electron.launch({executablePath:require('electron'),args:[__filename,'--use-mock-keychain'],
    env:{...process.env,WORKBENCH_TEST_PROFILE:profile}});
  try {
    const page = await desktop.firstWindow();
    // Electron settles beforeunload itself; Playwright must not accept Chromium's notification.
    page.on('dialog',()=>{});
    page.setDefaultTimeout(12000);
    await page.waitForURL('app://command/index.html');
    await page.evaluate(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64tool-ultimate-enabled','false');
      localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true,startPage:'disk'}));
    });
    await page.reload();
    await page.locator('#wb-tab-content').waitFor();
    await desktop.evaluate(({dialog})=>{
      global.testChoices = [];
      global.testSaves = [];
      dialog.showMessageBox = async (_window,options)=>{
        if (options.buttons.length!==3 || options.cancelId!==1 || options.message!=='Änderungen am Disk-Image speichern?') throw Error('Unexpected confirmation');
        const choice = global.testChoices.shift();
        if (choice === 'stay-after-reading') {
          await new Promise(resolve=>setTimeout(resolve,6500));
          return {response:1};
        }
        return {response:choice ?? 1};
      };
      dialog.showSaveDialog = async ()=>{
        const target = global.testSaves.shift();
        if (target === 'wait') return new Promise(resolve=>{global.finishDiskSave=resolve;});
        return target ? {canceled:false,filePath:target} : {canceled:true};
      };
    });
    const fixture = path.resolve(__dirname,'../fixtures/test-disk-40t.d64');
    const changed = page.locator('.wb-changed');
    const notices = page.locator('.wb-image-name [role=status]');
    const filename = page.locator('.wb-image-name h2');
    const content = page.locator('#wb-panel-content');
    const edit = async name=>{
      await content.locator('.dw-disk-pane input[accept=".prg,.seq,.usr,.sid"]').setInputFiles({
        name:name+'.prg',mimeType:'application/octet-stream',buffer:Buffer.from([1,8,0,0])});
      await content.locator('.c64-file-name').filter({hasText:name}).first().waitFor();
      await changed.waitFor();
    };
    const loadDisk = async ()=>{
      await page.locator('.dw-workspace input[accept=".d64,.d71,.d81"]').first().setInputFiles(fixture);
      await page.waitForFunction(()=>document.querySelector('.wb-image-name h2')?.textContent==='test-disk-40t.d64');
      await page.locator('#wb-tab-content').click(); // real user activation for Chromium beforeunload
    };
    const exportDisk = async ()=>{
      await page.locator('.wb-image-actions').getByRole('button',{name:'Kopie speichern …'}).click();
      await page.locator('.c64-dialog-footer button').last().click();
    };
    const choices = async (choice,target)=>{
      await desktop.evaluate((_e,{choice,target})=>{
        if (choice !== undefined) global.testChoices.push(choice);
        if (target !== undefined) global.testSaves.push(target);
      },{choice,target});
    };
    const attempt = async (which,choice,target)=>{
      await choices(choice,target);
      await desktop.evaluate(({app,BrowserWindow,Menu},which)=>{
        const win=BrowserWindow.getAllWindows()[0];
        if(which==='quit')app.quit();
        else if(which==='close')win.close();
        else {
          const items=Menu.getApplicationMenu().items.flatMap(item=>item.submenu?.items||[]);
          if(app.isPackaged||items.some(item=>item.accelerator==='CmdOrCtrl+R'))throw Error('Unexpected plain reload shortcut');
          const reload=items.find(item=>item.accelerator==='CmdOrCtrl+Alt+Shift+R');
          if(!reload)throw Error('Missing development reload command');
          reload.click(reload,win);
        }
      },which);
      if (choice !== undefined && !(which==='close' && choice===0 && target)) {
        const deadline=Date.now()+7000;
        while(await desktop.evaluate(()=>global.testChoices.length)) {
          if(Date.now()>deadline)throw Error('Missing native decision for '+which);
          await new Promise(resolve=>setTimeout(resolve,30));
        }
      }
    };
    await loadDisk();
    const original = fs.readFileSync(fixture);
    async function expectedCopy(names) {
      const base64 = await page.evaluate(({source,names})=>{
        let data = Uint8Array.from(atob(source),character=>character.charCodeAt(0));
        for (const name of names) {
          const result = addFileToD64(data,name,new Uint8Array([1,8,0,0]),'PRG');
          if (!result.ok) throw Error(result.error);
        }
        return new Promise(resolve=>{
          const reader = new FileReader();
          reader.onload=()=>resolve(reader.result.split(',')[1]);
          reader.readAsDataURL(new Blob([data]));
        });
      },{source:original.toString('base64'),names});
      return Buffer.from(base64,'base64');
    }
    await edit('FIRST');
    await attempt('reload','stay-after-reading');
    await changed.waitFor();
    assert.equal(await filename.textContent(),'test-disk-40t.d64');
    await attempt('quit',1);
    await changed.waitFor();
    await attempt('close',1);
    await changed.waitFor();
    await attempt('close',0,null);
    await changed.waitFor();
    const manage = page.locator('.wb-image-actions details');
    await manage.locator('summary').click();
    await manage.locator('button').filter({hasText:'Disk schließen'}).click();
    await choices(undefined,null);
    await page.locator('.c64-dialog-footer').getByRole('button',{name:'Kopie speichern …'}).click();
    await changed.waitFor();
    await choices(undefined,null);
    await exportDisk();
    await notices.filter({hasText:'Speichern abgebrochen.'}).waitFor();
    await page.locator('.system-operation.op-cancelled').waitFor();
    await changed.waitFor();
    await choices(undefined,profile); // invalid destination: existing directory
    await exportDisk();
    await notices.filter({hasText:'konnte nicht gespeichert'}).waitFor();
    await changed.waitFor();

    const saved = path.join(profile,'copy.d64');
    await choices(undefined,'wait');
    await exportDisk();
    await page.waitForFunction(()=>document.querySelector('.wb-image-actions > button')?.disabled);
    await edit('SECOND');
    await desktop.evaluate((_e,file)=>global.finishDiskSave({canceled:false,filePath:file}),saved);
    await page.waitForFunction(()=>!document.querySelector('.wb-image-actions > button')?.disabled);
    await changed.waitFor();
    await notices.filter({hasText:'Neuere Änderungen sind noch ungesichert.'}).waitFor();
    assert.deepEqual(fs.readFileSync(saved),await expectedCopy(['FIRST']));
    await choices(undefined,saved);
    await exportDisk();
    await changed.waitFor({state:'detached'});
    await notices.filter({hasText:'Disk-Kopie gespeichert.'}).waitFor();
    assert.deepEqual(fs.readFileSync(saved),await expectedCopy(['FIRST','SECOND']));
    assert.deepEqual(fs.readFileSync(fixture),original);

    const nav = page.waitForEvent('domcontentloaded');
    await attempt('reload'); // confirmed copy is clean
    await nav;
    await loadDisk();
    await edit('THIRD');
    const discard = page.waitForEvent('domcontentloaded');
    await attempt('reload',2);
    await discard;
    await loadDisk();
    await edit('FOURTH');
    const lastCopy = await expectedCopy(['FOURTH']);
    const closed = page.waitForEvent('close');
    await attempt('close',0,saved);
    await closed;
    assert.deepEqual(fs.readFileSync(saved),lastCopy);
    console.log('PASS native reload and close, stay/discard/save, cancelled close-save and export, write failure, concurrent edit, exact saved revision, clean reload and original preserved.');
  } finally {
    await desktop.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(win=>win.destroy())).catch(()=>{});
    await desktop.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
}
