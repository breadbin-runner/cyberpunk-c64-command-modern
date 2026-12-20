'use strict';
const {chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});const page=await browser.newPage();
try{await page.addInitScript(()=>{localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-language','en');});await page.goto('file://'+path.resolve('dist/index.html'));await page.waitForSelector('.cc-module-nav');await page.evaluate(()=>{
 document.getElementById('root').style.display='none';const el=document.createElement('div');el.id='rom-qa';el.className='c64-root';document.body.appendChild(el);const root=ReactDOM.createRoot(el);
 window.qaSong=n=>ReactDOM.flushSync(()=>root.render(React.createElement(LocalSidPlayer,{key:'track:'+n,song:n,getBytes:async()=>new Uint8Array()})));window.qaSong(1);
 });
 const panel=page.locator('#rom-qa');await panel.locator('.sid-rom-settings summary').click();await panel.locator('input[type=file]').setInputFiles([{name:'kernal.rom',mimeType:'application/octet-stream',buffer:Buffer.alloc(8192)},{name:'basic.rom',mimeType:'application/octet-stream',buffer:Buffer.alloc(8192)},{name:'chargen.rom',mimeType:'application/octet-stream',buffer:Buffer.alloc(4096)}]);await panel.getByText('ROMs loaded for this session.').waitFor();await page.evaluate(()=>window.qaSong(2));await panel.locator('.sid-rom-settings summary').click();assert.equal(await panel.getByText('ROMs loaded for this session.').count(),1);console.log('PASS session ROMs remain loaded after selecting another subtune');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
