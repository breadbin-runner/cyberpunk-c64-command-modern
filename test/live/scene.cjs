'use strict';
const {setTimeout:pause}=require('node:timers/promises');
const {describe,screenRoute}=require('./text.cjs');
// 16 rows from $0518 on a standard screen. The other 9 rows, colour RAM,
// BASIC, VIC and SID registers are never written.
const start=7*40, size=640;
const quarters=[32,126,124,226,123,97,255,236,108,127,225,251,98,252,254,160];
function scene(t){
  const blocks=new Uint8Array(size);
  const pixel=(x,y)=>{
    if(x>=0&&x<80&&y>=0&&y<32)blocks[(y>>1)*40+(x>>1)]|=1<<((x&1)+2*(y&1));
  };
  const skyline=[5,8,4,7,10,6,4,5,8,3,7,6,4,9,5,7,10,6,4,7];
  skyline.forEach((h,i)=>{
    const x0=i*4;
    for(let x=0;x<4;x++)for(let y=0;y<h;y++){
      if(x===3&&y>0)continue;
      if(x===1&&y%2&&y<h-1&&((i+y+Math.floor(t*2))%6))continue;
      pixel(x0+x,28-y);
    }
    if(h>=8){pixel(x0+1,28-h);pixel(x0+1,27-h);}
  });
  const craft=['     ####     ','    ##  ##    ','   ##    ##   ','  ##########  ','###  ##  ## ##','  ##########  ','    ######    '];
  const x=Math.round(33-32*Math.cos(t*Math.PI/4)),y=6+Math.round(3*Math.sin(t*Math.PI/2));
  craft.forEach((row,j)=>[...row].forEach((v,i)=>{if(v==='#')pixel(x+i,y+j);}));
  if(Math.floor(t*6)%2){pixel(x+4,y+7);pixel(x+9,y+7);}
  const b=Buffer.from(blocks.map(bits=>quarters[bits]));
  const label=(row,str)=>{
    const bytes=Buffer.from([...str].map(c=>c.charCodeAt(0)&63));
    bytes.copy(b,row*40+Math.floor((40-bytes.length)/2));
  };
  label(0,'--  C Y B E R P U N K   /   6 4  --');
  label(15,'NIGHT FLIGHT    *    C64 ULTIMATE');
  for(const [col,row] of [[2,3],[7,6],[12,2],[16,5],[21,3],[27,6],[30,2],[34,4],[38,6]]){
    const i=row*40+col;
    if(b[i]===32)b[i]=((Math.floor(t*3)+col)%10===0)?42:46;
  }
  return b;
}
async function screen(d){
  const r=await d.read(screenRoute),b=Buffer.from(r.body);
  if(r.status!==200||b.length!==1000)throw Error('Textbildschirm fehlt.');
  return b;
}
const area=b=>b.subarray(start,start+size);
function idle(b){
  const cursor=b[240];
  return b.length===1000 && describe(b).ready && (cursor===32||cursor===160) &&
    b.subarray(200,206).equals(Buffer.from([18,5,1,4,25,46])) &&
    b.subarray(206,240).every(v=>v===32) && b.subarray(241).every(v=>v===32);
}
function header(b){
  const head=Buffer.from(b.subarray(0,start));if(head[240]===160)head[240]=32;return head;
}
async function animate(d,out,stopped,{duration=8000,period=50}={}){
  const before=await screen(d);
  if(!idle(before))throw Error('Kein freier BASIC-Startbildschirm. Keine Änderung.');
  const saved=area(before);
  const same=b=>header(before).equals(header(b)) && b.subarray(start+size).equals(before.subarray(start+size));
  const begin=performance.now();
  let attempted,last=saved;
  out.writes=0;
  try{
    while(performance.now()-begin<duration){
      if(stopped())throw Error('Bewegungsprüfung abgebrochen.');
      const current=await screen(d);
      if(!same(current)||!area(current).equals(last))throw Error('Bildschirminhalt hat sich geändert. Test gestoppt.');
      if(stopped())throw Error('Bewegungsprüfung abgebrochen.');
      const now=performance.now();
      attempted=scene((now-begin)/1000);
      await d.writeScene(attempted);
      last=attempted;out.writes++;
      await pause(Math.max(0,period-(performance.now()-now)));
    }
    out.durationMs=Math.round(performance.now()-begin);
  }finally{
    for(let i=0;i<3;i++){
      try{
        const current=area(await screen(d));
        if(!current.equals(saved)){
          if(!current.equals(last)&&!current.equals(attempted||saved))
            throw Error('Fremde Eingabe im Bildbereich. Inhalt bleibt erhalten.');
          await d.writeScene(saved);
        }
        const after=await screen(d);
        out.restored=area(after).equals(saved);
        out.unchangedOutside=same(after);
        out.ready=idle(after);
        if(!out.restored)throw Error('Bildbereich nicht wiederhergestellt.');
        break;
      }catch(e){if(i===2)throw e;await pause(200);}
    }
  }
}
// Read the actual displayed RGBA pixels in a band containing the craft.
// The cursor and captions are outside this band. Reject static pictures.
function track(rgba,height){
  const base=(height===272?35:19)+7*8;
  const counts=new Uint16Array(320);
  for(let y=base+12;y<base+67;y++)for(let x=0;x<320;x++){
    if(rgba[(y*384+x+32)*4]>90)counts[x]++;
  }
  let mass=0,total=0;
  for(let x=0;x<320;x++)if(counts[x]>=8){mass+=counts[x];total+=x*counts[x];}
  return mass<380?null:Math.round(total/mass);
}
function trajectory(xs){
  const points=xs.filter(Number.isFinite);
  if(!points.length)return {passed:false,positions:0};
  const left=Math.min(...points),right=Math.max(...points),positions=new Set(points).size;
  const middle=points.indexOf(right),span=right-left;
  const crossed=points.slice(0,middle).some(x=>x<60)&&points.slice(middle).some(x=>x<60);
  return {passed:span>=212&&positions>=24&&crossed,positions,left,right,span,crossed};
}
module.exports={scene,animate,idle,screen,track,trajectory};
