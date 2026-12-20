'use strict';
const {controls,createControl}=require('../../src/device/ultimate-control.cjs');
const id='unit-64';
function setup({externalStorage=false}={}){
  const data={
    speed:{current:' 1',values:[' 1',' 2',' 4','12','64']},
    turbo:{current:'Off',values:['Off','Manual','C64U Turbo Registers']},
    reu:{current:'Enabled',values:['Enabled','Disabled','GeoRAM Mode']},
    size:{current:'16 MB',values:['512 KB','8 MB','16 MB']},
    command:{current:'Enabled',values:['Disabled','Enabled']},
    audio:{current:'Enabled',values:['Disabled','Enabled']},
    iec:{current:'UCI Only',values:['UCI Only','Enabled','Disabled']},
    joy:{current:'Normal',values:['Normal','Swapped']},
    scan:{current:'Disabled',values:['Disabled','Enabled']}
  };
  for(const key of ['socket1','socket2','ulti1','ulti2'])data[key]={current:' 0 dB',values:['OFF','-3 dB',' 0 dB']};
  for(const key of ['arm1','arm2'])data[key]={current:'8580',values:['6581','8580']};
  const item=(group,name)=>Object.keys(controls).find(k=>controls[k][0]===group&&controls[k][1]===name);
  const fields={...Object.fromEntries(Object.values(controls).map(([group])=>[group,{}])),
    'SID Sockets Configuration':{'SID Detected Socket 1':'ARMSID','SID Detected Socket 2':'ARMSID',
      'SID Socket 1':'Enabled','SID Socket 2':'Enabled'}};
  const log=[],backups=new Map();
  const storage=key=>({read:async()=>structuredClone(backups.get(key)),write:async e=>{
    if(e)backups.set(key,structuredClone(e));else backups.delete(key);
  }});
  const device={id,async request(route,options){
    if(route==='info')return {product:'C64 Ultimate',unique_id:device.id};
    if(route==='configs'&&options?.method==='POST'){
      if(!externalStorage&&!backups.size)throw Error('Missing recovery record');
      const body=JSON.parse(options.body);
      log.push(body);
      for(const [group,values] of Object.entries(body)){
        for(const [name,value] of Object.entries(values)){
          const key=item(group,name);
          if(!key||!data[key].values.includes(value))throw Error('Unexpected config');
          data[key].current=value;
          if(device.drop){device.drop=false;throw Error('Lost reply')}
        }
      }
      return {};
    }
    if(route==='configs')return {categories:Object.keys(fields)};
    const [,group,name]=route.split('/').map(decodeURIComponent);
    return {[group]:{[name]:structuredClone(data[item(group,name)]||{current:fields[group]?.[name]})}};
  }};
  const current=()=>Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.current]));
  const controller=createControl(storage,{busy:()=>!!device.inUse});
  const apply=(values,expected=current())=>controller.run('apply',device,{id,values,expected});
  const restore=()=>controller.run('restore',device,{id});
  return {id,data,current,log,controller,device,apply,restore,storage,backups,sockets:fields['SID Sockets Configuration']};
}
module.exports={setup,id};
