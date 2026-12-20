'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {screen,prompts,negatives}=require('./fixture.cjs');
async function font(browser){
  const page=await browser.newPage();
  const data=fs.readFileSync('assets/C64_Pro_Mono-STYLE.woff2').toString('base64');
  await page.setContent('<style>@font-face{font-family:"C64 Pro Mono";src:url(data:font/woff2;base64,'+data+')}</style>');
  await page.addScriptTag({path:'src/disks/directory-glyphs.js'});
  const banks=await page.evaluate(()=>Promise.all([false,true].map(async b=>{
    const canvas=await C64DirectoryGlyphs.atlas(b);
    const rgba=canvas.getContext('2d').getImageData(0,0,128,128).data;
    return Array.from({length:16384},(_,i)=>+(rgba[i*4+3]>0));
  })));
  await page.close();
  return banks;
}
async function run(){
 const browser=await chromium.launch();
 try{
  const {FlipVision:v,FlipText:t}=vm.runInThisContext(['text','vision'].map(n=>fs.readFileSync('src/idf/'+n+'.js','utf8')).join('\n')+'\n;({FlipVision,FlipText})');
  const banks=await font(browser),table=v.alphabet(banks);
  let yes=0,no=0,miss=[],fps=0;
  const cases=[...prompts,['PLEASE INSERT DISK 2','AND PRESS SPACE'],['PLEASE INSERT','DISK 3','PRESS RETURN'],['INSERT DISK 2','PRESS FIRE'],['INSERT DISK 2','HIT ANY KEY'],'INSERT DISC 2','BITTE DISKETE 3 EINLEGEN'];
  const bad=[...negatives,['INSTRUCTIONS','INSERT DISK 2'],['1 "INSERT DISK 2" PRG','BLOCKS FREE'],['INSERT DISK 2','OR INSERT DISK 3'],['INSERT DISK 2','INSERT DISK 3'],['HELP','CHANGE DISK','PRESS SPACE']];
  const start=performance.now();
  for(const height of [272,240])for(const lower of [false,true])for(const inverse of [false,true]){
   for(const test of [...cases,...bad]){
    const lines=Array.isArray(test)?test:[test],pos=cases.includes(test);
    const bytes=screen(banks,lines,{height,inverse,lower,ink:[1,7,3,14],bg:0,animated:fps+1,x:37+fps%8,y:81+fps%7});fps++;
    const out=v.read(v.unpack(bytes,height),height,table);
    const got=t.parse(out),expected=pos?t.parse(lines):null;
    if((!expected===pos)||JSON.stringify(got)!==JSON.stringify(expected))miss.push([lines,out,lower,inverse]);
    else if(pos)yes++;else no++;
   }
  }
  console.log({yes,no,miss:miss.length,averageMs:(performance.now()-start)/fps},miss.slice(0,6));
  const custom=opts=>screen(banks,['REQUEST 02'],{x:82,y:87,custom:true,...opts});
  const box=[82,87,80,8],bits=v.feature(v.unpack(custom({}),272),272,box);
  assert.ok(bits);
  const pattern={box,h:272,bits,id:'X'};
  assert.deepEqual(v.inspect(custom({inverse:true,ink:3}),272,table,[pattern]).matches,['X']);
  assert.deepEqual(v.inspect(screen(banks,['REQUEST 03'],{x:82,y:87,custom:true}),272,table,[pattern]).matches,[]);
  assert.equal(v.feature(v.unpack(screen(banks,[]),272),272,box),null);
  // Synthetic blocks only. Never include a demo frame in the test corpus.
  const pixels=new Uint8Array(384*272);
  function paint(x,y,width,height,colour){
    for(let j=0;j<height;j++)pixels.fill(colour,384*(y+j)+x,384*(y+j)+x+width);
  }
  function blocks(x,y,rows,size,colours){
    rows.forEach((s,j)=>[...s].forEach((v,i)=>{if(v==='#')paint(x+i*size,y+j*size,size,size,colours[j]);}));
  }
  const shade=[11,12,15,12,11];
  blocks(193,210,['#####','  ## ','  ## ','  ## ','  ## '],4,shade);
  blocks(221,227,['## ##','## ##','## ##','## ##','#####'],4,shade);
  assert.equal(v.turnLetters(pixels),false);
  blocks(248,237,['#####','## ##','#### ','## ##','## ##'],4,shade);
  assert.equal(v.turnLetters(pixels),true);
  const caption=(h=272)=>v.inspect(Uint8Array.from({length:192*h},(_,i)=>pixels[i*2]|pixels[i*2+1]<<4),h,table).prompt;
  assert.equal(caption(),null); // fragment without either scene marker
  pixels.fill(0);
  const pal=[4,8,2,8,4];
  blocks(152,76,['####  ##### ## ## #####','## ## ##    ## ##   ## ','## ## ####   ###    ## ','## ## ##    ## ##   ## ','## ## ##### ## ##   ## '],8,pal);
  paint(60,0,9,272,1);
  assert.equal(caption(),null);
  blocks(164,156,['####  ## ##### ## ##','## ## ## ##    ## ##','## ## ## ##### #### ','## ## ##    ## ## ##','####  ## ##### ## ##'],8,pal);
  assert.equal(caption()?.cue,'concert-next');
  const motion=caption().motion;
  assert.equal(caption(240),null);
  paint(60,0,9,272,0);assert.equal(caption(),null);
  paint(78,0,9,272,1);assert.notEqual(caption().motion,motion);
  paint(164,164,8,8,0);assert.equal(caption(),null);
  console.log('PASS animated glyphs, both words, scene constraints, movement, PAL only');
  assert.equal(miss.length,0);
 }finally{await browser.close();}
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={font};
