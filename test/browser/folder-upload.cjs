'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require('playwright');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'c64-folder-upload-'));
  const folder=path.join(temp,'Collection');
  try{
    fs.mkdirSync(path.join(folder,'Side B'),{recursive:true});
    fs.writeFileSync(path.join(folder,'Side B','Game.prg'),Buffer.from([1,8,64]));
    const page=await browser.newPage({viewport:{width:900,height:570},reducedMotion:'reduce'});
    page.setDefaultTimeout(7500);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      localStorage.setItem('c64-command-language','en');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64-command-motion','off');
      const qa=window.folderQA={requests:[],writes:[],cancelled:[]};
      const response=(body,status=200)=>({ok:true,status,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      window.c64Desktop={platform:'darwin',cancel:id=>qa.cancelled.push(id),
        openTransferMini:async data=>{qa.mini=data;return true;},
        updateTransferMini:data=>{qa.mini=data;},
        onTransferMiniClosed:callback=>{qa.closeMini=callback;return ()=>{};},
        onTransferProgress:(id,callback)=>{qa.progress=callback;return ()=>{qa.progress=null;};},
        downloadFolder:()=>new Promise(resolve=>{qa.progress(2048);qa.finishDownload=()=>resolve({ok:true,cancelled:true});}),
        uploadFile:()=>null,
        request:async(id,r)=>{
          const route=new URL(r.url).pathname;
          if(!r.headers['x-u64-config'])return response({errors:[]});
          const {host}=JSON.parse(r.headers['x-u64-config']);
          const body=r.body&&route!=='/upload'?JSON.parse(new TextDecoder().decode(r.body)):{};
          qa.requests.push({id,route,host,path:body.path});
          if(route==='/list'){
            if(qa.holdNextList){
              qa.holdNextList=false;
              await new Promise(resolve=>{qa.releaseList=resolve;});
            }
            if(qa.ftpDown)return response({error:'FTP connection closed'},503);
            const entries=body.path==='/'?[{name:'GAMES',directory:true}]:[];
            if(qa.timedFile)entries.push({name:'Timing.dat',size:8192,directory:false});
            if(qa.blockFolder)entries.push({name:'Collection',directory:false});
            const directory=qa.trailingSlash&&!body.path.endsWith('/')?body.path+'/':body.path;
            return response({path:qa.reportedPath||directory,entries});
          }
          if(route==='/mkdir')qa.writes.push({route,host,path:body.path,name:body.name});
          if(route==='/upload')qa.writes.push({route,host,path:r.headers['x-u64-path'],name:r.headers['x-u64-name'],bytes:Array.from(r.body)});
          return response({});
        }};
    });
    // Chromium needs an origin for FileSystemDirectoryEntry. Serve only local
    // build files through Playwright, without opening a listening socket.
    const dist=path.resolve(__dirname,'../../dist');
    const origin='http://localhost:32049';
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      const file=path.resolve(dist,'.'+decodeURIComponent(url.pathname));
      if(url.origin!==origin||!file.startsWith(dist+path.sep)||!fs.existsSync(file))return route.abort();
      return route.fulfill({path:file});
    });
    await page.goto(origin+'/index.html');
    await page.locator('.cc-module-nav').waitFor();
    await page.evaluate(()=>{
      const element=document.createElement('div');
      element.id='folder-test';
      element.style.cssText='position:fixed;inset:0;overflow:auto;z-index:100;background:#071221';
      document.querySelector('.c64-root').append(element);
      function Fixture(){
        const [host,setHost]=useState('first.test'),[connection,setConnection]=useState({state:'ONLINE'});
        const [transferView,setTransferView]=useState(false);
        Object.assign(window.folderQA,{setHost,setConnection,setTransferView});
        return React.createElement(UltimateFileManager,{ultimateHost:host,active:true,connection,onConnectionChange:setConnection,transferView});
      }
      ReactDOM.createRoot(element).render(React.createElement(Fixture));
    });
    const manager=page.locator('#folder-test .dw-manager');
    const games=manager.locator('.dw-file-main').filter({hasText:'GAMES'});
    const dialog=page.getByRole('dialog',{name:'Upload folder',exact:true});
    const start=dialog.getByRole('button',{name:'Start transfer',exact:true});
    const uploads=manager.locator('.dw-transfer-row[data-direction="upload"]');
    async function choose(beforeSelection,selectedFolder=folder){
      const picker=page.waitForEvent('filechooser');
      await manager.getByRole('button',{name:'Upload folder',exact:true}).click();
      const chooser=await picker;
      if(beforeSelection)await beforeSelection();
      await chooser.setFiles(selectedFolder);
      await dialog.waitFor();
    }
    async function checkBlocked(message){
      await dialog.getByRole('alert').filter({hasText:message}).waitFor();
      assert.ok(await start.isDisabled());
      assert.equal(await uploads.count(),0);
      assert.deepEqual(await page.evaluate(()=>folderQA.writes),[]);
    }
    const close=()=>dialog.getByRole('button',{name:'Cancel',exact:true}).click();
    const returnToRoot=()=>manager.locator('.dw-breadcrumbs button').first().click();
    const cdp=await page.context().newCDPSession(page);
    async function startDrag(...paths){
      const drag=async(type,locator)=>{
        const {x,y,width,height}=await locator.boundingBox();
        await cdp.send('Input.dispatchDragEvent',{type,x:x+width/2,y:y+height/2,
          data:{items:[],files:paths,dragOperationsMask:1}});
      };
      const area=manager.getByLabel('Ultimate files',{exact:true});
      await area.scrollIntoViewIfNeeded();
      await drag('dragEnter',area);
      await drag('dragOver',area);
      await remoteTarget.waitFor();
      return drag;
    }
    const targets=manager.locator('.dw-drop-target');
    const remoteTarget=manager.getByRole('group',{name:'Upload to Ultimate',exact:true});
    async function dropFolders(...paths){
      const drag=await startDrag(...paths);
      assert.equal(await remoteTarget.evaluate(el=>el.classList.contains('is-disabled')),false);
      await drag('dragOver',remoteTarget);
      await drag('drop',remoteTarget);
    }

    await games.waitFor();
    const file=path.join(folder,'Side B','Game.prg');
    const dragFile=await startDrag(file);
    const appearance=()=>targets.evaluateAll(els=>els.map(el=>{
      const s=getComputedStyle(el);
      const ctx=document.createElement('canvas').getContext('2d');
      ctx.fillStyle=s.borderTopColor;
      ctx.fillRect(0,0,1,1);
      const border=Array.from(ctx.getImageData(0,0,1,1).data).slice(0,3);
      return {border,background:s.backgroundColor,text:s.color,width:el.offsetWidth,height:el.offsetHeight};
    }));
    const gap=manager.locator('.dw-drop-targets');
    await dragFile('dragOver',gap);
    const idle=await appearance();
    assert.equal(idle.length,2);
    for(const [index,part] of [[0,'svg'],[0,'span'],[1,'strong'],[0,'strong']]){
      await dragFile('dragOver',targets.nth(index).locator(part));
      const active=await appearance();
      assert.ok(active[index].border.every((value,i)=>value>=idle[index].border[i]));
      assert.notDeepEqual(active[index].border,idle[index].border);
      assert.deepEqual(active[1-index],idle[1-index]);
      assert.deepEqual({...active[index],border:idle[index].border},idle[index]);
    }
    await dragFile('dragOver',gap);
    assert.deepEqual(await appearance(),idle);
    await dragFile('dragCancel',gap);
    await page.evaluate(()=>folderQA.setConnection({state:'OFFLINE'}));
    const offlineDrag=await startDrag(file);
    await manager.locator('.dw-drop-target.is-disabled').waitFor();
    const offline=await appearance();
    await offlineDrag('dragOver',remoteTarget);
    assert.deepEqual(await appearance(),offline);
    await offlineDrag('dragCancel',gap);
    await page.evaluate(()=>folderQA.setConnection({state:'ONLINE'}));
    await manager.getByRole('button',{name:'Upload folder',exact:true,disabled:false}).waitFor();
    assert.deepEqual(await page.evaluate(()=>folderQA.writes),[]);
    console.log('PASS file drag highlights only the enabled target border, including over icons and labels, and clears in the gap');

    const largeFolder=path.join(temp,'Large');
    fs.mkdirSync(largeFolder);
    for(let i=0;i<101;i++)fs.writeFileSync(path.join(largeFolder,i+'.prg'),Buffer.alloc(10));
    await choose(null,largeFolder);
    assert.equal(await dialog.locator('.dw-folder-preview-files code').count(),100);
    await dialog.getByText('First 100 of 101 files',{exact:true}).waitFor();
    assert.match(await dialog.innerText(),/101 files · 1010 B/);
    await dialog.getByText('/Large',{exact:true}).waitFor();
    await close();
    console.log('PASS large folder preview reports full target, count, byte total and list cutoff');
    await dropFolders(largeFolder);
    await dialog.getByText('First 100 of 101 files',{exact:true}).waitFor();
    await close();
    assert.deepEqual(await page.evaluate(()=>folderQA.writes),[]);
    console.log('PASS folder drop reads all directory batches and cancellation writes nothing');

    await games.dblclick();
    await manager.locator('.dw-breadcrumbs [aria-current="location"]').filter({hasText:'GAMES'}).waitFor();
    await choose();
    const destination=dialog.locator('#folder-upload-message [data-literal]');
    assert.deepEqual(await destination.allTextContents(),['first.test','/GAMES/Collection']);
    await page.evaluate(()=>{folderQA.holdNextList=true;});
    await start.click();
    await page.waitForFunction(()=>!!folderQA.releaseList);
    await page.evaluate(()=>folderQA.setHost('second.test'));
    await checkBlocked('device or its FTP settings changed');
    assert.deepEqual(await destination.allTextContents(),['first.test','/GAMES/Collection']);
    await page.evaluate(()=>folderQA.releaseList());
    await close();
    await games.waitFor();
    assert.equal(await uploads.count(),0);
    console.log('PASS device change during FTP check keeps the original target and queues nothing');

    await choose(async()=>{
      await games.dblclick();
      await manager.locator('.dw-breadcrumbs [aria-current="location"]').filter({hasText:'GAMES'}).waitFor();
    });
    assert.deepEqual(await destination.allTextContents(),['second.test','/Collection']);
    await checkBlocked('destination path changed');
    await close();
    console.log('PASS navigation during folder selection cannot retarget the upload');

    await choose();
    await page.evaluate(()=>folderQA.setConnection({state:'OFFLINE'}));
    await checkBlocked('No FTP connection');
    await page.evaluate(()=>{folderQA.setConnection({state:'ONLINE'});folderQA.ftpDown=true;});
    await start.click();
    await dialog.getByRole('alert').filter({hasText:'Cannot reach the destination folder via FTP'}).waitFor();
    assert.equal(await uploads.count(),0);
    assert.deepEqual(await page.evaluate(()=>folderQA.writes),[]);
    await page.evaluate(()=>{folderQA.ftpDown=false;folderQA.reportedPath='/';});
    await start.click();
    await dialog.getByRole('alert').filter({hasText:'did not confirm the displayed destination path'}).waitFor();
    assert.equal(await uploads.count(),0);
    assert.deepEqual(await page.evaluate(()=>folderQA.writes),[]);
    await page.evaluate(()=>{folderQA.reportedPath='';folderQA.blockFolder=true;});
    await start.click();
    await dialog.getByRole('alert').filter({hasText:'A file already occupies the destination path'}).waitFor();
    assert.equal(await uploads.count(),0);
    assert.deepEqual(await page.evaluate(()=>folderQA.writes),[]);
    await page.evaluate(()=>{folderQA.blockFolder=false;});
    await close();
    console.log('PASS offline state, silent FTP disconnect, mismatched directory and occupied path all prevent admission');

    await returnToRoot();
    await games.click();
    await manager.locator('.dw-inspector > details > summary').click();
    await manager.getByRole('button',{name:'Download folder',exact:true}).click();
    await page.waitForFunction(()=>!!folderQA.finishDownload);
    const summary=manager.locator('.dw-transfer-summary');
    await summary.filter({hasText:'2.0 KB transferred'}).waitFor();
    await manager.getByRole('button',{name:'Mini window'}).click();
    await page.waitForFunction(()=>folderQA.mini?.download.status==='2.0 KB');
    const miniFolder=await page.evaluate(()=>folderQA.mini);
    assert.equal(miniFolder.download.percent,null);
    assert.equal(miniFolder.download.rate,'','A nonzero first sample alone cannot establish a rate');
    assert.equal(miniFolder.download.eta,'');
    assert.equal(miniFolder.upload.state,'idle');
    assert.equal(JSON.stringify(miniFolder).includes('second.test'),false);
    await page.evaluate(()=>folderQA.closeMini());
    assert.doesNotMatch(await summary.innerText(),/\/ 0 B/,'Folder size is unknown');
    const filter=manager.getByRole('combobox',{name:'Show transfers'});
    await filter.selectOption('upload');
    assert.equal(await manager.locator('.dw-transfer-row').count(),0);
    assert.equal(await manager.locator('.dw-filter-count').innerText(),'0 / 1');
    await manager.getByText('No transfers match this filter.').waitFor();
    await manager.getByRole('button',{name:'Show all',exact:true}).click();
    assert.equal(await filter.inputValue(),'all');
    assert.ok(await filter.evaluate(el=>el===document.activeElement));
    assert.equal(await manager.locator('.dw-transfer-row[data-direction="folder-download"]').count(),1);
    const cancelQueue=manager.getByRole('button',{name:'Cancel all transfers',exact:true});
    const stop=await cancelQueue.elementHandle();
    await choose();
    assert.ok(await start.isEnabled(),'An active queue still accepts uploads');
    await page.evaluate(()=>{folderQA.releaseList=null;folderQA.holdNextList=true;});
    await start.click();
    await page.waitForFunction(()=>!!folderQA.releaseList);
    // Simulate a concurrent queue stop while the modal owns keyboard and pointer input.
    // The native download holds the lock until it acknowledges cancellation.
    await stop.evaluate(button=>button.click());
    await checkBlocked('transfer queue is locked');
    await page.evaluate(()=>folderQA.releaseList());
    await page.evaluate(()=>folderQA.finishDownload());
    await dialog.getByRole('alert').waitFor({state:'detached'});
    assert.ok(await start.isEnabled());
    assert.equal(await uploads.count(),0);
    console.log('PASS locked queue keeps the preview and requires a fresh confirmation after unlocking');

    await page.evaluate(()=>{CommandI18n.setLanguage('de');folderQA.setConnection({state:'ONLINE'});});
    const german=page.locator('dialog:modal');
    assert.match(await german.locator('#folder-upload-message').innerText(),/Zielgerät.*second\.test[\s\S]*Zielpfad.*\/Collection/);
    await german.getByRole('button',{name:'Übertragung starten',exact:true}).evaluate(button=>{button.click();button.click();});
    await german.waitFor({state:'detached'});
    await manager.locator('.dw-transfer-row[data-state="done"][data-direction="upload"]').waitFor({state:'attached'});
    assert.equal(await uploads.count(),1);
    assert.deepEqual(await page.evaluate(()=>folderQA.writes),[
      {route:'/mkdir',host:'second.test',path:'/',name:'Collection'},
      {route:'/mkdir',host:'second.test',path:'/Collection',name:'Side B'},
      {route:'/upload',host:'second.test',path:'/Collection/Side B',name:'Game.prg',bytes:[1,8,64]}
    ]);
    assert.deepEqual(errors,[]);
    console.log('PASS German destination labels and one successful nested upload after double confirmation');

    await page.evaluate(()=>{CommandI18n.setLanguage('en');folderQA.trailingSlash=true;folderQA.writes=[];folderQA.setConnection({state:'ONLINE'});});
    await games.dblclick();
    await manager.locator('.dw-breadcrumbs [aria-current="location"]').filter({hasText:'GAMES'}).waitFor();
    await page.evaluate(()=>folderQA.setTransferView(true));
    assert.equal(await manager.locator('.dw-upload-destination select').inputValue(),'/GAMES');
    await choose();
    assert.deepEqual(await destination.allTextContents(),['second.test','/GAMES/Collection']);
    await close();
    await page.evaluate(()=>folderQA.setTransferView(false));
    console.log('PASS Transfer Center picker and destination reflect the current FTP directory with a trailing slash');

    const other=path.join(temp,'Spiele');
    fs.mkdirSync(path.join(other,'Disk Ⅱ'),{recursive:true});
    fs.writeFileSync(path.join(other,'Disk Ⅱ','Game.prg'),Buffer.from([9,8,7]));
    await dropFolders(folder,other);
    await dialog.waitFor();
    assert.deepEqual(await destination.allTextContents(),['second.test','/GAMES/']);
    assert.deepEqual((await dialog.locator('.dw-folder-preview-files code').allTextContents()).sort(),['Collection/Side B/Game.prg','Spiele/Disk Ⅱ/Game.prg']);
    assert.deepEqual(await page.evaluate(()=>folderQA.writes),[]);
    await start.click();
    await manager.locator('.dw-transfer-row[data-state="done"][data-direction="upload"]').nth(2).waitFor({state:'attached'});
    const sent=await page.evaluate(()=>folderQA.writes.filter(write=>write.route==='/upload'));
    assert.deepEqual(sent.sort((a,b)=>a.path.localeCompare(b.path)),[
      {route:'/upload',host:'second.test',path:'/GAMES/Collection/Side B',name:'Game.prg',bytes:[1,8,64]},
      {route:'/upload',host:'second.test',path:'/GAMES/Spiele/Disk Ⅱ',name:'Game.prg',bytes:[9,8,7]}
    ]);
    assert.deepEqual(errors,[]);
    console.log('PASS dropped folders preserve nested Unicode paths, identical filenames and file bytes after confirmation');

    await page.clock.install();
    await page.evaluate(()=>{
      folderQA.cancelled=[];
      folderQA.setTransferView(true);
      window.c64Desktop.uploadFile=()=>new Promise(resolve=>{
        folderQA.confirmFile=()=>resolve({ok:true,status:200,headers:{},body:'{}'});
      });
    });
    await manager.locator('.dw-transfer-intro input[type=file]').setInputFiles({
      name:'slow.pcm',mimeType:'application/octet-stream',buffer:Buffer.from([1,2,3])
    });
    await page.waitForFunction(()=>!!folderQA.confirmFile);
    await manager.getByRole('button',{name:'Mini window'}).click();
    await page.evaluate(()=>folderQA.progress(0));
    await page.clock.fastForward(1000);
    await page.evaluate(()=>folderQA.progress(2));
    await page.waitForFunction(()=>folderQA.mini.upload.percent===66);
    assert.equal(await page.evaluate(()=>folderQA.mini.upload.name),'slow.pcm');
    assert.equal(await page.evaluate(()=>folderQA.mini.upload.eta),'00:01');
    await page.clock.fastForward(125000);
    const slow=uploads.filter({hasText:'slow.pcm'});
    assert.equal(await slow.getAttribute('data-state'),'uploading');
    assert.deepEqual(await page.evaluate(()=>folderQA.cancelled),[]);
    await page.evaluate(()=>folderQA.confirmFile());
    await slow.getByText('Uploaded',{exact:true}).waitFor();
    await page.waitForFunction(()=>folderQA.mini.upload.state==='done');
    assert.equal(await page.evaluate(()=>folderQA.mini.upload.rate),'');
    assert.equal(await page.evaluate(()=>folderQA.mini.upload.eta),'');
    assert.deepEqual(errors,[]);
    console.log('PASS renderer waits for FTP confirmation past two minutes without cancelling the upload');

    await page.evaluate(()=>{
      folderQA.timedFile=true;
      folderQA.setTransferView(false);
      window.c64Desktop.saveRemoteFile=()=>new Promise(resolve=>{
        folderQA.finishFile=()=>resolve({ok:true,bytesWritten:8192});
      });
    });
    await returnToRoot();
    await manager.locator('.dw-file-row').filter({hasText:'Timing.dat'}).getByRole('button',{name:'Download',exact:true}).click();
    await page.waitForFunction(()=>!!folderQA.finishFile);
    await page.clock.pauseAt(new Date(await page.evaluate(()=>Date.now()+1000)));
    await page.clock.fastForward(30000); // The user is still choosing a destination.
    await page.evaluate(()=>folderQA.progress(0));
    assert.equal(await page.evaluate(()=>folderQA.mini.download.rate),'');
    assert.equal(await page.evaluate(()=>folderQA.mini.download.eta),'');
    await page.clock.fastForward(2000);
    await page.evaluate(()=>folderQA.progress(4096));
    const timed=manager.locator('.dw-transfer-row[data-direction="download"]');
    await timed.getByText(/4.0 KB \/ 8.0 KB/).waitFor();
    const download=await page.evaluate(()=>folderQA.mini.download);
    assert.equal(download.percent,50);
    assert.equal(download.rate,'2.0 KB/s');
    assert.equal(download.eta,'00:02');
    assert.match(await timed.innerText(),/2\.0 KB\/s · ~2 s/);
    await page.evaluate(()=>folderQA.finishFile());
    await timed.getByText('Downloaded',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS save dialog time excluded from both download rates and ETA');
  }finally{await browser.close();fs.rmSync(temp,{recursive:true,force:true});}
})().catch(error=>{console.error(error);process.exitCode=1;});
