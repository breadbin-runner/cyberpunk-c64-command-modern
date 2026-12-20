'use strict';
module.exports=async function({check,evaluate,until,wait,screenshot,window,report,assert}){
  await evaluate(`(() => {
    const element=document.createElement('div');element.id='workspace-qa';element.style.cssText='position:fixed;inset:0;z-index:9999;overflow:auto;background:#030b12;padding:24px;box-sizing:border-box';document.body.appendChild(element);
    window.__dwRoot=ReactDOM.createRoot(element);
    function Fixture(){
      const [showFiles,setShowFiles]=useState(false),[connection,setConnection]=useState({state:'ONLINE'});
      window.__dwShowFiles=setShowFiles;
      const model=useDiskFlip({host:'192.168.1.64',password:'',enabled:true});window.__dwModel=model;
      return React.createElement('div',{className:'dw-workspace'},!showFiles&&React.createElement(DiskFlipPanel,{model,currentPage:'flip'}),showFiles&&React.createElement(UltimateFileManager,{ultimateHost:'192.168.1.64',ftpUser:'anonymous',active:true,connection,onConnectionChange:setConnection,onMessage:()=>{},onOpenDisk:()=>{},onOpenConnectionSettings:()=>{},onAddDiskToSet:model.addRemote,diskFlipBusy:model.busy}));
    }
    ReactDOM.flushSync(()=>window.__dwRoot.render(React.createElement(Fixture)));
  })()`);
  await check('Disk Flip UI adds a set, inserts first/next without reset and stops at its last disk',async()=>{
    await until(`!window.__dwModel.busy`);
    const before=report.requests.length;
    await evaluate(`(async()=>{await window.__dwModel.addFiles([new File([new Uint8Array(174848)],'Side 1.d64'),new File([new Uint8Array(174848)],'Side 2.d64')]);})()`);
    await until(`window.__dwModel.items.length===2&&!window.__dwModel.busy`);
    await evaluate(`Array.from(document.querySelectorAll('#workspace-qa .dw-flip-controls button')).find(b=>b.textContent.startsWith('Insert first disk')).click()`);
    await until(`!!window.__dwModel.liveId&&!window.__dwModel.busy`);
    const first=await evaluate(`window.__dwModel.liveId`);
    await evaluate(`Array.from(document.querySelectorAll('#workspace-qa .dw-flip-controls button')).find(b=>b.textContent.startsWith('Next disk')).click()`);
    await until(`!window.__dwModel.busy&&window.__dwModel.liveId===window.__dwModel.items[1].id`);
    const last=await evaluate(`({id:window.__dwModel.liveId,end:Array.from(document.querySelectorAll('#workspace-qa .dw-flip-controls button')).find(b=>b.textContent==='End of set')?.disabled})`);
    assert.notEqual(first,last.id);assert.equal(last.end,true);
    const requests=report.requests.slice(before);assert.equal(requests.filter(r=>r.url.includes(':mount')).length,2);assert.equal(requests.some(r=>/:reset|:on|set_mode/.test(r.url)),false);
    await screenshot('disk-flip-inserted.png');return requests;
  });
  await check('Loading a disk set requires confirmation and never mounts automatically',async()=>{
    const before=report.requests.filter(r=>r.method!=='GET').length;
    const previousId=await evaluate(`window.__dwModel.liveId`);assert.ok(previousId);
    const selectSet=()=>evaluate(`(()=>{
      const input=document.querySelector('#workspace-qa input[accept=".c64set"]');
      const files=new DataTransfer();
      files.items.add(new File([JSON.stringify(diskSetDocument('Imported game',window.__dwModel.items))],'test.c64set'));
      input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    const loadDialog='dialog.workspace-dialog:modal[aria-describedby="disk-set-import-message"]';
    for (const action of ['Cancel','Load set']) {
      await selectSet();
      await until(`!!document.querySelector('${loadDialog}')`);
      const state=await evaluate(`(()=>{
        const panel=document.querySelector('${loadDialog}');
        return {title:document.getElementById(panel.getAttribute('aria-labelledby')).textContent,
          initial:document.activeElement.textContent,name:window.__dwModel.name};
      })()`);
      assert.deepEqual(state,{title:'Load disk set',initial:'Cancel',name:'My disk set'});
      await evaluate(`Array.from(document.querySelectorAll('${loadDialog} button')).find(button=>button.textContent===${JSON.stringify(action)}).click()`);
      await until(`!document.querySelector('${loadDialog}')`);
    }
    await until(`window.__dwModel.name==='Imported game'`);
    assert.equal(report.requests.filter(r=>r.method!=='GET').length,before);
    assert.equal(await evaluate(`window.__dwModel.liveId`),previousId);
    assert.match(await evaluate(`document.querySelector('#workspace-qa .dw-set-list .wb-mounted').textContent`),/Side 2.d64/);
    assert.equal(await evaluate(`document.querySelector('#workspace-qa .dw-flip-controls button.is-primary').disabled`),true);
  });
  await evaluate(`ReactDOM.flushSync(()=>{window.__dwModel.setOpen(false);window.__dwShowFiles(true)})`);
  await until(`document.querySelectorAll('#workspace-qa .dw-file-row').length===6`);
  await check('File Manager shows contextual actions, accurate file sizes and labelled navigation',async()=>{
    await evaluate(`Array.from(document.querySelectorAll('#workspace-qa .dw-file-row')).find(b=>b.textContent.includes('Side 1.d64')).querySelector('.dw-file-main').click()`);
    await until(`document.querySelector('#workspace-qa .dw-inspector h3')?.textContent==='Side 1.d64'`);
    const detail=await evaluate(`({rowActions:Array.from(document.querySelectorAll('#workspace-qa .dw-file-row.is-selected .dw-disk-actions button')).map(b=>b.textContent),diskActions:Array.from(document.querySelectorAll('#workspace-qa .dw-disk-tools button:enabled')).map(b=>b.textContent),actions:Array.from(document.querySelectorAll('#workspace-qa .dw-inspector button')).map(b=>b.textContent),size:document.querySelector('#workspace-qa .dw-file-row.is-selected .dw-file-size')?.textContent,refresh:Array.from(document.querySelectorAll('#workspace-qa button')).filter(b=>b.textContent==='Refresh').length})`);
    assert.deepEqual(detail.rowActions,['Start…','Mount']);
    assert.equal(detail.actions.includes('Mount'),false);
    for(const label of ['View disk directory','Add to Disk Flip','Mount & Reset'])assert.ok(detail.diskActions.includes(label),label);
    for(const label of ['Save to computer','Delete from Ultimate'])assert.ok(detail.actions.includes(label),label);
    assert.equal(detail.size,'170.8 KB');assert.equal(detail.refresh,1);return detail;
  });
  await check('Files without extensions use a short readable type label',async()=>{
    const types=await evaluate(`['SIDPLAY64-NORMAL','A_very_long_filename_without_any_extension','disk.d64'].map(name=>workspaceEntryType({name}))`);
    assert.deepEqual(types,['FILE','FILE','D64']);
  });
  await check('Search filters the current folder and parent-folder navigation resets it',async()=>{
    await evaluate(`(()=>{const scope=document.querySelector('#workspace-qa .dw-scope-field select');scope.value='folder';scope.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await evaluate(`(()=>{const input=document.querySelector('#workspace-qa [aria-label="Search all Ultimate files"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Ocean');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await until(`document.querySelectorAll('#workspace-qa .dw-file-row').length===1`);
    assert.ok(await evaluate(`document.querySelector('#workspace-qa .dw-file-row').textContent.includes('Ocean Drive.sid')`));
    await evaluate(`(()=>{const input=document.querySelector('#workspace-qa [aria-label="Search all Ultimate files"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await until(`document.querySelectorAll('#workspace-qa .dw-file-row').length===6`);
    // The file manager deliberately ignores a dblclick without two clicks on the same entry.
    await evaluate(`(()=>{
      const button=Array.from(document.querySelectorAll('#workspace-qa .dw-file-row')).find(b=>b.textContent.includes('GAMES')).querySelector('.dw-file-main');
      for(const [type,detail] of [['click',1],['click',2],['dblclick',2]])
        button.dispatchEvent(new MouseEvent(type,{detail,bubbles:true}));
    })()`);
    await until(`document.querySelector('#workspace-qa .dw-breadcrumbs [aria-current]')?.textContent==='GAMES'`);
    await evaluate(`Array.from(document.querySelectorAll('#workspace-qa button')).find(b=>b.textContent==='Parent folder').click()`);
    await until(`!document.querySelector('#workspace-qa .dw-breadcrumbs [aria-current]')`);
  });
  await evaluate(`Array.from(document.querySelectorAll('#workspace-qa .dw-file-row')).find(b=>b.textContent.includes('Long_filename')).querySelector('.dw-file-main').click()`);
  await until(`document.querySelector('#workspace-qa .dw-inspector h3')?.textContent.startsWith('Long_filename')`);
  for(const [width,height]of[[1366,768],[1440,900],[1920,1080],[2560,1440]])for(const zoom of[1,1.25,1.5]){
    await check(`File Manager layout and long labels ${width} × ${height}, ${zoom*100}%`,async()=>{
      window.setContentSize(width,height);window.webContents.setZoomFactor(zoom);await wait(100);
      const detail=await evaluate(`(()=>{const el=document.getElementById('workspace-qa');const buttons=Array.from(el.querySelectorAll('button')).filter(b=>b.getClientRects().length&&b.clientWidth);return {width:el.clientWidth,scrollWidth:el.scrollWidth,overflowButtons:buttons.filter(b=>b.scrollWidth>b.clientWidth+2).map(b=>b.textContent)};})()`);
      assert.ok(detail.scrollWidth<=detail.width+2);assert.deepEqual(detail.overflowButtons,[]);
      if(zoom===1&&[1366,1920].includes(width))await screenshot('file-manager-'+width+'.png');return detail;
    });
  }
  await evaluate(`ReactDOM.flushSync(()=>{window.__dwShowFiles(false);window.__dwModel.setOpen(true)})`);
  for(const zoom of[1,1.5])await check(`Disk Flip layout with long filenames at 1366 × 768, ${zoom*100}%`,async()=>{
    window.setContentSize(1366,768);window.webContents.setZoomFactor(zoom);
    await evaluate(`window.__dwModel.addRemote({name:'A_very_long_adventure_disk_filename_part_03_of_32.d81'},'/USB/A_very_long_adventure_disk_filename_part_03_of_32.d81')`);await wait(100);
    const result=await evaluate(`(()=>{const e=document.getElementById('workspace-qa');return {width:e.clientWidth,scrollWidth:e.scrollWidth}})()`);assert.ok(result.scrollWidth<=result.width+2);return result;
  });
  await evaluate(`ReactDOM.flushSync(()=>window.__dwRoot.unmount());document.getElementById('workspace-qa').remove();delete window.__dwRoot;delete window.__dwModel;delete window.__dwShowFiles;`);
  window.setContentSize(1366,768);window.webContents.setZoomFactor(1);
};
