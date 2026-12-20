'use strict';
// Exercise the real basic-ftp client against a local control-channel fixture.
// The fixture models a server requiring CWD + basename; it is not hardware proof.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const net=require('node:net');
const {once}=require('node:events');
const {createServices}=require('../src/services.cjs');

async function fixture(t) {
  const commands=[],sockets=new Set(),entries=new Map([
    ['Tune.sid',false],[' Leading ü & 100%.sid',false],['Empty',true],['Locked.sid',false],['Nonempty',true],['Busy.prg',false],['Protected.d64',false],
  ]);
  const server=net.createServer(socket=>{
    sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.on('error',()=>{});
    let input='',cwd='/';socket.setEncoding('utf8');socket.write('220 Test FTP ready\r\n');
    socket.on('data',chunk=>{
      input+=chunk;
      while(input.includes('\r\n')){
        const index=input.indexOf('\r\n'),line=input.slice(0,index);input=input.slice(index+2);
        const split=line.indexOf(' '),verb=split<0?line:line.slice(0,split),arg=split<0?'':line.slice(split+1);
        const reply=value=>socket.write(value+'\r\n');
        if(verb==='USER')reply('331 Password required');
        else if(verb==='PASS')reply('230 Logged in');
        else if(verb==='FEAT')reply('211 End');
        else if(verb==='PWD')reply(`257 "${cwd}"`);
        else if(verb==='CWD'){
          commands.push(line);
          if(arg==='/SD/GAMES'){cwd=arg;reply('250 Directory changed');}
          else reply('550 Directory unavailable');
        }else if(verb==='DELE'||verb==='RMD'){
          commands.push(line);
          if(cwd!=='/SD/GAMES'||arg.includes('/')||!entries.has(arg))reply('550 Invalid entry path');
          else if(arg==='Locked.sid')reply('550 File is locked');
          else if(arg==='Busy.prg')reply('450 File is open for writing');
          else if(arg==='Protected.d64')reply('550 Action cannot be completed');
          else if(arg==='Nonempty')reply('550 Directory not empty');
          else if(entries.get(arg)!==(verb==='RMD'))reply('550 Wrong entry type');
          else{entries.delete(arg);reply('250 Deleted');}
        }else if(verb==='QUIT'){reply('221 Bye');socket.end();}
        else reply('200 OK');
      }
    });
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));});
  const service=createServices({timeoutMs:3000});
  const remove=async(path,directory)=>{
    const result=await service.handleRequest({url:'http://127.0.0.1:6464/delete',method:'DELETE',headers:{'X-U64-Config':JSON.stringify({host:'127.0.0.1',port:server.address().port})},body:Buffer.from(JSON.stringify({path,directory}))});
    return {status:result.status,data:JSON.parse(Buffer.from(result.body).toString())};
  };
  return {commands,entries,remove};
}

test('real FTP transport deletes files and empty folders with CWD and exact basename',async t=>{
  const f=await fixture(t);
  for(const [name,directory] of [['Tune.sid',false],[' Leading ü & 100%.sid',false],['Empty',true]]){
    assert.deepEqual(await f.remove('/SD/GAMES/'+name,directory),{status:200,data:{ok:true}});
    assert.equal(f.entries.has(name),false);
  }
  assert.deepEqual(f.commands,['CWD /SD/GAMES','DELE Tune.sid','CWD /SD/GAMES','DELE  Leading ü & 100%.sid','CWD /SD/GAMES','RMD Empty']);
});

test('real FTP transport retains original file and nonempty-directory errors without fallback',async t=>{
  const f=await fixture(t);
  const file=await f.remove('/SD/GAMES/Locked.sid',false);
  assert.equal(file.status,400);assert.match(file.data.error,/^DELE \/SD\/GAMES\/Locked.sid:.*550 File is locked/);
  assert.match(file.data.hint,/write protection/);
  const busy=await f.remove('/SD/GAMES/Busy.prg',false);
  assert.equal(busy.status,400);assert.match(busy.data.error,/450 File is open for writing/);
  assert.match(busy.data.hint,/Close the file on the C64/);
  const image=await f.remove('/SD/GAMES/Protected.d64',false);
  assert.equal(image.status,400);assert.match(image.data.hint,/If this disk image is mounted/);
  const dir=await f.remove('/SD/GAMES/Nonempty',true);
  assert.equal(dir.status,400);assert.match(dir.data.error,/^RMD \/SD\/GAMES\/Nonempty:.*550 Directory not empty/);
  assert.equal(dir.data.hint,undefined);
  assert.deepEqual(f.commands,['CWD /SD/GAMES','DELE Locked.sid','CWD /SD/GAMES','DELE Busy.prg','CWD /SD/GAMES','DELE Protected.d64','CWD /SD/GAMES','RMD Nonempty']);
  assert.equal(f.entries.size,7);
});

test('real FTP transport stops after rejected CWD and cannot delete in the wrong folder',async t=>{
  const f=await fixture(t);
  const result=await f.remove('/SD/Missing/Tune.sid',false);
  assert.equal(result.status,400);assert.match(result.data.error,/CWD.*550 Directory unavailable/);
  assert.deepEqual(f.commands,['CWD /SD/Missing']);assert.equal(f.entries.size,7);
});
