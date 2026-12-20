'use strict';
// A/B/A/B of the actual renderer, canvas, sample observer and stereo worklet.
// The local harness adds transparent underrun/overrun counters to HTTP replies.
process.env.IDF_PERF='1';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {suite}=require('./harness.cjs');
const duration=Number(process.env.IDF_SECONDS||12);
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const round=n=>+n.toFixed(2);
suite(async({browser,open})=>{
 const {page,dlg,mode,show,status}=await open();
 const cdp=await browser.newBrowserCDPSession();
 const metrics=async()=>{
  const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
  const render=processInfo.filter(p=>p.type==='renderer');
  const memory=execFileSync('/bin/ps',['-o','rss=','-p',render.map(p=>p.id).join(',')],{encoding:'utf8'}).trim().split(/\s+/).map(Number);
  const tick=await page.evaluate(()=>{
    const c=document.querySelector('.vic-stage canvas').dataset;
    const a=window.audioStats;
    return {t:performance.now(),frames:+c.displayed,rx:+c.received,audio:+c.pcm,gaps:a?.gaps,overruns:a?.overruns,queue:1000*a?.queue,
       delay:sim.perfTime-(+c.number)*20,reads:sim.reads.length};
  });
  return {...tick,cpu:render.reduce((n,p)=>n+p.cpuTime,0),memory:memory.reduce((n,p)=>n+p,0)/1024};
 };
 await show(['ORION','LEVEL 2','PRESS FIRE'],{animated:1});
 await page.evaluate(()=>{
   const start=performance.now();let serial=0,pairs=0;
   const offset=100000;
   window.c64Desktop.nextVic=async()=>{
     const now=performance.now(),elapsed=now-start,number=Math.floor(elapsed/20)+1;
     const n=Math.floor(elapsed*47.983);
     const pcm=new Uint8Array((n-pairs)*4);
     pairs=n;sim.perfTime=elapsed+20;
     if(number===serial)return {pcm,pcmAt:now};
     serial=number;
     const bytes=sim.data.slice();bytes[192*190+(number%140)+20]=0xff;
     return {bytes,height:272,count:offset+number,number,receivedAt:Date.now(),videoAt:start+(number-1)*20,pcm,pcmAt:now,incomplete:0,late:0};
   };
 });
 await page.waitForFunction(()=>window.audioStats?.queue>0);
 const results=[];
 for(const id of ['manual','assist','manual','assist']){
  await mode(id);
  await page.waitForTimeout(2100);
  const a=await metrics(),points=[];
  while(!points.length||points.at(-1).t-a.t<duration*1000){
   await page.waitForTimeout(470);points.push(await metrics());
  }
  const b=points.at(-1),seconds=(b.t-a.t)/1000;
  const row={id,seconds:round(seconds),cpuPercent:round((b.cpu-a.cpu)*100/seconds),rssMiB:round(mean(points.map(v=>v.memory))),
   displayFps:round((b.frames-a.frames)/seconds),inputFps:round((b.rx-a.rx)/seconds),pairsPerSecond:Math.round((b.audio-a.audio)/seconds),
   underruns:b.gaps-a.gaps,overruns:b.overruns-a.overruns,queueMs:round(mean(points.map(v=>v.queue))),
   displayAgeMs:round(mean(points.map(v=>v.delay))),polls:b.reads-a.reads,
   worker:page.workers().filter(w=>w.url().endsWith('idf-worker.js')).length};
  console.log(JSON.stringify(row));results.push(row);
  assert.equal(row.worker,id==='manual'?0:1);assert.ok(row.pairsPerSecond>46000);
 }
 assert.equal((await status()).mounted.length,0);
 assert.equal(await dlg.locator('.idf-head').count(),0);
 if(process.env.IDF_RESULTS)fs.writeFileSync(process.env.IDF_RESULTS,JSON.stringify(results,null,2)+'\n');
}).catch(e=>{console.error(e);process.exitCode=1;});
