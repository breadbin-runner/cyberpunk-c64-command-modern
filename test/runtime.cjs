'use strict';

// Run with Electron, not Node. This harness uses an isolated profile, fake
// device services and blocked renderer networking. It never contacts a C64.
const {app, session, dialog} = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {finished} = require('node:stream/promises');

const resultsDirectory = path.join(__dirname, 'results');
const runDirectory = path.join(resultsDirectory, `runtime-${Date.now()}`);
fs.mkdirSync(runDirectory, {recursive: true});
fs.mkdirSync(path.join(runDirectory,'profile'), {recursive:true});
fs.mkdirSync(path.join(runDirectory,'session'), {recursive:true});
app.setPath('userData', path.join(runDirectory, 'profile'));
app.setPath('sessionData', path.join(runDirectory, 'session'));
app.setName('C64 Command Isolated QA');

const report = {
  startedAt: new Date().toISOString(),
  method: 'Real Electron renderer, isolated profile, mocked device services, no hardware access',
  versions:{electron:process.versions.electron,chrome:process.versions.chrome,node:process.versions.node,platform:process.platform,architecture:process.arch},
  completed:false,
  hardwareTested: false,
  checks: [], console: [], rendererErrors: [], requests: [], blockedNetwork: [], screenshots: [],
};
const artifactPaths=['dist/index.html','dist/app.js','dist/storage.js','dist/startup.js','dist/transport.js','dist/utilities.css','dist/startup.css','dist/assets/modern-logo.png','dist/assets/originals/c64-keyboard.webp','dist/vendor/react.js','dist/vendor/react-dom.js','src/main.cjs','src/preload.cjs','src/services.cjs','src/files/file-transfers.cjs'];
function artifactEvidence() {
  return Object.fromEntries(artifactPaths.map(relative=>{
    const file=path.join(__dirname,'..',relative),bytes=fs.readFileSync(file);
    return [relative,{bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')}];
  }));
}
let window;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const deadline = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => { const timer = setTimeout(() => reject(Error(`${label} timed out after ${ms}ms`)), ms); timer.unref(); }),
]);
async function check(name, run) {
  try {
    const detail = await run();
    report.checks.push({name, passed: true, ...(detail === undefined ? {} : {detail})});
    console.log(`PASS ${name}`);
  } catch (error) {
    report.checks.push({name, passed: false, error: error.stack || error.message});
    console.error(`FAIL ${name}: ${error.message}`);
  }
}
const evaluate = code => deadline(window.webContents.executeJavaScript(code), 15000, 'Renderer evaluation');
async function until(expression, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await evaluate(expression)) return;
    await wait(50);
  }
  throw Error(`Renderer condition did not become true: ${expression}`);
}
async function screenshot(name) {
  const image = await window.webContents.capturePage();
  const file = path.join(runDirectory, name);
  assert.equal(image.isEmpty(), false, 'Screenshot is empty');
  const pixels=image.toBitmap(), colors=new Set();
  const stride=Math.max(4,Math.floor(pixels.length/20000/4)*4);
  for(let offset=0;offset+3<pixels.length;offset+=stride) colors.add(pixels.readUInt32LE(offset));
  assert.ok(colors.size>32, 'Screenshot has too little visual content; possible black frame');
  fs.writeFileSync(file, image.toPNG());
  report.screenshots.push(file);
  return {file, size: image.getSize()};
}

async function mountFixture(type) {
  await evaluate(`(() => {
    if (!window.__qaAnimationFixture) {
      const element = document.createElement('div');
      element.id = 'electron-qa-animation-fixture';
      element.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none';
      document.body.appendChild(element);
      window.__qaAnimationFixture = {element, root:ReactDOM.createRoot(element)};
    }
    ReactDOM.flushSync(() => window.__qaAnimationFixture.root.render(
      React.createElement(SystemAnimationLayer, {animation:{id:'qa-${type}',type:${JSON.stringify(type)},status:'running'},onSkip:()=>{}})
    ));
  })()`);
  await wait(30);
}
async function removeFixture() {
  await evaluate(`(() => {
    if (!window.__qaAnimationFixture) return;
    ReactDOM.flushSync(() => window.__qaAnimationFixture.root.unmount());
    window.__qaAnimationFixture.element.remove(); delete window.__qaAnimationFixture;
  })()`);
}

