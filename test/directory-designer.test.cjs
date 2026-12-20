'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(path.resolve(__dirname,'../dist/canonical-source.jsx'),'utf8');
function section(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first);
  assert(first>=0&&last>first,a);
  return src.slice(first,last);
}
// Use the renderer input, including its 40-track adaptations and blank disk.
const api=Function([
  section('function sectorsPerTrack(','// C64-Grafik: Palette'),
  section('function isPlaceholderEntry(','function programLoadAddress('),
  ...['d64-extended.js','directory-art.js','directory-templates.js','directory-screen.js'].map(name=>
    fs.readFileSync(path.resolve(__dirname,'../src/disks',name),'utf8')),
  'const BASIC_TOKENS={};return {DirectoryArt,DirectoryTemplates,sectorOffset,makeBlankD64,addFileToD64,extractFile,directoryScreenRows,markSectorUsedD64};'
].join('\n'))();
const {DirectoryArt:A,DirectoryTemplates:T,makeBlankD64,addFileToD64,extractFile}=api;
const fixture=n=>fs.readFileSync(path.resolve(__dirname,'fixtures',n));
const off=n=>api.sectorOffset('d64',18,n);
const view=b=>A.read(b,'d64');
const checkBytes=b=>Buffer.from(b);
const files=b=>view(b).rows.filter(r=>!r.art).map(({entry:e,offset})=>({
  metadata:checkBytes(b.subarray(offset+2,offset+32)),
  program:checkBytes(extractFile(b,'d64',e.track,e.sector))
}));
function disk(n=5){
  const b=makeBlankD64('NIGHT SHIFT','64');
  for(let i=0;i<n;i++)assert.equal(addFileToD64(b,i?'GAME '+i:'START',Uint8Array.from({length:300+i},(_,j)=>j+i),i===n-1?'SEQ':'PRG').ok,true);
  return b;
}
function apply(b,design){
  const model=view(b);return A.write(model,A.apply(model.rows,design));
}
const art=(b,id='city')=>apply(b,T.preset(id,view(b).rows,'BREADBIN','A'));
test('all ten templates fit PETSCII, preserve file records, chained data and the first PRG',()=>{
  const b=disk(),source=b.slice(),original=files(b);
  assert.equal(T.builtins.length,10);
  for(const t of T.builtins){
    t.lines.forEach(s=>assert.equal(A.encode(s).length,16));
    const out=art(b,t.id),m=view(out);
    assert.deepEqual(files(out),original);
    assert.equal(m.info.diskName,'NIGHT SHIFT');
    assert.equal(m.info.freeBlocks,view(b).info.freeBlocks);
    assert.equal(m.rows.find(r=>r.offset===m.start).entry.name,'START');
    assert.equal(A.text(m.rows.at(-1).raw),'BREADBIN SEITE A');
    assert.equal(A.inspect(m).capacity,144);
    assert.deepEqual(apply(out,A.capture(m.rows)),out);
    assert.deepEqual(files(apply(out,[])),original);
    assert.deepEqual(b,source);
  }
  assert.equal(view(art(b,'games')).rows.filter(r=>r.art&&/GAME [0-9]{2}/.test(A.text(r.raw))).length,4);
  assert.equal(view(art(b,'archive')).rows.filter(r=>r.art&&A.text(r.raw).includes('DOKUMENTE')).length,1);
});
test('copy real artwork including graphics and quoted control bytes, without source program or source header',()=>{
  const source=fixture('directory-art.d64'),model=view(source);
  const design=A.capture(model.rows);
  assert.equal(design.length,7);
  const dest=disk(1),out=apply(dest,JSON.parse(JSON.stringify(design)));
  assert.deepEqual(A.capture(view(out).rows),design);
  assert.deepEqual(files(out),files(dest));
  assert.equal(view(out).info.diskName,'NIGHT SHIFT');
  assert.equal(view(out).info.diskId,'64');
  assert.ok(!checkBytes(out).includes(Buffer.from('PLAY MIX')));
  assert.equal(design[6].raw[4],17);
  assert.deepEqual(A.write(model,model.rows),new Uint8Array(source));
  assert.deepEqual(files(art(source)),files(source));
});
test('new header shows 2A in LIST, custom header writes only specified fields; removal never deletes PRGs',()=>{
  const b=disk(),model=view(b);
  const header=api.directoryScreenRows(b,'d64',model.info)[0];
  assert.deepEqual(Array.from(header.slice(21,26),c=>c&127),[54,52,32,50,1]);
  const out=A.write(model,model.rows,{name:'MY COPY',id:'XY'});
  assert.equal(view(out).info.diskId,'XY');
  assert.equal(view(out).info.diskName,'MY COPY');
  assert.deepEqual(files(out),files(b));
  const mask=b.slice();mask.set(out.slice(model.header,model.header+20),model.header);
  assert.deepEqual(mask,out);
  assert.throws(()=>A.write(model,model.rows.slice(1)),/removed/);
  assert.throws(()=>A.write(model,model.rows.slice().reverse()),/first program/);
  assert.throws(()=>A.write(model,model.rows,{id:'A'}),/two characters/);
  assert.throws(()=>A.encode('DÖS'),/C64/);
});
test('edits across sector boundaries preserve every file byte, reserve BAM correctly, and retain errors',()=>{
  const original=disk(16),b=new Uint8Array(175531);b.set(original);b.fill(1,174848);
  b[b.length-1]=5;
  const out=art(b);
  assert.deepEqual(out.slice(174848),b.slice(174848));
  assert.deepEqual(files(out),files(b));
  assert.equal(b[off(0)+72]-out[off(0)+72],1);
  assert.deepEqual(out.slice(0,off(0)),b.slice(0,off(0)));
  const m=view(out),next=m.rows.slice(),last=next.findLastIndex(r=>!r.art);
  next.splice(9,0,...next.splice(last,1));
  assert.deepEqual(files(A.write(m,next)).map(f=>f.metadata).sort(Buffer.compare),files(b).map(f=>f.metadata).sort(Buffer.compare));
});
test('protect scratched slots, locks, ambiguous entries, full or corrupt directories and overlaps',()=>{
  const b=disk(2),r=off(1)+2*32;
  b[r+3]=12;b[r+5]=65;
  const out=art(b);
  assert.deepEqual(out.slice(r+2,r+32),b.slice(r+2,r+32));
  const locked=disk();locked[off(1)+2]|=64;
  let m=view(locked),next=m.rows.slice();
  next[0]={...next[0],raw:A.encode('CHANGED')};
  assert.throws(()=>A.write(m,next),/protected/);
  const custom=art(disk(1));custom[off(1)+21]=42;
  assert.equal(view(custom).rows[0].art,false);
  assert.equal(apply(custom,[])[off(1)+21],42);
  const full=disk(144);assert.throws(()=>art(full),/Directory full/);
  for(const damage of [
    b=>b.set([18,1],off(1)),b=>b.set([18,20],off(1)),b=>b[off(0)+72]++,
    b=>b[off(1)+3]=18,b=>b.set([18,2],0),b=>b.set([1,0],0),
    b=>api.markSectorUsedD64(b,18,1,false)
  ]){
    const bad=disk();damage(bad);const copy=bad.slice();
    assert.throws(()=>art(bad),/Unusual directory/);
    assert.deepEqual(bad,copy);
  }
});
test('series numbers and anchoring work on different disk sizes; no file metadata in saved template',()=>{
  assert.deepEqual([0,1,2,3].map(i=>T.number(i,1,true)),['01 A','01 B','02 A','02 B']);
  assert.equal(T.number(2,7,false),'09');
  assert.throws(()=>T.number(2,99,true),/01 to 99/);
  const design=A.capture(view(art(disk(),'mix')).rows);
  assert.ok(design.every(r=>Object.keys(r).join(',')==='after,raw'));
  assert.equal(design.at(-1).after,'end');
  for(const n of [0,1,16]){
    const b=disk(n),out=T.series(view(b),design.slice(0,-1),'01 B','BREADBIN');
    assert.deepEqual(files(out),files(b));
    assert.equal(A.text(view(out).rows.at(-1).raw).trim(),'BREADBIN 01 B');
  }
  assert.throws(()=>A.checkDesign([{after:-1,raw:Array(16).fill(40)}]));
  assert.throws(()=>A.checkDesign([{after:0,raw:[-1]}]));
});
test('D71 and D81 are sources only; 40-track D64 extension data is untouched',()=>{
  for(const fmt of ['d71','d81']){
    const b=fixture(fmt==='d71'?'vice-1571-authentic.d71':'vice-1581-authentic.d81');
    const model=A.read(b,fmt);assert.throws(()=>A.write(model,model.rows),/D64/);
    const p=model.rows[0].offset;b.set([128,0,0],p+2);b.fill(0,p+21,p+32);
    assert.equal(A.capture(A.read(b,fmt).rows).length,1);
  }
  const b=fixture('test-disk-40t.d64'),out=art(b);
  assert.deepEqual(files(out),files(b));
  assert.deepEqual(checkBytes(out.slice(174848)),b.slice(174848));
  assert.deepEqual(checkBytes(out.slice(off(0)+172,off(1))),b.slice(off(0)+172,off(1)));
});

