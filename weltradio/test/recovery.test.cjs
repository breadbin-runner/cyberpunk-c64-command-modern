'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Readable}=require('node:stream');
const {EventEmitter}=require('node:events');
const net=require('node:net');
const {streamToReu,BLOCK,RING_BASE}=require('../../src/radio/world-radio-dma.cjs');

for(const mode of ['resume','stop','expired','offline','bad-response']){
  test('Weltradio DMA after lost acknowledgement: '+mode,async()=>{
    let connections=0,starts=0,auth=0,clock=0;
    const offsets=[],events=[];
    const server=net.createServer(socket=>{
      connections++;
      let input=Buffer.alloc(0);
      socket.on('error',()=>{});
      socket.on('data',chunk=>{
        input=Buffer.concat([input,chunk]);
        while(input.length>=4){
          const op=input.readUInt16LE(),size=input.readUInt16LE(2);
          if(input.length<4+size)return;
          if(op===0xff1f){auth++;socket.write(Buffer.from([1]));}
          if(op===0xff07)offsets.push(input.readUIntLE(4,3)-RING_BASE);
          input=input.subarray(4+size);
          if(op!==0xff0e)continue;
          if(offsets.length===3||(mode==='offline'&&offsets.length>3)){
            if(mode==='bad-response')socket.write(Buffer.from([0]));
            else socket.destroy();
            return;
          }
          socket.write(Buffer.from([2,79,75]));
        }
      });
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const control=new EventEmitter();
    control.write=b=>{assert.equal(b,'OK!\n');starts++;};
    try{
      const task=streamToReu({source:Readable.from([Buffer.alloc(4*BLOCK)]),control,
        device:'127.0.0.1',password:'test',dmaOptions:{port:server.address().port},
        bytesPerSecond:BLOCK,now:()=>clock,onProgress:e=>events.push(e),
        sleep:async ms=>{clock+=mode==='expired'?3000:ms;if(mode==='stop')control.emit('close');}});
      await assert.rejects(task,{resume:/Radiosender/,stop:/Wiedergabe beendet/,expired:/unterbrochen/,
        offline:/DMA-Verbindung|ECONNRESET/, 'bad-response':/Ungueltige DMA/}[mode]);
      assert.equal(starts,1);
      assert.equal(connections,mode==='resume'?2:mode==='offline'?3:1);
      assert.equal(auth,connections);
      assert.equal(events.includes('dma-restored'),mode==='resume');
      if(mode==='resume')assert.deepEqual(offsets,[0,BLOCK,2*BLOCK,2*BLOCK,3*BLOCK]);
    }finally{server.close();}
  });
}
