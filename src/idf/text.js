// Grammar is deliberately closed. Never pick out a number from a sentence,
// a directory or a walkthrough. OCR runs independently of the UI language.
const FlipText=(()=>{
  function parse(lines){
    let text=lines.join(' ').toUpperCase().replace(/Ä/g,'AE').replace(/Ü/g,'UE')
      .replace(/[\s.!,:*#<>-]+/g,' ').trim();
    if(!text||text.length>104||/[?"$=]/.test(text))return null;
    const input=text.match(/(?:^| )(?:(?:AND |UND )?(?:PLEASE |BITTE )?(?:PRESS|HIT|DRUECKE) (SPACE(?: BAR)?|RETURN|FIRE|ANY KEY|LEERTASTE|FEUER|EINE TASTE)|(LEERTASTE|RETURN|FEUER) DRUECKEN)(?: TO CONTINUE)?$/);
    const key=input?(input[1]||input[2]).replace(/SPACE BAR|LEERTASTE/,'SPACE').replace('FEUER','FIRE').replace('EINE TASTE','ANY KEY'):'';
    if(input)text=text.slice(0,input.index).trim();
    const clean=text.replace(/^(PLEASE|BITTE) /,'');
    const words=clean.replace(/\b(?:1NSERT|INSER[T7]|INSRT)\b/g,'INSERT').replace(/\bD[1I]S[KC]\b/g,'DISK').replace(/\bDISKETE\b/g,'DISKETTE');
    let kind,value;
    let m=words.match(/^(?:INSERT|CHANGE TO|PUT IN) (DISK|SIDE) ?([A-Z]|[0-9]{1,2})$/)||
      words.match(/^(DISKETTE|DISK|SEITE) ?([A-Z]|[0-9]{1,2}) (?:EINLEGEN|EINSETZEN|WECHSELN)$/);
    if(m){
      kind=/SIDE|SEITE/.test(m[1])?'side':'disk';
      value=/^\d/.test(m[2])?String(Number(m[2])):m[2];
      if(value==='0'||Number(value)>32)return null;
    }else if(/^(?:(?:INSERT (?:THE )?)?NEXT DISK|CHANGE DISK|FLIP DISK|TURN DISK OVER|(?:NAECHSTE|NACHSTE) DISKETTE EINLEGEN|DISKETTE (?:WENDEN|UMDREHEN|WECHSELN))$/.test(words))kind='next';
    else if(/^(?:INSERT (?:THE )?SAVE DISK|SPEICHER ?DISKETTE EINLEGEN)$/.test(words))kind='save';
    else if(/^(?:INSERT (?:THE )?GAME DISK|SPIEL ?DISKETTE EINLEGEN)$/.test(words))kind='game';
    else if(/^(?:INSERT (?:THE )?DATA DISK|DATEN ?DISKETTE EINLEGEN)$/.test(words))kind='data';
    else return null;
    return {kind,value,key,id:kind+'-'+(value||''),exact:clean===words};
  }
  return {parse};
})();
