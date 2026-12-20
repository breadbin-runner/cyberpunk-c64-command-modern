'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {DESIGN_PRESETS,contrastRatio}=require('../../src/design/design-tokens.cjs');

if(process.versions.electron){
  const {app}=require('electron');
  app.setPath('userData',process.env.SID_IMPORT_TEST_PROFILE);
  const {createDesktopWindow}=require('../../src/main.cjs');
  app.whenReady().then(()=>createDesktopWindow({persistBounds:false,partition:'sid-import-test'}));
}else{
  verify().catch(error=>{console.error(error);process.exitCode=1;});
}

async function verify(){
  const {_electron}=require('playwright');
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'c64-sid-import-'));
  const paper=DESIGN_PRESETS.find(preset=>preset.id==='paper');
  const output=path.resolve(__dirname,'../results/sid-import');
  let desktop;
  try{
    await fs.writeFile(path.join(profile,'design-profile.json'),JSON.stringify({version:1,tokens:paper.tokens,layout:{theme:'paper'}}));
    desktop=await _electron.launch({executablePath:require('electron'),args:[__filename,'--use-mock-keychain'],
      env:{...process.env,SID_IMPORT_TEST_PROFILE:profile}});
    const page=await desktop.firstWindow();
    page.setDefaultTimeout(7500);
    await page.waitForURL('app://command/index.html');
    await page.evaluate(()=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64tool-ultimate-enabled','false');
      localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true,startPage:'hvsc'}));
    });
    await page.reload();
    await page.locator('.modern-shell[data-theme="paper"] .hvsc-welcome').waitFor();
    assert.equal(await page.evaluate(()=>window.c64Desktop.hvsc.loadIndex()),null);
    const library=()=>page.evaluate(()=>window.c64Desktop.hvsc.listOwn());
    const drop=files=>page.locator('.hvsc-layout:visible').evaluate((area,files)=>{
      const data=new DataTransfer();
      for(const {name,bytes} of files)data.items.add(new File([new Uint8Array(bytes)],name));
      area.dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true,cancelable:true}));
    },files);
    const fixture=path.resolve(__dirname,'../fixtures/sid-test-tone.sid');
    const invalid={name:'Defekt.sid',bytes:Array(128).fill(0)};
    const valid={name:'Testton.sid',bytes:Array.from(await fs.readFile(fixture))};
    const notice=page.locator('.hvsc-import-toast');
    const symbols=new Set();
    async function check(kind,label,detail){
      await notice.getByText(label,{exact:true}).waitFor();
      assert.match(await notice.innerText(),detail);
      const measured=await notice.evaluate(el=>{
        const title=el.querySelector('strong'), detail=el.querySelector('.hvsc-notice-text'), icon=el.querySelector('svg');
        const hex=rgb=>'#'+rgb.match(/\d+/g).slice(0,3).map(n=>Number(n).toString(16).padStart(2,'0')).join('');
        const box=el.getBoundingClientRect();
        return {surface:hex(getComputedStyle(el).backgroundColor),title:hex(getComputedStyle(title).color),
          detail:hex(getComputedStyle(detail).color),icon:hex(getComputedStyle(icon).color),symbol:icon.querySelector('path').getAttribute('d'),
          visible:box.left>=0&&box.right<=innerWidth+1&&box.top>=0&&box.bottom<=innerHeight+1&&el.scrollWidth<=el.clientWidth+1};
      });
      assert.equal(measured.surface,paper.tokens['--panel']);
      const titleRatio=contrastRatio(measured.title,measured.surface), detailRatio=contrastRatio(measured.detail,measured.surface);
      const iconRatio=contrastRatio(measured.icon,measured.surface);
      assert.ok(measured.visible&&titleRatio>=4.5&&detailRatio>=4.5&&iconRatio>=3,JSON.stringify(measured));
      assert.ok(!symbols.has(measured.symbol),'Each import outcome needs a distinct symbol');
      symbols.add(measured.symbol);
      await fs.mkdir(output,{recursive:true});
      await notice.screenshot({path:path.join(output,kind+'.png')});
      console.log('PASS',kind,'text',titleRatio.toFixed(2),detailRatio.toFixed(2),'symbol',iconRatio.toFixed(2));
    }

    await drop([invalid]);
    await check('error','SID-Import fehlgeschlagen',/1 Datei abgewiesen/);
    await page.clock.install();
    await page.clock.fastForward(4200);
    await page.locator('.hvsc-welcome .hvsc-import-toast.is-inline.is-error').getByText(/1 Datei abgewiesen/).waitFor();
    assert.equal((await library()).length,0);

    await drop([valid,invalid]);
    await check('partial','SID-Import teilweise erfolgreich',/1 SID hinzugefügt\. 1 Datei abgewiesen\./);
    assert.equal((await library()).length,1);
    await page.clock.fastForward(4200);
    await page.locator('.hvsc-import-toast.is-inline.is-partial').getByText(/1 SID hinzugefügt. 1 Datei abgewiesen/).waitFor();
    assert.match(await page.locator('.cc-global-status').innerText(),/1 SID hinzugefügt. 1 Datei abgewiesen/i);
    console.log('PASS partial and rejected imports remain readable at their source after the toast expires');

    // Use the real native picker import handler, supplying only the selected test path.
    await desktop.evaluate(({dialog},fixture)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[fixture]});},fixture);
    await page.getByRole('button',{name:/^Eigene SIDs hinzufügen$/i}).click();
    await check('success','SID-Import erfolgreich',/1 SID hinzugefügt\./);
    assert.equal((await library()).length,2);

    await drop([valid,...Array(199).fill(invalid),valid]);
    await notice.getByText('SID-Import teilweise erfolgreich',{exact:true}).waitFor();
    assert.match(await notice.innerText(),/1 SID hinzugefügt\. 200 Dateien abgewiesen\./);
    assert.equal((await library()).length,3);
    console.log('PASS files beyond the 200-file drop limit count towards the partial result');

    await desktop.evaluate(()=>{
      const fs=process.getBuiltinModule('fs'), write=fs.writeFileSync;
      fs.writeFileSync=(file,...args)=>{
        if(String(file).endsWith('Schreibfehler.sid')){
          fs.writeFileSync=write;
          throw Error('Datenträger voll');
        }
        return write(file,...args);
      };
    });
    await drop([valid,{...valid,name:'Schreibfehler.sid'},valid]);
    await notice.getByText(/1 SID hinzugefügt\. 2 Dateien abgewiesen\. Speichern abgebrochen: Datenträger voll/).waitFor();
    assert.ok(await notice.getByText('SID-Import teilweise erfolgreich',{exact:true}).isVisible());
    assert.equal((await library()).length,4);
    console.log('PASS a write failure after saving one file preserves the partial result and reports the cause');

    await fs.rename(path.join(profile,'own-sids'),path.join(profile,'first-imports'));
    await page.reload();
    await page.getByRole('button',{name:'Zu eigenen SIDs hinzufügen',exact:true}).click();
    await notice.getByText('SID-Import erfolgreich',{exact:true}).waitFor();
    await page.locator('.studio-sid-stage').waitFor();
    assert.equal((await library()).length,1);
    assert.equal(await page.evaluate(()=>localStorage.getItem('c64-sid-output')),'computer');
    console.log('PASS built-in example shows success and opens the imported tune');
  }finally{
    try{if(desktop)await desktop.close();}finally{await fs.rm(profile,{recursive:true,force:true});}
  }
}
