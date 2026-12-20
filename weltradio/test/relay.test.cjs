'use strict';
const {test} = require('node:test');
const assert=require('node:assert/strict');
const net=require('node:net');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createWorldRadio,findFfmpeg}=require('../../src/radio/world-radio.cjs');
function exchange(port,message){return new Promise((resolve,reject)=>{const s=net.connect(port,'127.0.0.1',()=>s.write(message));let result=Buffer.alloc(0);s.on('data',b=>result=Buffer.concat([result,b]));s.on('end',()=>resolve(result));s.on('error',reject);});}
test('rejects arbitrary URLs and invalid station numbers',async()=>{const relay=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg:findFfmpeg()});const {port}=await relay.start();try{assert.equal((await exchange(port,'21H\n')).toString(),'ERR\n');assert.equal((await exchange(port,'http://a\n')).toString(),'ERR\n');}finally{await relay.stop();}});
test('service can stop and restart on the same port',async()=>{const relay=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg:findFfmpeg()});await relay.start();assert.equal(relay.running,true);await relay.stop();assert.equal(relay.running,false);await relay.start();await relay.stop();});
test('rejects an unconfigured C64 before opening DMA or a stream',async()=>{const relay=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg:findFfmpeg(),trustedDevice:()=>''});const {port}=await relay.start();try{assert.equal((await exchange(port,'01T\n')).toString(),'ERR\n');}finally{await relay.stop();}});
test('retries a stalled decoder and confirms playback after REU prefill',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'radio-retry-')),flag=path.join(dir,'attempt'),ffmpeg=path.join(dir,'decoder');
 fs.writeFileSync(ffmpeg,`#!${process.execPath}\nconst fs=require('node:fs');const flag=${JSON.stringify(flag)};if(!fs.existsSync(flag)){fs.writeFileSync(flag,'1');setInterval(()=>{},1000)}else{process.stdout.write(Buffer.alloc(65536));setInterval(()=>{},1000)}\n`,{mode:0o755});
 const dma=net.createServer(s=>{let b=Buffer.alloc(0);s.on('error',()=>{});s.on('data',d=>{b=Buffer.concat([b,d]);while(b.length>=4){const cmd=b.readUInt16LE(0),n=b.readUInt16LE(2);if(b.length<n+4)break;b=b.subarray(n+4);if(cmd===0xff0e)s.write(Buffer.from([2,79,75]));}})});
 await new Promise(resolve=>dma.listen(0,'127.0.0.1',resolve));const events=[];
 const relay=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg,trustedDevice:()=> '127.0.0.1',dmaOptions:{port:dma.address().port},startupTimeoutMs:1500,diagnostic:e=>events.push(e)});
 const {port}=await relay.start();let socket;
 try{const answer=await new Promise((resolve,reject)=>{socket=net.connect(port,'127.0.0.1',()=>socket.write('01L\n'));socket.once('data',data=>resolve(data.toString()));socket.on('error',reject);});assert.equal(answer,'OK!\n');assert.equal(events.filter(e=>e.event==='start').length,2);assert.equal(events.find(e=>e.event==='startup-error').reason,'Zeitlimit');assert.equal(events.find(e=>e.event==='ready').attempt,2);}
 finally{socket?.destroy();await relay.stop();await new Promise(resolve=>dma.close(resolve));fs.rmSync(dir,{recursive:true,force:true});}
});

test('the relay recognizes a ticketed C64 stop or switch during prefill even across TCP packet boundaries',async()=>{
  const events=[],ticket='1abc234567890def';
  const relay=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg:process.execPath,trustedDevice:()=>'127.0.0.1',
    onClient:(origin,gotTicket,light)=>{
      assert.equal(origin,'http://127.0.0.1');assert.equal(gotTicket,ticket);assert.equal(light,true);
      return {sessionId:'approved'};
    },onDisconnect:(_client,reason)=>events.push(reason)});
  const {port}=await relay.start();
  try{
    for(const parts of [[`01HB#${ticket}\nSTOP\n`],[`02HB#${ticket}\nNE`,'XT\n']]){
      const socket=net.connect(port,'127.0.0.1');
      await new Promise((resolve,reject)=>{
        socket.on('error',reject);socket.on('close',resolve);
        socket.once('connect',()=>{
          socket.write(parts[0]);
          if(parts[1])setImmediate(()=>socket.write(parts[1]));
        });
      });
    }
    assert.deepEqual(events,['stop','next']);
  }finally{await relay.stop();}
});
test('desktop stop sends X only to the active session and cancels decoding',async()=>{
  let connected;
  const accepted=new Promise(resolve=>{connected=resolve;});
  const relay=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg:process.execPath,trustedDevice:()=>'127.0.0.1',
    onClient:()=>({sessionId:'active'}),diagnostic:entry=>{if(entry.event==='start')connected();}});
  const {port}=await relay.start();
  try{
    const reply=exchange(port,'01L#1abc234567890def\n');
    await accepted;
    await relay.stopSession('stale');
    assert.equal(relay.connectedClients,1);
    await relay.stopSession('active');
    assert.equal((await reply).toString(),'X');
  }finally{await relay.stop();}
});

test('language changes reach a new standalone receiver during prefill and profile refusals use P',async()=>{
  let started;
  const prefill=new Promise(resolve=>{started=resolve;});
  const relay=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg:process.execPath,trustedDevice:()=>'127.0.0.1',language:'de',
    onClient:(_origin,ticket)=>{if(ticket)throw Error('Profilfreigabe erforderlich');return null;},diagnostic:e=>{if(e.event==='start')started();}});
  const {port}=await relay.start();let socket;
  try{
    socket=net.connect(port,'127.0.0.1',()=>socket.write('01H@\n'));
    const data=[];socket.on('data',bytes=>data.push(bytes));
    await prefill;
    const received=new Promise(resolve=>{socket.on('data',()=>{if(Buffer.concat(data).includes(101))resolve();});});
    relay.setLanguage('en');await received;
    assert.equal(Buffer.concat(data).toString(),'de');
    const closed=new Promise(resolve=>socket.once('close',resolve));
    socket.end('STOP\n');await closed;
    assert.equal((await exchange(port,'02H#1abc234567890def\n')).toString(),'eP');
  }finally{socket?.destroy();await relay.stop();}
});
test('desktop cancellation finds the ticket before asynchronous admission finishes',async()=>{
  let pause,release;
  const admitting=new Promise(resolve=>{pause=resolve;});
  const events=[];
  const relay=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg:process.execPath,trustedDevice:()=>'127.0.0.1',
    onClient:()=>new Promise(resolve=>{release=()=>resolve({sessionId:'active'});pause();}),diagnostic:e=>events.push(e)});
  const {port}=await relay.start();
  try{
    const reply=exchange(port,'01L#1abc234567890def\n');
    await admitting;await relay.stopSession('active','1abc234567890def');
    assert.equal((await reply).toString(),'X');
    release();await new Promise(resolve=>setImmediate(resolve));
    assert.equal(events.length,0);
  }finally{await relay.stop();}
});
