'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const {font}=require('./vision.cjs');
const {screen,simulator}=require('./fixture.cjs');
const defaultSet=['Orion Disk 1.d64','Orion Disk 2.d64','Orion Disk 3.d64','Orion Save.d64'];
async function suite(work){
  const root=path.resolve('dist');
  const server=http.createServer((req,res)=>{
    const p=new URL(req.url,'http://localhost').pathname;
    if(p==='/start'){res.end('<!doctype html><title>Fixture</title>');return;}
    const file=path.resolve(root,'.'+p);
    if(!file.startsWith(root+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
    res.setHeader('content-type',({'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');
    let body=fs.readFileSync(file);
    if(process.env.IDF_PERF&&p==='/vic-stereo.js'){
      // In-memory counters only, the packaged audio worklet is not changed.
      body=body.toString().replace('this.mask=16383;', 'this.gaps=0;this.overruns=0;this.mask=16383;')
        .replace('this.running=false;break;', 'this.gaps++;this.running=false;break;')
        .replace('this.read=this.write-Math.ceil','this.overruns++;this.read=this.write-Math.ceil')
        .replace('time:currentTime','time:currentTime,gaps:this.gaps,overruns:this.overruns,queue:queued');
    }
    if(process.env.IDF_PERF&&p==='/app.js')body=body.toString().replace('clock = data;', 'window.audioStats=data;clock = data;');
    res.end(body);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch();
  try{
    const banks=await font(browser);
    const origin='http://127.0.0.1:'+server.address().port;
    async function open({lang='de',items=defaultSet,drive='a',width=1280,height=960,theme='studio'}={}){
      const page=await browser.newPage({viewport:{width:Math.max(1240,width),height},reducedMotion:'reduce'});
      page.setDefaultTimeout(5600);
      const errors=[];
      page.on('pageerror',e=>{errors.push(e.message);console.error('page',e.message.slice(0,200));});
      page.on('console',m=>{if(m.type()==='error')console.error('console',m.text().slice(0,160));});
      await page.addInitScript(simulator,{lang,items,drive,theme});
      await page.goto(origin+'/start');await page.evaluate(()=>window.prepared);
      await page.goto(origin+'/index.html');
      await page.locator('.modern-navigation [data-page="remote"]').click();
      await page.locator('.vic-launch').click();
      const dlg=page.locator('dialog.vic-monitor[open]'),buttons=dlg.locator('.idf-root');
      await buttons.locator('.idf-mode').waitFor();
      await page.setViewportSize({width,height});
      const mode=async value=>{await buttons.locator('.idf-mode').click();await buttons.locator('[data-set="'+value+'"]').click();};
      const show=async(lines,opts={})=>{
        const pixels=screen(banks,lines,opts);
        await page.evaluate(({data,h})=>{sim.data=Uint8Array.from(atob(data),c=>c.charCodeAt(0));sim.h=h;},{data:Buffer.from(pixels).toString('base64'),h:opts.height||272});
      };
      const shot=async(name,el=dlg)=>{if(process.env.IDF_SHOTS)await el.screenshot({path:path.join(process.env.IDF_SHOTS,name+'.png')});};
      const status=()=>page.evaluate(()=>({reads:sim.reads.slice(-10),mounted:sim.mounted,keys:sim.keys,forbidden:sim.forbidden,
         ui:document.querySelector('.vic-monitor')?.innerText.slice(0,500)}));
      return {page,dlg,buttons,mode,show,shot,status,errors};
    }
    await work({browser,open,banks});
  }finally{await browser.close();server.close();}
}
module.exports={suite,defaultSet};
