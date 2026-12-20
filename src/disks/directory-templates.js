// Templates use screen-sized 16-byte name fields. Numbers are file counts,
// never sector numbers. The footer follows all files, including future targets.
const DirectoryTemplates = (() => {
  // Associate a chosen template with the in-memory revision only. Never
  // "recognize" a named preset on a foreign image and silently redraw it.
  const revisions=new WeakMap();
  const builtins = [
    {id:'city',name:'Cyber City',lines:[
      '  .     │    ●  ','     * ▄▒  .    ',' ▄▄    ▒▒  ▄▄  ▄','▄▒▒ ▄▒ ▒▒▄ ▒▒▄ ▒','▒▒▒▄▒▒▄▒▒▒▄▒▒▒▄▒','── CYBER CITY ──']},
    {id:'arcade',name:'Arcade',lines:[
      '    ╲      ╱    ','   ▄▄▒▒▒▒▒▒▄▄   ','  ▒▒  ○  ○  ▒▒  ','  ▒▒▒▒▒▒▒▒▒▒▒▒  ','   ╱╱      ╲╲   ','♥  ARCADE 64   ♥']},
    {id:'mix',name:'Mixtape',lines:[
      '┌──────────────┐','│  ○────────○  │','│  ╱▒▒▒▒▒▒▒▒╲  │','│   MIXTAPE    │','│  ┌────────┐  │','└──┴────────┴──┘']},
    {id:'archive',name:'Archive',lines:['┌──────────────┐','│  ARCHIV  64  │','└──────────────┘','── PROGRAMME ───','── DOKUMENTE ───']},
    {id:'scene',name:'Crackerszene 1988',lines:[
      '◆──── 1988 ────◆','╱╲   ╱╲   ╱╲  ╱╲','  ╲╱╲  ╲╱╲  ╲╱  ','  NIGHT  CREW   ','╲╱   ╲╱   ╲╱  ╲╱','◆── PRESENTS ──◆'],end:[' GREETZ TO ALL! ']},
    {id:'cyber',name:'Cyberpunk 64',lines:[
      '╭─○───┬──────○─╮','│ ▒▒▒ │ ╱╱ ╱╱  │','├─────┴────────┤','│ CYBERPUNK 64 │','╰─○──────────○─╯']},
    {id:'games',name:'Games Collection',lines:[
      '       ●        ','       │     ▄  ','  ╭────┴─────┴╮ ','  ╰───────────╯ ','─── GAMES 64 ───']},
    {id:'sid',name:'SID Music',lines:[
      '┌──┐   ▄    ┌──┐','│○ │ ▄ ▒ ▄  │ ○│','│ ●│ ▒▄▒▄▒▄ │● │','└──┘ ▒▒▒▒▒▒ └──┘','◆─ SID  MUSIC ─◆']},
    {id:'demo',name:'Demo Scene',lines:[
      '┌╮ ┌─ ╲  ╱ ╭─╮  ','││ ├─  ╲╱  │ │  ','└╯ └─  │   ╰─╯  ','▒░ DEMOSCENE  ░▒','─── C64 LIVE ───']},
    {id:'retro',name:'Retro Computer',lines:[
      '   ┌────────┐   ','   │ READY. │   ','   │ ▄      │   ','   └───┬┬───┘   ',' ╱▒▒▒▒▒▒▒▒▒▒▒▒╲ ','└──────────────┘']},
  ];
  function line(s,after=0) {return {after,raw:DirectoryArt.encode(s,16,32)};}
  function footer(sign,side) {
    if(!sign&&!side)return null;
    return line(sign.padEnd(8,' ')+(side?' SEITE '+side:''),'end');
  }
  function readFooter(row) {
    if(!row||row.art===false)return null;
    const match=/^([ -_]{8}) SEITE ([AB])$/.exec(DirectoryArt.text(row.raw));
    return match?{sign:match[1].trimEnd(),side:match[2]}:null;
  }
  function capture(rows) {
    const design=DirectoryArt.capture(rows);
    if(readFooter(rows.at(-1)))design.at(-1).after='end';
    return design;
  }
  function afterImport(previous,added){
    const binding=revisions.get(previous);
    if(!binding)return added;
    const {id,sign,side}=binding;
    const current=DirectoryArt.read(added,'d64');
    let pattern;
    if(builtins.some(t=>t.id===id)){
      pattern=preset(id,current.rows,sign,side);
    }else{
      const source=DirectoryArt.read(previous,'d64');
      if(!source.rows.at(-1)?.art)return added;
      pattern=capture(source.rows);
    }
    const next=DirectoryArt.write(current,DirectoryArt.apply(current.rows,pattern));
    revisions.set(next,binding);
    return next;
  }
  function preset(id,rows,sign='',side='') {
    const item=builtins.find(t=>t.id===id);
    if(!item)throw Error('Unknown template.');
    const files=rows.filter(r=>!r.art);
    const design=(id==='archive'?item.lines.slice(0,3):item.lines).map(s=>line(s));
    if(id==='archive'){
      const headings={PRG:'── PROGRAMME ───',SEQ:'── DOKUMENTE ───',USR:'── USR ─────────',REL:'── DATEN ───────'};
      files.forEach(({entry},i)=>{
        if(entry.type!==files[i-1]?.entry.type && headings[entry.type])design.push(line(headings[entry.type],i));
      });
    }
    if(id==='games'){
      let game=0;
      files.forEach(({entry},i)=>{
        if(entry.type==='PRG')design.push(line('── GAME '+String(++game).padStart(2,'0')+' ─────',i));
      });
    }
    for(const s of item.end||[])design.push(line(s,'end'));
    const last=footer(sign,side);
    if(last)design.push(last);
    return design;
  }
  function number(index,start,paired) {
    const n=start+(paired?Math.floor(index/2):index);
    if(!Number.isInteger(n)||n<1||n>99)throw Error('Use disk numbers from 01 to 99.');
    return String(n).padStart(2,'0')+(paired?(index%2?' B':' A'):'');
  }
  function series(model,design,tag,sign) {
    const label=(sign.padEnd(8,' ')+' '+tag).padEnd(16,' ');
    const rows=DirectoryArt.apply(model.rows,design.concat(line(label,'end')));
    return DirectoryArt.write(model,rows);
  }
  return {builtins,preset,footer,readFooter,capture,number,series,revisions,afterImport};
})();
