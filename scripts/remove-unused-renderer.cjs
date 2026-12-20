'use strict';
const babel=require('@babel/core');
// These are legacy definitions which the Modern adaptations no longer use.
// Never remove a referenced binding or an initializer that could have effects.
const candidates=new Set(['IconDisk','IconNew','IconChevron','IconHome','IconKey','HEADER_BANNER_SRC','HEADER_BANNER_B64','COMMAND_INFO_KEY','COMMAND_CENTER_PAGES']);
const localCandidates=new Set(['t','label','language','launch','launchSelectedPrg','upload','addLocalFile','extractToLocal','scrollToRef']);
const legacyHooks=new Map([['launchKind','useState'],['open','useState'],['showFileActions','useState'],['launchInputRef','useRef'],['launchKindRef','useRef'],['saveAndConnectUltimate','useCallback'],['saveAndConnectFileManager','useCallback']]);
module.exports=function removeUnusedRenderer(source){
 for(;;){
  const ast=babel.parseSync(source,{configFile:false,babelrc:false,parserOpts:{plugins:['jsx']}}),edits=[];
  babel.traverse(ast,{Scope(p){
   const names=p.isProgram()?candidates:localCandidates;
   for(const name of names){const binding=p.scope.getOwnBinding(name);if(!binding||binding.referenced||!binding.path.isVariableDeclarator()||binding.path.node.id.type!=='Identifier')continue;
    const decl=binding.path.parentPath,init=binding.path.get('init');
    if(!decl.isVariableDeclaration()||decl.node.declarations.length!==1||!init.isPure())continue;
    edits.push({start:decl.node.start,end:decl.node.end});
   }
   if(p.isProgram())return;
   const layout=p.scope.getOwnBinding('setLayoutMode');
   if(layout&&!layout.referenced&&layout.path.isVariableDeclarator()){
    const id=layout.path.node.id;
    if(id.type==='ArrayPattern'&&id.elements.length===2&&id.elements[0]?.name==='layoutMode'&&id.elements[1]?.name==='setLayoutMode')
      edits.push({start:id.start,end:id.end,text:'[layoutMode]'});
   }
   for(const [name,hook] of legacyHooks){
    const binding=p.scope.getOwnBinding(name);if(!binding||!binding.path.isVariableDeclarator())continue;
    const node=binding.path.node,id=node.id,init=node.init,decl=binding.path.parentPath;
    const names=id.type==='ArrayPattern'?id.elements.filter(Boolean).map(part=>part.name):id.type==='Identifier'?[id.name]:[];
    if(!names.length||names.some(part=>!part||p.scope.getOwnBinding(part)?.referenced))continue;
    if(!decl.isVariableDeclaration()||decl.node.declarations.length!==1||init?.type!=='CallExpression'||init.callee.type!=='Identifier'||init.callee.name!==hook)continue;
    edits.push({start:decl.node.start,end:decl.node.end});
   }
   for(const name of ['fileManagerConnecting','activePageInfo','pageSubtitle']){
    const binding=p.scope.getOwnBinding(name);if(!binding||binding.referenced||!binding.path.isVariableDeclarator())continue;
    const decl=binding.path.parentPath,init=binding.path.node.init;
    if(!decl.isVariableDeclaration()||decl.node.declarations.length!==1)continue;
    const safe=name==='fileManagerConnecting'&&init?.type==='BinaryExpression'||name==='activePageInfo'&&init?.type==='LogicalExpression'||name==='pageSubtitle'&&init?.type==='MemberExpression'&&init.object.type==='ObjectExpression';
    if(safe)edits.push({start:decl.node.start,end:decl.node.end});
   }
  }});
  if(!edits.length)return source;
  for(const edit of edits.sort((a,b)=>b.start-a.start))source=source.slice(0,edit.start)+(edit.text||'')+source.slice(edit.end);
 }
};
