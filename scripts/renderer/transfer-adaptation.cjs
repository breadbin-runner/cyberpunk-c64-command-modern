'use strict';
const assert=require('node:assert/strict');
module.exports=source=>{
  const replace=(from,to)=>{assert.equal(source.split(from).length-1,1,'Transfer Center anchor: '+from.slice(0,80));source=source.replace(from,to);};
  replace('function UltimateFileManager({','function UltimateFileManager({\n  transferView=false, onOpenTransfers, onBrowseFiles,');
  replace('className={activePage === "files" ? "" : "cc-hidden-page"}', 'className={["files","transfers"].includes(activePage) ? "" : "cc-hidden-page"}');
  replace('<CommandPageHeading title="FILE MANAGER" note="ULTIMATE STORAGE · BROWSE · TRANSFER · MOUNT" />','{activePage!=="transfers"&&<CommandPageHeading title="FILE MANAGER" note="ULTIMATE STORAGE · BROWSE · TRANSFER · MOUNT" />}');
  replace('<UltimateFileManager\n','<UltimateFileManager\n            transferView={activePage==="transfers"} onOpenTransfers={()=>navigateToPage("transfers")} onBrowseFiles={moduleOn(prefs.modules,"files")?()=>navigateToPage("files"):null}\n');
  replace('active={activePage === "files" && !showFileManagerConnection && !showUltimateConnection}', 'active={["files","transfers"].includes(activePage) && !showFileManagerConnection && !showUltimateConnection}');
  replace('/><DiskFlipPanel model={diskFlip} currentPage={activePage}', '/>{activePage!=="transfers"&&<DiskFlipPanel model={diskFlip} currentPage={activePage}');
  // Close the conditional added to the file manager's Disk Flip footer only.
  const marker='activePage!=="transfers"&&<DiskFlipPanel';const at=source.indexOf(marker);const end=source.indexOf('opening={flipOpenBusy}/>',at);
  assert.ok(at>=0&&end>at);source=source.slice(0,end)+source.slice(end).replace('opening={flipOpenBusy}/>','opening={flipOpenBusy}/> }');
  source=source.replace('!["files", "remote", "media", "light"].includes(shortcuts[event.key])','!["files", "remote", "media", "light", "hvsc", "transfers"].includes(shortcuts[event.key])');
  replace('    files: "ULTIMATE FILES · TRANSFER · RENAME · LAUNCH",','    files: "ULTIMATE FILES · TRANSFER · RENAME · LAUNCH",\n    transfers: "UPLOADS · DOWNLOADS · QUEUE",');
  return source;
};
