function WorkbenchTabs({current, change, count, hasDisk}) {
  const tabs=[
    ['content',CommandI18n.message('pair.e3575033af08')],
    ['basket',CommandI18n.message('pair.188b9764a30f')+' ('+count+')'],
    ['analysis',CommandI18n.message('pair.06105de8c302')],
    ['designer',CommandI18n.text('Directory designer')]
  ];
  const onKey=event=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    const buttons=Array.from(event.currentTarget.querySelectorAll('button:not(:disabled)'));
    const index=buttons.indexOf(document.activeElement);
    if(index<0)return;
    event.preventDefault();
    const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:
      (index+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;
    change(buttons[next].dataset.tab);buttons[next].focus();
  };
  return <div className="wb-tabs" role="tablist" aria-label={CommandI18n.message('pair.0f5ae8193a9e')} onKeyDown={onKey}>
    {tabs.map(([id,label])=><button key={id} type="button" role="tab" id={'wb-tab-'+id} data-tab={id}
      aria-controls={'wb-panel-'+id} aria-selected={current===id} tabIndex={current===id?0:-1}
      disabled={id==='analysis'&&!hasDisk} onClick={()=>change(id)}>{label}</button>)}
  </div>;
}

function TransferByteMeter({job}) {
  const total=Math.max(0,Number(job.size)||0);
  const bytes=Math.max(0,Number(job.bytes)||0);
  const done=job.status==='done';
  if(!total&&!done)return null;
  const limit=Math.max(total,bytes,1);
  const value=done?limit:Math.min(limit,bytes);
  const percent=Math.floor(value*100/limit);
  return <div className="wb-transfer-meter" data-bytes={bytes}>
    <progress className="wb-native-meter" max={limit} value={value} aria-label={CommandI18n.text('Transfer progress')+' '+job.targetName}/>
    <span className="wb-meter-track" aria-hidden="true"><span style={{width:percent+'%'}}/></span>
    <strong aria-hidden="true">{percent}%</strong>
  </div>;
}
