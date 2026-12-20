// Sucht Zugriffe auf let/const-Variablen vor ihrer Deklaration - genau der
// Fehler, der die App beim ersten Rendern schwarz werden liess.
const ts=(()=>{try{return require('typescript');}catch{console.error('TypeScript fehlt: npm install --no-save typescript');process.exit(2);}})();
const fs=require('fs');
const file=process.argv[2];
const program=ts.createProgram([file],{allowJs:true,checkJs:true,noEmit:true,target:ts.ScriptTarget.ES2022,lib:['lib.es2022.d.ts','lib.dom.d.ts']});
const found=ts.getPreEmitDiagnostics(program).filter(d=>d.code===2448||d.code===2454);
for(const d of found){
  const {line}=d.file.getLineAndCharacterOfPosition(d.start);
  console.log('Zeile '+(line+1)+': '+ts.flattenDiagnosticMessageText(d.messageText,' '));
}
console.log(found.length?found.length+' Treffer':'keine Verwendung vor Deklaration');
