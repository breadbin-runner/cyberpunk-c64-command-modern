'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {test}=require('node:test');
const {prompts,negatives}=require('./idf/fixture.cjs');
const source=file=>fs.readFileSync(require.resolve('../src/'+file),'utf8');
const range=(file,start,end)=>{const s=source(file);return s.slice(s.indexOf(start),s.indexOf(end,s.indexOf(start)));};
const {text,decision,guard}=vm.runInThisContext(
 ['idf/text.js','idf/decision.js','idf/guard.js'].map(source).join('\n')+
 '\nfunction readRestResponse(r){return r;}\n'+
 range('disks/disk-workspace.jsx','function diskSetHost','function diskBytesBase64')+
 range('disks/disk-session.js','function diskLiveItemId','// A demo may')+
 '\n;({text:FlipText,decision:FlipDecision,guard:FlipGuard})');
const items=(...names)=>names.map((name,i)=>({name,id:'disk'+i,source:'ultimate',host:'http://192.0.2.64',path:'/SD/'+name}));
const standard=items('Game Disk 1.d64','Game Disk 2.d64','Game Disk 3.d64');
const proposal=(s,disks=standard,i=0,user,learned)=>decision.decide(text.parse([s]),disks,disks[i]?.id,user,learned);
test('Disk prompt grammar covers EN and DE including drive-neutral requests',()=>{
 for(const s of prompts)assert.ok(text.parse([s]),s);
 for(const s of negatives)assert.equal(text.parse([s]),null,s);
 for(const key of ['PRESS SPACE','PRESS RETURN','PRESS FIRE','HIT ANY KEY'])
  assert.equal(text.parse(['PLEASE INSERT DISK 2','AND '+key]).key,key.split(' ').slice(1).join(' '));
 assert.equal(text.parse(['NÄCHSTE DISKETTE EINLEGEN']).kind,'next');
 assert.equal(text.parse(['INSERT DISK 2','PRESS F1']),null);
});
test('Disk, side, count and data are separate constraints, including 3 back to 1',()=>{
 assert.equal(proposal('INSERT DISK 2').automatic,true);
 assert.equal(proposal('DISKETTE 1 EINLEGEN',standard,2).target,'disk0');
 assert.equal(proposal('INSERT DISK 1').already,true);
 const sides=items('Game Side A.d64','Game Side B.d64');
 assert.equal(proposal('SEITE B EINLEGEN',sides).automatic,true);
 assert.equal(proposal('INSERT DISK B',sides).target,undefined);
 assert.equal(proposal('INSERT DISK A',items('Game Disk B.d64','Game Disk A.d64')).target,'disk1');
 assert.equal(proposal('INSERT DISK 2',items('Game (1 of 4).d64','Game (2 of 4).d64')).target,'disk1');
 assert.equal(proposal('INSERT DISK 4',items('Game (1 of 4).d64','Game (2 of 4).d64')).target,undefined);
 assert.equal(proposal('INSERT DISK #2',items('Game_Disk01.d71','Game_Disk02.d71')).automatic,true);
 assert.equal(proposal('INSERT DATA DISK',items('Game Disk 1.d64','Game_Data.d81')).target,'disk1');
});
test('No implicit yes for missing, ambiguous, order, save, typo, learned or changed family',()=>{
 assert.equal(proposal('NEXT DISK').target,undefined);
 assert.equal(proposal('NEXT DISK').hint,standard[1].id);
 for(const value of [proposal('NEXT DISK'),proposal('INSERT NEXT DISK'),proposal('INSERT DISK 7'),proposal('INSERT DISK 1'),
   proposal('INSERT DISK 2',items('Game Disk 1.d64','Game Disk 2.d64','Other Disk 2.d64')),
   proposal('INSERT DISK 2',items('Game Disk 1.d64','Other Disk 2.d64')),proposal('INSERT DISK 2',standard,0,'disk2'),
   proposal('INSERT SAVE DISK',items('Game.d64','Save.d64')),proposal('SPEICHERDISKETTE EINLEGEN',items('Game.d64','Speicher.d64')),
   proposal('INSERT DISK 2',items('Save Disk 1.d64','Save Disk 2.d64')),proposal('INSERT DISK 2',standard,0,null,['disk1']),
   proposal('INSERT DISC 2'),proposal('INSERT DISK 2',standard,6)])assert.equal(value.automatic,false);
 assert.equal(proposal('FLIP DISK').target,undefined);
 assert.equal(proposal('INSERT DISK 2',items('Game Disk 1.d64','Game Disk 2.d64','Other Disk 2.d64')).target,undefined);
 assert.equal(proposal('INSERT DISK 2',standard,0,null,['disk2']).target,undefined);
});
test('Blinking prompt can assist but not auto. One prompt stays latched across gaps and stale video',()=>{
 const t=decision.tracker(),p=text.parse(['INSERT DISK 2']);
 assert.equal(t.sample(p,0),null);assert.equal(t.sample(null,330),null);
 assert.equal(t.sample(p,660).stable,false);
 assert.equal(t.sample(p,990).stable,false);
 assert.equal(t.sample(p,1320).stable,false);
 assert.equal(t.sample(p,1650).stable,true);
 t.latch();
 for(let i=1;i<34;i++)assert.equal(t.sample(i%3?p:null,1700+i*330),null);
 t.sample(null,50000);assert.ok(t.blocked());
 for(let i=1;i<=8;i++)t.sample(null,50000+i*330);
 assert.ok(!t.blocked());assert.equal(t.sample(p,53000),null);assert.equal(t.sample(p,53330).stable,false);
});
test('Concert needs the corresponding mounted side and unique siblings on this Ultimate, never set order',()=>{
 const media=items(...[1,2,3].map(n=>'Concert - Side '+n+'.d64'));
 for(const [cue,i] of [['concert-turn',0],['concert-next',1]]){
  const current=media[i].id;
  const resolve=(disks,id=current)=>decision.resolve({cue,motion:34},disks,id);
  const shuffled=[media[2],media[0],media[1]],p=resolve(shuffled);
  assert.equal(p.id,'side-'+(i+2));assert.equal(p.key,'');
  const candidate=decision.decide(p,shuffled,current);
  assert.equal(candidate.target,media[i+1].id);assert.equal(candidate.automatic,true);
  assert.equal(decision.decide(p,shuffled,current,null,[candidate.target]).automatic,false);
  assert.equal(decision.decide(p,shuffled,current,candidate.target).automatic,false);
  assert.equal(resolve(media,media[i+1].id),null);
  assert.equal(resolve(media,'missing'),null);
  assert.equal(resolve(items('Orion - Side 1.d64','Orion - Side 2.d64','Orion - Side 3.d64')),null);
  assert.equal(resolve(media.map(m=>({...m,source:'local'}))),null);
  const other=overrides=>media.map((m,k)=>k===i+1?{...m,...overrides}:m);
  for(const disks of [media.filter((_,k)=>k!==i+1),[...media,{...media[i+1],id:'copy'}],
    other({host:'another'}),other({path:'/OTHER/'+media[i+1].name}),
    other({name:'Concert - Save.d64'}),other({source:'local'}),other({path:'/SD/spoof.d64'})]){
     const unsafe=resolve(disks);
     assert.equal(unsafe.kind,'next');assert.equal(unsafe.exact,false);
     assert.equal(decision.decide(unsafe,disks,current).automatic,false);
  }
  assert.equal(decision.decide(text.parse(['NEXT DISK']),media,current).automatic,false);
 }
 // The media launcher can supply the start disk temporarily.
 assert.equal(decision.resolve({cue:'concert-next',motion:1},media.slice(1),'disk1').id,'side-3');
});
test('Concert: four fresh hits include movement, reset on interruption, latch after confirmation',()=>{
 const t=decision.tracker(),p={id:'side-2',exact:true,cue:'concert-turn',motion:100};
 for(let i=0;i<7;i++)assert.ok(!t.sample(p,i*330)?.stable);
 t.sample(null,2310);
 for(let i=8;i<11;i++)assert.ok(!t.sample({...p,motion:i},i*330)?.stable);
 assert.equal(t.sample({...p,motion:12},3630).stable,true);
 t.latch();
 for(let i=12;i<30;i++)assert.equal(t.sample({...p,motion:i},i*330),null);
});
function device(changes={}){
 let writes=0,keys=0,read=0,valid=true;
 const status=i=>({enabled:true,image_path:'/SD',image_file:standard[i].name});
 const config={guard:{deviceId:'abc',firmware:'1.2.1',path:standard[0].path,valid:()=>valid},
  drive:'b',host:standard[0].host,items:standard,current:'disk0',target:'disk1',signal:new AbortController().signal,
  request:async(url,options,parse)=>{
   read++;if(changes.offline)throw Error('offline');
   if(url.endsWith('/info'))return {unique_id:changes.other?'bad':'abc',firmware_version:'1.2.1',product:'C64 Ultimate'};
   if(url.endsWith('menu_screen')){
    if(changes.changed)valid=false;
    return parse({status:changes.menu?200:404,text:async()=>changes.unknown?'not found':'No active menu'});
   }
   if(url.endsWith('drives'))return {drives:[{b:status(changes.swapped?2:0)}]};
   throw Error('forbidden');
  },
  mount:async({onMounting,drive})=>{
   assert.equal(drive,'b');onMounting(changes.disabled?{enabled:false}:status(changes.swapped?2:0));writes++;
   if(changes.lost)throw Error('lost');
   return {confirmed:!changes.fail,drive:status(changes.wrong?0:1)};
  },record:()=>{}};
 if(changes.press)config.guard.press=async check=>{check();keys++;};
 return {go:()=>guard.perform(config),count:()=>({writes,keys,read})};
}
test('Guard fails closed for disabled drive, offline, changed ID/set, menu, unknown response or disk',async()=>{
 for(const key of ['disabled','offline','other','changed','menu','unknown','swapped']){
  const d=device({[key]:true});
  await assert.rejects(d.go(),undefined,key);assert.equal(d.count().writes,0);
 }
});
test('No retry, no keyboard input on missing ACK, wrong media, or a connection fault',async()=>{
 for(const key of ['fail','lost','wrong']){
  const d=device({[key]:true});await assert.rejects(d.go());assert.equal(d.count().writes,1);assert.equal(d.count().keys,0);
 }
 const d=device();assert.ok((await d.go()).confirmed);assert.equal(d.count().writes,1);
 for(const key of ['menu','swapped','offline','other']){
  const press=device({[key]:true,press:true});await assert.rejects(press.go());assert.equal(press.count().keys,0);
 }
});
