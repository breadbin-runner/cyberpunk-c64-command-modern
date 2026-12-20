'use strict';
// UDP loopback to this Mac's own LAN address. No device discovery or REST.
function probeDevice(){
  const d=require('./simulation.cjs').virtualDevice();
  const local=Object.values(require('node:os').networkInterfaces()).flat().find(i=>
    !i.internal&&i.family==='IPv4'&&require('../../src/services.cjs').isLocalAddress(i.address));
  if(!local)throw Error('Lokale IPv4-Adresse für den Test erforderlich.');
  d.target.ip=local.address;
  let timer,socket,halted=false,serial=65500;
  d.halt=flag=>{halted=flag;};
  // Non-musical stereo noise at low level to check both PCM channels.
  let audioSocket,audioTimer,seq=65500,seed=5;
  d.audio=async endpoint=>{
    if(!endpoint){clearInterval(audioTimer);audioSocket?.close();return;}
    if(endpoint.address!==local.address||endpoint.port!==11001)throw Error('Kein lokales Audioziel.');
    audioSocket=require('node:dgram').createSocket('udp4');
    audioSocket.bind(0,local.address);
    await require('node:events').once(audioSocket,'listening');
    const start=performance.now();let sent=0;
    audioTimer=setInterval(()=>{
      const due=Math.floor((performance.now()-start)*47.983/192);
      while(sent<due){
        sent++;
        const p=Buffer.alloc(770);p.writeUInt16LE(seq++&65535,0);
        for(let i=2;i<p.length;i+=2){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          p.writeInt16LE((seed>>>22)-512,i);
        }
        audioSocket.send(p,endpoint.port,local.address);
      }
    },8);
  };
  d.stream=async endpoint=>{
    if(!endpoint){clearInterval(timer);socket.close();return;}
    if(endpoint.address!==local.address)throw Error('Kein lokales Testziel.');
    socket=require('node:dgram').createSocket('udp4');
    socket.bind(0,local.address);
    await require('node:events').once(socket,'listening');
    timer=setInterval(()=>{
      if(halted)return;
      serial=(serial+1)&65535;
      for(let y=0;y<272;y+=4){
        const p=Buffer.alloc(780);
        p.writeUInt16LE(serial,2);p.writeUInt16LE(y===268?y|32768:y,4);
        p.writeUInt16LE(384,6);p[8]=p[9]=4;
        for(let l=0;l<4;l++)for(let x=0;x<192;x++){
          const color=y<28||y>=244?6:((x+serial)>>4)&15;
          p[12+l*192+x]=color*17;
        }
        socket.send(p,endpoint.port,local.address);
      }
    },20);
  };
  return d;
}
module.exports={probeDevice};