test('adding files after choosing a template redraws the footer and headings only on a bound revision',()=>{
  const base=disk(0),prepared=art(base,'games');
  T.revisions.set(prepared,{id:'games',sign:'BREADBIN',side:'A'});
  const more=prepared.slice();
  assert.ok(addFileToD64(more,'FOUR',new Uint8Array([1,8,2,0]),'PRG').ok);
  const updated=T.afterImport(prepared,more);
  const names=view(updated).rows.map(r=>A.text(r.raw).trimEnd());
  assert.equal(names.at(-1),'BREADBIN SEITE A');
  assert.match(names.at(-3),/GAME 01/);
  assert.equal(names.at(-2),'FOUR');
  assert.deepEqual(files(more),files(updated));
  assert.equal(T.afterImport(prepared.slice(),more),more);
  assert.equal(T.capture(view(prepared).rows).at(-1).after,'end');
});

test('NIGHT SHIFT keeps its linked BASIC greeting and allocation with every template',()=>{
  const digest=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
  const source=fs.readFileSync(path.resolve(__dirname,'../NIGHT-SHIFT.d64'));
  assert.equal(digest(source),'0a0ff579a337ac7c2aec341dd22f9ea537a6daf7dc5d884f6e0bb1ed00dbb2fd');
  const diskBytes=Uint8Array.from(source);
  const original=files(diskBytes);
  assert.equal(original.length,1);
  const [{metadata,program}]=original;
  assert.equal(digest(program),'1ad15923373fdd622b17499f07ab503f69479551aca0b45031e294a1cb039d3a');
  assert.equal(metadata[0],0x82);
  assert.equal(metadata.subarray(3,8).toString(),'START');
  assert.equal(metadata.readUInt16LE(28),1);
  const start=api.sectorOffset('d64',metadata[1],metadata[2]);
  assert.deepEqual([...source.subarray(start,start+2)],[0,92]);
  assert.equal(program.length,91);
  assert.equal(program.readUInt16LE(),0x0801);
  let p=2;
  for(const [number,line] of [[10,'HALLO BREADBIN!'],[20,'NIGHT SHIFT   -   CYBER CITY'],[30,'C64 COMMAND   3.24.0']]){
    const end=program.indexOf(0,p+4);
    assert.ok(end>p+4);
    assert.equal(program.readUInt16LE(p),0x0801+end+1-2);
    assert.equal(program.readUInt16LE(p+2),number);
    assert.equal(program[p+4],0x99); // PRINT
    assert.equal(program.toString('ascii',p+5,end),'"'+line+'"');
    p=end+1;
  }
  assert.deepEqual([...program.subarray(p)],[0,0]);
  const bam=source.subarray(off(0),off(0)+256);
  assert.equal(digest(bam),'2a5a3a04c530e8f25c94d720776448db1f28b9263c5ccbcc4a309d4910b3f18b');
  assert.equal(view(diskBytes).info.freeBlocks,663);
  for(const {id} of T.builtins){
    const changed=art(diskBytes,id);
    assert.deepEqual(files(changed),original,id);
    assert.equal(view(changed).info.freeBlocks,663);
    assert.deepEqual(Buffer.from(changed.slice(start,start+256)),source.subarray(start,start+256));
    // Longer layouts may add directory sectors. Only their bits on track 18 may change.
    const expected=Buffer.from(bam);
    const visited=new Set([0]);
    for(let sector=1;sector;){
      assert.ok(sector<19 && !visited.has(sector));
      visited.add(sector);
      const byte=4*18+1+(sector>>3),mask=1<<(sector&7);
      if(expected[byte]&mask){expected[byte]&=~mask;expected[4*18]--;}
      const pos=off(sector);
      assert.ok(changed[pos]===0 || changed[pos]===18);
      sector=changed[pos]===18 ? changed[pos+1] : 0;
    }
    assert.deepEqual(Buffer.from(changed.slice(off(0),off(0)+256)),expected);
  }
  assert.deepEqual(Buffer.from(diskBytes),source);
});
