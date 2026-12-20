'use strict';
// Optional build step for contributors. The installer uses the checked-in
// bitmap, so normal builds neither launch a browser nor require network access.
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
function asset(name){
  return 'data:image/png;base64,'+fs.readFileSync(path.join(__dirname,'../../assets',name+'.png')).toString('base64');
}
async function render(page){
  return page.evaluate(async images=>{
    const canvas=document.createElement('canvas');
    canvas.width=756;canvas.height=1260;
    const c=canvas.getContext('2d',{alpha:false});
    c.scale(3,3);
    const [logo,disk]=await Promise.all(images.map(async url=>{
      const img=new Image();img.src=url;await img.decode();return img;
    }));
    const fill=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
    const bg=c.createLinearGradient(0,0,0,420);
    for(const [t,col] of [[0,'#0e1c34'],[.46,'#101d39'],[.77,'#352359'],[.88,'#9b2861'],[1,'#0a1427']])bg.addColorStop(t,col);
    fill(bg,0,0,252,420);
    for(let i=0;i<18;i++){
      fill('#3177a520',i*25+1,0,1,362);
      fill('#3177a520',0,i*25+1,252,1);
    }
    let seed=64;
    function random(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(seed*n/4294967296);}
    for(let i=0;i<74;i++)fill(['#567baa','#854e98','#608bb6'][random(3)],random(251),random(342),1,1);
    for(const [x,y] of [[32,164],[219,121],[193,304],[19,273],[227,218],[51,104]]){
      fill('#96dbfd',x-2,y,5,1);fill('#c0f6ff',x,y-2,1,5);
    }
    // A pixel skyline over the night harbour.
    for(let layer=0;layer<2;layer++){
      for(let x=-3;x<252;){
        const w=9+random(19),h=10+random(32)+Math.max(0,Math.abs(126-x)-56)*.55;
        const top=364-Math.floor(h)+(layer?14:0),color=layer?'#09142a':'#202043';
        fill(color,x,top,w,375-top);
        if(random(3)===0){fill(color,x+4,top-5,w-7,5);fill(color,x+5,top-14,1,14);fill('#ff4987',x+5,top-14,1,2);}
        fill(layer?'#635599':'#a44f86',x,top,w,1);
        for(let i=x+3;i<x+w-2;i+=4)for(let y=top+4;y<363;y+=5)
          if(random(5)<2)fill(['#51e5eb','#ec629d','#f6ba65','#635599'][random(4)],i,y,2,2);
        x+=w+random(4);
      }
    }
    fill('#0a152c',0,365,252,55);
    fill('#e263ab',0,364,252,1);
    for(let i=0;i<155;i++)fill(['#135677','#762e68','#202b4a','#344c84'][random(4)],random(251),366+random(45),1+random(17),1);
    c.drawImage(logo,15,34,222,70);
    c.save();c.translate(126,219);c.rotate(-.119);
    c.shadowColor='#03081fbb';c.shadowOffsetY=21;c.shadowBlur=30;
    c.drawImage(disk,-77,-77,154,154);c.restore();
    fill('#354c65',251,0,1,420);
    document.body.style.margin=0;document.body.replaceChildren(canvas);
    const rgba=c.getImageData(0,0,canvas.width,canvas.height).data;
    let encoded='';
    for(let i=0;i<rgba.length;i+=4)encoded+=String.fromCharCode(rgba[i],rgba[i+1],rgba[i+2]);
    return btoa(encoded);
  },[asset('modern-logo'),asset('modern-disk')]);
}
async function run(){
  const browser=await chromium.launch();
  try{
    const page=await browser.newPage();
    const rgb=Buffer.from(await render(page),'base64');
    const w=756,h=1260;
    const bmp=Buffer.alloc(54+w*h*3);
    bmp.write('BM');bmp.writeUInt32LE(bmp.length,2);bmp.writeUInt32LE(54,10);
    bmp.writeUInt32LE(40,14);bmp.writeInt32LE(w,18);bmp.writeInt32LE(h,22);
    bmp.writeUInt16LE(1,26);bmp.writeUInt16LE(24,28);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*3,j=54+((h-y-1)*w+x)*3;
      bmp[j]=rgb[i+2];bmp[j+1]=rgb[i+1];bmp[j+2]=rgb[i];
    }
    fs.writeFileSync(path.join(__dirname,'modern.bmp'),bmp);
  }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
