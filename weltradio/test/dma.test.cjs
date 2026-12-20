'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const net=require('node:net');const {PassThrough}=require('node:stream');const {EventEmitter}=require('node:events');const {streamToReu,RING_BASE,RING_BYTES,BLOCK}=require('../../src/radio/world-radio-dma.cjs');
test('authenticates and fences REU writes before allowing the C64 to play',async()=>{
  const commands=[];let input=Buffer.alloc(0);const server=net.createServer(socket=>{socket.on('data',chunk=>{input=Buffer.concat([input,chunk]);while(input.length>=4){const cmd=input.readUInt16LE(0),size=input.readUInt16LE(2);if(input.length<size+4)break;const payload=Buffer.from(input.subarray(4,size+4));input=input.subarray(size+4);commands.push({cmd,payload});if(cmd===0xff1f)socket.write(Buffer.from([1]));if(cmd===0xff0e)socket.write(Buffer.from([2,79,75]));}});});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const source=new PassThrough();const control=new EventEmitter();let response='';control.write=b=>{response+=b;assert.ok(commands.filter(x=>x.cmd===0xff0e).length>=2);control.emit('close');};
  try {const job=streamToReu({source,control,device:'127.0.0.1',password:'x',bytesPerSecond:8192,dmaOptions:{port:server.address().port}});source.write(Buffer.alloc(BLOCK*2,0x55));await assert.rejects(job);assert.equal(response,'OK!\n');const writes=commands.filter(x=>x.cmd===0xff07);assert.equal(writes.length,2);assert.equal(writes[0].payload.readUIntLE(0,3),RING_BASE);assert.equal(writes[1].payload.readUIntLE(0,3),RING_BASE+BLOCK);assert.equal(writes[0].payload[3],0x55);assert.equal(commands[0].cmd,0xff1f);} finally{server.close();source.destroy();}
});
test('wraps REU offsets and limits write-ahead without corrupting sequence',async()=>{
 const records=[];let input=Buffer.alloc(0),ticks=0;const server=net.createServer(s=>s.on('data',chunk=>{input=Buffer.concat([input,chunk]);while(input.length>=4){const cmd=input.readUInt16LE(0),n=input.readUInt16LE(2);if(input.length<n+4)break;const data=Buffer.from(input.subarray(4,4+n));input=input.subarray(4+n);if(cmd===0xff07)records.push(data.readUIntLE(0,3));if(cmd===0xff0e)s.write(Buffer.from([2,79,75]));}}));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const source=new PassThrough({highWaterMark:2*1024*1024});const control=new EventEmitter();let played=0;control.write=()=>{played++};
 try{const job=streamToReu({source,control,device:'127.0.0.1',password:'',bytesPerSecond:BLOCK,dmaOptions:{port:server.address().port},now:()=>ticks,sleep:async()=>{ticks+=1000;}});source.end(Buffer.alloc(BLOCK*(RING_BYTES/BLOCK+2)));await assert.rejects(job,/Stream beendet/);assert.equal(played,1);assert.equal(records.length,RING_BYTES/BLOCK+2);assert.equal(records[RING_BYTES/BLOCK-1],RING_BASE+RING_BYTES-BLOCK);assert.equal(records[RING_BYTES/BLOCK],RING_BASE);assert.equal(records[RING_BYTES/BLOCK+1],RING_BASE+BLOCK);}finally{server.close();source.destroy();}
});
test('light impulses follow the sampled signal and stop with the client',async()=>{
 let input=Buffer.alloc(0);const server=net.createServer(s=>{s.on('error',()=>{});s.on('data',chunk=>{input=Buffer.concat([input,chunk]);while(input.length>=4){const cmd=input.readUInt16LE(0),n=input.readUInt16LE(2);if(input.length<n+4)break;input=input.subarray(4+n);if(cmd===0xff0e)s.write(Buffer.from([2,79,75]));}})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const source=new PassThrough({highWaterMark:2*1024*1024}),control=new EventEmitter();let signals='';control.write=data=>{signals+=data;if(data==='1')control.emit('close');};const data=Buffer.alloc(BLOCK*16);for(let i=BLOCK*2;i<BLOCK*3;i+=2)data.writeInt16LE(22000,i);
 try{const job=streamToReu({source,control,device:'127.0.0.1',password:'',bytesPerSecond:65536,light:true,format:{bits:16},dmaOptions:{port:server.address().port}});source.write(data);await assert.rejects(Promise.race([job,new Promise((_,reject)=>setTimeout(()=>reject(Error('No light pulse')),2000))]));assert.ok(signals.startsWith('OK!\n'));assert.ok(signals.includes('1'));}finally{server.close();source.destroy();}
});
test('connects DMA only when delayed station audio is ready',async()=>{
 let connections=0;const server=net.createServer(s=>{connections++;let input=Buffer.alloc(0);const idle=setTimeout(()=>s.destroy(),300);s.on('close',()=>clearTimeout(idle));s.on('error',()=>{});s.on('data',chunk=>{clearTimeout(idle);input=Buffer.concat([input,chunk]);while(input.length>=4){const cmd=input.readUInt16LE(0),n=input.readUInt16LE(2);if(input.length<n+4)break;input=input.subarray(4+n);if(cmd===0xff0e)s.write(Buffer.from([2,79,75]));}})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const source=new PassThrough(),control=new EventEmitter();let signals='';control.write=data=>{signals+=data;control.emit('close');};
 try{const job=streamToReu({source,control,device:'127.0.0.1',password:'',bytesPerSecond:BLOCK,dmaOptions:{port:server.address().port}});setTimeout(()=>source.write(Buffer.alloc(BLOCK*2)),600);await assert.rejects(job);assert.equal(signals,'OK!\n');assert.equal(connections,1);}finally{server.close();source.destroy();}
});

test('44.1 kHz stereo survives a 55 ms DMA round trip across ring wraps', async () => {
  const {Readable}=require('node:stream');
  const bytesPerSecond=44100*2*2;
  const audio=Buffer.alloc(3*RING_BYTES);
  for(let offset=0;offset<audio.length;offset+=BLOCK)audio.fill((offset/BLOCK)%251,offset,offset+BLOCK);
  let clock=0,confirmed=0,pendingWrite=0,startBytes=0;
  let received=Buffer.alloc(0);
  const server=net.createServer(socket=>socket.on('data',chunk=>{
    received=Buffer.concat([received,chunk]);
    while(received.length>=4){
      const size=received.readUInt16LE(2);
      if(received.length<size+4)break;
      const op=received.readUInt16LE(0),payload=received.subarray(4,size+4);
      received=received.subarray(size+4);
      if(op===0xff07){
        assert.equal(pendingWrite,0);
        assert.equal(payload.readUIntLE(0,3),RING_BASE+confirmed%RING_BYTES);
        pendingWrite=payload.length-3;
        assert(confirmed%RING_BYTES+pendingWrite<=RING_BYTES);
        assert.deepEqual(payload.subarray(3),audio.subarray(confirmed,confirmed+pendingWrite));
      }else{
        assert.equal(op,0xff0e);assert(pendingWrite>0);
        clock+=55;confirmed+=pendingWrite;pendingWrite=0;
        socket.write(Buffer.from([2,79,75]));
      }
    }
  }));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const control=new EventEmitter(),reports=[];
  control.write=message=>{
    assert.equal(message,'OK!\n');assert.equal(startBytes,0);
    startBytes=confirmed;
    assert(startBytes>=2*bytesPerSecond && startBytes<2*bytesPerSecond+32768);
  };
  try{
    // Decoder reads do not share either the network or REU block boundaries.
    async function* chunks(){
      for(let pos=0;pos<audio.length;pos+=11003)yield audio.subarray(pos,pos+11003);
    }
    await assert.rejects(streamToReu({source:Readable.from(chunks()),control,device:'127.0.0.1',
      password:'',bytesPerSecond,format:{channels:2,bits:16},dmaOptions:{port:server.address().port},
      now:()=>clock,sleep:async ms=>{clock+=ms;},
      onProgress:(event,details)=>{if(event==='streaming')reports.push(details);}
    }),/Radiosender hat den Stream beendet/);
    assert.equal(confirmed,audio.length);
    assert(startBytes>0 && reports.length>0);
    assert(reports.every(r=>r.bufferMs>0 && r.confirmedBytes>startBytes));
  }finally{server.close();}
});
