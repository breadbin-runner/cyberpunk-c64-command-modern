'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
module.exports=source=>{
  function change(before,after){
    assert.equal(source.split(before).length,2,'1541 scene anchor: '+before.slice(0,65));
    source=source.replace(before,()=>after);
  }
  const view=fs.readFileSync(path.join(__dirname,'../../src/disks/drive-exchange.jsx'),'utf8');
  const css=fs.readFileSync(path.join(__dirname,'../../src/disks/drive-exchange.css'),'utf8');
  change('<style>{WORKBENCH_CONCEPT_STYLE}</style>','<style>{WORKBENCH_CONCEPT_STYLE}</style><style>{DRIVE_EXCHANGE_STYLE}</style>');
  change('const [systemAnimation, setSystemAnimation] = useState(null);',
    'const [systemAnimation, setSystemAnimation] = useState(null);\n  const compactDriveWindow = useCompactDriveWindow();');
  change('const activePageInfo =', 'const inlineExchange = activePage === "flip" && compactDriveWindow && systemAnimation?.drive1541 ? systemAnimation : null;\n  const activePageInfo =');
  change('animation={systemAnimation} onSkip={skipSystemAnimation}', 'animation={inlineExchange || showingLoadedDirectory ? null : systemAnimation} onSkip={skipSystemAnimation}');
  change('<DiskFlipPanel model={diskFlip} currentPage={activePage}', '<DiskFlipPanel model={diskFlip} currentPage={activePage} exchange={inlineExchange}');
  change('const state = animation.status || "running";','const state = animation.status || "running";\n  if(animation.drive1541)return <DriveExchangeScene key={animation.id} animation={animation}/>;');
  change('reducedMotion, drive1541: reducedMotion ? null : options.drive1541','reducedMotion, drive1541: options.drive1541');
  change('const remaining = Math.max(0, minimum - (performance.now() - startedAt));',
    "const skipDriveMotion=options.drive1541&&(!success||resultDetail==='MOUNT ACCEPTED · VERIFY DRIVE STATUS');\n      const remaining = skipDriveMotion?0:Math.max(0, minimum - (performance.now() - startedAt));");
  change('}, success ? 350 : 850);','}, options.drive1541 ? (success?1300:2600) : success ? 350 : 850);');
  return 'const DRIVE_EXCHANGE_STYLE='+JSON.stringify(css)+';\n'+view+'\n'+source;
};
