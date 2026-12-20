'use strict';
// Exercise the real disk workbench with inert PSID/RSID fixtures. No device or playback.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
function fixture(name,magic='PSID',length=518) {
  const b=Buffer.alloc(length);
  b.write(magic); b.writeUInt16BE(2,4); b.writeUInt16BE(124,6);
  b.writeUInt16BE(0x1000,10);b.writeUInt16BE(1,14);b.writeUInt16BE(1,16);
  b.write('WORKBENCH QA',22);b.writeUInt16LE(0x1000,124);
  b[126]=0x60;b[length-1]=0x53;
  return {name,mimeType:'application/octet-stream',buffer:b};
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:940},reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.setDefaultTimeout(7500);
    await page.addInitScript(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64tool-ultimate-enabled','false');
      localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true,startPage:'disk'}));
      Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:undefined});
    });
    await page.goto(pathToFileURL(path.resolve(process.argv[2]||'dist','index.html')).href);
    await page.locator('#wb-tab-content').waitFor();
    const card=name=>page.locator('.dw-disk-pane .c64-file-card').filter({hasText:name});
    const area=page.locator('.dw-workspace:visible');
    const pane=area.locator('.dw-disk-pane');
    const local=area.locator('.dw-local-pane').first();
    const original=fixture('Ready_Set_Poke_Compact.sid');
    const other=fixture('Ready_Set_Poke.SID','RSID',837);
    const files=[original,other];
    const dt=async inputs=>page.evaluateHandle(items=>{
      const transfer=new DataTransfer();
      items.forEach(item=>transfer.items.add(new File([new Uint8Array(item.data)],item.name)));
      return transfer;
    },inputs.map(f=>({name:f.name,data:[...f.buffer]})));
    const diskPicker=area.locator('input[accept=".d64,.d71,.d81"]').first();
    const blank=await page.evaluate(()=>Array.from(makeBlankD64("SID TEST","QA")));
    await diskPicker.setInputFiles({name:'disk.d64',buffer:Buffer.from(blank),mimeType:'application/octet-stream'});
    await pane.waitFor();
    const transfer=await dt(files);
    await pane.dispatchEvent('dragenter',{dataTransfer:transfer});
    const target=area.locator('.dw-drop-target').filter({hasText:'In D64 kopieren'});
    await target.waitFor();
    assert.doesNotMatch(await target.getAttribute('class'),/is-disabled/);
    await target.dispatchEvent('dragover',{dataTransfer:transfer});
    await target.dispatchEvent('drop',{dataTransfer:transfer});
    await transfer.dispose();
    await card('READY_SET_PO.SID').waitFor();
    await card('READY_SET_-2.SID').waitFor();
    assert.match(await card('READY_SET_PO.SID').innerText(),/PRG/);
    const chooser=pane.locator('input[type=file]');
    assert.match(await chooser.getAttribute('accept'),/\.sid/);
    await chooser.setInputFiles(fixture('Short.SiD'));
    await card('SHORT.SID').waitFor();
    await area.locator('.dw-workbench-panes > .dw-workbench-secondary > summary').click();
    await local.locator('input[type=file]').setInputFiles(fixture('Staged.sid'));
    await local.locator('input[type=checkbox]').first().check();
    await local.getByRole('button',{name:'Auswahl auf Disk kopieren'}).click();
    await card('STAGED.SID').waitFor();
    const drop=async (locator,items)=>{
      const dataTransfer=await dt(items);
      await locator.dispatchEvent('drop',{dataTransfer});
      await dataTransfer.dispose();
    };
    await drop(pane,[fixture('Direct.sid'),{name:'Notes.seq',buffer:Buffer.from('CHECK')}]);
    await card('DIRECT.SID').waitFor();
    await card('NOTES').waitFor();
    await drop(area,[fixture('Finder.sid')]);
    await card('FINDER.SID').waitFor();
    const count=await pane.locator('.c64-file-card').count();
    await drop(pane,[fixture('UNCOMMITTED.sid'),{name:'Broken.sid',buffer:Buffer.from('PSID')}]);
    await area.locator('.c64-statusbar').filter({hasText:'Broken.sid'}).first().waitFor({state:'attached'});
    assert.equal(await pane.locator('.c64-file-card').count(),count);
    assert.equal(await card('UNCOMMITTED.SID').count(),0);
    await card('READY_SET_PO.SID').locator('.c64-file-main').click();
    const preview=page.locator('.dw-selected-preview');
    await preview.getByText('WORKBENCH QA',{exact:false}).first().waitFor();
    const songDownload=page.waitForEvent('download');
    await preview.getByRole('button',{name:/Extrahieren/i}).first().click();
    const song=await songDownload;
    assert.equal(song.suggestedFilename(),'READY_SET_PO.sid');
    assert.deepEqual(fs.readFileSync(await song.path()),original.buffer);
    await page.locator('.wb-image-actions').getByRole('button',{name:'Kopie speichern …'}).click();
    const savedImage=page.waitForEvent('download');
    await page.locator('.c64-dialog-footer button').last().click();
    const bytes=fs.readFileSync(await (await savedImage).path());
    assert.equal(bytes.length,174848);
    const results=await page.evaluate(arr=>{
      const b=new Uint8Array(arr), disk=readDisk(b,'d64');
      return disk.files.map(f=>[f.name,f.type,f.sizeBlocks,Array.from(extractFile(b,'d64',f.track,f.sector))]);
    },Array.from(bytes));
    assert.deepEqual(results.slice(0,2),[['READY_SET_PO.SID','PRG',3,[...original.buffer]],['READY_SET_-2.SID','PRG',4,[...other.buffer]]]);
    assert.deepEqual(results.map(x=>x[1]),['PRG','PRG','PRG','PRG','PRG','SEQ','PRG']);
    assert.deepEqual(errors,[]);
    console.log('PASS SID drop guide, directory, Finder, chooser, staging, mixed files, collisions, atomic failure, preview, export and D64 byte round trip.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
