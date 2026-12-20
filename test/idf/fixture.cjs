'use strict';
// A display source and a deliberately small, read-only Ultimate simulator.
// Nothing is sent to a network device. The mock fails on unrecognised writes.
function screen(font,lines,{height=272,x,y=77,ink=1,bg=6,inverse=false,lower=false,animated=0,custom=false}={}){
  const packed=new Uint8Array(192*height);
  const put=(i,c)=>{const a=i>>1;packed[a]=i%2?(packed[a]&15)|(c<<4):(packed[a]&240)|c;};
  packed.fill(bg*17);
  for(let j=0;j<height;j++)for(let i=0;i<384;i++){
    if(i<30||i>=354||j<18||j>=height-18)put(j*384+i,14);
    else if(animated&&(j<y-8||j>y+lines.length*14+12)&&((i*73+j*167+animated)%413===2))put(j*384+i,1);
  }
  for(const [row,line] of lines.entries())for(let col=0;col<line.length;col++){
    const code=line.charCodeAt(col),index=code>=65&&code<=90?code-64:code;
    const left=(x??Math.floor((384-line.length*8)/2))+col*8;
    for(let b=0;b<8;b++)for(let a=0;a<8;a++){
      const cy=custom?(b+col%4)%8:b;
      const pixel=font[lower?1:0][(index>>4)*1024+(index%16)*8+128*cy+a];
      const fg=Array.isArray(ink)?ink[col%ink.length]:ink;
      put((y+row*14+b)*384+left+a,!!pixel!==inverse?fg:bg);
    }
  }
  return packed;
}
function simulator({lang,items,drive='a',theme='studio'}){
  localStorage.setItem('c64-command-language',lang);
  localStorage.setItem('c64u-host','192.0.2.64');
  localStorage.setItem('c64tool-ultimate-enabled','true');
  localStorage.setItem('c64-command-setup-done','1');
  const sim=window.sim={drive,items,menu:false,file:items[0],mounted:[],keys:[],reads:[],identity:'unit-64',alive:true,delay:0,frames:true};
  const snap={version:1,document:{format:'c64-command-disk-set',version:1,name:'Orion',disks:items.map(name=>({name,source:'ultimate',host:'192.0.2.64',path:'/SD/'+name}))},
    ids:items.map((_,i)=>'id-'+i),drive,selected:'id-0'};
  window.prepared=new Promise((resolve,reject)=>{
    const db=indexedDB.open('c64-command-disk-session',1);
    db.onupgradeneeded=()=>db.result.createObjectStore('session');
    db.onsuccess=()=>{const tx=db.result.transaction('session','readwrite');tx.objectStore('session').put(snap,'current');tx.oncomplete=()=>{db.result.close();resolve();};};
    db.onerror=()=>reject(db.error);
  });
  const reply=(obj,status=200)=>({ok:true,status,headers:{'content-type':'application/json'},body:JSON.stringify(obj)});
  window.c64Desktop={platform:'darwin',setLanguage(){},designProfile:{version:1,tokens:{},layout:{theme}},onDesignProfile:()=>()=>{},
    async request(id,r){
      const u=new URL(r.url),p=u.pathname;
      if(!sim.alive)throw Error('offline');
      if(!r.method||r.method==='GET'){
        sim.reads.push(p);
        if(p==='/v1/info')return reply({product:'C64 Ultimate',firmware_version:'1.2.1',unique_id:sim.identity});
        if(p==='/v1/machine:menu_screen'&&sim.menuWait)await new Promise(done=>setTimeout(done,sim.menuWait));
        if(p==='/v1/machine:menu_screen')return sim.menu?reply({active:true}):reply({errors:['Menu screen unavailable']},404);
        if(p==='/v1/drives')return reply({drives:[{[drive]:{enabled:!sim.disabled,image_path:'/SD',image_file:sim.file,device_id:drive==='a'?8:9}}]});
        return reply({});
      }
      if(p!=='/v1/drives/'+drive+':mount'||r.method!=='PUT'||u.searchParams.get('mode')!=='readonly'){
        (sim.forbidden??=[]).push(p);throw Error('Bad command '+p);
      }
      const file=u.searchParams.get('image').slice(4);
      sim.mounted.push(file);if(sim.delay)await new Promise(r=>setTimeout(r,sim.delay));
      if(sim.disconnect){sim.alive=false;throw Error('lost reply');}
      if(!sim.rejectReadback)sim.file=file;
      return reply({errors:[]});
    },
    liveKeyboard:async(action,args)=>{sim.keys.push({action,keys:args.keys,file:sim.file});return 'test';},
    startVic:id=>new Promise(stop=>{sim.video={id,stop};}),
    nextVic:async(id,count)=>sim.frames?{bytes:sim.data||new Uint8Array(52224),height:sim.h||272,count:count+1,number:(count+1)&65535,incomplete:0,late:0,receivedAt:Date.now()-(sim.age||0)}:null,
    captureVic:async()=>({ok:true}),cancel(id){if(id===sim.video?.id)sim.video.stop({ok:true});}
  };
}
const prompts=['INSERT DISK 2','PLEASE INSERT DISK 3','INSERT DISK #4','INSERT NEXT DISK','NEXT DISK','CHANGE DISK','FLIP DISK','TURN DISK OVER','INSERT SIDE B','PLEASE INSERT DISK A','INSERT GAME DISK','INSERT DATA DISK','INSERT SAVE DISK','DISKETTE 2 EINLEGEN','BITTE DISKETTE 3 EINLEGEN','NAECHSTE DISKETTE EINLEGEN','DISKETTE WENDEN','SEITE B EINLEGEN','SPEICHERDISKETTE EINLEGEN'];
const negatives=['READY.','DISK 2','LOAD"$",8','0 "INSERT DISK 2"','PLEASE WAIT','LEVEL 2','PRESS SPACE','PRESS FIRE TO START','THE GAME DISK IS EMPTY','DO NOT INSERT DISK 2','WHAT IS ON THE NEXT DISK','NEXT DISK 2','IF ASKED INSERT DISK 3','HOW TO CHANGE DISK','DISK FLIP','64 BLOCKS FREE.','INSERT COIN','TITELBILD','LOAD DISK 2','DISKETTE 1 GELESEN','INSERT DISK 2 OR 3','INSERT DISK 1 IN DRIVE B','A GAME BY INSERT DISK 2','GAME OVER'];
module.exports={screen,simulator,prompts,negatives};
