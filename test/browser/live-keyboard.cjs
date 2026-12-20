'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
async function keyboardGeometry(dialog) {
  return dialog.evaluate(el => {
    const bounds=node=>{
      const {x,y,width,height}=node.getBoundingClientRect();
      return {x,y,width,height};
    };
    const body=el.querySelector('.c64-dialog-body');
    return {
      dialog:bounds(el), status:bounds(el.querySelector('.device-key-status')),
      keys:bounds(el.querySelector('.device-key-layout')),
      footer:bounds(el.querySelector('.device-key-foot')),
      scroll:[window.scrollX, window.scrollY, el.scrollTop, body.scrollTop],
    };
  });
}

async function checkStableWhileTyping(page, dialog) {
  const baseline=await keyboardGeometry(dialog);
  for(const keys of [['a'],['Space'],['ArrowDown'],['Shift','ArrowLeft']]) {
    for(const key of keys) await page.keyboard.down(key);
    await dialog.locator('.device-key-status[data-held="true"]').waitFor();
    assert.deepEqual(await keyboardGeometry(dialog),baseline,'Layout changed on '+keys.join('+'));
    for(const key of [...keys].reverse()) await page.keyboard.up(key);
    await dialog.locator('.device-key-status[data-held="false"]').waitFor();
    assert.deepEqual(await keyboardGeometry(dialog),baseline,'Layout changed on release');
  }
}

