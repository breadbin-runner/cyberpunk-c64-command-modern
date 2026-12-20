'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const dgram=require('node:dgram');
const {once}=require('node:events');
const {broadcastAddresses,createDiscovery,parseDevice,resolveDeviceName}=require('../src/device/ultimate-discovery.cjs');

function reply(token,hostname='STUDIO') {
  return Buffer.from(JSON.stringify({your_string:token,hostname,product:'Ultimate 64 Elite',firmware_version:'3.14'}));
}

test('Ident uses a limited broadcast plus the actual IPv4 interface masks',()=>{
  assert.deepEqual(broadcastAddresses({lo0:[{internal:true,address:'127.0.0.1',netmask:'255.0.0.0'}],
    en0:[{address:'192.168.5.130',netmask:'255.255.254.0'},{address:'::1',netmask:'ffff:ffff::'}],
    utun:[{address:'10.0.0.19',netmask:'255.255.255.255'}]}),['255.255.255.255','192.168.5.255']);
});

test('UDP round trip correlates replies, merges duplicates, and retains usable IP and hostname',async()=>{
  const remote=dgram.createSocket('udp4');
  remote.bind(0,'127.0.0.1');await once(remote,'listening');
  try{
    let seen;
    remote.on('message',(message,peer)=>{
      seen=message.toString();
      const send=body=>remote.send(body,peer.port,peer.address);
      send(Buffer.from('{'));send(reply('unrelated','Wrong'));send(reply(seen.slice(4)));send(reply(seen.slice(4)));
    });
    const scan=createDiscovery({port:remote.address().port,addresses:()=>['127.0.0.1'],listenMs:90,dnsMs:90,
      resolveName:async host=>{if(host!=='STUDIO.local')throw Error('no DNS');return [{address:'127.0.0.1'}];}});
    const first=scan();assert.equal(scan(),first);
    const found=await first;
    assert.match(seen,/^json[a-f0-9]{24}$/);
    assert.deepEqual(found,[{ip:'127.0.0.1',hostname:'STUDIO',host:'STUDIO.local',product:'Ultimate 64 Elite',firmware:'3.14'}]);
    const token=seen;await scan();assert.notEqual(seen,token);
  }finally{remote.close();}
});

test('undiscoverable or ambiguous hostname leaves the reported private IP usable',async()=>{
  const device={ip:'192.168.2.5',hostname:'studio',host:'192.168.2.5'};
  for(const records of [[],[{address:'203.0.113.1'}],[{address:device.ip},{address:'192.168.2.6'}]]){
    assert.equal((await resolveDeviceName(device,async()=>records,new Promise(()=>{}))).host,device.ip);
  }
  assert.equal((await resolveDeviceName(device,()=>new Promise(()=>{}),Promise.resolve())).host,device.ip);
  assert.equal((await resolveDeviceName(device,name=>name==='studio'?new Promise(()=>{}):Promise.resolve([{address:device.ip}]),new Promise(()=>{}))).host,'studio.local');
});

test('ignores unsolicited replies, unexpected sources, unrelated products, and oversized datagrams',()=>{
  const remote={address:'192.168.1.4',port:64};
  assert.equal(parseDevice(reply('other'),remote,64,'expected'),null);
  assert.equal(parseDevice(reply('expected'),{...remote,port:50000},64,'expected'),null);
  assert.equal(parseDevice(reply('expected'),{...remote,address:'203.0.113.2'},64,'expected'),null);
  assert.equal(parseDevice(Buffer.alloc(2150),remote,64,'expected'),null);
  const fake=JSON.parse(reply('expected'));fake.product='printer';
  assert.equal(parseDevice(Buffer.from(JSON.stringify(fake)),remote,64,'expected'),null);
});

test('network errors and absence of devices allow a later retry',async()=>{
  let count=0;
  const scan=createDiscovery({addresses:()=>[],createSocket:()=>{if(!count++)throw Error('network unavailable');return dgram.createSocket('udp4');}});
  await assert.rejects(scan(),/network unavailable/);assert.deepEqual(await scan(),[]);
});
