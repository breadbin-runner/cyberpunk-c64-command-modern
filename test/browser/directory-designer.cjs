'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const fixture=name=>fs.readFileSync(path.resolve(__dirname,'../fixtures',name));
const source=fixture('directory-art.d64'), target=fixture('test-disk-40t.d64');
const asFile=(name,buffer)=>({name,buffer,mimeType:'application/octet-stream'});
const root=path.resolve(__dirname,'../..');
const url=pathToFileURL(path.resolve(root,'dist/index.html')).href;
const output=process.env.C64_DESIGNER_SCREENSHOTS;
const directory=17*21*256;
function records(b){
  let off=directory+256,rows=[];
  for(let n=0;n<18;n++){
    for(let i=0;i<8;i++){
      const data=b.subarray(off+i*32+2,off+i*32+32);
      if(data[0])rows.push(data);
    }
    if(!b[off])return rows;
    off=directory+b[off+1]*256;
  }
  throw Error('Broken directory');
}
function zipEntries(b){
  const files=[];
  for(let at=0;b.readUInt32LE(at)===0x04034b50;){
    const len=b.readUInt16LE(at+26),begin=at+30+len+b.readUInt16LE(at+28);
    const name=b.toString('utf8',at+30,at+30+len);
    at=begin+b.readUInt32LE(at+18);
    files.push({name,bytes:b.subarray(begin,at)});
  }
  return files;
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const errors=[];
  try{
    const p=await browser.newPage({viewport:{width:1440,height:1000}});
    p.setDefaultTimeout(5200);
    p.on('pageerror',err=>errors.push(err.stack));
    await p.addInitScript(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64-command-motion','off');
      localStorage.setItem('c64tool-ultimate-enabled','false');
      localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true,startPage:'disk'}));
      Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:undefined});
    });
    const panel=p.locator('#wb-panel-designer'), dialog=p.locator('dialog[open]');
    const button=(name,where=panel)=>where.getByRole('button',{name,exact:true});
    const click=name=>button(name).click();
    const topPicker=p.locator('.dw-workspace input[accept=".d64,.d71,.d81"]').first();
    const load=async file=>{await topPicker.setInputFiles(file);await p.locator('.wb-image-name h2').getByText(file.name,{exact:true}).waitFor()};
    const save=async trigger=>{
      const download=p.waitForEvent('download');await trigger();
      return fs.readFileSync(await (await download).path());
    };
    const exportCopy=()=>save(async()=>{
      await button('Kopie speichern …',p.locator('.wb-image-actions')).click();
      await dialog.locator('[type=submit]').click();
    });
    async function shot(name){
      if(!output)return;
      await p.waitForTimeout(300);
      await p.screenshot({path:path.join(output,name+'.png')});
    }
    await p.goto(url);
    await p.locator('#wb-tab-designer').click();
    await load(asFile('Sammlung.d64',target));
    await panel.locator('[data-design=city]').waitFor();
    assert.equal(await panel.locator('[data-design]').count(),10);
    for(const t of await panel.locator('[data-design]').all()){
      await t.click();assert.equal(await t.getAttribute('aria-pressed'),'true');
      assert.equal(await panel.locator('[role=alert]').count(),0);
    }
    await click('Cyber City');await click('Vorher');await click('Nachher');
    assert.equal(await panel.getByLabel('Signatur').inputValue(),'BREADBIN');
    await panel.getByLabel('Signatur').fill('NOVA');
    await panel.getByLabel('Seite').selectOption('B');
    await panel.getByLabel('Disk-Name').fill('MY GAMES');
    await panel.getByLabel('Disk-ID').fill('N1');
    await click('Übernehmen');
    const changed=await exportCopy();
    assert.equal(changed.toString('ascii',directory+144,directory+152),'MY GAMES');
    assert.equal(changed.toString('ascii',directory+162,directory+164),'N1');
    assert.deepEqual(records(changed).filter(r=>r[0]!==128),records(target).filter(r=>r[0]!==128));
    assert(changed.includes(Buffer.from('NOVA     SEITE B')));
    assert.deepEqual(await save(()=>click('Original sichern')),target);
    await click('Ohne Deko');
    assert.equal(await button('Ohne Deko').isDisabled(),true);
    await click('Rückgängig');assert.equal(await button('Ohne Deko').isDisabled(),false);
    await click('Wiederholen');
    await panel.locator('input[type=file]').setInputFiles(asFile('source.d64',source));
    await panel.getByText(/Design übernommen/).waitFor();
    const copy=await exportCopy();
    assert.deepEqual(records(copy).filter(r=>r[0]===128),records(source).filter(r=>r[0]===128));
    assert.deepEqual(records(copy).filter(r=>r[0]!==128),records(target).filter(r=>r[0]!==128));
    assert(!copy.includes(Buffer.from('PLAY MIX')));
    await click('Als Vorlage speichern …');
    await dialog.locator('input').fill('Mixtape TEST');
    await dialog.locator('button[type=submit]').click();
    await panel.locator('.art-own').waitFor();
    const stored=await p.evaluate(()=>localStorage.getItem('c64-command-directory-art-v1'));
    assert(stored.includes('Mixtape TEST')&&!stored.includes('FORTY TRACK'));
    await click('Zeilen und Logo');
    await panel.locator('.art-grip').first().dragTo(panel.locator('.art-row').nth(1));
    assert.equal(await panel.locator('.art-row.is-active .art-grip').textContent(),'2');
    await click('Nach oben');await click('Trennlinie');
    await click('Text ändern');await dialog.locator('input').fill('HELLO PETSCII');await dialog.locator('button[type=submit]').click();
    await panel.locator('.art-name[aria-label*="HELLO PETSCII"]').waitFor();
    await click('Logo (4 Zeilen)');
    await click('PETSCII $D3');
    const paint=panel.locator('.art-row.is-active .art-name');
    await paint.click({position:{x:5,y:12}});
    assert((await paint.getAttribute('aria-label')).includes('♥'));
    await click('Radierer');await paint.click({position:{x:5,y:12}});
    assert(!(await paint.getAttribute('aria-label')).includes('♥'));
    await click('Zeile löschen');
    await click('Auswählen');
    await panel.locator('.art-name[aria-label*="FORTY TRACK"]').first().click();
    await click('Datei umbenennen');
    await dialog.locator('input').fill('START NEW');
    await dialog.locator('button[type=submit]').click();
    await panel.locator('.art-name[aria-label*="START NEW"]').waitFor();
    await click('Rückgängig');
    await panel.locator('.art-name[aria-label*="FORTY TRACK"]').first().waitFor();
    await click('Vorlagen');await click('Mixtape TEST');
    await click('Serie');
    await panel.locator('input[type=file]').setInputFiles([asFile('03.d64',target),asFile('02.d64',source),asFile('01.d64',target)]);
    const batch=zipEntries(await save(()=>click('Serie als ZIP speichern')));
    assert.deepEqual(batch.map(f=>f.name),['01-A_01.d64','01-B_02.d64','02-A_03.d64']);
    for(let i=0;i<3;i++){
      assert.deepEqual(records(batch[i].bytes).filter(r=>r[0]!==128),records(i===1?source:target).filter(r=>r[0]!==128));
      assert.equal(records(batch[i].bytes).at(-1).toString('ascii',12,16),['01 A','01 B','02 A'][i]);
    }
    await click('Vorlagen');
    await topPicker.setInputFiles(asFile('Andere.d64',source));await dialog.locator('[type=submit]').click();
    await p.locator('.wb-image-name h2').getByText('Andere.d64',{exact:true}).waitFor();
    await panel.locator('.art-own').waitFor();
    assert(await button('Rückgängig').isDisabled());
    await click('Arcade');
    for(const width of [1440,1080,900,720,600,360]){
      await p.setViewportSize({width,height:840});
      const overflow=await panel.evaluate(e=>[...e.querySelectorAll('.art-layout,.art-studio,.art-tools,.art-monitor,.art-actions,.art-tiles')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className));
      assert.deepEqual(overflow,[],'Layout '+width);
    }
    await p.setViewportSize({width:1440,height:970});
    await click('Neue D64');await dialog.locator('[type=submit]').click();
    await dialog.locator('input').first().fill('NIGHT SHIFT');await dialog.locator('[type=submit]').click();
    await p.locator('.wb-image-name h2').getByText('NIGHT SHIFT.d64',{exact:true}).waitFor();
    await click('Cyber City');
    await p.locator('#wb-tab-content').click();
    await p.locator('.dw-disk-pane input[accept=".prg,.seq,.usr,.sid"]').setInputFiles(
      ['START.prg','NEON RUN.prg','ORBIT 64.prg','PIXEL EDIT.prg','ANLEITUNG.seq'].map((name,i)=>asFile(name,Buffer.alloc([4,89,72,23,3][i]*254,0))));
    await p.locator('.dw-disk-pane .c64-file-name').filter({hasText:'NEON RUN'}).first().waitFor();
    await p.locator('#wb-tab-designer').click();
    assert.equal(await button('Cyber City').getAttribute('aria-pressed'),'true');
    const listing=await panel.locator('.c64-directory-preview .sr-only').textContent();
    assert(listing.indexOf('BREADBIN SEITE A')>listing.indexOf('ANLEITUNG'));
    if(output){
      await p.waitForTimeout(2900);
      await shot('Galerie');
      await click('Zeilen und Logo');
      await p.setViewportSize({width:1440,height:1080});await shot('Editor');
      await click('Serie');
      await panel.locator('input[type=file]').setInputFiles(['A','B','C','D'].map(n=>asFile('Sammlung-'+n+'.d64',source)));
      await shot('Serie');
    }
    await topPicker.setInputFiles(asFile('Quelle.d71',fixture('vice-1571-authentic.d71')));
    await dialog.locator('[type=submit]').click();
    await panel.locator('.art-warning').waitFor();
    assert(await button('Cyber City').isDisabled());
    assert.deepEqual(errors,[]);
    console.log('PASS Directory designer – 10 templates, undo/redo, raw art transfer, copy and original, drag, logo, names, local templates, ZIP, new disk, read-only and layout.');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
