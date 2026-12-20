/* Central presentation-only localization. Device values and source data remain canonical. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./catalog.json'));else root.CommandI18n=factory(root.COMMAND_CATALOG);})(typeof window==='object'?window:globalThis,function(catalog){
  let language='en';const missing=new Set();
  if(typeof window==='object'){try{const saved=localStorage.getItem('c64-command-language');language=saved==='de'||(!saved&&/^de(?:-|$)/i.test(window.navigator?.language||''))?'de':'en';}catch{}}
  const normalize=s=>s.replace(/\s+/g,' ').trim();
  const fold=s=>normalize(s).toLowerCase();
  const legacyEntries=Object.entries(catalog.en).filter(([id])=>id.startsWith('text.'));
  const byEnglish=new Map(legacyEntries.map(([id,text])=>[fold(text),id]));
  const backendErrors=new Map(Object.entries(catalog.de).filter(([id])=>id.startsWith('error.')).map(([id,value])=>[value,id]));
  const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const patterns=legacyEntries.filter(([,s])=>/\{\d+\}/.test(s)).map(([id,s])=>{
    const ns=normalize(s);const indices=[];let pos=0,pattern='';
    for(const m of ns.matchAll(/\{(\d+)\}/g)){pattern+=escape(ns.slice(pos,m.index))+'([\\s\\S]*?)';indices.push(m[1]);pos=m.index+m[0].length;}
    pattern+=escape(ns.slice(pos));return {id,re:new RegExp('^'+pattern+'$','i'),indices,weight:ns.replace(/\{\d+\}/g,'').length};
  }).sort((a,b)=>b.weight-a.weight);
  function text(value,depth=0,selected=language){
    if(typeof value!=='string'||selected!=='de'||!value||depth>5)return value;
    const clean=normalize(value),id=byEnglish.get(fold(clean));
    const apply=(key,params)=>{
      let result=catalog.de[key];
      if(params){const source=catalog.en[key].toLowerCase();const nested=/^(status:|error:|connection failed:|delete failed:|download failed:|eject failed:|rename failed:|upload failed:|preview error:|ultimate not reachable:|mount accepted;|folder could not|image could not|sid play error:|drive \{0\} \{1\}|\{0\}:|\{0\} brightness)/.test(source);result=result.replace(/\{(\d+)\}/g,(_,i)=>nested?text(params[i]??'',depth+1,selected):(params[i]??''));}
      if(clean===clean.toUpperCase()&&/[A-Z]/.test(clean))result=result.toUpperCase();
      return value.match(/^\s*/)[0]+result+value.match(/\s*$/)[0];
    };
    if(id)return apply(id);
    for(const p of patterns){const m=p.re.exec(clean);if(m){const params={};p.indices.forEach((n,i)=>params[n]=m[i+1]);return apply(p.id,params);}}
    // Prefix symbols are decoration, not separate translation keys.
    const decorated=/^([✓●○◌♫▶⚠⏏🎮]+\s*)(.+)$/u.exec(clean);
    if(decorated){const next=text(decorated[2],depth+1,selected);if(next!==decorated[2])return decorated[1]+next;}
    if(clean.includes(' · ')){const parts=clean.split(' · '),out=parts.map(s=>text(s,depth+1,selected));if(out.some((s,i)=>s!==parts[i]))return out.join(' · ');}
    missing.add(clean);return value;
  }
  function setLanguage(value,persist=true){language=value==='de'?'de':'en';if(typeof window==='object'){
    if(persist){try{localStorage.setItem('c64-command-language',language);}catch{}}
    document.documentElement.lang=language;if(persist)window.c64Desktop?.setLanguage?.(language);
  }return language;}
  function pair(de,en,selected=language){
    if(selected!=='de')return en;
    if(typeof en!=='string')return de;
    const id=byEnglish.get(fold(en));
    return id&&catalog.de[id]===de?catalog.de[id]:de;
  }
  function message(id,selected=language){
    const table=selected==='de'?catalog.de:catalog.en;
    if(!Object.hasOwn(table,id)){missing.add(id);return '';}
    if(id==='pair.fb89567b388f'&&typeof window==='object'&&window.c64Desktop?.platform==='win32')
      return selected==='de'?'Für den Direktstart sind das aktuelle Command OS und eine aktive Verbindung zum PC erforderlich.':
        'Direct playback requires the current Command OS and an active connection to the PC.';
    return table[id];
  }
  function error(value,selected=language){
    if(typeof value!=='string')return value;
    const remote=/^Error invoking remote method '[^']+': (?:Error: )?([\s\S]*)$/.exec(value);
    const clean=remote?remote[1]:value,id=backendErrors.get(clean);
    if(id)return message(id,selected);
    return selected==='de'?text(clean,0,selected):clean;
  }
  const api={text,pair,message,error,setLanguage,get language(){return language;},missing,catalog};
  if(typeof window==='object'){document.documentElement.lang=language;window.c64Desktop?.setLanguage?.(language);}
  return api;
});
