'use strict';
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
 const file=process.argv[2];if(!file)throw Error('Pass D64 path');
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{
  localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');
  localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:true,reducedMotion:true}));
  localStorage.setItem('c64tool-ultimate-enabled','true');localStorage.setItem('c64u-host','192.168.1.64');
  window.c64Desktop={request:async(_id,r)=>{const u=new URL(r.url);const data=u.pathname==='/v1/info'?{firmware_version:'QA',errors:[]}:u.pathname==='/v1/drives'?{drives:[{a:{enabled:true,type:'1541',image_file:''}}],errors:[]}:{errors:[]};return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};},uploadFile:()=>null,saveRemoteFile:async()=>({ok:true,cancelled:true}),cancel:()=>{},setLanguage:()=>{},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},getInstallCount:async()=>12,version:'QA'};
 });
 try{
  await page.goto('file://'+path.resolve('dist/index.html'));
  await page.waitForSelector('.cc-module-nav');
  await page.locator('.modern-nav-item[data-page=home]:visible').first().click();
  await page.locator('.dw-media-drop input[type=file]').setInputFiles(file);
  await page.waitForFunction(()=>document.querySelector('.dw-media-selection')?.textContent.includes('.d64'));
  const result=await page.evaluate(({name,data})=>{
    const bytes=new Uint8Array(data);
    const format=detectFormat(bytes.length),info=readDisk(bytes,format),entry=firstStartableEntry(info);
    const program=entry?extractFile(bytes,format,entry.track,entry.sector):null;
    return {filename:name,format,diskName:info.diskName,diskId:info.diskId,entries:info.files.map(({name,type,track,sector,sizeBlocks,closed})=>({name,type,track,sector,sizeBlocks,closed})),first:entry?.name||null,programBytes:program?.length||0,address:program?formatLoadAddress(programLoadAddress(program)):null,kind:entry?entryContentKind(bytes,format,entry):null,key:imageKey(info,bytes),remembered:rememberedStartMethod(imageKey(info,bytes)),program:Array.from(program||[])};
  },{name:path.basename(file),data:Array.from(fs.readFileSync(file))});
  if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(result));
  delete result.program;
  console.log(JSON.stringify({result,errors},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
