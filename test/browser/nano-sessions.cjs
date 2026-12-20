'use strict';
const {chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});const page=await browser.newPage();
try{
 await page.addInitScript(()=>{localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-language','en');});
 await page.goto('file://'+path.resolve('dist/index.html'));await page.waitForSelector('.cc-module-nav');
 const result=await page.evaluate(async()=>{
  const bytes=new Uint8Array(174848),item={id:crypto.randomUUID(),source:'local',name:'A.d64',type:'d64',bytes};
  const snapshot=diskSessionSnapshot('Test session',[item],'b',item.id);
  const entry={id:crypto.randomUUID(),name:'Test session',updatedAt:Date.now(),snapshot};
  await namedDiskSessionTransaction('readwrite',store=>store.put(entry));
  const all=await namedDiskSessionTransaction('readonly',store=>store.getAll());
  const parsed=parseDiskSession(all.find(x=>x.id===entry.id).snapshot);
  await namedDiskSessionTransaction('readwrite',store=>store.delete(entry.id));
  return {name:parsed.name,drive:parsed.drive,count:parsed.items.length,size:parsed.items[0].bytes.length,remaining:(await namedDiskSessionTransaction('readonly',store=>store.getAll())).some(x=>x.id===entry.id)};
 });
 assert.deepEqual(result,{name:'Test session',drive:'b',count:1,size:174848,remaining:false});console.log('PASS named session persists, restores disk bytes and drive, and deletes');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