(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
try{
 const platform=process.argv.includes('--windows')?'win32':'darwin';
 const primary=platform==='win32'?'Control':'Meta';
 await page.addInitScript(platform=>{localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64u-host','192.0.2.64');localStorage.setItem('c64tool-ultimate-enabled','true');window.__keyboardCalls=[];
 window.c64Desktop={platform,version:'test',setLanguage(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},
 request:async(_id,req)=>{const path=new URL(req.url).pathname;const data=path==='/v1/info'?{info:{product:'C64 Ultimate',firmware_version:'TEST'}}:path==='/v1/drives'?{drives:[]}:{errors:[]};
 return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};},cancel(){},liveKeyboard:async(action,payload)=>{window.__keyboardCalls.push({action,payload});return action==='start'?'session-1':undefined;}};},platform);
 await page.goto('file://'+path.resolve('dist/index.html'));await page.waitForSelector('.cc-module-nav');
 // The global shortcut should overlay the current workspace and release real keys on close.
 await page.waitForSelector('#root:not([inert])');
 await page.keyboard.press(primary+'+9');
 const radio=page.locator('.world-radio');
 await radio.waitFor();
 const station=radio.locator('.wr-station-select').first();
 await page.waitForSelector('.cc-header-device:not(.is-offline)');
 await station.focus();
 await page.keyboard.press(primary+'+k');
 const shortcutDialog=page.getByRole('dialog',{name:'Live keyboard'});
 await shortcutDialog.getByText('Input active',{exact:true}).waitFor();
 assert.equal(await page.locator('main[data-workspace="radio"]').count(),1);
 assert.equal(await page.evaluate(()=>window.__keyboardCalls.some(x=>x.action==='input')),false);
 await page.keyboard.press('F2');
 await page.keyboard.press('Escape');
 await shortcutDialog.waitFor({state:'detached'});
 await page.waitForFunction(el=>el===document.activeElement,await station.elementHandle());
 assert.equal(await page.evaluate(()=>window.__keyboardCalls.filter(x=>x.action==='start').length),1);
 await page.keyboard.press(primary+'+,');
 const settings=page.locator('.cx-settings');
 await settings.waitFor();
 await settings.getByRole('button',{name:'Help',exact:true}).click();
 await settings.getByText('Keyboard shortcuts',{exact:true}).waitFor();
 await page.keyboard.press(primary+'+k');
 assert.equal(await shortcutDialog.count(),0);
 await settings.getByRole('button',{name:'Close',exact:true}).click();
 await radio.getByLabel('Country filter').focus();
 await page.keyboard.press(primary+'+k');
 assert.equal(await shortcutDialog.count(),0);
 await page.locator('.modern-navigation [data-page="remote"]').click();
 await page.getByRole('button',{name:'Live keyboard'}).click();
 const realDialog=page.getByRole('dialog',{name:'Live keyboard'});
 await realDialog.getByText('Input active',{exact:true}).waitFor();
 await page.evaluate(()=>document.fonts.ready);
 for(const width of [1200,390]){
   await page.setViewportSize({width,height:800});
   await checkStableWhileTyping(page,realDialog);
   await realDialog.getByRole('button',{name:'All 66 keys'}).click();
   await checkStableWhileTyping(page,realDialog);
   await realDialog.getByRole('button',{name:'Special keys only'}).click();
 }
 await page.keyboard.press('Escape');
 await page.setViewportSize({width:1200,height:800});
 await page.evaluate(()=>{window.__keyboardCalls=[];document.getElementById('root').style.display='none';const e=document.createElement('div');e.id='keyboard-test';e.className='c64-root';document.body.appendChild(e);const root=ReactDOM.createRoot(e);window.__setKeyboardHost=base=>ReactDOM.flushSync(()=>root.render(React.createElement(LiveKeyboardControl,{base,password:'',ready:true})));window.__setKeyboardHost('http://127.0.0.1');});
 const fixture=page.locator('#keyboard-test');await fixture.getByRole('button',{name:'Live keyboard'}).click();await fixture.getByText('Input active',{exact:true}).waitFor();
 assert.equal(await fixture.locator('.device-specials [data-cap]').count(),6);
 await page.keyboard.down('a');assert.equal(await fixture.locator('.device-key-echo').textContent(),'A');await page.keyboard.up('a');await page.keyboard.press('F2');
 await page.waitForFunction(()=>window.__keyboardCalls.filter(x=>x.action==='input').length>=4);
 let calls=await page.evaluate(()=>window.__keyboardCalls);assert.deepEqual(calls.filter(x=>x.action==='input').map(x=>x.payload.keys),[['a'],[],['left_shift','f1'],[]]);
 assert.equal(await fixture.getByRole('dialog').count(),1);
 await fixture.getByRole('button',{name:'All 66 keys'}).click();
 assert.equal(await fixture.locator('[data-cap]').count(),66);
 const directions=[
   ['ArrowDown','cursor_up_down',false],['ArrowUp','cursor_up_down',true],
   ['ArrowRight','cursor_left_right',false],['ArrowLeft','cursor_left_right',true]
 ];
 const inputs=()=>page.evaluate(()=>window.__keyboardCalls.filter(x=>x.action==='input').map(x=>x.payload.keys));
 for(const [arrow,cap,reverse] of directions){
   const expected=[reverse?['right_shift',cap]:[cap],[]];
   const before=(await inputs()).length;
   await page.keyboard.press(arrow);
   assert.deepEqual((await inputs()).slice(before),expected,arrow);
   const button=fixture.locator('[data-cap="'+cap+'"]');
   await button.scrollIntoViewIfNeeded();
   const {x,y,width,height}=await button.boundingBox();
   await page.mouse.click(x+width*(reverse?0.75:0.25),y+height/2);
   assert.deepEqual((await inputs()).slice(before+2),expected,cap+' '+arrow);
 }
 await fixture.locator('.device-key-done').focus();await page.keyboard.press('Tab');
 assert.equal(await fixture.locator('.large-dialog-close').evaluate(element=>element===document.activeElement),true);
 const lock=fixture.locator('[data-cap="shift_lock"]');
 await lock.click();assert.equal(await lock.getAttribute('aria-pressed'),'true');
 await fixture.locator('[data-cap="a"]').click();await lock.click();
 assert.deepEqual(await page.evaluate(()=>window.__keyboardCalls.filter(x=>x.action==='input').slice(-4).map(x=>x.payload.keys)),[['left_shift'],['a'],[],[]]);
 assert.equal(await lock.getAttribute('aria-pressed'),'false');
 await fixture.getByRole('button',{name:'Special keys only'}).click();assert.equal(await fixture.locator('[data-cap]').count(),6);

 await page.keyboard.down('b');await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await page.waitForFunction(()=>window.__keyboardCalls.some(x=>x.action==='stop'));
 calls=await page.evaluate(()=>window.__keyboardCalls);assert.equal(calls.at(-1).action,'stop');assert.equal(await fixture.getByRole('dialog').count(),0);
 await fixture.getByRole('button',{name:'Live keyboard'}).click();await fixture.getByText('Input active',{exact:true}).waitFor();await page.keyboard.press('Escape');await page.waitForFunction(()=>window.__keyboardCalls.filter(x=>x.action==='stop').length===2);assert.equal(await fixture.getByRole('dialog').count(),0);
 await fixture.getByRole('button',{name:'Live keyboard'}).click();await fixture.getByText('Input active',{exact:true}).waitFor();await page.evaluate(()=>window.__setKeyboardHost('http://127.0.0.2'));await page.waitForFunction(()=>window.__keyboardCalls.filter(x=>x.action==='stop').length===3);await fixture.getByRole('dialog').waitFor({state:'detached'});
 assert.deepEqual(errors,[]);console.log('PASS keyboard UI key down/up, all four cursor directions (physical and on-screen), F2, blur, Escape and connection change');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
