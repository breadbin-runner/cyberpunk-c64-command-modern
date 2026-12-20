'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const root=path.resolve(process.argv[2]||'dist');
async function test(browser){
 const page=await browser.newPage({viewport:{width:1130,height:666},reducedMotion:'reduce'}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5200);
 try{
  await page.route(/^https?:/,route=>route.abort());
  const names=['Sample two sided disk side1.d64','Sample two sided disk side2.d64'];
  await page.addInitScript(names=>{
    Object.entries({'c64-command-language':'de','c64-command-setup-done':'1','c64tool-ultimate-enabled':'true','c64u-host':'ultimate.test.invalid','c64-command-preferences':'{"autoConnect":true,"reducedMotion":true}'}).forEach(([k,v])=>localStorage.setItem(k,v));
    window.downloads=[]; window.other=[];
    window.c64Desktop={platform:'darwin',setLanguage(){},designProfile:{version:1,tokens:{},layout:{}},request:async(id,r)=>{
      const url=new URL(r.url);let data={errors:[]};
      if(url.pathname==='/list'){
        const {path}=JSON.parse(new TextDecoder().decode(r.body));
        data={path,entries:path==='/'?[{name:'Images',directory:true}]:[{name:'Music',directory:true},{name:'Info.txt',directory:false,size:257},...names.map(name=>({name,directory:false,size:174848}))]};
      }else if(url.pathname==='/download'){
        const target=url.searchParams.get('path');window.downloads.push(target);
        const i=names.findIndex(n=>'/Images/'+n===target);
        if(i<0)return {ok:false,status:404,error:'Unknown disk'};
        const bytes=makeBlankD64('TESTDISK'+String(i).padStart(2,'0'),String(i).padStart(2,'0'));
        return {ok:true,status:200,headers:{'content-type':'application/octet-stream'},body:window.broken?bytes.slice(0,512):bytes};
      }else if(url.pathname==='/v1/info')data={firmware_version:'1.2.1'};
      else if(url.pathname==='/v1/drives')data={drives:[{a:{enabled:true,type:'1541',bus_id:8}}]};
      else if(r.method!=='GET'||/mount|reset|runners/.test(url.pathname))window.other.push([r.method,url.pathname]);
      return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
    }};
  },names);
  await page.goto(pathToFileURL(path.join(root,'index.html')).href);
  await page.locator('.modern-navigation').waitFor();
  const files=async()=>{await page.locator('main').focus();await page.keyboard.press('Meta+2')};await files();
  const manager=page.locator('.dw-manager:visible'),list=manager.locator('.dw-remote-list');
  await list.getByText('Images',{exact:true}).dblclick();
  const el=i=>list.getByText(names[i],{exact:true});
  await el(0).waitFor();await page.evaluate(()=>document.fonts.ready);
  const select=async i=>list.locator('.dw-file-row').filter({has:page.getByText(names[i],{exact:true})}).getByRole('checkbox').check();
  await select(0);await select(1);
  const target=el(1);
  await target.evaluate(el=>{
    for(let p=el.parentElement;p;p=p.parentElement)if(p.scrollHeight>p.clientHeight&&['auto','scroll'].includes(getComputedStyle(p).overflowY))p.scrollTop=p.scrollHeight;
    window.scrollTo(0,document.documentElement.scrollHeight);
  });
  const start=await target.boundingBox();
  const p={x:start.x+65,y:start.y+start.height*0.75};
  const under=()=>page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('.dw-file-row')?.querySelector('.dw-file-name')?.textContent,p);
  // Wait for React to collapse the batch selection between physical clicks.
  assert.equal(await under(),names[1]);
  await page.mouse.click(p.x,p.y);
  await manager.locator('.wb-file-inspector').waitFor();
  const shift=(await target.boundingBox()).y-start.y;
  assert.equal(shift,0,`Last row moved by ${shift} CSS pixels`);
  assert.equal(await under(),names[1]);
  assert.deepEqual(await page.evaluate(()=>window.downloads),[]);
  await page.mouse.down({clickCount:2});await page.mouse.up({clickCount:2});
  const deck=page.locator('.modern-media-hero:visible');
  const ready=async i=>{
    await deck.locator('.dw-media-selection').getByText(names[i],{exact:true}).waitFor();
    await page.locator('.modern-media-hero[aria-busy="false"]:visible').waitFor();
    assert.equal(await deck.locator('.modern-paper-label').textContent(),names[i].slice(0,-4));
  };
  await ready(1);
  assert.deepEqual(await page.evaluate(()=>window.downloads),['/Images/'+names[1]]);
  console.log('PASS last row after multi-selection, shift',shift,'px, one request');
  await files();await el(0).waitFor();
  // Hold the byte read open. Record every visible render, including the
  // transition before useEffect starts preparing the next image.
  await page.evaluate(()=>{
    const native=File.prototype.arrayBuffer;
    File.prototype.arrayBuffer=async function(){
      if(this.name.endsWith('side1.d64'))await new Promise(resolve=>{window.allowDiskRead=resolve});
      return native.call(this);
    };
    window.visibleNames=new Set();
    window.watchDeck=new MutationObserver(()=>{
      const hero=document.querySelector('.modern-media-hero');
      if(hero?.getClientRects().length)window.visibleNames.add(hero.querySelector('.dw-media-selection strong').textContent);
    });
    window.watchDeck.observe(document.querySelector('main'),{childList:true,subtree:true,attributes:true,characterData:true});
  });
  await el(0).dblclick();
  await page.waitForFunction(()=>!!window.allowDiskRead);
  assert.equal(await deck.getAttribute('aria-busy'),'true');
  assert.equal(await deck.locator('strong').textContent(),names[0]);
  assert.equal(await deck.locator('.modern-paper-label').textContent(),names[0].slice(0,-4));
  assert.equal(await deck.locator('.dw-media-selection p').textContent(),'Disk wird geöffnet …');
  const actions=page.locator('.dw-media-actions:visible button');
  assert.deepEqual(await actions.evaluateAll(buttons=>buttons.map(b=>b.disabled)),[true,true,true]);
  await page.evaluate(()=>window.allowDiskRead());
  await ready(0);
  assert.deepEqual(await page.evaluate(()=>{window.watchDeck.disconnect();return [...window.visibleNames]}),[names[0]]);
  assert.deepEqual(await actions.evaluateAll(buttons=>buttons.map(b=>b.disabled)),[false,false,false]);
  await page.getByRole('button',{name:'Verzeichnis ansehen',exact:true}).click();
  await page.locator('.wb-image-name:visible p').filter({hasText:'TESTDISK00'}).first().waitFor();
  console.log('PASS delayed read, correct label and validated disk contents');
  await files();await el(1).waitFor();
  await page.evaluate(()=>{window.broken=true});
  await el(1).dblclick();
  await page.locator('.dw-media-drop:visible .dw-notice[role="status"]').first().waitFor();
  assert.equal(await deck.getAttribute('aria-busy'),'false');
  assert.equal(await deck.locator('.modern-paper-label').count(),0);
  assert.equal(await actions.count(),1);
  assert.ok(await actions.first().isDisabled());
  assert.deepEqual(await page.evaluate(()=>window.downloads),[1,0,1].map(i=>'/Images/'+names[i]));
  assert.deepEqual(await page.evaluate(()=>window.other),[]);assert.deepEqual(errors,[]);
  console.log('PASS invalid image cannot reactivate previous disk, no mount or start');
 }finally{await page.close();}
}
(async()=>{const browser=await chromium.launch();try{await test(browser)}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
