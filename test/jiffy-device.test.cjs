'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {createJiffyController}=require('../src/device/jiffy-device.cjs');
const K='C64 and Cartridge Settings',D='Drive A Settings',F='ROM for 1541 mode';
const digest=b=>createHash('sha256').update(b).digest('hex');
const originals={kernal:Buffer.alloc(8192,0x24),drive:Buffer.alloc(16384,0xee)};
const licensed={kernal:Buffer.alloc(8192,0x45),drive:Buffer.alloc(16384,0xab)};
function originalImport(){
  return Object.fromEntries(Object.entries(licensed).map(([role,bytes])=>[role,{name:role+'.rom',bytes,sha256:digest(bytes)}]));
}
function bench({installed=true}={}){
  const files=new Map([['old-k.rom',originals.kernal],['old-d.rom',originals.drive]]);
  if(installed){files.set('jd-k.rom',licensed.kernal);files.set('jd-d.rom',licensed.drive);}
  const ticket={id:'device-A',cfgK:'old-k.rom',cfgD:'old-d.rom',liveD:'old-d.rom',liveK:originals.kernal,writes:[],records:new Map(),file:'',failOnce:null,stuck:false};
  const device={
    async listRoms(){return Array.from(files,([name,rom])=>({name,size:rom.length}));},
    async readRom(name){return Buffer.from(files.get(name));},
    async putRom(name,bytes){assert.equal(files.has(name),false);files.set(name,Buffer.from(bytes));},
    async readMemory(addr,len){assert.equal(addr,'e000');assert.equal(len,8192);return ticket.liveK;},
    async request(raw,opts={}){
      const route=decodeURIComponent(raw);
      if(route==='info')return {unique_id:ticket.id,product:'C64 Ultimate',core_version:'1.50',firmware_version:'1.2.1'};
      if(route==='drives')return {drives:[{a:{enabled:true,type:'1541',rom:ticket.liveD,bus_id:8,image_file:ticket.file,image_path:''}},{b:{enabled:false,type:'1541',rom:'Other.rom',bus_id:9}}]};
      if(route==='configs/'+K+'/Kernal ROM')return {[K]:{'Kernal ROM':{current:ticket.cfgK,default:''}}};
      if(route==='configs/'+D+'/'+F)return {[D]:{[F]:{current:ticket.cfgD,default:'1541.rom'}}};
      if(route==='configs/'+D)return {[D]:{'Drive Type':ticket.type||'1541',Drive:'Enabled'}};
      ticket.writes.push(route);
      if(route==='configs'){
        assert.equal(opts.method,'POST');
        const patch=JSON.parse(opts.body);assert.deepEqual(Object.keys(patch).filter(g=>g!==K&&g!==D),[]);
        if(patch[K])ticket.cfgK=patch[K]['Kernal ROM'];
        if(ticket.failOnce){ticket.failOnce=false;throw Error('Connection lost in partial write');}
        if(patch[D])ticket.liveD=ticket.cfgD=patch[D][F];return {};
      }
      assert.equal(route,'machine:reboot');assert.equal(opts.method,'PUT');
      if(ticket.stuck)throw Error('Disconnected');
      ticket.liveK=files.get(ticket.cfgK)||originals.kernal;return {};
    }
  };
  const settings={verifyDelayMs:0,identify:bytes=>Object.keys(licensed).find(role=>licensed[role].equals(bytes))||null,
    parse:()=>originalImport(),readRecord:async id=>structuredClone(ticket.records.get(id)),
    writeRecord:async(id,record)=>{ticket.records.set(id,structuredClone(record));}};
  const control=createJiffyController(settings);
  const run=(act,opts)=>control.run(act,device,opts);
  const status=()=>run('status');
  const click=async act=>run(act,await status());
  return {files,ticket,device,run,status,click};
}
test('switches the actual KERNAL and enabled 1541, preserves a custom baseline, serializes double click',async()=>{
  const b=bench(),off=await b.status();
  assert.equal(off.state,'off');assert.deepEqual(off.targets.drives,[{id:'a',bus:8,rom:'jd-d.rom'}]);
  const [r,s]=await Promise.all([b.run('enable',off),b.run('enable',off)]);
  assert.equal(r.state,s.state);assert.equal(r.state,'on');assert.deepEqual(b.ticket.writes,['configs','machine:reboot']);
  const after=await b.run('disable',r);
  assert.equal(after.state,'off');assert.equal(b.ticket.cfgK,'old-k.rom');
  assert.equal(b.ticket.liveD,'old-d.rom');assert.deepEqual(b.ticket.liveK,originals.kernal);
});
test('import detects an incomplete set, rereads files, retries without duplicate writes or reboot',async()=>{
  const b=bench({installed:false});
  assert.equal((await b.status()).state,'unconfigured');
  const imported=await b.run('import',{deviceId:b.ticket.id,files:[]});
  assert.equal(imported.state,'off');assert.equal(b.files.size,4);
  await b.run('import',{deviceId:b.ticket.id,files:[]});
  assert.equal(b.files.size,4);assert.deepEqual(b.ticket.writes,[]);
  assert.equal((await b.run('enable',imported)).state,'on');
});
test('ignores an unknown KERNAL bank or differing hardware mode, rejects stale choices before writing',async()=>{
  const b=bench();const plan=await b.status();
  await assert.rejects(()=>b.run('enable',{deviceId:'other'}),{code:'device-changed'});
  await assert.rejects(()=>b.run('enable',{deviceId:plan.deviceId}),{code:'stale-selection'});
  b.ticket.liveK=Buffer.alloc(8192,0);assert.equal((await b.status()).reason,'unknown-kernal');
  b.ticket.liveK=originals.kernal;b.ticket.type='1571';assert.equal((await b.status()).reason,'unknown-drive');
  b.ticket.type='1541';b.ticket.file='another.d64';await assert.rejects(()=>b.run('enable',plan),{code:'stale-selection'});
  assert.deepEqual(b.ticket.writes,[]);
});
test('missing previous custom ROM blocks disabling, even if a factory KERNAL is available',async()=>{
  const b=bench();await b.click('enable');
  b.files.delete('old-k.rom');const v=await b.status();
  assert.equal(v.reason,'no-restore');assert.equal(v.canDisable,false);
  await assert.rejects(()=>b.run('disable',v),{code:'no-restore'});assert.equal(b.ticket.cfgK,'jd-k.rom');
});
test('rolls back a partially applied config and retains the recovery journal while unreachable',async()=>{
  const b=bench();
  b.ticket.failOnce=true;
  await assert.rejects(()=>b.click('enable'),/partial write/);
  assert.equal(b.ticket.cfgK,'old-k.rom');assert.equal(b.ticket.cfgD,'old-d.rom');
  assert.equal((await b.status()).state,'off');
  b.ticket.stuck=true;
  await assert.rejects(()=>b.click('enable'),{code:'rollback-pending'});
  const dirty=await b.status();assert.equal(dirty.reason,'rollback-pending');
  await assert.rejects(()=>b.run('disable',{deviceId:dirty.deviceId}),{code:'stale-selection'});
  b.ticket.stuck=false;const clean=await b.run('disable',dirty);
  assert.equal(clean.state,'off');assert.equal(clean.reason,null);
});
test('never boots a replaced file from a recovery journal',async()=>{
  const b=bench();b.ticket.stuck=true;
  await assert.rejects(()=>b.click('enable'),{code:'rollback-pending'});
  b.ticket.stuck=false;b.files.set('old-k.rom',Buffer.alloc(8192,0x11));
  const recovery=await b.status(),writes=b.ticket.writes.length;
  await assert.rejects(()=>b.run('disable',recovery),{code:'no-restore'});
  assert.equal(b.ticket.writes.length,writes);assert.ok(b.ticket.records.get(b.ticket.id).pending);
});
