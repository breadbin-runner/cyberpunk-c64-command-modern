'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {Readable}=require('node:stream');
const {streamToReu,DmaSession,BLOCK,RING_BASE,RING_BYTES}=require('../../src/radio/world-radio-dma.cjs');

test('An immediate socket close preserves the original reset error',()=>{
  const fake=new EventEmitter(),session=new DmaSession(fake);
  const error=Object.assign(Error('reset'),{code:'ECONNRESET'});
  fake.emit('error',error);fake.emit('close');
  assert.equal(session.error,error);
});

for(const mode of ['wrap','auth','budget','two','change','protocol','late','stop','prefill']){
  test('DMA limits and diagnostics - '+mode,async()=>{
    const control=new EventEmitter(),reports=[],attempts=[],waits=[];
    const loss=mode==='wrap'?RING_BYTES/BLOCK:mode==='prefill'?0:2;
    let started=0,connections=0,time=0,authorised=true,closed=0;
    control.write=message=>{assert.equal(message,'OK!\n');started++;};
    const password='private-test-value';
    function connect({host,port,signal}){
      assert.equal(port,64);assert.equal(host,'mock-peer');
      const socket=new EventEmitter(),id=++connections;
      let done=false,ready=false,noDelay;
      socket.setTimeout=()=>{};
      socket.setNoDelay=value=>{noDelay=value;};
      socket.destroy=()=>{if(!done){done=true;closed++;socket.emit('close');}};
      signal.addEventListener('abort',socket.destroy,{once:true});
      socket.write=(packet,callback)=>{
        assert.ok(!done&&noDelay);
        callback();
        if(packet.readUInt16LE()===0xff1f){
          assert.equal(packet.subarray(4).toString(),password);
          ready=true;
          socket.emit('data',Buffer.from([mode==='auth'&&id>1?0:1]));
          return;
        }
        assert.ok(ready);
        assert.equal(packet.readUInt16LE(),0xff07);
        attempts.push({offset:packet.readUIntLE(4,3)-RING_BASE,tag:packet[7]});
        if(attempts.length===loss+1||mode==='two'&&id===2){
          if(mode==='protocol'){socket.emit('data',Buffer.from([90]));return;}
          if(mode==='budget')time=1600;
          socket.emit('error',Object.assign(Error(password),{code:'ECONNRESET'}));
          socket.destroy();return;
        }
        if(mode==='late'&&id>1)time=1960;
        socket.emit('data',Buffer.from([2,79,75]));
      };
      queueMicrotask(()=>socket.emit('connect'));
      return socket;
    }
    const blocks=loss+2,input=Buffer.alloc(blocks*BLOCK);
    for(let n=0;n<blocks;n++)input.fill(n%251,n*BLOCK,(n+1)*BLOCK);
    const task=streamToReu({source:Readable.from([input]),control,device:'mock-peer',password,
      dmaOptions:{connect},authorized:()=>authorised,bytesPerSecond:BLOCK,now:()=>time,
      sleep:async ms=>{time+=ms;if(ms!==20)waits.push(ms);
        if(mode==='change')authorised=false;
        if(mode==='stop')control.emit('close');
      },
      onProgress:(event,details)=>reports.push({event,...details})});
    if(mode==='stop')await assert.rejects(task,/Wiedergabe beendet/);
    else await assert.rejects(task,{code:{auth:'DMA_AUTH',protocol:'DMA_PROTOCOL',budget:'DMA_DEADLINE',
      late:'DMA_DEADLINE',change:'DMA_PEER',prefill:'ECONNRESET'}[mode]||'DMA_SOURCE'});
    assert.equal(started,mode==='prefill'?0:1);
    assert.equal(connections,{wrap:2,auth:2,late:2,two:3}[mode]||1);
    assert.equal(closed,connections);
    assert.ok(!JSON.stringify(reports).includes(password));
    const failed=reports.find(r=>r.event==='dma-failed');
    if(mode!=='stop')assert.equal(failed.confirmedBytes,(['wrap','two'].includes(mode)?blocks:loss)*BLOCK);
    if(mode==='wrap'||mode==='two'){
      assert.deepEqual(waits,mode==='wrap'?[80]:[80,160]);
      for(let i=1;i<connections;i++)assert.deepEqual(attempts[loss],attempts[loss+i]);
      assert.equal(attempts[loss].offset,loss*BLOCK%RING_BYTES);
      const restored=reports.filter(r=>r.event==='dma-restored');
      assert.equal(restored.length,1);
      assert.equal(restored[0].retry,connections-1);
      assert.ok(restored[0].bufferMs>=350);
      const retries=reports.filter(r=>r.event==='dma-reconnect');
      assert.equal(retries.length,connections-1);
      assert.ok(retries.every(r=>r.reason==='ECONNRESET'&&r.confirmedBytes===loss*BLOCK));
    }
  });
}

test('Ten simulated minutes with five recovered disconnects and no second start',async()=>{
  const {PassThrough}=require('node:stream');
  const source=new PassThrough();
  const control=new EventEmitter();
  let time=0,starts=0,connections=0,written=0,completed=false;
  const lost=new Set([15,36,65,257,512]);
  const reports=[];
  control.write=message=>{assert.equal(message,'OK!\n');starts++;};
  function connect({signal}){
    connections++;
    const s=new EventEmitter();
    s.setNoDelay=s.setTimeout=()=>{};
    s.destroy=()=>s.emit('close');
    signal.addEventListener('abort',s.destroy,{once:true});
    s.write=(packet,reply)=>{
      assert.equal(packet.readUIntLE(4,3),RING_BASE+written%RING_BYTES);
      assert.equal(packet[7],written/BLOCK%251);
      reply();
      if(lost.delete(written/BLOCK)){s.destroy();return;}
      if(starts){
        assert.ok(written/BLOCK*1000-time>80);
        assert.ok((written/BLOCK+1)*1000-time<=5000);
      }
      written+=BLOCK;
      s.emit('data',Buffer.from([2,79,75]));
    };
    queueMicrotask(()=>s.emit('connect'));
    return s;
  }
  const task=streamToReu({source,control,password:'',device:'mock-peer',dmaOptions:{connect},bytesPerSecond:BLOCK,
    now:()=>time,sleep:async ms=>{time+=ms;},onProgress:(type,details)=>{
      reports.push({type,...details});
      if(type==='streaming'&&time>=600000){completed=true;control.emit('close');}
    }});
  const data=Buffer.alloc(BLOCK*650);
  for(let n=0;n<650;n++)data.fill(n%251,n*BLOCK,(n+1)*BLOCK);
  source.write(data);
  await assert.rejects(task,/Wiedergabe beendet/);
  assert.ok(completed&&time>=600000);assert.equal(connections,6);assert.equal(starts,1);
  assert.equal(lost.size,0);
  assert.equal(reports.filter(e=>e.type==='dma-reconnect').length,5);
  assert.equal(reports.filter(e=>e.type==='dma-restored').length,5);
  assert.equal(reports.filter(e=>e.type==='dma-failed').length,0);
});
