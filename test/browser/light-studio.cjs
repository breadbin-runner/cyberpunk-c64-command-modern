'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

function installFixture(language) {
  const host='192.0.2.64';
  const settings={'c64-command-language':language,'c64u-host':host,'c64tool-ultimate-enabled':'true','c64-command-setup-done':'1','c64-command-motion':'off','c64-command-preferences':JSON.stringify({autoConnect:true,reducedMotion:true})};
  for(const [key,value] of Object.entries(settings))localStorage.setItem(key,value);

  const base={'LedStrip Mode':'Fixed Color','Fixed Color':'Royal Blue','Strip Intensity':12,'Color tint':'Pure','LedStrip Auto SID Mode':'Disabled','LedStrip Pattern':'Left to Right'};
  const fixture=window.lightTest={requests:[],offline:sessionStorage.getItem('qa-light-offline')==='1',values:{'LED Strip Settings':{...base},'Keyboard Lighting':{...base,'Fixed Color':'Amber','Strip Intensity':17}},failField:null};
  window.c64Desktop={
    platform:'darwin',version:'test',setLanguage(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{},cancel(){},
    async request(_id,request){
      const url=new URL(request.url);
      if(url.hostname!==host)throw Error('Unexpected host');
      const [,,route,category,field]=url.pathname.split('/').map(decodeURIComponent);
      const value=url.searchParams.get('value');
      fixture.requests.push({method:request.method,route,category,field,value});
      if(fixture.offline)return {ok:false,error:'Simulated disconnected Ultimate'};
      let data={errors:[]};
      if(route==='info')data.info={product:'C64 Ultimate',firmware_version:'TEST'};
      if(route==='drives')data.drives=[];
      if(route==='configs'&&Object.hasOwn(fixture.values,category)){
        if(request.method==='PUT'){
          if(!Object.hasOwn(fixture.values[category],field))throw Error('Unexpected LED field: '+field);
          if(fixture.holdWrite)await new Promise(resolve=>{fixture.release=resolve;});
          if(fixture.failField===field&&(!fixture.failCategory||category===fixture.failCategory))data.errors.push('Simulated device write failure');
          else fixture.values[category][field]=value;
        }
        data[category]=Object.fromEntries(Object.entries(fixture.values[category]).map(([key,current])=>[key,{current}]));
      }
      return {ok:true,status:200,headers:{'content-type':'application/json'},body:JSON.stringify(data)};
    }
  };
}

async function inViewport(control) {
  assert.ok(await control.evaluate(node=>{
    const r=node.getBoundingClientRect();
    return [[r.left+3,r.top+3],[r.right-3,r.bottom-3]].every(([x,y])=>x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&node.contains(document.elementFromPoint(x,y)));
  }),'Expected control to be reachable without scrolling: '+await control.textContent());
}
async function writes(page){
  return page.evaluate(()=>lightTest.requests.filter(r=>r.method==='PUT').map(({category,field,value})=>[category,field,value]));
}
async function clear(page){await page.evaluate(()=>{lightTest.requests=[];});}
async function exercise(page,language) {
  const de=language==='de',errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(7500);
  await page.route(/^https?:/,route=>route.abort());
  await page.addInitScript(installFixture,language);
  await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
  await page.locator('.modern-navigation').waitFor();
  await page.locator('.modern-nav-toggle').click();await page.locator('.modern-nav-item[data-page=light]:visible').click();
  const main=page.locator('main');
  const button=label=>main.getByRole('button',{name:label,exact:true});
  const zoneCase=button(de?'Gehäuse':'Case');
  const zoneKeys=button(de?'Tastatur':'Keyboard');
  const scenes=button(de?'Lichtszenen':'Light scenes');
  const refresh=button(de?'Aktualisieren':'Refresh');
  const mode=main.getByRole('combobox',{name:de?'Modus':'Mode',exact:true});
  const color=main.getByRole('combobox',{name:de?'Farbe':'Color',exact:true});
  const brightness=main.getByRole('slider');
  const music=main.getByRole('switch');
  const waitForReads=async(category,after=0)=>page.waitForFunction(({category,after})=>
    lightTest.requests.slice(after).some(request=>request.method==='GET'&&request.route==='configs'&&request.category===category),{category,after});
  const assertWrite=async(category,field,value)=>{
    await waitForReads(category,1);
    assert.deepEqual(await writes(page),[[category,field,value]]);
  };
  await zoneCase.waitFor();await waitForReads('LED Strip Settings');await waitForReads('Keyboard Lighting');
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('select')).some(s=>s.offsetWidth&&s.value==='Royal Blue'));
  assert.deepEqual(await writes(page),[],'Opening the studio only reads settings');
  assert.equal(await zoneCase.getAttribute('aria-pressed'),'true');
  for(const target of [zoneCase,zoneKeys,scenes,mode,brightness])await inViewport(target);
  assert.equal(await refresh.count(),1);
  assert.ok(await main.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
  await scenes.click();await page.locator('.system-operation').waitFor({state:'hidden'});
  const bank=n=>button('Bank '+n);
  for(const n of [1,2,3]){
    await bank(n).click();
    const cards=main.locator('.ls-scene');
    assert.equal(await cards.count(),10);
    for(const card of await cards.all())await inViewport(card);
    assert.ok(await cards.first().locator('.ls-scene-colors i').evaluateAll(parts=>
      parts.length===2&&parts.every(part=>part.getBoundingClientRect().height>4)),'Both zone swatches must be visible');
  }
  await zoneKeys.click();
  await clear(page);await color.waitFor();
  assert.equal(await color.inputValue(),'Amber');
  assert.equal(await brightness.inputValue(),'17');
  assert.deepEqual(await writes(page),[]);
  await clear(page);await refresh.click();await waitForReads('Keyboard Lighting');
  assert.deepEqual(await writes(page),[]);

  await clear(page);await page.evaluate(()=>{lightTest.holdWrite=true;});
  await color.selectOption('Red');await page.waitForFunction(()=>typeof lightTest.release==='function');
  assert.ok(await color.isDisabled());
  if(await zoneCase.isEnabled()){
    await zoneCase.click();
    assert.ok(await mode.isDisabled(),'Neither zone may send another change while the first is pending');
  }
  await page.evaluate(()=>{lightTest.holdWrite=false;lightTest.release();});
  await assertWrite('Keyboard Lighting','Fixed Color','Red');
  await zoneCase.click();assert.equal(await color.inputValue(),'Royal Blue');
  await clear(page);await brightness.focus();await brightness.press('ArrowRight');
  await assertWrite('LED Strip Settings','Strip Intensity','13');
  await clear(page);await music.click();await assertWrite('LED Strip Settings','LedStrip Auto SID Mode','Enabled');
  await clear(page);await mode.selectOption('Off');await assertWrite('LED Strip Settings','LedStrip Mode','Off');
  assert.equal(await color.count(),0);
  assert.ok(await brightness.count()===0||await brightness.isDisabled());
  await clear(page);await mode.selectOption('Rainbow');await assertWrite('LED Strip Settings','LedStrip Mode','Rainbow');
  await main.getByRole('combobox',{name:de?'Muster':'Pattern',exact:true}).waitFor();
  await clear(page);await page.evaluate(()=>{lightTest.failField='LedStrip Mode';});
  await mode.selectOption('Off');await assertWrite('LED Strip Settings','LedStrip Mode','Off');
  await main.getByRole('alert').filter({hasText:'Simulated device write failure'}).waitFor();
  assert.equal(await mode.inputValue(),'Rainbow','Failed optimistic change resets to the device value');
  await page.evaluate(()=>{lightTest.failField=null;});

  await clear(page);await scenes.click();
  for(const n of [2,3,1])await bank(n).click();
  assert.deepEqual(await writes(page),[],'Browsing all three scene banks must not send a device command');
  const blue=main.getByRole('button',{name:de?/Commodore-Blau/i:/Commodore Blue/i});
  await blue.click();
  await page.waitForFunction(()=>lightTest.requests.some(r=>r.category==='Keyboard Lighting'&&r.method==='PUT')
    &&lightTest.requests.at(-1).category==='Keyboard Lighting'&&lightTest.requests.at(-1).method==='GET');
  const put=await writes(page);
  // Firmware fields that already match are read back without redundant writes.
  assert.deepEqual(put.filter(([category])=>category==='LED Strip Settings').map(([,field,value])=>[field,value]),
    [['LedStrip Mode','Fixed Color'],['LedStrip Auto SID Mode','Disabled'],['Strip Intensity','18']]);
  assert.deepEqual(put.filter(([category])=>category==='Keyboard Lighting').map(([,field,value])=>[field,value]),
    [['Strip Intensity','14'],['Fixed Color','Blue'],['Color tint','Bright']]);
  assert.ok(put.every(([cat])=>['LED Strip Settings','Keyboard Lighting'].includes(cat)));
  await zoneKeys.click();assert.equal(await color.inputValue(),'Blue');assert.equal(await brightness.inputValue(),'14');
  await zoneCase.click();assert.equal(await brightness.inputValue(),'18');assert.equal(await color.inputValue(),'Royal Blue');
  await clear(page);await page.evaluate(()=>{lightTest.values['LED Strip Settings']['Strip Intensity']=9;});
  await refresh.click();await waitForReads('LED Strip Settings');await page.waitForFunction(()=>document.querySelector('main input[type=range]')?.value==='9');
  await scenes.click();assert.notEqual(await blue.getAttribute('aria-pressed'),'true','Changed hardware values invalidate active scene');
  assert.deepEqual(await writes(page),[]);

  const reactor=main.getByRole('button',{name:de?/SID-Reaktor/i:/SID Reactor/i});
  await page.evaluate(()=>{lightTest.failCategory='Keyboard Lighting';lightTest.failField='LedStrip Mode';});
  await reactor.click();
  await main.getByRole('alert').filter({hasText:'Simulated device write failure'}).waitFor();
  assert.notEqual(await reactor.getAttribute('aria-pressed'),'true');
  assert.match(await main.getByRole('alert').innerText(),de?/Gehäuse.*Tastatur/:/Case.*Keyboard/);
  assert.deepEqual(await page.evaluate(()=>Object.values(lightTest.values).map(zone=>zone['LedStrip Mode'])),['SID Music','Fixed Color']);
  await zoneKeys.click();await clear(page);await page.evaluate(()=>{lightTest.failField=null;delete lightTest.values['Keyboard Lighting']['LedStrip Auto SID Mode'];});
  await refresh.click();await waitForReads('Keyboard Lighting');
  await music.waitFor({state:'hidden'});
  await scenes.click();await clear(page);
  if(await blue.isEnabled())await blue.click();
  assert.deepEqual(await writes(page),[],'A missing keyboard field must not partially modify the case');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.evaluate(()=>sessionStorage.setItem('qa-light-offline','1'));
  await page.reload();await page.locator('.modern-navigation').waitFor();await page.locator('.modern-nav-toggle').click();await page.locator('.modern-nav-item[data-page=light]:visible').click();
  const connection=button(de?'Verbindung einrichten':'Set up connection');await connection.waitFor();
  await inViewport(connection);assert.equal(await brightness.count(),0);
  await scenes.click();assert.equal(await blue.isDisabled(),true);
  assert.deepEqual(await writes(page),[],'Declining or missing connection must not write to either zone');
  await connection.click();
  await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS '+language+' — compact controls, separate zones, readback, failure recovery, all banks and two-zone scene application');
}

async function run(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    for(const language of ['de','en']){
      const page=await browser.newPage({viewport:{width:720,height:454},deviceScaleFactor:1.25,reducedMotion:'reduce'});
      try{await exercise(page,language);}finally{await page.close();}
    }
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
