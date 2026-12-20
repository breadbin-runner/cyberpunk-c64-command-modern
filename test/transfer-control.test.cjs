'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {Readable,Writable}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const {setTimeout:wait}=require('node:timers/promises');
const net=require('node:net');
const {createServices}=require('../src/services.cjs');

const block=Buffer.from(Array.from({length:32768},(_,i)=>i%251));
const payload=Buffer.concat(Array(64).fill(block));
const request=(direction,port=21)=>({
  url:'http://127.0.0.1:6464/'+(direction==='upload'?'upload':'download?path=%2FFile.dat'),
  method:direction==='upload'?'POST':'GET',
  headers:{'X-U64-Config':JSON.stringify({host:'127.0.0.1',port}),'X-U64-Name':'File.dat'}
});
async function* source(){
  for(let i=0;i<64;i++){await wait(4);yield block;}
}
function sink(parts){
  return new Writable({write(buffer,encoding,cb){parts.push(buffer);cb();}});
}

// Use real passive data sockets and the bundled basic-ftp client, locally only.
async function localServer(t,received,state={}){
  const sockets=new Set(),servers=new Set();
  const track=s=>{sockets.add(s);s.on('error',()=>{});s.once('close',()=>sockets.delete(s));return s;};
  const server=net.createServer(socket=>{
    track(socket);
    const reply=s=>{if(!socket.destroyed)socket.write(s+'\r\n');};
    let passive,input='';
    reply('220 Local transfer test');
    async function command(verb){
      if(verb==='USER'){state.sessions=(state.sessions||0)+1;return reply('230 Ready');}
      if(verb==='FEAT')return reply('211-Features\r\n MLST type*;size*;\r\n211 End');
      if(verb==='EPSV'||verb==='PASV'){
        const data=net.createServer();servers.add(data);
        passive=new Promise(resolve=>data.once('connection',conn=>{
          data.close();servers.delete(data);resolve(track(conn));
        }));
        data.listen(0,'127.0.0.1');await once(data,'listening');
        const port=data.address().port;
        return reply(verb==='EPSV'?'229 Port (|||'+port+'|)':'227 (127,0,0,1,'+(port>>8)+','+(port&255)+')');
      }
      if(['LIST','MLSD','STOR','RETR'].includes(verb)){
        const channel=await passive;
        reply('150 Ready');
        if(verb==='STOR'){
          state.writes=(state.writes||0)+1;
          received.length=0;
          await pipeline(channel,sink(received));
          state.stored=Buffer.concat(received);
        }
        else if(verb==='RETR')await pipeline(Readable.from(state.stored?[state.stored]:source()),channel);
        else channel.end();
        return reply('226 Done');
      }
      if(verb==='QUIT')return socket.end('221 Bye\r\n');
      reply('200 OK');
    }
    socket.setEncoding('utf8');
    socket.on('data',chunk=>{
      input+=chunk;
      while(input.includes('\r\n')){
        const end=input.indexOf('\r\n'),verb=input.slice(0,end).split(' ')[0];input=input.slice(end+2);
        command(verb).catch(()=>reply('451 Local fixture error'));
      }
    });
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{for(const socket of sockets)socket.destroy();for(const s of servers)s.close();server.close();});
  return server.address().port;
}

async function until(fn){
  for(let i=0;i<200;i++){if(fn())return;await wait(10);}
  assert.fail('Timed out waiting for '+fn);
}

for(const direction of ['upload','download']){
  for(const mode of ['resume','changed','cancel']){
    test('parked FTP '+direction+' / '+mode,async t=>{
      const state={},received=[],port=await localServer(t,received,state);
      const service=createServices({timeoutMs:800,pauseGraceMs:65});
      const ctrl=new AbortController(),samples=[];
      const open=()=>Readable.from(source());
      const local=direction==='upload'?open():sink(received);
      const pending=service[direction+'File'](request(direction,port),local,ctrl.signal,
        n=>samples.push(n),open);
      const result=mode==='cancel'?assert.rejects(pending,{name:'AbortError'}):pending;
      await until(()=>received.length>=4);
      assert.equal(service.setTransferPaused(ctrl.signal,true),true);
      await wait(140);
      if(direction==='upload')await until(()=>state.stored);
      const size=Buffer.concat(received).length;
      assert(size>0&&size<payload.length);
      await wait(820);
      assert.equal(state.sessions,1);
      assert.equal(Buffer.concat(received).length,size);
      if(mode==='cancel'){
        ctrl.abort();
        await result;
        assert.equal(state.sessions,1);
        return;
      }
      if(mode==='changed'){
        state.stored=Buffer.from(state.stored||payload);
        state.stored[0]^=255;
      }
      assert.equal(service.setTransferPaused(ctrl.signal,false),true);
      const response=await result;
      assert.equal(state.sessions,2);
      assert.equal(service.setTransferPaused(ctrl.signal,false),false);
      if(mode==='changed'){
        assert.notEqual(response.status,200);
        assert.equal(Buffer.concat(received).length,size);
        assert.equal(state.writes||0,direction==='upload'?1:0);
      }else{
        assert.equal(response.status,200,response.body.toString());
        assert.deepEqual(Buffer.concat(received),payload);
        assert(samples.every((v,i)=>!i||v>=samples[i-1]));
      }
    });
  }
}

for(const direction of ['upload','download']){
  test('FTP '+direction+' pauses, ignores another request, resumes byte-exactly',async t=>{
    const received=[],port=await localServer(t,received);
    const service=createServices({timeoutMs:4000});
    const {signal}=new AbortController();
    const local=direction==='upload'?Readable.from(source()):sink(received);
    let began;
    const ready=new Promise(resolve=>{began=resolve;});
    const pending=service[direction+'File'](request(direction,port),local,signal,began);
    await Promise.race([ready,pending.then(r=>assert.fail('No data phase: '+r.body))]);
    await wait(45);
    assert.equal(service.setTransferPaused(new AbortController().signal,true),false);
    assert.equal(service.setTransferPaused(signal,true),true);
    await wait(85);
    const count=received.length;
    await wait(150);
    assert.equal(received.length,count);
    assert.equal(service.setTransferPaused(signal,false),true);
    assert.equal((await pending).status,200);
    assert.deepEqual(Buffer.concat(received),payload);
    assert.equal(service.setTransferPaused(signal,true),false);
  });

  test('paused '+direction+' suspends its deadline and remains cancellable',async()=>{
    let report,began;
    const ready=new Promise(resolve=>{began=resolve;});
    const fake={async access(){},async list(){return [];},close(){},trackProgress(cb){report=cb;},
      async uploadFrom(input){report({bytes:0});await pipeline(input,sink([]));},
      async downloadTo(output){report({bytes:0});await pipeline(Readable.from(source()),output);}
    };
    const service=createServices({ftpFactory:()=>fake,timeoutMs:100});
    const controller=new AbortController();
    const local=direction==='upload'?Readable.from(source()):sink([]);
    const pending=service[direction+'File'](request(direction),local,controller.signal,began);
    const rejected=assert.rejects(pending,{name:'AbortError'});
    await ready;
    assert.equal(service.setTransferPaused(controller.signal,true),true);
    await wait(180);
    assert(!local.destroyed);
    controller.abort();
    await rejected;
    assert(local.destroyed);
    assert.equal(service.setTransferPaused(controller.signal,false),false);
  });
}

for(const changed of [false,true]){
  test('selected upload file after parking: '+(changed?'reject local replacement':'reopen unchanged source'),async t=>{
    const fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
    const {createFileTransfers}=require('../src/files/file-transfers.cjs');
    const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'c64-park-'));
    t.after(()=>fsp.rm(dir,{recursive:true,force:true}));
    const file=path.join(dir,'File.dat');
    await fsp.writeFile(file,payload);
    let remote,stores=0;
    const services=createServices({pauseGraceMs:50,ftpFactory:()=>{
      let report;
      return {
        async access(){},close(){},async list(){return [];},
        trackProgress(fn){report=fn;},
        async uploadFrom(source){
          stores++;
          const chunks=[];
          let n=0;
          for await (const chunk of source){
            chunks.push(chunk);n+=chunk.length;
            report({bytes:n});
            await wait(5);
          }
          remote=Buffer.concat(chunks);
        },
        async downloadTo(sink){await pipeline(Readable.from([remote]),sink);}
      };
    }});
    const transfers=createFileTransfers({services,downloadsDirectory:dir,chooseSave:async()=>{}});
    const {signal}=new AbortController();
    let pause;
    const done=transfers.upload(request('upload'),file,signal,()=>{
      if(!pause)pause=services.setTransferPaused(signal,true);
    });
    await until(()=>remote);
    assert(remote.length>0&&remote.length<payload.length);
    if(changed){
      await fsp.rename(file,file+'.old');
      await fsp.writeFile(file,Buffer.alloc(payload.length,33));
    }
    assert.equal(services.setTransferPaused(signal,false),true);
    const response=await done;
    assert.equal(response.status,changed?400:200,response.body.toString());
    assert.equal(stores,changed?1:2);
    if(changed)assert.match(response.body.toString(),/local file changed/);
    else assert.deepEqual(remote,payload);
  });
}
