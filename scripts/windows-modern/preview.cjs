'use strict';
// Approximation for non-Windows builders. Never used by the installer.
// Use the compiled artwork, the same native dialog coordinates and both
// translations, then check whether the sample text fits at common scale factors.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {layout}=require('./dialogs.cjs');
const nsis=fs.readFileSync(path.join(__dirname,'pages.nsh'),'utf8');
const app=fs.readFileSync(path.join(__dirname,'../windows-installer.nsi'),'utf8');
const bitmap=fs.readFileSync(path.join(__dirname,'modern.bmp')).toString('base64');
const icon=fs.readFileSync(path.join(__dirname,'../../assets/icon-32.png')).toString('base64');
const title=app.match(/!define APP_NAME "([^"]+)"/)[1];
const version=require('../../package.json').version.replace(/\.0-beta\./,' BETA ');
const cases=[
  ['setup',title,'ActionInstall','Intro'],
  ['repair','RepairTitle','ActionRepair','RepairBody'],
  ['update','UpdateTitle','ActionUpdate','UpdateBody'],
  ['finish','Ready','ActionDone','StartApp'],
  ['repaired','Repaired','ActionDone','StartApp'],
  ['updated','Updated','ActionDone','StartApp'],
  ['remove','RemoveTitle','ActionRemove','RemoveBody'],
  ['removed','Removed','ActionDone','RemovedBody']
];
const shell=layout[0];
function box(id){
  const [,,,x,y,w,h]=shell.items.find(([item])=>item===id);
  return 'left:'+x*1.75+'px;top:'+y*1.875+'px;width:'+w*1.75+'px;height:'+h*1.875+'px;';
}
const rects=Object.fromEntries([...app.matchAll(/!insertmacro Label (\d+) (\d+) "\$\((\w+)\)"/g)].map(([,y,h,k])=>[k,[+y,+h]]));
const output=path.resolve(process.argv[2]||'release/preview');
async function run(){
  fs.mkdirSync(output,{recursive:true});
  const browser=await chromium.launch();
  const problems=[];
  let checks=0;
  try{
    for(const scale of [1,1.25,1.5,2]){
      const page=await browser.newPage({viewport:{width:shell.size[0]*1.75,height:shell.size[1]*1.875+32},deviceScaleFactor:scale});
      await page.setContent('<style>'+
        '*{box-sizing:border-box} body{margin:0;background:#071221;color:#f3f6fb;font:13.33px/1.32 "Segoe UI",Arial,sans-serif}'+
        'header{height:32px;background:#1a2130;display:flex;align-items:center;padding:0 12px;gap:8px;font-size:12px}header b{margin-left:auto;font:18px Arial}'+
        'main{position:relative}main>*{position:absolute}label,p{margin:0;position:absolute;left:0;width:100%}input{margin:2px 6px 0 0;vertical-align:top}'+
        'button{background:#f8f9fb;border:1px solid #c8cbd0;border-radius:4px;color:#141824;font:12px "Segoe UI",Arial,sans-serif}'+
        '.action{font-weight:600;outline:2px solid #3083cb;outline-offset:-2px}.small{font-size:12px;font-weight:600}.hint{font-size:12px}.path{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'+
        '.aqua{color:#51e5eb}.sub{color:#b4c3d6}.title{font-weight:700;font-size:24px;line-height:1.2}.line{background:#354c65}'+
        '</style><header><img width="16" src="data:image/png;base64,'+icon+'">'+title+' Modern <b>×</b></header>'+
        '<main style="width:700px;height:420px"><img style="'+box(1200)+'" src="data:image/bmp;base64,'+bitmap+'">'+
        '<div class="aqua small" style="'+box(1201)+'">COMMUNITY &nbsp; / &nbsp; '+version+' &nbsp; / &nbsp; WINDOWS x64</div>'+
        '<div class="line" style="'+box(1203)+'"></div><div class="title" style="'+box(1202)+'"></div>'+
        '<section style="'+box(1018)+'"></section><button class="action" style="'+box(1)+'"></button><button class="cancel" style="'+box(2)+'"></button></main>');
      await page.evaluate(()=>Promise.all(Array.from(document.images,img=>img.decode())));
      for(const lang of ['de','en']){
        const dict=Object.fromEntries([...nsis.matchAll(/^!insertmacro TextPair (\w+) "([^"]+)" "([^"]+)"/gm)].map(([,k,de,en])=>[k,(lang==='de'?de:en).replace('$InstalledVersion','3.12.2-beta.1')]));
        for(const [name,heading,action,body] of cases){
          const done=action==='ActionDone',remove=name==='remove';
          let html='';
          function label(k,y,h,cls='',text=dict[k]){
            assert.ok(text,k);
            html+='<p data-id="'+k+'" class="'+cls+'" style="top:'+y+'%;height:'+h+'%">'+text+'</p>';
          }
          label(body,...(rects[body]||[0,body==='RemovedBody'?45:36]));
          if(!done){
            label('Target',remove?41:27,11,'small aqua');
            label('path',remove?53:38,12,'path sub','C:\\Users\\Demo\\AppData\\Local\\Programs\\'+title);
            if(!remove){
              html+='<label style="top:55%;height:14%;padding-top:5px"><input type="checkbox">'+dict.DesktopOption+'</label>';
              if(name!=='setup')label('KeepDesktop',69,11,'hint sub');
            }
            if(remove)label('CloseFirst',73,27,'sub');
            else label('CloseFirst',82,18,'hint sub');
          }else if(name!=='removed'){
            label('OfflineTip',48,13,'small aqua');
            label('OfflineText',62,37,'sub');
          }
          const bad=await page.evaluate(({heading,button,done,lang,html})=>{
            document.querySelector('.title').textContent=heading;
            document.querySelector('.action').textContent=button;
            const cancel=document.querySelector('.cancel');
            cancel.textContent=lang==='de'?'Abbrechen':'Cancel';
            cancel.hidden=done;
            document.querySelector('section').innerHTML=html;
            return [...document.querySelectorAll('p,label,.title,button,.aqua')].filter(e=>e.scrollHeight>e.clientHeight+1||e.scrollWidth>e.clientWidth+1).map(e=>e.dataset.id||e.className);
          },{heading:dict[heading]||heading,button:dict[action],done,lang,html});
          checks++;
          if(bad.length)problems.push([scale,lang,name,bad]);
          if(scale===1.5)await page.screenshot({path:path.join(output,lang+'-'+name+'.png')});
        }
      }
      await page.close();
    }
  }finally{await browser.close();}
  console.log(JSON.stringify({simulation:true,checks,problems}));
  if(problems.length)process.exitCode=1;
}
run().catch(error=>{console.error(error);process.exitCode=1;});
