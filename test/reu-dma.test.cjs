'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {loadReu,frame}=require('../src/reu-dma.cjs');

test('DMA transfer signs audio, writes the matching footer and waits for the device fence',async()=>{
 const image=Buffer.alloc(0x1000000),commands=[];
 const connect=()=>{
   const socket=new EventEmitter();let authorized=false;
   socket.readyState='opening';socket.setTimeout=()=>{};
   socket.write=(packet,callback)=>{
     const command=packet.readUInt16LE(0),length=packet.readUInt16LE(2),payload=packet.subarray(4);
     assert.equal(payload.length,length);commands.push(command);
     if(command===0xff1f){authorized=payload.toString()==='secret';queueMicrotask(()=>socket.emit('data',Buffer.from([authorized?1:0])));}
     else if(command===0xff07){assert.ok(authorized);const address=payload[0]|payload[1]<<8|payload[2]<<16;payload.copy(image,address,3);}
     else if(command===0xff0e){assert.ok(authorized);const title=Buffer.from('Ultimate');queueMicrotask(()=>socket.emit('data',Buffer.concat([Buffer.from([title.length]),title])));}
     queueMicrotask(()=>callback(null));return true;
   };
   socket.destroy=()=>{socket.readyState='closed';queueMicrotask(()=>socket.emit('close'));};
   queueMicrotask(()=>{socket.readyState='open';socket.emit('connect');});
   return socket;
 };
 {
   const sample=new Uint8Array(33000);sample.fill(128);sample[0]=0;sample[1]=255;
   const tag=Buffer.from('0123456789abcdef'),progress=[];
   const result=await loadReu('http://127.0.0.1','secret',sample,tag,null,(sent,total)=>progress.push([sent,total]),{connect});
   assert.equal(result.bytes,sample.length);
   assert.deepEqual([...image.subarray(0,3)],[128,127,0]);
   assert.equal(image.subarray(0xfffff0).toString(),'0123456789abcdef');
   assert.equal(progress.at(-1)[0],sample.length);
   assert.deepEqual(commands,[0xff1f,0xff07,0xff07,0xff07,0xff0e]);
 }
});
test('DMA frames use little endian opcode and length',()=>assert.deepEqual([...frame(0xff07,Buffer.from([1,2]))],[7,255,2,0,1,2]));
