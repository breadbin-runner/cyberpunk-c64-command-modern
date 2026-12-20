'use strict';
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
function cleanMacMetadata(app){
  const root=fs.realpathSync(app);
  execFileSync('/usr/bin/xattr',['-cr',root]);
  const list=()=>execFileSync('/usr/bin/xattr',['-r',root],{encoding:'utf8',maxBuffer:4*1024*1024});
  // Some bundle directories retain FinderInfo after recursive clearing.
  // Delete only those attributes actually reported on this generated bundle.
  for(const line of list().split('\n')){
    const match=/^(.*): (com\.apple\.(?:FinderInfo|ResourceFork))$/.exec(line);
    if(!match)continue;
    if(match[1]!==root&&!match[1].startsWith(root+path.sep))throw Error('Metadata path is outside the generated app.');
    execFileSync('/usr/bin/xattr',['-d',match[2],match[1]]);
  }
  if(/: com\.apple\.(?:FinderInfo|ResourceFork)(?:\n|$)/.test(list()))throw Error('Disallowed signing metadata is still present.');
}
module.exports={cleanMacMetadata};
