// Operates on references to diskFlip.live.items. It has no transport or disk store.
const FlipDecision=(()=>{
  function labels(name){
    const normalized=name.toUpperCase().replace(/\.D(?:64|71|81)$/,'').replace(/[_().#\s-]+/g,' ').trim();
    const tokens=[];
    for(const match of normalized.matchAll(/\b(DISKETTE|DIS[KC]|SIDE|SEITE) *(0*\d{1,2}|[A-Z])\b|\b(0*\d{1,2}) OF \d+\b/g)){
      const number=match[2]||match[3];
      tokens.push((/SIDE|SEITE/.test(match[1])?'side':'disk')+'-'+(/^\d/.test(number)?Number(number):number));
    }
    if(/\b(?:DATA|DATEN)(?: ?DISK(?:ETTE)?)?\b/.test(normalized))tokens.push('data-');
    if(/\b(?:SPIEL|GAME) ?DISK(?:ETTE)?$/.test(normalized))tokens.push('game-');
    const save=/(?:SAV[EING]|SAVE|SCORE|SPEICH|BACKUP|WORK ?DISK|USER ?DISK)/.test(normalized);
    if(save)tokens.push('save-');
    return {tokens,save,family:normalized.replace(/\b(DISKETTE|DIS[KC]|SIDE|SEITE) *(0*\d{1,2}|[A-Z])\b/,'$1 @').replace(/\b0*\d{1,2} OF /,'@ OF ')};
  }
  // These two animated prompts contain no side number. Resolve a validated
  // transition from the actual mounted file and its siblings, never list order.
  function resolve(prompt,items,current){
    if(!prompt?.cue)return prompt;
    const from=prompt.cue==='concert-turn'?1:prompt.cue==='concert-next'?2:0;
    const mounted=items.find(i=>i.id===current);
    if(!from||!mounted||mounted.source!=='ultimate'||!mounted.host||!mounted.path)return null;
    const dir=mounted.path.slice(0,mounted.path.lastIndexOf('/')+1);
    const side=item=>Number(/^Concert - Side ([123])\.d64$/i.exec(item.name)?.[1]);
    if(side(mounted)!==from||!dir||!dir.startsWith('/'))return null;
    const sides=new Set(items.map(side));
    if(sides.size!==items.length||sides.has(NaN)||!sides.has(from+1)||
       items.some(i=>i.source!=='ultimate'||i.host!==mounted.host||i.path!==dir+i.name))
      return {id:'next-',kind:'next',key:'',exact:false};
    return {...prompt,id:'side-'+(from+1),kind:'side',value:String(from+1),key:'',exact:true};
  }
  function decide(prompt,items,current,manual,learned=[]){
    const index=items.findIndex(i=>i.id===current);
    const previous=items[index];
    const tags=items.map(i=>labels(i.name));
    const hits=items.filter((_,i)=>tags[i].tokens.includes(prompt.id));
    const mapped=items.find(i=>i.id===manual);
    const exact=hits.length===1?hits[0]:null;
    const ids=[...new Set(learned)];
    const learnedOnly=prompt.kind==='pattern';
    const conflict=ids.length>1||(!learnedOnly&&ids.length&&ids[0]!==exact?.id);
    const target=conflict?null:learnedOnly?items.find(i=>i.id===ids[0]):mapped||exact;
    const pos=items.indexOf(target);
    const already=!!target&&target.id===current;
    const hint=prompt.kind==='next'&&index>=0?items[index+1]?.id:null;
    const save=prompt.kind==='save'||!!tags[pos]?.save||!!tags[index]?.save;
    const sameFamily=tags[index]?.family===tags[pos]?.family&&tags[pos]?.tokens.length===1&&tags[index]?.tokens.length===1;
    const verifiedName=i=>i.source==='local'||i.path?.split('/').pop()===i.name;
    const sameSource=!!previous&&!!target&&previous.source===target.source&&
      (previous.source==='local'||(previous.host===target.host&&
        previous.path?.slice(0,previous.path.lastIndexOf('/'))===target.path?.slice(0,target.path.lastIndexOf('/'))));
    const automatic=!!(previous&&target&&target===exact&&!save&&!already&&!mapped&&!ids.length&&
      prompt.exact&&['disk','side'].includes(prompt.kind)&&sameFamily&&sameSource&&verifiedName(previous)&&verifiedName(target)&&
      tags[index].tokens[0].startsWith(prompt.kind+'-')&&!/^expand[ _-]+side/i.test(previous.name));
    return {target:target?.id,already,automatic,hint,save,ambiguous:!!conflict||hits.length>1,missing:!target&&!hits.length&&!hint};
  }

  // Recognition tolerates short dark phases. An accepted or ignored prompt is
  // latched until eight fresh negatives covering at least 2.2 seconds.
  function tracker(){
    let last=-Infinity,motion=[],seen=[],misses=0,blankAt=0,latched=false,active='',streak=0,previous='';
    function resetEvidence(){motion=[];seen=[];active='';misses=0;streak=0;previous='';}
    function latch(){latched=true;resetEvidence();}
    function sample(prompt,at){
      if(at<=last)return null;
      if(at-last>780)resetEvidence();
      last=at;
      if(!prompt){
        previous='';streak=0;motion=[];
        if(!misses)blankAt=at;
        if(++misses>=8&&at-blankAt>=2200){latched=false;resetEvidence();}
        return null;
      }
      misses=0;
      if(latched)return null;
      if(active!==prompt.id){resetEvidence();active=prompt.id;}
      const token=prompt.id+'|'+(prompt.key||'')+'|'+(prompt.cue||'');
      if(token!==previous)motion=[];
      if(prompt.cue){motion.push(prompt.motion);if(motion.length>4)motion.shift();}
      streak=prompt.exact?(previous===token?streak+1:1):0;previous=token;
      seen=seen.filter(t=>at-t<2100);seen.push(at);
      if(seen.length<2||at-seen[0]<230)return null;
      return {...prompt,stable:streak>=4&&(!prompt.cue||new Set(motion).size>1),at};
    }
    return {sample,latch,resetEvidence,blocked:()=>latched};
  }
  return {labels,resolve,decide,tracker};
})();