async function run() {
  // The module registers the custom scheme before app readiness. It must not
  // start its normal desktop lifecycle when imported by a test harness.
  const mainModule=process.env.C64_QA_ASAR
    ? path.join(path.resolve(process.env.C64_QA_ASAR),'src','main.cjs')
    : '../src/main.cjs';
  const {createDesktopWindow} = require(mainModule);
  report.artifacts=artifactEvidence();
  await app.whenReady();
  const partition = `qa-${Date.now()}`;
  const testSession = session.fromPartition(partition);
  const nativeDownloadPath=path.join(runDirectory,'native-download.bin');
  const nativeDownloadBytes=Buffer.from(Uint8Array.from({length:131079},(_,index)=>(index*29+7)%256));
  let cancelNativeSave=false,nativeSaveServiceCalls=0;
  const chooseSave=async options=>{
    (report.nativeSaveChoices ||= []).push({cancelled:cancelNativeSave,suggestedName:path.basename(options.defaultPath || '')});
    return cancelNativeSave?{canceled:true}:{canceled:false,filePath:nativeDownloadPath};
  };
  const qaDrives={a:{enabled:true,image_file:'',image_path:'/Temp'},b:{enabled:false,image_file:''}};
  const services = {
    async uploadFile() {
      report.unexpectedNativeUpload=true;
      throw Error('A native file-picker upload is outside this isolated runtime fixture');
    },
    async downloadFile(request,destination,signal,onProgress) {
      nativeSaveServiceCalls++;
      if(signal?.aborted) {const error=Error('Aborted fake file transfer');error.name='AbortError';throw error;}
      assert.ok(request.url.includes('/download?path='),'Unexpected native download request');
      destination.write(nativeDownloadBytes.subarray(0,20000));onProgress?.(20000);
      destination.end(nativeDownloadBytes.subarray(20000));
      // Simulate a final progress event that does not reach the renderer before the save response.
      await finished(destination);
      return {status:200,headers:{'content-type':'application/json'},body:Buffer.from(JSON.stringify({ok:true}))};
    },
    async handleRequest(request, signal, onProgress) {
      report.requests.push({url:request.url, method:request.method || 'GET'});
      if (signal?.aborted) throw Error('Aborted');
      if(request.url.endsWith('/v1/qa:echo')) return {status:200,headers:{'content-type':'application/octet-stream'},body:Uint8Array.from(request.body || [])};
      if(request.url.endsWith('/v1/qa:progress')) {onProgress?.(5);return {status:200,headers:{},body:Buffer.from('ok')};}
      if(request.url.endsWith('/v1/qa:empty')) return {status:204,headers:{},body:new Uint8Array()};
      if(request.url.endsWith('/v1/qa:abort')) return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>resolve({status:504,headers:{},body:new Uint8Array()}),5000);
        signal.addEventListener('abort',()=>{
          clearTimeout(timer);report.abortedMockRequests=(report.abortedMockRequests || 0)+1;
          const error=Error('Cancelled in fake service');error.name='AbortError';reject(error);
        },{once:true});
      });
      let data;
      if (/\/v1\/info(?:\?|$)/.test(request.url)) data = {firmware_version:'QA-MOCK', errors:[]};
      else if (/\/v1\/drives(?:\?|$)/.test(request.url)) data = {drives:[{a:qaDrives.a},{b:qaDrives.b}], errors:[]};
      else if (/\/list(?:\?|$)/.test(request.url)) {
        const requested=JSON.parse(Buffer.from(request.body).toString()).path;
        data={path:requested,entries:[{name:'GAMES',directory:true},{name:'Side 1.d64',directory:false,size:174848},{name:'Side 2.d64',directory:false,size:174848},{name:'Long_filename_for_a_multi_disk_adventure_with_extra_description_and_part_03.d81',directory:false,size:819200},{name:'Ocean Drive.sid',directory:false,size:4890},{name:'DEMO.prg',directory:false,size:20000}]};
      }
      else if (/\/v1\/drives\/[ab]:mount\?/.test(request.url)) {
        const url=new URL(request.url),drive=/drives\/([ab]):/.exec(url.pathname)[1];
        const disposition=request.headers?.['content-disposition']||request.headers?.['Content-Disposition']||'';
        qaDrives[drive]={...qaDrives[drive],image_file:url.searchParams.get('image')?.split('/').pop()||/filename="([^"]+)"/.exec(disposition)?.[1]||''};data={errors:[]};
      }
      else data = {errors:['QA mock: device operation not implemented'], error:'QA mock only'};
      return {status:data.error ? 503 : 200, headers:{'content-type':'application/json'}, body:Uint8Array.from(Buffer.from(JSON.stringify(data)))};
    },
  };
  window = createDesktopWindow({services,chooseSave,persistBounds:false,show:false,partition,width:1366,height:768});
  // A hidden window can otherwise stop the compositor between measurements.
  // Limit this to the disposable QA window, never to the production app.
  window.webContents.setBackgroundThrottling(false);
  // Keep the production protocol allowlist, adding observation before the
  // factory's queued load begins. There is no relaxed security in this test.
  testSession.webRequest.onBeforeRequest((details, callback) => {
    const allowed=['app:','data:','blob:','devtools:'].includes(new URL(details.url).protocol);
    if(!allowed) report.blockedNetwork.push({url:details.url,resourceType:details.resourceType});
    callback({cancel:!allowed});
  });
  window.webContents.on('console-message', (...args) => {
    const details = typeof args[1] === 'object' ? args[1] : {level:args[1], message:args[2], lineNumber:args[3], sourceId:args[4]};
    report.console.push({level:details.level,message:String(details.message || ''),lineNumber:details.lineNumber,sourceId:String(details.sourceId || '')});
  });
  window.webContents.on('render-process-gone', (_event, details) => report.rendererErrors.push({event:'render-process-gone', ...details}));
  window.webContents.on('did-fail-load', (_event, code, description, url) => report.rendererErrors.push({event:'did-fail-load', code, description, url}));
  await deadline(new Promise(resolve => window.webContents.once('did-finish-load', resolve)), 30000, 'Initial app load');
  // This harness audits the main app; the first-run wizard has its own suite.
  // The fixture uses English accessible names independently of macOS's language.
  await evaluate(`localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','on');`);
  window.webContents.debugger.attach('1.3');
  await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  const mainReady=new Promise(resolve=>window.webContents.once('did-finish-load',resolve));
  window.webContents.reload();await mainReady;
  await evaluate(`window.__qaRuntimeErrors = []; window.addEventListener('error', event => window.__qaRuntimeErrors.push(event.message)); window.addEventListener('unhandledrejection', event => window.__qaRuntimeErrors.push(String(event.reason)));`);

  await check('App starts without a black screen or runtime library network request', async () => {
    await until(`!document.getElementById('c64-start-fallback') && !document.getElementById('root').inert && (document.querySelector('.cc-header-banner')?.naturalWidth || 0) > 0`);
    const detail = await evaluate(`({
      previewAvailable:typeof window.CommandStartup?.preview==='function',
      fallbackVisible:!!document.getElementById('c64-start-fallback'),
      bannerLoaded:!!document.querySelector('.cc-header-banner')?.naturalWidth,
      dependencyErrors:window.__c64DependencyErrors || [],
      reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,
      href:location.href,
    })`);
    assert.equal(detail.fallbackVisible, false); assert.equal(detail.bannerLoaded, true);
    assert.equal(detail.previewAvailable,true);
    assert.deepEqual(detail.dependencyErrors, []); assert.equal(report.blockedNetwork.length, 0);
    report.reducedMotion = detail.reducedMotion;
    return detail;
  });
  await check('Upload byte progress crosses the real main/preload/renderer boundary',async()=>{
    const bytes=await evaluate(`(async()=>{const values=[];await desktopFetch('http://192.168.1.64/v1/qa:progress',{onProgress:value=>values.push(value)});return values;})()`);
    assert.deepEqual(bytes,[5]);
  });
  await check('HVSC scan runs through the real preload and worker', async () => {
    const root=path.join(runDirectory,'hvsc-scan-fixture');
    fs.mkdirSync(path.join(root,'MUSICIANS','H'),{recursive:true});
    fs.writeFileSync(path.join(root,'MUSICIANS','H','Worker_Test.sid'),'PSID');
    // A renderer string cannot grant a folder. Exercise both denials and
    // use the actual chooser IPC with an isolated native dialog response.
    const scan=folder=>evaluate('window.c64Desktop.hvsc.scan('+JSON.stringify(folder)+')');
    await assert.rejects(scan(root),/HVSC/);
    const original=dialog.showOpenDialog;
    try{
      dialog.showOpenDialog=async(_win,options)=>{
        assert.deepEqual(options.properties,['openDirectory']);
        return {canceled:false,filePaths:[root]};
      };
      assert.equal((await evaluate('window.c64Desktop.hvsc.choose()')).root,root);
    }finally{dialog.showOpenDialog=original;}
    await assert.rejects(scan(runDirectory),/HVSC/);
    const result=await scan(root);
    assert.equal(result.files.length,1);
    assert.equal(result.files[0].size,4);
    assert.equal(result.truncated,false);
    return {files:result.files.length,worker:true};
  });
  await check('Generated SID files cross the real preload bridge and retain their bytes', async () => {
    const detail=await evaluate(`(async()=>{
      const bytes=new Uint8Array(128);bytes.set([80,83,73,68,0,2,0,124]);bytes[15]=1;bytes[17]=1;bytes.set([81,65,32,83,73,68],22);
      const result=await window.c64Desktop.hvsc.importFiles([new File([bytes],'QA-generated.sid')]);
      const list=await window.c64Desktop.hvsc.listOwn();
      const saved=list.find(item=>item.path.endsWith('QA-generated.sid'));
      const read=saved?Array.from(await window.c64Desktop.hvsc.read(saved.path)):[];
      const rejected=await window.c64Desktop.hvsc.importFiles([new File([new Uint8Array(128)],'invalid.sid'),new File([bytes],'wrong.txt')]);
      return {result,saved,read,expected:Array.from(bytes),rejected};
    })()`);
    assert.equal(detail.result.added,1);assert.equal(detail.result.rejected,0);
    assert.deepEqual(detail.result.addedPaths,[detail.saved.path]);
    assert.deepEqual(detail.read,detail.expected);assert.equal(detail.rejected.added,0);assert.equal(detail.rejected.rejected,2);
    return {added:detail.result.added,bytes:detail.read.length,rejected:detail.rejected.rejected};
  });
  await check('Sandboxed renderer does not expose Node or raw IPC', async () => {
    const detail = await evaluate(`({require:typeof require,process:typeof process,Buffer:typeof Buffer,ipcRenderer:typeof ipcRenderer})`);
    assert.deepEqual(detail, {require:'undefined',process:'undefined',Buffer:'undefined',ipcRenderer:'undefined'});
    return detail;
  });
  await check('The launch scene loads the original keyboard photograph and Modern logo through the packaged protocol', async()=>{
    const assets=await evaluate(`Promise.all(['assets/originals/c64-keyboard.webp','assets/modern-logo.png'].map(async file=>{
      const image=new Image();image.src=file;await image.decode();
      const response=await fetch(image.src);if(!response.ok)throw Error('Missing launch asset '+file);
      const data=await response.arrayBuffer();
      const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),n=>n.toString(16).padStart(2,'0')).join('');
      return {file,width:image.naturalWidth,height:image.naturalHeight,bytes:data.byteLength,sha256};
    }))`);
    assert.deepEqual(assets.map(a=>[a.width,a.height]),[[960,503],[301,95]]);
    for(const {file,bytes,sha256} of assets)assert.deepEqual({bytes,sha256},report.artifacts['dist/'+file]);
    return assets;
  });
  await check('Real isolated IPC preserves File, binary slices, text and empty responses with mock services',async()=>{
    const detail=await evaluate(`(async()=>{
      const bodies=[new File([Uint8Array.of(0,1,254,255)],'qa.prg'),Uint8Array.of(9,0,1,254,255,8).subarray(1,5),'QA TEXT'];
      const output=[];
      for(const body of bodies){
        const response=await desktopFetch('http://127.0.0.1:1/v1/qa:echo',{method:'POST',body});
        output.push(Array.from(new Uint8Array(await response.arrayBuffer())));
      }
      const empty=await desktopFetch('http://127.0.0.1:1/v1/qa:empty',{method:'PUT'});
      return {output,emptyStatus:empty.status,emptyBytes:(await empty.arrayBuffer()).byteLength};
    })()`);
    assert.deepEqual(detail,{output:[[0,1,254,255],[0,1,254,255],Array.from(Buffer.from('QA TEXT'))],emptyStatus:204,emptyBytes:0});
    return detail;
  });
  await check('Renderer AbortSignal cancels an in-flight mock service through real IPC',async()=>{
    const detail=await evaluate(`(async()=>{
      const controller=new AbortController();
      const request=desktopFetch('http://127.0.0.1:1/v1/qa:abort',{signal:controller.signal});
      const timer=setTimeout(()=>controller.abort(),40);
      try {await request;return {cancelled:false};}
      catch(error){return {cancelled:true,name:error.name};}
      finally{clearTimeout(timer);}
    })()`);
    assert.deepEqual(detail,{cancelled:true,name:'AbortError'});
    await wait(100);assert.equal(report.abortedMockRequests,1);
    return detail;
  });

  await check('Startup preview reassembles the original keyboard in sixteen staggered exposures and Escape restores focus',async()=>{
    try{
      await evaluate(`if (!document.querySelector('.cx-settings')) document.querySelector('button.cc-header-device').click();`);
      await until(`!!document.querySelector('.cx-settings .cx-settings-nav button')`);
      await evaluate(`Array.from(document.querySelectorAll('.cx-settings-nav button')).find(el=>el.textContent==='Appearance').click()`);
      await until(`document.querySelector('.cx-appearance-preview button')?.checkVisibility()`);
      const shot=await evaluate(`(async()=>{
        const trigger=document.querySelector('.cx-appearance-preview button');
        window.__qaLaunchTrigger=trigger;trigger.focus();trigger.click();
        const scene=document.querySelector('#c64-start-fallback');
        const strips=Array.from(scene.querySelectorAll('.launch-band'));
        const delays=strips.map(el=>parseFloat(el.style.getPropertyValue('--delay')));
        const clips=strips.map(el=>getComputedStyle(el).clipPath);
        const actual=Array.from(scene.querySelectorAll('.launch-band')).map(el=>getComputedStyle(el).backgroundImage);
        const motion=strips[0].getAnimations()[0];
        const sample=async time=>{motion.pause();motion.currentTime=time;await new Promise(requestAnimationFrame);return parseFloat(getComputedStyle(strips[0]).opacity);};
        const opacity=motion?[await sample(0),await sample(1200)]:[];
        return {strips:strips.length,delays,clips,actual,opacity,mark:scene.querySelector('.launch-brand img').src,
          ready:scene.dataset.state,rootLocked:document.getElementById('root').inert,canSkip:scene.querySelector('.launch-skip')===document.activeElement};
      })()`);
      assert.equal(shot.strips,16);assert.equal(new Set(shot.clips).size,16);
      assert.ok(shot.delays.every((d,i)=>Number.isFinite(d)&&(i===0||d>shot.delays[i-1])));
      assert.ok(shot.actual.every(src=>src.includes('assets/originals/c64-keyboard.webp')));
      assert.ok(shot.mark.endsWith('/assets/modern-logo.png'));
      assert.equal(shot.ready,'ready');assert.equal(shot.rootLocked,true);assert.equal(shot.canSkip,true);
      if(!report.reducedMotion)assert.ok(shot.opacity[1]>shot.opacity[0]);
      await screenshot('startup-exposure-preview.png');
      return {strips:shot.strips,opacity:shot.opacity,ready:shot.ready};
    }finally{
      await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
      await until(`!document.getElementById('c64-start-fallback') && !document.getElementById('root').inert && document.activeElement===window.__qaLaunchTrigger`);
      await evaluate(`document.querySelector('.cx-settings .large-dialog-close').click()`);
      await until(`!document.querySelector('.cx-settings')`);
    }
  });

  for (const type of ['disk','ultimate','media','light']) {
    await mountFixture(type);
    await check(type+' operation gives nonblocking live feedback', async () => {
      const result=await evaluate(`(async()=>{
        const notice=window.__qaAnimationFixture.element.querySelector('.system-operation');
        const indicator=notice.querySelector('.operation-state i');
        const motion=getComputedStyle(indicator).animationName;
        const animation=indicator.getAnimations()[0];
        if(animation) await animation.ready;
        const before=animation?.currentTime;
        const deadline=performance.now()+1500;
        while(animation && animation.currentTime<=before && performance.now()<deadline) {
          await new Promise(resolve=>setTimeout(resolve,25));
        }
        return {motion,before,after:animation?.currentTime,mouse:getComputedStyle(notice).pointerEvents,state:notice.getAttribute('role')};
      })()`);
      assert.equal(result.mouse,'none');assert.equal(result.state,'status');
      if(!report.reducedMotion){assert.notEqual(result.motion,'none');assert.ok(result.after>result.before);}
      return result;
    });
  }
  await check('Reduced motion keeps pending and failed operations readable and still', async () => {
    const details=await evaluate(`(()=>{
      const fixture=window.__qaAnimationFixture;
      const render=status=>ReactDOM.flushSync(()=>fixture.root.render(React.createElement(SystemAnimationLayer,
        {animation:{id:'qa-still',type:'ultimate',status,reducedMotion:true,resultDetail:status==='error'?'QA offline':''}})));
      render('running');
      const moving=fixture.element.querySelector('.operation-state i').getAnimations().length;
      render('error');
      return {moving,message:fixture.element.querySelector('[role="alert"] small').textContent};
    })()`);
    assert.equal(details.moving,0);assert.equal(details.message,'QA offline');
    return details;
  });
  await check('A cancelled native save is not labelled as a completed download', async () => {
    const detail = await evaluate(`(() => {
      ReactDOM.flushSync(() => window.__qaAnimationFixture.root.render(
        React.createElement(SystemAnimationLayer, {animation:{id:'qa-cancelled',type:'disk',status:'success',resultDetail:'DOWNLOAD CANCELLED'},onSkip:()=>{}})
      ));
      return {title:window.__qaAnimationFixture.element.querySelector('.system-animation-title').textContent,
        detail:window.__qaAnimationFixture.element.querySelector('.system-animation-detail').textContent};
    })()`);
    assert.deepEqual(detail,{title:'DOWNLOAD CANCELLED',detail:'NO FILE WAS DOWNLOADED'});
    return detail;
  });
  await removeFixture();

  await check('Boot ends cleanly and number-shortcut navigation remains available', async () => {
    await until(`!document.getElementById('c64-start-fallback') && !document.getElementById('root').inert`, 12000);
    await evaluate(`document.querySelector('.cx-settings button[aria-label="Close settings"],.cx-settings button[aria-label="Einstellungen schließen"]')?.click()`);
    await wait(50);
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'6',code:'Digit6',metaKey:true,bubbles:true,cancelable:true}))`);
    await until(`document.querySelector('.modern-nav-item[aria-current="page"]')?.dataset.page==='disk' && document.querySelector('#wb-tab-content')?.checkVisibility()`);
    const detail=await evaluate(`({title:document.querySelector('.c64-subtitle').innerText,workbench:document.querySelector('#wb-tab-content').getAttribute('role'),fallback:!!document.getElementById('c64-start-fallback')})`);
    assert.equal(detail.fallback,false);assert.equal(detail.workbench,'tab');
    return detail;
  });
  await check('Numbered modules and Light Studio open with a visible page', async () => {
    // The real main window stays sandboxed; its device services are still the
    // isolated mocks above. Enable the Ultimate UI without auto-connecting.
    await evaluate(`localStorage.setItem('c64tool-ultimate-enabled','true');localStorage.setItem('c64u-host','192.0.2.1');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,reducedMotion:true,startPage:'home'}));`);
    const reloaded=deadline(new Promise(resolve=>window.webContents.once('did-finish-load',resolve)),30000,'Module audit reload');
    window.webContents.reload();await reloaded;
    await until(`document.querySelectorAll('.c64-bottombar-btn').length >= 10`,20000);
    await until(`!document.getElementById('c64-start-fallback') && !document.getElementById('root').inert`,12000);
    await evaluate(`document.querySelector('.cx-settings button[aria-label="Close settings"],.cx-settings button[aria-label="Einstellungen schließen"]')?.click()`);
    const modules=[['1','home'],['2','files'],['3','flip'],['4','hvsc'],['5','remote'],['6','disk'],['7','transfers'],['8','pcm'],['9','radio'],[null,'light']];
    const visited=[];
    for(const [key,title] of modules){
      if(key)await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(key)},code:'Digit'+${JSON.stringify(key)},metaKey:true,bubbles:true,cancelable:true}))`);
      else await evaluate(`document.querySelector('.modern-nav-item[data-page="light"]').click()`);
      await until(`document.querySelector('.modern-nav-item[aria-current="page"]')?.dataset.page===${JSON.stringify(title)}`,5000);
      const detail=await evaluate(`(() => {const title=document.querySelector('.c64-subtitle')?.innerText||'';const active=document.querySelector('.c64-bottombar-btn.is-active');return {title,visible:!!active&&getComputedStyle(active).display!=='none',body:document.body.innerText.length,scrollWidth:document.documentElement.scrollWidth,width:innerWidth};})()`);
      assert.ok(detail.title.trim(),`${key} opened a page without a title`);
      assert.ok(detail.visible && detail.body>200,`${key} has no usable page`);
      assert.ok(detail.scrollWidth<=detail.width+2,`${key} overflows horizontally`);
      visited.push({key,title});
      if(['1','4','5','7','8'].includes(key)||!key){
        await wait(120); // Let the compositor present the newly selected page.
        await screenshot(`module-${key||'light'}.png`);
      }
    }
    return visited;
  });
  for (const [width,height] of [[1366,768],[1440,900],[1920,1080],[2560,1440]]) {
    for(const zoom of [1,1.25,1.5]) {
      await check(`Desktop layout ${width} × ${height}, ${Math.round(zoom*100)}% zoom`, async () => {
        window.setContentSize(width,height); window.webContents.setZoomFactor(zoom); await wait(150);
        const detail=await evaluate(`({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,bodyWidth:document.body.scrollWidth,banner:{width:document.querySelector('.cc-header-banner').getBoundingClientRect().width,height:document.querySelector('.cc-header-banner').getBoundingClientRect().height},navVisible:!!document.querySelector('.cc-module-nav')})`);
        assert.ok(detail.width > 0 && detail.height > 0);
        assert.ok(detail.scrollWidth <= detail.width+2, `Horizontal overflow: ${detail.scrollWidth} > ${detail.width}`);
        assert.ok(detail.banner.width > 0 && detail.banner.height > 0);
        if(zoom===1 && [1366,1920].includes(width)) await screenshot(`disk-workbench-${width}x${height}.png`);
        return detail;
      });
    }
  }
  window.setContentSize(1366,768); window.webContents.setZoomFactor(1);

  await require('./workspace-runtime.cjs')({check,evaluate,until,wait,screenshot,window,report,assert});

  await check('Blob download with immediate URL revocation preserves every byte', async () => {
    const file=path.join(runDirectory,'blob-integrity.bin');
    const download=deadline(new Promise((resolve,reject) => {
      window.webContents.session.prependOnceListener('will-download', (_event,item,owner) => {
        if(owner && owner!==window.webContents) return reject(Error('Unexpected download owner'));
        item.setSavePath(file);
        item.once('done',(_event,state)=>state==='completed'?resolve(state):reject(Error(`Download ${state}`)));
      });
    }),15000,'Blob download');
    await evaluate(`(() => {
      const bytes=Uint8Array.from({length:65537},(_,index)=>(index*17+3)%256);
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
      const anchor=document.createElement('a'); anchor.href=url; anchor.download='blob-integrity.bin';
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    })()`);
    await download;
    const bytes=fs.readFileSync(file), expected=Buffer.from(Uint8Array.from({length:65537},(_,index)=>(index*17+3)%256));
    assert.deepEqual(bytes,expected);
    return {bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
  });
  await check('Native remote save writes exact streamed bytes and removes temporary files',async()=>{
    const before=new Set(fs.readdirSync(runDirectory));
    await evaluate(`window.__qaDownloadProgress=[]`);
    const saved=await evaluate(`desktopSaveRemoteFile('http://127.0.0.1:6464/download?path=%2Fqa.bin',
      {onProgress:n=>window.__qaDownloadProgress.push(n),headers:{'X-U64-Config':JSON.stringify({host:'127.0.0.1',port:21,username:'qa',password:''})}},'native-download.bin')`);
    assert.deepEqual(await evaluate('window.__qaDownloadProgress'),[20000,nativeDownloadBytes.length]);
    assert.equal(saved,true);assert.equal(nativeSaveServiceCalls,1);
    const bytes=fs.readFileSync(nativeDownloadPath);assert.deepEqual(bytes,nativeDownloadBytes);
    const added=fs.readdirSync(runDirectory).filter(name=>!before.has(name));
    assert.deepEqual(added,['native-download.bin'],'A temporary save artifact remains');
    return {bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),dialog:'Injected QA choice only'};
  });
  await check('Cancelling the native save dialog performs no download and leaves saved data unchanged',async()=>{
    cancelNativeSave=true;
    const callsBefore=nativeSaveServiceCalls,entriesBefore=fs.readdirSync(runDirectory).sort();
    const before=fs.readFileSync(nativeDownloadPath);
    const saved=await evaluate(`desktopSaveRemoteFile('http://127.0.0.1:6464/download?path=%2Fqa-cancel.bin',
      {headers:{'X-U64-Config':JSON.stringify({host:'127.0.0.1',port:21,username:'qa',password:''})}},'cancelled.bin')`);
    assert.equal(saved,false);assert.equal(nativeSaveServiceCalls,callsBefore);
    assert.deepEqual(fs.readFileSync(nativeDownloadPath),before);
    assert.deepEqual(fs.readdirSync(runDirectory).sort(),entriesBefore);
    return {serviceCalls:nativeSaveServiceCalls-callsBefore,saved:false};
  });
  await check('Settings remain available after a renderer reload', async () => {
    report.rendererErrors.push(...await evaluate(`(window.__qaRuntimeErrors || []).map(message=>({event:'runtime-error',message}))`));
    await evaluate(`localStorage.setItem('c64tool-qa-retention','retained');localStorage.setItem('c64tool-ultimate-enabled','false')`);
    const reload=deadline(new Promise(resolve=>window.webContents.once('did-finish-load',resolve)),30000,'Reload');
    window.webContents.reload(); await reload;
    await until(`!document.getElementById('c64-start-fallback') && !document.getElementById('root').inert && (document.querySelector('.cc-header-banner')?.naturalWidth || 0) > 0`);
    const saved=await evaluate(`({value:localStorage.getItem('c64tool-qa-retention'),enabled:localStorage.getItem('c64tool-ultimate-enabled')})`);
    assert.deepEqual(saved,{value:'retained',enabled:'false'}); return saved;
  });
  await check('No renderer crashes, uncaught exceptions or external asset attempts', async () => {
    const errors=await evaluate(`window.__qaRuntimeErrors || []`);
    const consoleErrors=report.console.filter(item=>item.level===3 || item.level==='error');
    assert.deepEqual(report.rendererErrors,[]); assert.deepEqual(errors,[]);
    assert.deepEqual(consoleErrors,[]); assert.deepEqual(report.blockedNetwork,[]);
    assert.notEqual(report.unexpectedNativeUpload,true);
    return {consoleMessages:report.console.length,deviceRequestsMocked:report.requests.length};
  });
  await check('Tested renderer artifacts did not change during this run',()=>{
    assert.deepEqual(artifactEvidence(),report.artifacts);
  });
  report.completed=true;
}

run().catch(error => {
  report.checks.push({name:'Runtime harness completion',passed:false,error:error.stack || error.message});
  console.error(error);
}).finally(() => {
  report.finishedAt=new Date().toISOString();
  report.passed=report.checks.filter(check=>check.passed).length;
  report.failed=report.checks.filter(check=>!check.passed).length;
  report.success=report.completed && report.failed===0;
  fs.writeFileSync(path.join(runDirectory,'report.json'),JSON.stringify(report,null,2));
  fs.writeFileSync(path.join(resultsDirectory,'runtime-latest.json'),JSON.stringify(report,null,2));
  console.log(`${report.passed}/${report.checks.length} runtime checks passed. Results: ${runDirectory}`);
  if(window && !window.isDestroyed()) window.destroy();
  app.exit(report.success?0:1);
});
