'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {launchPackaged} = require('./launch-packaged.cjs');

async function verifyEditor() {
  const executable = process.env.MAC_PACKAGE_EXECUTABLE;
  assert.ok(executable, 'Provide the packaged Mac executable');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-editor-qa-'));
  fs.writeFileSync(path.join(profile, 'install-counter.json'), '{"counted":true}');
  let app;
  try {
    app = await launchPackaged(executable, profile);
    const main = await app.firstWindow();
    await main.waitForFunction(() => !!window.c64Desktop?.openDesignEditor);
    await main.evaluate(() => {
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64-command-motion','off');
      localStorage.setItem('c64tool-ultimate-enabled','false');
      localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true}));
    });
    await main.reload({waitUntil:'load'});
    await main.locator('.modern-navigation').waitFor();
    async function openEditor() {
      const pending = main.context().waitForEvent('page');
      await main.evaluate(() => window.c64Desktop.openDesignEditor());
      const page = await pending;
      await page.waitForSelector('[data-action=undo]');
      await app.evaluate(({BrowserWindow}) => {
        const editor = BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().endsWith('/editor.html'));
        editor.focus();editor.webContents.focus();
      });
      return page;
    }
    let editor = await openEditor();
    const checkPreset = preset => editor.waitForFunction(expected=>document.querySelector('.de-preset[aria-pressed=true]')?.dataset.preset===expected,preset,{timeout:3500});
    const choose = preset => editor.locator('[data-preset="'+preset+'"]').click();
    const menuAction = action => app.evaluate(({Menu,BrowserWindow},action)=>{
      const item=Menu.getApplicationMenu().getMenuItemById('design-'+action);
      if (!item) throw Error('Editor '+action+' menu is missing');
      item.click(item,BrowserWindow.getFocusedWindow(),{});
    },action);
    const keyAction = redo => app.evaluate(({BrowserWindow},redo)=>{
      const win=BrowserWindow.getFocusedWindow();
      const modifiers=redo?['meta','shift']:['meta'];
      for(const type of ['keyDown','keyUp']) win.webContents.sendInputEvent({type,keyCode:'Z',modifiers});
    },redo);
    const checkMainColor = expected => main.waitForFunction(color=>{
      const root=document.querySelector('.c64-root');
      return root && getComputedStyle(root).getPropertyValue('--bg').trim()===color;
    },expected,{timeout:3500});
    for (const [preset,theme] of [['night','night'],['paper','paper'],['original','studio']]) {
      await choose(preset);
      await main.waitForFunction(value=>document.querySelector('.modern-shell')?.dataset.theme===value,theme);
    }
    await choose('c64');await choose('green');
    await keyAction(false);await checkPreset('c64');
    await keyAction(true);await checkPreset('green');
    await menuAction('undo');await checkPreset('c64');
    await menuAction('redo');await checkPreset('green');
    await editor.evaluate(()=>{
      const input=document.createElement('input');input.id='qa-editable';document.body.append(input);
      input.focus();document.execCommand('insertText',false,'Text');
    });
    await menuAction('undo');await editor.waitForFunction(()=>document.getElementById('qa-editable').value==='');
    await keyAction(true);await editor.waitForFunction(()=>document.getElementById('qa-editable').value==='Text');
    await checkPreset('green');
    await editor.locator('[data-action=save]').click();await editor.waitForFunction(()=>document.querySelector('[data-action=save]').disabled);
    await checkMainColor('#021006');
    assert.equal(JSON.parse(fs.readFileSync(path.join(profile,'design-profile.json'))).tokens['--bg'],'#021006');
    await choose('amber');await checkMainColor('#120800');
    await editor.locator('[data-action=discard]').click();await checkMainColor('#021006');
    await choose('amber');await checkMainColor('#120800');
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().endsWith('/editor.html')).close());
    await checkMainColor('#021006');
    const standardEdit=await app.evaluate(({Menu})=>{
      const menu=Menu.getApplicationMenu();
      return !menu.getMenuItemById('design-undo') && menu.items.some(group=>{
        const roles=group.submenu?.items.map(item=>item.role)||[];
        return roles.includes('undo')&&roles.includes('redo');
      });
    });
    assert.ok(standardEdit,'Main window retains the standard text-editing menu');
    editor=await openEditor();await checkPreset('green');
    assert.ok(await editor.locator('[data-action=undo]').isDisabled());
    console.log('PASS packaged editor: ⌘Z/⇧⌘Z act once, native Edit menu undo/redo, text-field history, live preview, save, discard, close/reopen and standard main-window menu.');
  } finally {
    await app?.close();
    fs.rmSync(profile,{recursive:true,force:true});
  }
}
verifyEditor().catch(error=>{console.error(error);process.exitCode=1;});
