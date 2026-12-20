// Capture the actual offline renderer with a small simulated SID folder.
// The screenshots document the initial state and how assigned scene art appears.
const {chromium} = require('playwright');
const path = require('path');

const dist = path.resolve(process.argv[2] || 'dist');
const tunes = [
  'MUSICIANS/H/Hubbard_Rob/Commando.sid',
  'MUSICIANS/H/Hubbard_Rob/Commando_Remix.sid',
  'MUSICIANS/H/Hubbard_Rob/Monty_on_the_Run.sid',
  'MUSICIANS/T/Tel_Jeroen/Cybernoid_II.sid',
  'GAMES/A/Arkanoid.sid',
  'DEMOS/T/Testgroup/Test_Tune.sid',
];

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH
    ? {executablePath:process.env.CHROMIUM_PATH} : {});
  try {
    const page = await browser.newPage({viewport:{width:1600,height:1800}, deviceScaleFactor:1});
    await page.addInitScript(({tunes}) => {
      localStorage.setItem('c64-command-language', 'de');
      localStorage.setItem('c64-command-setup-done', '1');
      localStorage.setItem('c64u-host', '192.168.1.64');
      localStorage.setItem('c64tool-ultimate-enabled', 'true');
      const sid = new Uint8Array(0x7c);
      'PSID'.split('').forEach((c,i) => {sid[i] = c.charCodeAt(0);});
      sid[5]=2; sid[7]=0x7c; sid[15]=3; sid[17]=1;
      'Commando'.split('').forEach((c,i) => {sid[0x16+i]=c.charCodeAt(0);});
      'Rob Hubbard'.split('').forEach((c,i) => {sid[0x36+i]=c.charCodeAt(0);});
      window.c64Desktop = {
        request:async () => ({ok:true,status:200,headers:{'content-type':'application/json'},body:'{"errors":[]}'}),
        uploadFile:async () => ({ok:false}), saveRemoteFile:async () => ({ok:false}),
        cancel:() => {}, setLanguage:() => {},
        designProfile:{version:1,tokens:{},layout:{}}, onDesignProfile:() => () => {},
        openDesignEditor:async () => true, previewDesignProfile:() => {},
        saveDesignProfile:async p => p, resetDesignProfile:async () => ({}),
        exportDesignProfile:async () => true, importDesignProfile:async () => null,
        hvsc:{
          choose:async () => ({root:'/Users/test/HVSC'}),
          scan:async root => ({root,files:tunes.map(t => ({path:`${root}/C64Music/${t}`,size:4926}))}),
          read:async filePath => {
            const bytes = sid.slice();
            const title = filePath.split('/').pop().replace(/\.sid$/i,'').replace(/_/g,' ');
            const author = filePath.includes('Tel_Jeroen') ? 'Jeroen Tel' : 'Rob Hubbard';
            for (const [offset,value] of [[0x16,title],[0x36,author]]) {
              bytes.fill(0,offset,offset+32);
              [...value].slice(0,31).forEach((c,i) => {bytes[offset+i]=c.charCodeAt(0);});
            }
            return bytes;
          },
          loadIndex:async () => JSON.parse(localStorage.getItem('preview-sid-index') || 'null'),
          saveIndex:async index => {localStorage.setItem('preview-sid-index',JSON.stringify(index)); return true;},
          exportScenes:async () => true, importScenes:async () => null,
          listOwn:async () => JSON.parse(localStorage.getItem('preview-own-sids') || '[]'),
          importFiles:async files => {
            const own=JSON.parse(localStorage.getItem('preview-own-sids') || '[]');
            let added=0,rejected=0;
            for(const file of files){
              if(!/\.sid$/i.test(file.name)){rejected++;continue;}
              own.push({path:`/Users/test/own-sids/${file.name}`,title:file.name.replace(/\.sid$/i,'').replace(/_/g,' '),author:'Eigener Import',size:file.size});
              added++;
            }
            localStorage.setItem('preview-own-sids',JSON.stringify(own));
            return {added,rejected};
          },
          chooseOwnFiles:async () => null,
          deleteOwn:async paths => {
            const chosen=new Set(paths);
            const own=JSON.parse(localStorage.getItem('preview-own-sids') || '[]');
            localStorage.setItem('preview-own-sids',JSON.stringify(own.filter(file=>!chosen.has(file.path))));
            return {deleted:paths};
          },
        },
        version:'3.12.0-test.3',
      };
    }, {tunes});

    await page.goto(`file://${dist}/index.html`);
    await page.waitForSelector('.c64-root');
    await page.keyboard.press('Escape');
    await page.keyboard.press('F7');
    await page.locator('button', {hasText:/HVSC-ORDNER WÄHLEN|CHOOSE HVSC FOLDER/}).first().click();
    await page.waitForSelector('.hvsc-scene-browser');
    await page.waitForTimeout(3500);
    await page.locator('.hvsc-scene-icon').first().evaluate(img => img.decode());
    await page.screenshot({path:'release/sid-art-initial.png'});

    await page.evaluate(() => localStorage.setItem('c64-sid-scenes', JSON.stringify({
      'MUSICIANS/H/Hubbard_Rob/Commando.sid':['arcade'],
      'MUSICIANS/H/Hubbard_Rob/Commando_Remix.sid':['high-score'],
      'MUSICIANS/H/Hubbard_Rob/Monty_on_the_Run.sid':['dungeon'],
      'MUSICIANS/T/Tel_Jeroen/Cybernoid_II.sid':['space'],
      'GAMES/A/Arkanoid.sid':['arcade'],
      'DEMOS/T/Testgroup/Test_Tune.sid':['cyberpunk'],
    })));
    await page.reload();
    await page.waitForSelector('.c64-root');
    await page.keyboard.press('Escape');
    await page.keyboard.press('F7');
    await page.waitForSelector('.hvsc-scene-browser');
    await page.locator('.hvsc-results .c64-file-main', {hasText:'Cybernoid II'}).first().click();
    await page.waitForTimeout(3500);
    await page.locator('.hvsc-art.is-large img').evaluate(img => img.decode());
    await page.screenshot({path:'release/sid-art-assigned-preview.png'});

    await page.evaluate(() => {
      const data = new DataTransfer();
      data.items.add(new File(['PSID demo'], 'Neon_Dream.sid'));
      data.items.add(new File(['PSID demo'], 'Pixel_Night.sid'));
      data.items.add(new File(['other'], 'not-a-sid.txt'));
      window.dispatchEvent(new DragEvent('dragenter',{dataTransfer:data,bubbles:true}));
      window.dispatchEvent(new DragEvent('drop',{dataTransfer:data,bubbles:true}));
    });
    await page.locator('.hvsc-tabs button', {hasText:/EIGENE SIDS|OWN SIDS/}).click();
    await page.waitForSelector('.hvsc-own-check');
    await page.locator('.hvsc-own-check').first().check();
    await page.locator('.hvsc-own-check').last().check();
    await page.screenshot({path:'release/sid-own-import-preview.png'});
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error); process.exitCode=1;});
