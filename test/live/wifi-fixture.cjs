'use strict';
// Simulated menu and local media only. Never opens an Ultimate connection.
const {probeDevice}=require('./vic-probe.cjs');
const ip='192.168.44.64',renewed='192.168.44.65';
function fixture({opened=true,wrong=false,wire=true,realUdp=false,failOnce=false,page="wifi",cursor=3,dialog=false,
  wifi=true,lanFirst=!wifi,status}={}){
  const events=[];
  const base=realUdp?probeDevice():{};
  const wired=base.target?.ip||'192.168.44.66';
  let row=cursor,fail=failOnce;
  const keys=[];
  const home=['DISK FILE BROWSER','COMMOSERVE FILE SEARCH','MEMORY & ROMS','TURBO BOOST',
    'VIDEO SETUP','AUDIO SETUP','JOYSTICK & CONTROLLERS','LED LIGHTING','NETWORK SERVICES & TIMEZONE',
    'WIRED NETWORK SETUP','WI-FI NETWORK SETUP','MODEMS','PRINTERS','USER INTERFACE',
    'BUILT-IN DRIVE A','BUILT-IN DRIVE B','SYSTEM INFORMATION'];
  const settings=['Enable','Disable','Disconnect','Connect to last AP','Select AP from list',
    'Enter AP manually','Forget APs','','Use DHCP                      Enabled','Static IP',
    'Static Netmask','Static Gateway','Static DNS','','Status'];

  const target={ip:lanFirst?wired:ip,firmware:'1.2.1',hostname:'c64-test',deviceId:'test-64'};
  const d={...base,target,events,keys,verify:async()=>target,
    async useVerifiedWire(){
      if(!wire)throw Error('Missing LAN');
      target.ip=wired;
      return {...target,ethernetVerified:true};
    },
    async toggle(){events.push(opened?'close':'open');opened=!opened;},
    async key(key){
      keys.push([page,row,key]);
      if(!opened||wrong||dialog)throw Error('Wrong menu');
      if(key==='down'||key==='up'){
        if(page==='files')throw Error('File navigation forbidden');
        const step=key==='up'?-1:1;
        row+=step;
        if(page==='wifi'&&[10,16].includes(row))row+=step;
      }else if(key==='back'&&page!=='home'){
        row=page==='files'?3:13;page='home';
      }else if(key==='ok'&&page==='home'&&[3,13].includes(row)){
        page=row===3?'files':'wifi';row=3;
      }else if(key==='ok'&&page==='wifi'&&[3,4].includes(row)){
        events.push(row===3?'enable':'disable');
        if(row===3&&fail){fail=false;throw Error('Lost acknowledgement');}
        wifi=row===3;
      }else throw Error('Forbidden action');
    },
    async read(route){
      if(route!=='machine:menu_screen')throw Error('Unexpected request');
      if(!opened)return {status:404,body:Buffer.from('Menu screen unavailable')};
      const body=Buffer.alloc(2000,32);
      body.write('COMMODORE 64',15);body.write('ULTIMATE',57);
      body[80]=7;body[119]=9;body[920]=14;body[959]=15;
      const values=page==='home'?home:page==='wifi'?settings:['SD     SD Card'];
      for(let n=3;n<=22;n++){
        body[n*40]=body[n*40+39]=4;
        const text=values[n-3];
        if(text)body.write(text==='Status'?status??(wifi?'Status Link Up':'Status Disabled'):text,n*40+1);
        if(n===row)for(let j=1;j<=38;j++)body[n*40+j]|=128;
      }
      body.write(page==='files'?'/SD/                            F7=Help ':' <-Back WASD=Nav F1=Opt F3/5=Pg F7=Help ',960);
      if(wrong)body.fill(32,0,40);
      if(dialog){body[10*40+4]=7;body[10*40+36]=9;}
      return {status:200,body};
    },
    state:()=>({opened,row,wifi,page}),
    async restored(out){
      out.wifiResponds=wifi;
      return renewed;
    }
  };
  return d;
}
module.exports={fixture,ip,renewed};
