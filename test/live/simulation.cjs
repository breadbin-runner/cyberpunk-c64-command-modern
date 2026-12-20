'use strict';
const {screenRoute}=require('./text.cjs');
function virtualDevice() {
  let open=false,row=5;
  const target={firmware:'1.2.1',ip:'192.0.2.64'};
  const json=(data,status=200)=>({status,headers:{'content-type':'application/json'},body:Buffer.from(JSON.stringify(data))});
  const binary=body=>({status:200,headers:{'content-type':'application/octet-stream'},body});
  const text=Buffer.alloc(1000,32);
  text.set([18,5,1,4,25,46],120);
  const api={
    target,verify:async()=>target,
    async toggle(){open=!open;},
    async key(inputs){
      if(open && inputs.includes('cursor_up_down'))row=Math.max(5,Math.min(7,row+(inputs.includes('left_shift')?-1:1)));
    },
    async read(route){
      if(route==='info')return json({product:'C64 Ultimate · Simulation',firmware_version:target.firmware,errors:[]});
      if(route==='drives')return json({drives:[{a:{enabled:true,bus_id:8,type:'1541',image_path:'',image_file:''}},{b:{enabled:false,bus_id:9}}],errors:[]});
      if(route===screenRoute)return binary(text);
      if(route!=='machine:menu_screen')throw Error('Diese Funktion ist im Simulator nicht aktiv.');
      if(!open)return json({errors:['Menu screen unavailable.']},404);
      const data=Buffer.alloc(2000,0x61);data.fill(32,0,1000);
      data.fill(18,0,40);data.fill(11,40,80);
      data.set([28,20,21,23],10);data.set([29,24,22,25],50);
      data.write(' COMMODORE 64 ',14);data.write('   ULTIMATE   ',54);
      data[28]=30;data[68]=31;
      data.write('TESTLABOR / SIMULATION',122);
      ['SD','Flash','Temp'].forEach((v,i)=>data.write(v,(5+i)*40+2));
      for(let j=row*40;j<row*40+40;j++){data[j]|=128;data[j+1000]=0x67;}
      return binary(data);
    }
  };
  return api;
}

module.exports={virtualDevice};
