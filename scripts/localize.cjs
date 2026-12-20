'use strict';
const babel=require('@babel/core'),fs=require('fs'),path=require('path'),crypto=require('crypto');
function catalog(){const en={},de={};for(const line of fs.readFileSync(path.join(__dirname,'../src/i18n/de.txt'),'utf8').split('\n')){
 if(!line.trim())continue;const i=line.indexOf('=');if(i<0)throw Error('Invalid translation: '+line);const source=line.slice(0,i),target=line.slice(i+1);const id='text.'+crypto.createHash('sha256').update(source.toLowerCase()).digest('hex').slice(0,12);en[id]=source;de[id]=target;
}const pairsFile=path.join(__dirname,'../src/i18n/pairs.json');
if(fs.existsSync(pairsFile))for(const [id,pair] of Object.entries(JSON.parse(fs.readFileSync(pairsFile,'utf8')))){
 if(!/^pair\.[a-f0-9]{12}$/.test(id)||typeof pair.en!=='string'||typeof pair.de!=='string'||Object.hasOwn(en,id))throw Error('Invalid paired translation: '+id);
 en[id]=pair.en;de[id]=pair.de;
}
const errorsFile=path.join(__dirname,'../src/i18n/backend-errors.json');
if(fs.existsSync(errorsFile))for(const [german,english] of Object.entries(JSON.parse(fs.readFileSync(errorsFile,'utf8')))){
 if(!german||typeof english!=='string'||!english)throw Error('Invalid backend error translation');
 const id='error.'+crypto.createHash('sha256').update(german).digest('hex').slice(0,12);
 if(Object.hasOwn(en,id))throw Error('Backend error translation key collision');
 en[id]=english;de[id]=german;
}
fs.writeFileSync(path.join(__dirname,'../src/i18n/catalog.json'),JSON.stringify({en,de},null,2));return {en,de};}
module.exports={catalog,transform(source){
 return babel.transformSync(source,{configFile:false,babelrc:false,sourceType:'script',parserOpts:{plugins:['jsx']},plugins:[function({types:t}){
  const ui=node=>t.callExpression(t.memberExpression(t.identifier('CommandI18n'),t.identifier('text')),[node]);
  const isRaw=p=>{
   const code=p.toString();if(code==='preset.name')return false;if(/^(?:host|ftpHost|user|ftpUser|name|path|part|hex|text|line|output|previewText|HEADER_BANNER_SRC|AVATAR_SRC)$/.test(code))return true;
   if(/\.(?:name|diskName|diskId|filename|path|host|firmware_version|firmware|copyright|author|data|bytes)$/.test(code))return true;
   let parent=p.parentPath;while(parent){if(parent.isJSXElement()){const tag=parent.node.openingElement.name.name;if(['pre','code','canvas','style','script'].includes(tag))return true;}parent=parent.parentPath;}
   return false;
  };
  return {visitor:{JSXElement(p){
    if(p.node.openingElement.name.name==='PixelButton'&&!p.node.openingElement.attributes.some(a=>a.name?.name==='icon')){
      const label=p.node.children.filter(c=>c.type==='JSXText').map(c=>c.value.trim()).join('');
      const icons={'MOUNT IMAGE':'disk','EJECT':'eject','RESET':'refresh','RESET C64':'refresh','ULTIMATE MENU':'settings','PAUSE':'pause','RESUME':'play','REBOOT':'refresh','POWER OFF':'power','SAVE PERMANENTLY':'save','LOAD SAVED VALUES':'folder','PRG FROM COMPUTER':'play','CRT FROM COMPUTER':'play','SID FROM COMPUTER':'play','MOD FROM COMPUTER':'play','LAUNCH SELECTED PRG':'play','PLAY SELECTED SID':'play'};
      if(icons[label])p.node.openingElement.attributes.push(t.jsxAttribute(t.jsxIdentifier('icon'),t.jsxExpressionContainer(t.jsxElement(t.jsxOpeningElement(t.jsxIdentifier('WorkspaceIcon'),[t.jsxAttribute(t.jsxIdentifier('name'),t.stringLiteral(icons[label]))],true),null,[],true))));
    }
    if(p.node.openingElement.name.name==='option'&&!p.node.openingElement.attributes.some(a=>a.name?.name==='value')){
    const c=p.node.children.find(c=>c.type!=='JSXText'||c.value.trim());if(c){let value=c.type==='JSXText'?t.stringLiteral(c.value.trim()):c.expression;p.node.openingElement.attributes.push(t.jsxAttribute(t.jsxIdentifier('value'),t.jsxExpressionContainer(t.cloneNode(value,true))));}
  }},JSXText(p){const v=p.node.value;if(!v.trim())return;
   // Match React's JSX whitespace normalization.
   const lines=v.split(/\r\n|\n|\r/);let result='';lines.forEach((l,i)=>{l=l.replace(/\t/g,' ');if(i)l=l.replace(/^ +/,'');if(i<lines.length-1)l=l.replace(/ +$/,'');if(l){result+=l;if(i<lines.length-1)result+=' ';}});
   if(result.trim()){p.replaceWith(t.jsxExpressionContainer(ui(t.stringLiteral(result))));p.skip();}
  },JSXExpressionContainer:{exit(p){if(p.node.expression.type==='JSXEmptyExpression')return;
   if(p.parentPath.isJSXAttribute()){if(!['title','placeholder','aria-label','aria-valuetext','label','note'].includes(p.parent.name.name))return;}
   else if(isRaw(p.get('expression')))return;
   const e=p.node.expression;if(t.isCallExpression(e)&&t.isMemberExpression(e.callee)&&e.callee.object.name==='CommandI18n')return;
   p.node.expression=ui(e);
  }},JSXAttribute(p){if(['title','placeholder','aria-label','label','note'].includes(p.node.name.name)&&t.isStringLiteral(p.node.value)){p.node.value=t.jsxExpressionContainer(ui(p.node.value));}}
 }};
 }],generatorOpts:{comments:true,compact:false}}).code;
}};
