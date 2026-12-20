'use strict';
const {suite,defaultSet}=require('./harness.cjs');
const assert=require('node:assert/strict');
suite(async({open})=>{
 const {page,dlg,buttons,mode,show,shot,status,errors}=await open();
 try{
  await show(['PLEASE INSERT DISK 2','AND PRESS SPACE'],{animated:3});
  await page.waitForTimeout(740);
  assert.equal(page.workers().filter(w=>w.url().endsWith('idf-worker.js')).length,0);
  assert.equal(await buttons.locator('.idf-deck').count(),0);
  await mode('assist');
  await dlg.locator('.vic-full').focus();
  await buttons.locator('.idf-head').waitFor();
  assert.ok(await dlg.locator('.vic-full').evaluate(x=>x===document.activeElement));
  await shot('01-Assistent');
  await buttons.locator('.idf-go').click();
  await buttons.locator('.idf-key').waitFor();
  assert.equal((await status()).keys.length,0);
  await buttons.locator('.idf-key').click();
  await page.waitForFunction(()=>sim.keys.length===4);
  assert.deepEqual((await status()).mounted,[defaultSet[1]]);
  assert.equal((await status()).keys[1].file,defaultSet[1]);
  await page.waitForTimeout(1300);
  assert.equal(await buttons.locator('.idf-head').count(),0);
  console.log('PASS Manual defaults, full assistant, focus, readback then SPACE, held prompt');
  assert.deepEqual(errors,[]);
  await page.close();

 }catch(e){console.error(await status());await shot('debug');throw e;}
  for(const f of [ambiguous,manual,automatic,learning,faults,switchSet,blink])if(!process.env.CASE||process.env.CASE===f.name)await f(open);
}).catch(e=>{console.error(e);process.exitCode=1;});
async function automatic(open){
 const {page,dlg,buttons,mode,show,shot,status,errors}=await open({lang:'en',drive:'b',items:['Orion Side A.d64','Orion Side B.d64','Orion Save.d64'],width:1024,height:740});
 try{
  await mode('auto');
  assert.equal(await buttons.getAttribute('data-mode'),'manual');
  await buttons.locator('.idf-go').click();
  await dlg.locator('.vic-full').click();
  await page.waitForFunction(()=>!!document.fullscreenElement);
  await show(['INSERT SIDE B','PRESS RETURN'],{inverse:true,height:240});
  await buttons.locator('.idf-head').waitFor();
  await shot('02-Fullscreen',dlg.locator('.vic-stage'));
  await page.waitForFunction(()=>sim.mounted.length===1);
  await buttons.locator('.idf-key').waitFor();await page.waitForTimeout(730);
  assert.equal((await status()).keys.length,0);
  assert.equal((await status()).mounted[0],'Orion Side B.d64');
  await show([],{height:240});await page.waitForTimeout(3100);
  await buttons.locator('.idf-mode').click();
  assert.ok(!await buttons.locator('input').isChecked());await buttons.locator('input').check();
  await shot('03-Automatic',dlg.locator('.vic-stage'));
  await buttons.locator('.idf-mode').click();
  await show(['INSERT SIDE A','PRESS RETURN'],{inverse:true,height:240});
  await page.waitForFunction(()=>sim.keys.length===4);
  assert.deepEqual((await status()).keys[1],{action:'input',keys:['return'],file:'Orion Side A.d64'});
  await page.waitForTimeout(800);
  assert.equal((await status()).mounted.length,2);
  await show([]);await page.waitForTimeout(3000);await show(['INSERT SAVE DISK','PRESS SPACE']);
  await buttons.locator('.idf-head').waitFor();await page.waitForTimeout(1350);
  assert.equal((await status()).mounted.length,2);assert.equal((await status()).keys.length,4);
  assert.deepEqual(errors,[]);
  console.log('PASS B, NTSC, fullscreen, Side A to B and back, automatic keys separately permitted, save disk blocked');
 }catch(e){console.error(await status());await shot('debug-auto',dlg.locator('.vic-stage'));throw e;}finally{await page.close();}
}
async function learning(open){
 const {page,dlg,buttons,mode,show,shot,status,errors}=await open();
 try{
  await show(['REQUEST 02'],{x:82,y:87,custom:true});
  await mode('assist');await page.waitForTimeout(1000);
  assert.equal(await buttons.locator('.idf-head').count(),0);
  await buttons.locator('.idf-mode').click();
  await buttons.locator('.idf-learn').click();
  await buttons.locator('.idf-mark').waitFor();
  const r=await dlg.locator('canvas').boundingBox();
  const point=(x,y)=>[r.x+r.width*x/384,r.y+r.height*y/272];
  await page.mouse.move(...point(81,85));await page.mouse.down();await page.mouse.move(...point(164,96),{steps:8});
  // A stale deck height used to move the selection after pointer down.
  const drawn=await buttons.locator('.idf-mark div').boundingBox();
  const shown=await dlg.locator('canvas').boundingBox();
  const close=(a,b)=>Math.abs(a-b)<3;
  assert.ok(drawn&&close(drawn.x,shown.x+81*shown.width/384)&&close(drawn.y,shown.y+85*shown.height/272),
    'selection must keep the original position at the first drag');
  await shot('04-Lernmodus');await page.mouse.up();
  await buttons.locator('.idf-choice').selectOption({label:defaultSet[1]});
  await buttons.locator('.idf-go').click();
  await buttons.locator('.idf-head').waitFor();
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.startsWith('modern-idf-')))));
  assert.equal(stored.patterns[0].bits.length,384);
  assert.equal(await buttons.locator('.idf-media b').last().textContent(),defaultSet[1]);
  await buttons.locator('.idf-mode').click();
  await buttons.locator('.idf-stored select').selectOption({label:defaultSet[2]});
  await buttons.locator('.idf-mode').click();
  await page.waitForFunction(()=>document.querySelector('.idf-media div:last-child b')?.textContent.endsWith('3.d64'));
  await buttons.locator('.idf-mode').click();
  await buttons.locator('.idf-stored button').click();
  assert.equal(await buttons.locator('.idf-stored').count(),0);
  await buttons.locator('[data-set="manual"]').click();
  await page.waitForTimeout(200);
  assert.equal(page.workers().filter(w=>w.url().endsWith('idf-worker.js')).length,0);
  assert.deepEqual((await status()).mounted,[]);assert.deepEqual(errors,[]);
  console.log('PASS custom font, drag, 192-byte bitmap descriptor, suggestion, remap, delete and worker stop');
 }catch(e){console.error(await status());await shot('debug-learn');throw e;}finally{await page.close();}
}
async function ambiguous(open){
 const {page,dlg,buttons,mode,show,shot,status,errors}=await open({items:[...defaultSet,'Spare Disk 2.d64'],width:900,height:660});
 try{
  await mode('auto');await buttons.locator('.idf-go').click();
  await show(['BITTE DISKETTE 2 EINLEGEN'],{ink:[3,7,5],inverse:true});
  await buttons.locator('.idf-choice').waitFor();
  await page.waitForTimeout(1200);
  assert.equal((await status()).mounted.length,0);
  assert.ok(await buttons.locator('.idf-go').isDisabled());
  await shot('05-Auswahl');
  await buttons.locator('.idf-choice').selectOption({label:defaultSet[1]});
  await buttons.locator('input').check();
  await buttons.locator('.idf-go').click();await page.waitForFunction(()=>sim.mounted.length===1);
  await page.waitForTimeout(600);
  await buttons.locator('.idf-mode').click();
  assert.equal(await buttons.locator('.idf-stored').count(),1);
  assert.deepEqual(errors,[]);
  console.log('PASS two matches, user chooses explicitly, remembers assignment, no auto change');
 }catch(e){console.error(await status());await shot('debug-choose',dlg);throw e;}finally{await page.close();}
}
async function faults(open){
 for(const fault of ['menu','identity','disabled','disconnect','rejectReadback','age','frames']){
  const {page,buttons,mode,show,status,errors}=await open();
  try{
   await mode('auto');await buttons.locator('.idf-go').click();
   await page.evaluate(f=>{sim[f]=f==='identity'?'wrong':f==='age'?2100:f==='frames'?false:true;},fault);
   await show(['PLEASE INSERT DISK 2','PRESS SPACE']);
   await page.waitForTimeout(2200);
   const v=await status();assert.equal(v.mounted.length,['disconnect','rejectReadback'].includes(fault)?1:0,fault);
   assert.equal(v.forbidden,undefined);assert.deepEqual(v.keys,[]);assert.deepEqual(errors,[]);
   console.log('PASS blocked, no keys or retry',fault);
  }catch(e){console.error(await status());throw e;}finally{await page.close();}
 }
}
async function manual(open){
 const {page,dlg,buttons,mode,show,status,errors}=await open();
 try{
  await show(['PLEASE INSERT DISK 2','PRESS SPACE']);
  await dlg.locator('.live-flip-next').click();await page.waitForFunction(()=>sim.mounted.length===1);
  await dlg.locator('.live-flip-previous').click();await page.waitForFunction(()=>sim.mounted.length===2);
  await mode('auto');await buttons.locator('.idf-go').click();await dlg.locator('.vic-hold').click();
  await page.waitForTimeout(1600);assert.equal((await status()).mounted.length,2);
  await dlg.locator('.vic-hold').click();await page.waitForFunction(()=>sim.mounted.length===3);
  assert.deepEqual((await status()).mounted,[defaultSet[1],defaultSet[0],defaultSet[1]]);
  assert.deepEqual(errors,[]);console.log('PASS existing manual back/next, no automation during video hold');
 }finally{await page.close();}
}
async function switchSet(open){
 const {page,buttons,dlg,mode,show,status}=await open({lang:'en'});
 try{
  await mode('auto');await buttons.locator('.idf-go').click();
  await show(['INSERT DISK 2']);
  await buttons.locator('.idf-head').waitFor();
  await dlg.locator('.vic-close').click();await dlg.waitFor({state:'hidden'});
  const flip=page.locator('.modern-nav-item[data-page=flip]:visible').first();
  if(!await flip.count())await page.locator('.studio-tools-toggle').click();
  await flip.click();
  const panel=page.locator('.dw-flip');
  await panel.getByLabel('SET NAME',{exact:false}).fill('Different game');
  await panel.getByRole('button',{name:'Move Orion Disk 2.d64 up',exact:true}).click();
  await page.locator('.modern-nav-item[data-page=remote]:visible').first().click();
  await page.locator('.vic-launch').click();
  await buttons.locator('.idf-mode').waitFor();
  assert.equal(await buttons.getAttribute('data-mode'),'manual');
  await page.waitForTimeout(1450);
  assert.deepEqual((await status()).mounted,[]);
  console.log('PASS change set order and name during recognition. Old consent, proposal and queued detection discarded');
 }finally{await page.close();}
}
async function blink(open){
 const {page,buttons,dlg,mode,show,status}=await open();
 try{
  await mode('assist');
  for(let i=0;i<5;i++){
   await show(i%2?[]:['INSERT DISK 3'],{animated:4+i,inverse:true});
   await page.waitForTimeout(430);
  }
  await buttons.locator('.idf-head').waitFor();
  await buttons.locator('.idf-ignore').click();await page.waitForTimeout(1250);
  assert.equal(await buttons.locator('.idf-head').count(),0);
  await show([]);await page.waitForTimeout(3100);await show(['INSERT DISK 9']);
  await buttons.locator('.idf-head').waitFor();
  assert.ok(await buttons.locator('.idf-go').isDisabled());
  await show([]);await page.waitForTimeout(3100);await show(['INSERT DISK 1']);
  await buttons.locator('.idf-head').waitFor();
  assert.ok(await buttons.locator('.idf-go').isDisabled());
  assert.deepEqual((await status()).mounted,[]);
  await show([]);await page.waitForTimeout(3000);await show(['INSERT DISK 3','PRESS FIRE']);
  await buttons.locator('.idf-head').waitFor();
  await page.evaluate(()=>{sim.delay=520;});
  await buttons.locator('.idf-go').evaluate(btn=>{btn.click();btn.click();});
  await page.waitForFunction(()=>sim.file==='Orion Disk 3.d64');
  await page.waitForTimeout(350);
  assert.deepEqual((await status()).mounted,[defaultSet[2]]);
  assert.equal(await buttons.locator('.idf-key').count(),0);
  assert.equal((await status()).keys.length,0);
  console.log('PASS blinking inverse prompt, ignore, missing and already inserted targets, double-click serialized, FIRE never guessed');
 }catch(e){console.error(await status());throw e;}finally{await page.close();}
}
