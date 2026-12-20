'use strict';
// React calls this component on startup. A render-time read of a later const
// throws before the File Manager can paint, leaving a blank main window.
const {parse}=require('@babel/parser');
const traverse=require('@babel/traverse').default;

module.exports=function checkRenderInitialization(source){
  const tree=parse(source,{sourceType:'script'});
  let checked=false;
  traverse(tree,{FunctionDeclaration(component){
    if(component.node.id?.name!=='UltimateFileManager')return;
    checked=true;
    for(const [name,binding] of Object.entries(component.scope.bindings)){
      if(!['const','let'].includes(binding.kind)||!binding.path.node.start)continue;
      for(const reference of binding.referencePaths){
        if(reference.node.start>=binding.path.node.start)continue;
        if(reference.findParent(parent=>parent.isFunction()&&parent!==component))continue;
        const at=reference.node.loc?.start;
        throw Error(`File Manager reads ${name} before initialization at line ${at?.line||'unknown'}.`);
      }
    }
    component.skip();
  }});
  if(!checked)throw Error('File Manager startup check could not find the component.');
};
