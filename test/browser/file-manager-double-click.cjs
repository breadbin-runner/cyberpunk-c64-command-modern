'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

async function check(browser,{width,height,index,local=false,batch=false,platform='darwin'}){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.route(/^https?:/,route=>route.abort());
    const suffix=batch?' - Eine etwas längere Beschreibung im Titel des Verzeichnisses':'';
    await page.addInitScript(({platform,suffix})=>{
      localStorage.setItem('c64-command-language','de');
      localStorage.setItem('c64-command-setup-done','1');
      localStorage.setItem('c64tool-ultimate-enabled','true');
      localStorage.setItem('c64u-host','ultimate.test.invalid');
      localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:true,reducedMotion:true}));
      window.folderRequests=[];
      const folders=Array.from({length:36},(_,i)=>({name:'Ordner '+(i+1)+suffix,directory:true}));
      window.c64Desktop={platform,setLanguage(){},designProfile:{version:1,tokens:{},layout:{}},
        request:async(_id,r)=>{
          const url=new URL(r.url);
          let data={errors:[]};
          if(url.pathname==='/list'){
            const {path}=JSON.parse(new TextDecoder().decode(r.body));
            window.folderRequests.push(path);
            data={path,entries:path==='/'?folders:[{name:'Ziel',directory:true}]};
          }
          if(url.pathname==='/v1/info')data={firmware_version:'1.2.1'};
          if(url.pathname==='/v1/drives')data={drives:[{a:{enabled:true,type:'1541',bus_id:8}}]};
          return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
        }};
    },{platform,suffix});
    await page.goto(pathToFileURL(path.resolve(process.argv[2]||'dist','index.html')).href);
    await page.locator('.modern-navigation').waitFor();
    await page.locator('main').focus();
    await page.keyboard.press((platform==='darwin'?'Meta':'Control')+'+2');
    const manager=page.locator('.dw-manager:visible');
    const list=manager.locator('.dw-remote-list');
    const name='Ordner '+(index+1)+suffix;
    const target=list.getByText(name,{exact:true});
    await target.waitFor();
    if(local)await manager.getByRole('button',{name:/Lokale Ablage anzeigen/}).click();
    if(batch)await list.locator('.dw-remote-caption input').check();
    await page.evaluate(()=>document.fonts.ready);
    const point=async element=>{
      await element.evaluate(el=>el.scrollIntoView({block:'center'}));
      const box=await element.boundingBox();
      return {x:box.x+Math.min(16,box.width/2),y:box.y+box.height/2};
    };
    const secondClick=async()=>{
      await page.mouse.down({clickCount:2});
      await page.mouse.up({clickCount:2});
    };
    const requests=()=>page.evaluate(()=>window.folderRequests.slice(1));
    // Let the inspector render between clicks. Never relocate the mouse to follow a moving row.
    const p=await point(target);
    await page.mouse.click(p.x,p.y);
    await manager.locator('.wb-file-inspector').waitFor();
    assert.deepEqual(await requests(),[]);
    assert.deepEqual(await list.locator('.is-selected .dw-file-name').allTextContents(),[name]);
    const underPointer=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('.dw-file-row')?.querySelector('.dw-file-name')?.textContent,p);
    await secondClick();
    assert.deepEqual(await requests(),['/'+name]);
    assert.equal(underPointer,name);
    await list.getByText('Ziel',{exact:true}).waitFor();
    assert.equal(await list.locator('.is-selected').count(),0);
    await manager.locator('.dw-breadcrumbs button').first().click();
    await target.waitFor();
    // Simulate a change between clicks that moves a different row under the pointer.
    const first=await point(target);
    await page.mouse.click(first.x,first.y);
    const other=await point(list.getByText('Ordner '+(index+2)+suffix,{exact:true}));
    await page.mouse.move(other.x,other.y);
    await secondClick();
    assert.deepEqual(await requests(),['/'+name,'/']);
    assert.deepEqual(await list.locator('.is-selected .dw-file-name').allTextContents(),[name]);
    await list.locator('.dw-file-row').filter({has:page.getByText(name,{exact:true})}).locator('.dw-row-actions button').click();
    await list.getByText('Ziel',{exact:true}).waitFor();
    assert.deepEqual(await requests(),['/'+name,'/','/'+name]);
    assert.deepEqual(errors,[]);
    console.log('PASS',platform,width,height,name,{local,batch});
  }finally{await page.close();}
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    for(const config of [
      {width:1130,height:666,index:3},
      {width:1130,height:698,index:17},
      {width:1440,height:900,index:8,platform:'win32'},
      {width:1366,height:800,index:9,local:true},
      {width:900,height:600,index:11,platform:'linux'},
      {width:1060,height:800,index:2,batch:true},
    ])await check(browser,config);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
