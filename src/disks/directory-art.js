// A design consists only of PETSCII name fields and their position relative to
// files. Track/sector addresses and file metadata never enter a template.
// 1541 User's Guide, table 5.3: each 32-byte slot starts with two bytes which
// belong to the sector, followed by 30 bytes belonging to the entry.
const DirectoryArt = (() => {
  const graphics = {
    '─':192,'│':194,'┌':176,'┐':174,'└':173,'┘':189,'┴':177,'┬':178,'▒':166,
    '○':215,'●':209,'◆':218,'♥':211,'♠':193,'♣':216,'╱':206,'╲':205,'▄':162,
    '░':168,'╮':201,'╭':213,'╰':202,'╯':203,'▎':165,'▕':167,'▂':175,'▌':161,
    '╳':214,'├':171,'┤':179,'┼':219,'▖':187,'▗':172,'▘':190,'▝':188,'▚':191
  };
  const names = new Map(Object.entries(graphics).map(([c,b])=>[b,c]));
  const palette = [...new Set([...Object.values(graphics),
    ...Array.from({length:32},(_,i)=>192+i),...Array.from({length:31},(_,i)=>161+i)])];
  function glyph(b) {
    if (b === 160) return ' ';
    const code = b < 32 ? b | 128 : b < 96 ? b & 63 : b < 128 ? b & 95 :
      b < 160 ? b | 64 : b === 255 ? 94 : (b & 127) | 64;
    return String.fromCharCode(0xee00+code);
  }
  function text(raw) {
    let result='';
    for(const b of raw){
      if(b===160)break;
      result+=names.get(b) ?? (b>=32&&b<96 ? String.fromCharCode(b) : glyph(b));
    }
    return result;
  }
  function encode(s, size=16, padding=160) {
    const value=s.toUpperCase();
    if(value.length>size)throw Error('The text is too long for this field.');
    const raw=Array(size).fill(padding);
    for(let i=0;i<value.length;i++) {
      const c=value[i], b=graphics[c] ?? c.charCodeAt(0);
      if(!graphics[c] && (b<32||b>95||b===34))throw Error('Use C64 letters, digits or the PETSCII palette.');
      raw[i]=b;
    }
    return raw;
  }
  const same = (a,b)=>a.length===b.length && a.every((v,i)=>v===b[i]);
  const valid = raw=>Array.isArray(raw)&&raw.length===16&&Array.from(raw).every(b=>Number.isInteger(b)&&b>=0&&b<=255);
  const decoration = raw=>({art:true,raw});
  const address = s=>sectorOffset('d64',18,s);
  function read(bytes,format,info=readDisk(bytes,format)) {
    const header=sectorOffset(format,format==='d81'?40:18,0)+(format==='d81'?4:144);
    const field=(i,n)=>Array.from(bytes.subarray(i,i+n));
    const rows=[];
    for(const entry of info.files){
      const offset=entry.entryOffset, type=bytes[offset+2];
      if(!type)continue; // Scratched slots sometimes retain a file pointer.
      const art=type===128 && !entry.sizeBlocks && entry.sector===0 &&
        (entry.track===0 || entry.track===(format==='d81'?40:18)) &&
        !bytes.subarray(offset+21,offset+30).some(Boolean);
      rows.push({offset,entry,art,raw:field(offset+5,16)});
    }
    const start=firstStartableEntry(info)?.entryOffset;
    return {bytes,format,header,rows,start,info,name:field(header,16),id:field(header+18,2)};
  }
  function capture(rows) {
    const count=rows.filter(r=>!r.art).length;
    let seen=0;
    const design=[];
    for(const r of rows){
      if(!r.art){seen++;continue;}
      design.push({after:seen && seen===count ? 'end' : seen,raw:r.raw.slice()});
    }
    return design;
  }
  function checkDesign(design) {
    if(!Array.isArray(design)||design.length>144||!design.every(r=>r&&valid(r.raw)&&
      (r.after==='end'||(Number.isInteger(r.after)&&r.after>=0&&r.after<=3200))))
      throw Error('This template is invalid or too large for a D64.');
    return design;
  }
  function apply(rows,design) {
    const files=rows.filter(r=>!r.art);
    const positions=Array.from({length:files.length+1},()=>[]);
    for(const {after,raw} of checkDesign(design)){
      const at=after==='end'?files.length:Math.min(files.length,after);
      positions[at].push(decoration(raw.slice()));
    }
    return positions.flatMap((group,i)=>i===files.length?group:group.concat(files[i]));
  }
  // Inspect the actual directory links and allocation bits before writing.
  // Never reuse a dirty scratched slot or a sector flagged with a read error.
  function inspect(model) {
    const {bytes,format,rows}=model;
    if(format!=='d64')throw Error('Use a D64 as the target disk.');
    const bam=address(0), map=bam+18*4;
    const unsafe=()=>{throw Error('Unusual directory or allocation map. Only reading and copying the design is safe.')};
    const sectors=[683,700,717,734,751,768].find(n=>[256*n,257*n].includes(bytes.length));
    if(!sectors||bytes[bam]!==18||bytes[bam+1]!==1)unsafe();
    const bad=s=>bytes.length>sectors*256 && bytes[sectors*256+address(s)/256]!==1;
    const free=s=>Boolean(bytes[map+1+(s>>3)]&(1<<(s%8)));
    const tracks=new Set([0]), slots=[], empty=[], extra=[];
    if(free(0)||bad(0))unsafe();
    let sector=1,last;
    while(true){
      if(sector<1||sector>18||tracks.has(sector)||free(sector)||bad(sector))unsafe();
      tracks.add(sector);
      last=address(sector);
      for(let i=0;i<8;i++){
        const at=last+i*32;
        if(bytes[at+2])slots.push(at);
        else if(!bytes[at+3])empty.push(at);
      }
      if(!bytes[last])break;
      if(bytes[last]!==18)unsafe();
      sector=bytes[last+1];
    }
    if(!same(slots,rows.map(r=>r.offset)))unsafe();
    // Reject overlapping files, even if a damaged BAM advertises their
    // sectors as available. Also follow REL side-sector chains.
    const checked=new Set();
    function checkChain(t,s){
      const seen=new Set();
      while(t){
        if(t>35+(sectors-683)/17||s>=sectorsPerTrack('d64',t)||t===18)unsafe();
        const off=sectorOffset('d64',t,s);
        if(seen.has(off))unsafe();
        if(checked.has(off))break;
        seen.add(off);checked.add(off);
        t=bytes[off];s=bytes[off+1];
      }
    }
    for(const {art,entry,offset} of rows)if(!art){
      checkChain(entry.track,entry.sector);
      if(entry.type==='REL')checkChain(bytes[offset+21],bytes[offset+22]);
    }
    let count=0;
    for(let s=1;s<=18;s++)if(free(s)){
      count++;
      if(!bad(s))extra.push(s);
    }
    if(count!==bytes[map])unsafe();
    return {slots,empty,extra,last,capacity:slots.length+empty.length+extra.length*8};
  }
  function write(model,rows,changes={}) {
    const {bytes,header,start}=model;
    const {slots,empty,extra,capacity,last}=inspect(model);
    if(rows.length>capacity)throw Error('Directory full. Remove decorative lines or choose a smaller template.');
    const original=new Map(model.rows.map(r=>[r.offset,r]));
    const retained=new Set();
    for(const row of rows){
      if(!valid(row.raw))throw Error('Invalid PETSCII row.');
      if(row.offset==null && row.art)continue;
      const base=original.get(row.offset);
      if(!base||base.art!==row.art||retained.has(row.offset))throw Error('Invalid directory order.');
      retained.add(row.offset);
      if(!row.art&&!same(row.raw,base.raw)){
        if(base.entry.locked || !base.entry.track || base.entry.type==='DEL')throw Error('This entry is protected.');
        if(!text(row.raw).trim()||/[*?:,=]/.test(text(row.raw)))throw Error('Choose a valid, unique file name.');
        if(rows.some(r=>r!==row && !r.art && text(r.raw).trim()===text(row.raw).trim()))throw Error('Choose a valid, unique file name.');
      }
    }
    if(model.rows.some(r=>!r.art&&!retained.has(r.offset)))throw Error('No file may be removed by the designer.');
    const starter=firstStartableEntry({files:rows.filter(r=>!r.art).map(r=>original.get(r.offset).entry)});
    if(starter?.entryOffset!==start)throw Error('The first program must remain the first PRG.');
    const out=new Uint8Array(bytes);
    if(changes.name!==undefined){
      if(!changes.name.trim())throw Error('Enter a disk name.');
      out.set(encode(changes.name),header);
    }
    if(changes.id!==undefined){
      if(changes.id.trim().length!==2)throw Error('Enter two characters for the disk ID.');
      out.set(encode(changes.id,2),header+18);
    }
    // Preserve holes and physical slot indices on a simple rename. Fill gaps
    // in chain order only when the listing needs additional entries.
    if(rows.length>slots.length){
      const all=new Set(slots.concat(empty));
      slots.length=0;
      for(let off=address(1);;off=address(bytes[off+1])){
        for(let i=0;i<8;i++)if(all.has(off+i*32))slots.push(off+i*32);
        if(!bytes[off])break;
      }
    }
    let tail=last;
    while(slots.length<rows.length){
      const s=extra.shift(), next=address(s);
      markSectorUsedD64(out,18,s,true);
      out.set([18,s],tail);
      out.fill(0,next,next+256);out[next+1]=255;
      tail=next;
      for(let i=0;i<8;i++)slots.push(next+i*32);
    }
    slots.forEach((offset,i)=>{
      const row=rows[i];
      if(!row && !bytes[offset+2])return;
      const at=offset+2;
      if(row?.offset!=null)out.set(bytes.subarray(row.offset+2,row.offset+32),at);
      else {
        out.fill(0,at,at+30);
        if(row)out[at]=128;
      }
      if(row)out.set(row.raw,offset+5);
    });
    const check=read(out,'d64');
    if(check.rows.length!==rows.length || check.rows.some((r,i)=>!same(r.raw,rows[i].raw)||r.art!==rows[i].art))
      throw Error('Directory verification failed. No changes were made.');
    return out;
  }
  return {read,inspect,capture,checkDesign,apply,write,encode,text,glyph,graphics,palette,decoration,same};
})();
