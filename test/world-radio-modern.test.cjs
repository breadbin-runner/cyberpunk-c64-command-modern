'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {stationAudio,localAddressForDevice,STATIONS}=require('../src/radio/world-radio.cjs');
test('a stop requested during radio startup closes the listener before returning',async t=>{
  const {createWorldRadio}=require('../src/radio/world-radio.cjs');
  const radio=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg:'unused'});
  t.after(()=>radio.stop());
  const starting=radio.start();
  await Promise.all([radio.stop(),radio.stop()]);
  await starting;
  assert.equal(radio.running,false);
  const [first,second]=await Promise.all([radio.start(),radio.start()]);
  assert.equal(first.port,second.port,'simultaneous starts must share one listener');
  await radio.stop();
  assert.equal(radio.running,false);
});
test('Computer radio opens only a listed station and streams its audio',async()=>{
  const controller=new AbortController();
  const sample=new Uint8Array([73,68,51,4]);
  let seen=0;
  const upstream=async(url,options)=>{
    seen++;assert.equal(url,STATIONS[0].url);assert.equal(options.signal,controller.signal);
    assert.equal(options.credentials,'omit');
    return new Response(sample,{headers:{'content-type':'audio/mpeg','set-cookie':'test=1'}});
  };
  const response=await stationAudio(STATIONS[0].id,controller.signal,upstream);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()),sample);
  assert.equal(response.headers.get('content-type'),'audio/mpeg');
  assert.equal(response.headers.has('set-cookie'),false);
  assert.equal((await stationAudio('unbekannt',controller.signal,upstream)).status,404);
  assert.equal(seen,1);
  assert.equal((await stationAudio(STATIONS[0].id,controller.signal,()=>Promise.resolve(new Response('offline',{status:503})))).status,502);
});
test('Radio accepts the paired LAN peer only during live video and keeps the original ticket origin',async t=>{
  const {createWorldRadio}=require('../src/radio/world-radio.cjs');
  const {createConnection}=require('node:net');
  const origin='http://192.0.2.18',ticket='1234567890abcdef',clients=[];
  let live=true;
  const radio=createWorldRadio({port:0,host:'127.0.0.1',ffmpeg:'unused',
    trustedDevice:()=>origin,routeDevice:base=>live?'http://127.0.0.1':base,
    onClient:(device,key)=>{
      clients.push([device,key]);
      throw Object.assign(Error('Stop before decoding'),{code:'RADIO_STOPPED'});
    }});
  t.after(()=>radio.stop());
  const {port}=await radio.start();
  const request=()=>new Promise((resolve,reject)=>{
    const client=createConnection({host:'127.0.0.1',port},()=>client.write('01H#'+ticket+'\n'));
    let response='';
    client.setTimeout(3000,()=>client.destroy(Error('Timed out waiting for radio reply')));
    client.on('data',data=>{response+=data;});
    client.on('error',reject);client.on('end',()=>resolve(response));
  });
  assert.equal(await request(),'X');
  live=false;
  assert.equal(await request(),'ERR\n');
  assert.deepEqual(clients,[[origin,ticket]]);
});

test('Radio picks the interface routed to the selected IP or hostname',async()=>{
  for(const target of ['127.0.0.1','http://localhost:80']){
    assert.equal(await localAddressForDevice(target,['192.0.2.1']),'127.0.0.1');
  }
});

test('export and direct start preserve the C64 catalog and patch only the requested configuration slots',()=>{
  const fs=require('node:fs'), path=require('node:path');
  const {configuredProgram}=require('../src/radio/world-radio.cjs');
  const template=path.join(__dirname,'../weltradio/WELTRADIO-TEST.prg');
  const raw=fs.readFileSync(template);
  assert.equal(raw.readUInt16LE(0),0x0801);
  // Uppercase C literals use the PETSCII $c1-$da range in cc65's C64 character map.
  const petscii=s=>Buffer.from([...s].map(ch=>/[A-Z]/.test(ch)?ch.charCodeAt(0)+128:ch.charCodeAt(0)).concat(0));
  for(const station of STATIONS){
    for(const value of [station.name,station.genre,station.genreDe||station.genre])assert.ok(raw.includes(petscii(value)),value);
  }
  const ticket='1abc234567890def';
  const ticketMarker='9905990599059905';
  const ticketOffset=raw.indexOf(Buffer.from(ticketMarker+'\0'));
  assert.ok(ticketOffset>2);
  assert.equal(raw.lastIndexOf(Buffer.from(ticketMarker+'\0')),ticketOffset);
  for(const options of [{autoplay:false},{autoplay:true,language:'de'},{autoplay:true,ticket,language:'en'}]){
    const actual=configuredProgram(template,'192.168.7.15',{station:20,quality:'T',light:true,...options});
    const expected=Buffer.from(raw);
    const slots={'000.000.000.000':'192.168.7.15','9901':'20','9902':'T','9903':options.autoplay?'1':'0','9904':'1'};
    if(options.ticket)slots[ticketMarker]=ticket;
    if(options.language)slots['9906']=options.language==='en'?'E':'D';
    for(const [marker,value] of Object.entries(slots)){
      const slot=raw.indexOf(Buffer.from(marker+'\0'));
      assert.ok(slot>2,marker);
      expected.fill(0,slot,slot+marker.length+1);
      expected.write(value,slot,'ascii');
    }
    assert.deepEqual(actual,expected);
  }
});
