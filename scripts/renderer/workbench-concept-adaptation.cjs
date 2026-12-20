'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'../../src',name),'utf8');

module.exports=source=>{
  function replace(from,to){
    assert.equal(source.split(from).length-1,1,'Workbench concept anchor: '+from.slice(0,100));
    source=source.replace(from,()=>to);
  }
  function section(start,end){
    const first=source.indexOf(start),last=source.indexOf(end,first+start.length);
    assert(first!==-1&&last>first,'Missing workbench section '+start);
    return source.slice(first,last);
  }
  replace(section('function PixelDialog(', '// ============================================================'), read('disks/workbench-dialog.jsx')+'\n');
  replace('const [dialog, setDialog] = useState(null);',`const [dialog, updateDialog] = useState(null);
  const workbenchDialogOpener=useRef(null), imagePickerOpener=useRef(null);
  const setDialog=next=>{
    if(next){
      const active=document.activeElement;
      if(next.opener || !active?.closest('.workspace-dialog')) workbenchDialogOpener.current=next.opener || active;
      updateDialog({...next,opener:workbenchDialogOpener.current});
    }else updateDialog(null);
  };`);
  replace('{dialog && <PixelDialog','{dialog && <PixelDialog key={dialog.type}');
  replace('<style>{MODERN_NAV_STYLES}</style>','<style>{MODERN_NAV_STYLES}</style><style>{WORKBENCH_CONCEPT_STYLE}</style>');
  replace('const savedDiskBytes=useRef(null);',`const savedDiskBytes=useRef(null);
  const [workbenchTab,setWorkbenchTab]=useState('content');
  const [workbenchFilename,setWorkbenchFilename]=useState('');
  const designerSource=useRef({key:0,bytes:null});
  const openDesignerSource=image=>{
    designerSource.current={key:designerSource.current.key+1,bytes:image};
    setWorkbenchTab(tab=>tab==='designer'?'designer':'content');
  };`);
  replace('savedDiskBytes.current=buf;',`savedDiskBytes.current=buf;
      setWorkbenchFilename(file.name);openDesignerSource(buf);`);
  replace('savedDiskBytes.current=null;',`savedDiskBytes.current=null;setWorkbenchFilename('');openDesignerSource(null);`);
  replace('setBytes(blank);',`setBytes(blank);setWorkbenchFilename(finalName+'.d64');openDesignerSource(blank);setImageOrigin(null);savedDiskBytes.current=null; ++loadImageRequest.current;`);
  // The disk ID at $A2 is followed by a shifted space and the DOS version.
  replace('bytes[bamOff + 167] = "2".charCodeAt(0);',`bytes[bamOff + 165] = "2".charCodeAt(0);`);
  replace('bytes[bamOff + 168] = "A".charCodeAt(0);',`bytes[bamOff + 166] = "A".charCodeAt(0);
  bytes.fill(0xa0,bamOff+160,bamOff+162);
  bytes.fill(0xa0,bamOff+167,bamOff+171);`);
  replace('setBytes(working);setDiskInfo(readDisk(working,\'d64\'));setSelected(null);',
    "const prepared=DirectoryTemplates.afterImport(bytes,working);setBytes(prepared);setDiskInfo(readDisk(prepared,'d64'));setSelected(null);");
  replace('    setBytes(newBytes);\n    setDiskInfo(readDisk(newBytes, format));\n    setStatus(\n      errors.length === 0',
    `    let prepared;
    try { prepared=DirectoryTemplates.afterImport(bytes,newBytes); }
    catch(error){ setStatus('Error: '+error.message);activity.finish(false,error.message);return; }
    setBytes(prepared);setSelected(null);
    setDiskInfo(readDisk(prepared, format));
    setStatus(
      errors.length === 0`);
  replace('if(e.target.files[0])loadImage(e.target.files[0]);', 'const chosen=e.target.files[0];if(chosen)confirmReplaceDisk(()=>loadImage(chosen),imagePickerOpener.current);');
  replace('if(images.length===1)loadImage(images[0]);','if(images.length===1)confirmReplaceDisk(()=>loadImage(images[0]));');
  const pageTitle='<CommandPageHeading title="DISK WORKBENCH" note="LOCAL DISK EDITOR · D64 · D71/D81 READ-ONLY" />';
  replace(pageTitle,'');
  source=source.replaceAll('Local files &amp; collection basket</summary>',"{CommandI18n.message('pair.bf10d25fbc3b')}</summary>");
  const actionStart='                  {isPlaceholderEntry(selected.entry) ? (';
  const actionEnd='                  <p style={{ fontSize: "var(--fs-xs)", color: "var(--text-secondary)", marginBottom: "var(--sp-12)", letterSpacing: "1px" }}>\n                    {selected.data.length} BYTES';
  const entryActions=section(actionStart,actionEnd);
  replace(entryActions,'');
  const previewEnd='                    <div className="c64-hex">{hexDump(selected.data)}</div>\n                  )}\n';
  replace(previewEnd,previewEnd+entryActions);
  replace('                    PREVIEW: {selected.entry.name}',"                    <small>{CommandI18n.message('pair.cd1d2be98c5c')}</small><strong data-literal=''>{selected.entry.name}</strong>");
  const toolbar=section('            <div className="dw-workbench-toolbar dw-workbench-primary">','            <DiskAutostartNotice');
  replace(toolbar,read('disks/workbench-concept-hero.jsx'));
  const oldNav=section('            <div className="dw-toolbar dw-workbench-nav">','            {status && ');
  replace(oldNav,'            <WorkbenchTabs current={workbenchTab} change={setWorkbenchTab} hasDisk={!!diskInfo} count={collected.length}/>\n');

  // Keep one instance of each editor with its original file inputs, handlers and refs.
  const analysis=section('            <details className="dw-disk-analysis">','            <div className="dw-workbench-panes">');
  replace(analysis,'');
  const emptyStart='{!diskInfo && <details className="dw-workbench-empty-local';
  replace(emptyStart,'<section role="tabpanel" id="wb-panel-content" aria-labelledby="wb-tab-content" hidden={workbenchTab!=="content"}>\n        '+emptyStart);
  const basketStart='<details className="dw-basket-details"><summary>Collection basket ({collected.length})</summary>';
  const diskMetadata=section('                <div style={{ fontSize: "var(--fs-sm)", color: "var(--text-secondary)", letterSpacing: "1px" }}>\n                  ID:', '                <input\n                  ref={addInputRef}');
  const graphicStart=analysis.indexOf('<div className="c64-crt">');
  const graphicEnd=analysis.indexOf('</>',graphicStart);
  assert(graphicStart>=0&&graphicEnd>graphicStart,'Missing classic directory listing');
  const graphic=analysis.slice(0,graphicStart)+'{workbenchTab==="analysis"&&activePage==="disk"&&<DirectoryScreenPreview bytes={bytes} format={format} diskInfo={diskInfo}/>}'+analysis.slice(graphicEnd);
  // Reading the directory already confirms a successful image open. Keep other
  // operations and errors visible when switching to this tab.
  replace('  const activePageInfo =','  const showingLoadedDirectory = activePage === "disk" && workbenchTab === "analysis" && diskViewMode === "petscii" && systemAnimation?.status === "success" && systemAnimation.type === "disk" && systemAnimation.detail?.startsWith("OPENING ");\n  const activePageInfo =');
  const analysisPanel=graphic.replace('<details className="dw-disk-analysis"><summary>Classic directory & BAM</summary>', '').replace('</div></details>', '</div>').replace('<div className="c64-panel-body">','<div className="c64-panel-body">'+diskMetadata);
  replace(basketStart,`</section>
        <section role="tabpanel" id="wb-panel-designer" aria-labelledby="wb-tab-designer" hidden={workbenchTab!=="designer"}>
          <DirectoryDesigner key={designerSource.current.key} active={activePage==='disk'&&workbenchTab==='designer'}
            original={designerSource.current.bytes} bytes={bytes} format={format} diskInfo={diskInfo}
            busy={workbenchWriteBusy||exportingDisk} filename={workbenchFilename}
            onOpen={event=>{imagePickerOpener.current=event.currentTarget;fileInputRef.current?.click()}}
            onNew={()=>confirmReplaceDisk(createBlankDisk)}
            onChange={(source,next)=>{
              if(source!==currentDiskBytes.current||workbenchWriteLock.current||exportLock.current)return false;
              setBytes(next);setDiskInfo(readDisk(next,'d64'));setSelected(null);setPreviewKind(null);setStatus('');
              return true;
            }}/>
        </section>
        <section role="tabpanel" id="wb-panel-analysis" className="dw-disk-analysis" aria-labelledby="wb-tab-analysis" hidden={workbenchTab!=="analysis"}>{diskInfo&&(${analysisPanel})}</section>
        <section role="tabpanel" className="dw-basket-details" id="wb-panel-basket" aria-labelledby="wb-tab-basket" hidden={workbenchTab!=="basket"}>`);
  replace(section('        </details>\n        \n        <div className="c64-footer">','        </div>\n\n        {!['),
    '        </section>\n');
  const dataHeader=section('          <div className={layoutMode === "desktop" ? "c64-desktop-grid" : ""}>','            <div className="dw-workbench-panes">');
  const addInput=section('                <input\n                  ref={addInputRef}','                {format !== "d64" &&');
  replace(dataHeader,'          <div className="c64-desktop-grid wb-content-grid">\n');
  const dirStart='                  DIRECTORY\n                  {Object.values(hiddenTypes)';
  replace(dirStart,"                  {CommandI18n.message('pair.23772947c959')}\n                  {Object.values(hiddenTypes)");
  replace('{f.type} · {f.sizeBlocks} BLOCKS', '<WorkspaceType type={f.type}/><span className="dw-file-size">{f.sizeBlocks} {f.sizeBlocks===1?CommandI18n.message("pair.daf52921ce64"):CommandI18n.message("pair.9fc5adaad3da")}</span>');
  const filterButton='                <PixelButton\n                  variant={showTypeFilter';
  replace(filterButton,`                <WorkspaceButton icon="plus" disabled={format!=='d64'||workbenchWriteBusy} onClick={()=>addInputRef.current?.click()}>{CommandI18n.message('pair.9edc5a009b89')}</WorkspaceButton>
                ${addInput}
${filterButton}`);
  const basketNew=section('            <PixelButton icon={<IconNew size={16} />} onClick={createBlankDisk}>','          </div>\n          <div className="c64-panel-body">');
  replace(basketNew,'');
  const styles=['disks/workbench-concept.css','disks/directory-preview.css','disks/directory-designer.css'].map(read).join('\n');
  const parts=['disks/directory-glyphs.js','disks/directory-screen.js','disks/directory-preview.jsx','disks/directory-art.js',
    'disks/directory-templates.js','disks/directory-designer.jsx','disks/directory-editor.jsx','disks/directory-series.jsx','disks/workbench-concept.jsx'];
  return 'const WORKBENCH_CONCEPT_STYLE='+JSON.stringify(styles)+';\n'+[...parts.map(read),source].join('\n');
};
