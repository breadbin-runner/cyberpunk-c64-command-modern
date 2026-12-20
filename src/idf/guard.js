// Called inside useDiskFlip.run, including the later optional keyboard step.
// No retry of a write on timeout. A closed menu has a specific REST response.
const FlipGuard=(()=>{
  async function check({request,origin,headers,signal,valid,deviceId,firmware}){
    const ensure=()=>{if(signal.aborted||!valid())throw Error('expired');};
    ensure();
    const data=await request(origin+'/v1/info',{headers,signal},readRestResponse,3200);
    const info=data?.info||data;
    if(!deviceId||info?.unique_id?.toLowerCase()!==deviceId.toLowerCase()||
      info.firmware_version!==firmware||!/C64 Ultimate/i.test(info.product||''))throw Error('device');
    ensure();
    const closed=await request(origin+'/v1/machine:menu_screen',{headers,signal},async response=>
      response.status===404&&/menu screen unavailable|no (?:readable|active) menu/i.test(await response.text()),3200);
    if(!closed)throw Error('menu');
    ensure();
  }
  // An old approval never authorizes a different file, drive, set or device.
  async function perform({guard,items,current,target,drive,host,password,signal,local,record,request=fetchData,mount=mountFlipDisk}){
    const origin=diskSetHost(host),headers=password?{'X-Password':password}:{};
    const args={...guard,request,headers,origin,signal};
    if(!current||!['a','b'].includes(drive)||!guard.valid()||!guard.deviceId)throw Error('expired');
    function verify(info,id,localMount){
      const ids=items.filter(item=>diskLiveItemId([item],info,host,localMount)===item.id);
      if(!diskDriveEnabled(info)||ids.length!==1||ids[0].id!==id||!diskMountedPath(info))throw Error('drive');
    }
    await check(args);
    const ensure=()=>{if(signal.aborted||!guard.valid())throw Error('expired');};
    if(guard.press){
      const data=await request(origin+'/v1/drives',{headers,signal},readRestResponse,3200);
      const info=diskSetDrive(data,drive);
      verify(info,current,local);
      if(diskMountedPath(info)!==guard.path)throw Error('drive');
      ensure();
      await guard.press(ensure);
      return;
    }
    const item=items.find(i=>i.id===target);
    if(!item||target===current||items.filter(i=>i.id===target).length!==1)throw Error('drive');
    const result=await mount({item,drive,host,password,signal,request,onMounting:info=>{
      ensure();verify(info,current,local);
      if(diskMountedPath(info)!==guard.path)throw Error('drive');
    }});
    record(result);guard.onReadback?.();
    if(!result.confirmed)throw Error('unconfirmed');
    verify(result.drive,target,item.source==='local'?{id:target,path:diskMountedPath(result.drive)}:null);
    await check(args);
    return result;
  }
  return {perform};
})();
