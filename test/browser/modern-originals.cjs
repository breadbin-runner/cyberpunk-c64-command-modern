'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

async function main(){
  const dist=path.resolve('dist');
  const types={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.wasm':'application/wasm','.webp':'image/webp','.png':'image/png','.css':'text/css'};
  const server=http.createServer(async(request,response)=>{
    try{
      const name=new URL(request.url,'http://localhost').pathname;
      const target=path.resolve(dist,'.'+(name==='/'?'/index.html':name));
      assert.ok(target.startsWith(dist+path.sep));
      response.setHeader('Content-Type',types[path.extname(target)]||'application/octet-stream');
      response.end(await fs.readFile(target));
    }catch{response.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    const page=await browser.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(6000);
    await page.addInitScript(()=>{
      localStorage.setItem('c64-command-language','en');localStorage.setItem('c64-command-setup-done','1');
      window.c64Desktop={platform:'darwin',version:'test',setLanguage(){},designProfile:{version:1,tokens:{},layout:{}},onDesignProfile:()=>()=>{}};
    });
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('.c64-root').waitFor();
    const tune=Array.from(await fs.readFile(path.resolve('assets/examples/SID-Check.sid')));
    // Exercise the components used in the real SID collection with actual PSID audio.
    await page.evaluate(tune=>{
      document.querySelector('#root').style.display='none';
      const slot=document.createElement('div');slot.id='hardware-preview-test';slot.className='c64-root';document.body.append(slot);
      function Fixture(){
        const [audio,setAudio]=React.useState(null),[ack,setAck]=React.useState(null);
        const [scene,setScene]=React.useState('cyberpunk'),[song,setSong]=React.useState(1),[own,setOwn]=React.useState(false);
        window.acknowledge=()=>setAck({confirmed:true});window.selScene=setScene;window.selSong=setSong;window.selOwn=setOwn;window.level=()=>audio?.readLevel()||0;
        return React.createElement(React.Fragment,null,
          React.createElement(HvscTuneArt,{tags:[scene],art:own?{[scene]:{kind:'preset',index:3}}:{},large:true,audio,song,remoteStart:ack,visible:true}),
          React.createElement(LocalSidPlayer,{getBytes:async()=>Uint8Array.from(tune),song,onPlayback:setAudio}),
          React.createElement(Drive1541Artwork,{media:React.useMemo(()=>({previous:'First.d64',next:'Second.d64'}),[]),status:'running'}));
      }
      ReactDOM.createRoot(slot).render(React.createElement(Fixture));
    },tune);
    const fixture=page.locator('#hardware-preview-test');
    await fixture.locator('.disk-title').filter({hasText:'Second.d64'}).waitFor({state:'attached'});
    const photo=await fixture.locator('.cx-drive-art image').first().getAttribute('href');
    assert.equal((await page.request.get(new URL(photo,page.url()).href)).status(),200);
    const canvas=fixture.locator('canvas');
    const moving=()=>page.waitForFunction(()=>{
      const cv=document.querySelector('#hardware-preview-test canvas');
      return cv && cv.getContext('2d').getImageData(0,0,320,320).data.some(x=>x!==0);
    },null,{timeout:6000});
    await fixture.getByRole('button',{name:'Play on this computer'}).click();
    await page.waitForFunction(()=>window.level()>.002,null,{timeout:6000});
    for(const id of ['cyberpunk','arcade','space','dungeon','high-score']){
      await page.evaluate(scene=>window.selScene(scene),id);
      await fixture.locator('.is-'+id).waitFor();
      await moving();
    }
    await page.evaluate(()=>window.selSong(2));
    await page.waitForFunction(()=>window.level()>.002,null,{timeout:6000});
    await page.evaluate(()=>window.selOwn(true));await canvas.waitFor({state:'detached'});
    await page.evaluate(()=>window.selOwn(false));await canvas.waitFor();await moving();
    await page.emulateMedia({reducedMotion:'reduce'});
    await canvas.waitFor({state:'hidden'});
    await page.emulateMedia({reducedMotion:'no-preference'});await moving();
    await fixture.getByRole('button',{name:'Stop playback'}).click();
    await canvas.waitFor({state:'detached'});
    // Verify accents outside the original effects at a reproducible transport
    // position, both with strong audio and in complete silence.
    const shots=await page.evaluate(async()=>{
      const names=['high-score','arcade','space','dungeon','cyberpunk'];
      const regions=[[98,267,127,7],[195,251,8,4],[80,200,47,29],[134,143,56,80],[54,202,14,12]];
      const result=[];
      for(const [index,scene] of names.entries()){
        const image=new Image();image.src='assets/sid-scene-'+scene+'.png';await image.decode();
        const surface=document.createElement('canvas');surface.width=surface.height=320;
        const ctx=surface.getContext('2d',{willReadFrequently:true});
        const snapshot=(song,level)=>{
          ctx.clearRect(0,0,320,320);
          paintSidScene(ctx,image,scene,.88,level,.09,song);
          return ctx.getImageData(0,0,320,320).data;
        };
        const silent=snapshot(2,0),one=snapshot(1,.36),two=snapshot(2,.36);
        const [x,y,w,h]=regions[index];
        const region=ctx.getImageData(x,y,w,h).data;
        result.push({scene,silent:silent.every(x=>x===0),accent:region.some(x=>x>0),secondDiff:two.some((x,i)=>x!==one[i])});
      }
      return result;
    });
    for(const shot of shots){assert.equal(shot.silent,true,shot.scene+' must rest at silence');assert.equal(shot.accent,true,shot.scene+' accent region');}
    assert.equal(shots[0].secondDiff,true,'High Score subtune 2 uses its two counter-moving comet trails');
    await page.evaluate(()=>window.acknowledge());
    await page.waitForFunction(()=>{
      const cx=document.querySelector('#hardware-preview-test canvas')?.getContext('2d');
      return cx?.getImageData(0,0,35,35).data.some(x=>x!==0)&&cx.getImageData(36,36,248,248).data.every(x=>x===0);
    });
    await page.waitForFunction(()=>document.querySelector('#hardware-preview-test canvas')?.getContext('2d').getImageData(0,0,320,320).data.every(x=>x===0));
    assert.deepEqual(errors,[]);
    console.log('PASS real two-subtune SID; five distinct PCM-driven visuals, mirrored high-score trails, silent frames, isolated remote acknowledgement, reduced motion, stop, custom art and 1541');

  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
