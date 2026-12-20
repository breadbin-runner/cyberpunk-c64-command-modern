'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {aliasKey,identityStore,createUltimateHostnames}=require('../src/device/ultimate-hostnames.cjs');
const {createServices}=require('../src/services.cjs');
const {LiveKeyboard}=require('../src/device/live-keyboard.cjs');

function setup(t) {
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ultimate-alias-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'devices.json');
 let devices=[{hostname:'STUDIO',ip:'192.168.1.12',deviceId:'64a'}];
 let systemCalls=0;
 const make=()=>createUltimateHostnames({storage:identityStore(file),scan:async()=>structuredClone(devices),
   probe:async addr=>devices.find(d=>d.ip===addr),systemLookup:async()=>{systemCalls++;throw Error('ENOTFOUND');},cacheMs:60000});
 return {make,update:next=>{devices=next;},dnsCalls:()=>systemCalls};
}
test('manually entered advertised hostname and .local use the verified Ident ID without DNS, including after DHCP and restart',async t=>{
 const fixture=setup(t);let resolver=fixture.make();
 assert.equal(aliasKey('STUDIO.local.'),aliasKey('studio'));assert.equal(aliasKey('studio.example'), 'studio.example');
 await resolver.confirm('STUDIO.local:8080');assert.equal((await resolver.lookup('studio',{all:true}))[0].address,'192.168.1.12');
 fixture.update([{hostname:'STUDIO',ip:'192.168.1.15',deviceId:'64a'}]);
 assert.equal((await resolver.lookup('STUDIO.LOCAL.')).address,'192.168.1.15');
 resolver=fixture.make();assert.equal((await resolver.lookup('studio.local')).address,'192.168.1.15');assert.equal(fixture.dnsCalls(),0);
});
test('unbound and ambiguous names are never assigned implicitly, duplicate names stay individually selectable by IP',async t=>{
 const f=setup(t),resolver=f.make();
 await assert.rejects(resolver.lookup('studio.local'),/ENOTFOUND/);
 f.update([{hostname:'STUDIO',ip:'192.168.1.12',deviceId:'64a'},{hostname:'studio.local',ip:'192.168.1.33',deviceId:'64b'}]);
 assert.deepEqual((await resolver.choices()).map(x=>x.host),['192.168.1.12','192.168.1.33']);
 await assert.rejects(resolver.confirm('studio'),/denselben Hostnamen/);
 await assert.rejects(resolver.lookup('studio.local'),/ENOTFOUND/);
});
test('IP reuse and a device swapped after selection cannot receive stored REST credentials or replace its binding',async t=>{
 const f=setup(t),resolver=f.make();
 await resolver.confirm('STUDIO','64a');
 f.update([{hostname:'studio',ip:'192.168.1.12',deviceId:'other'}]);
 let forwarded=0;
 const services=createServices({lookup:resolver.lookup,httpRequest:async()=>{forwarded++;throw Error('Do not send');}});
 const response=await services.handleRequest({url:'http://STUDIO.local/v1/info',method:'GET',headers:{'x-password':'previous-secret'}});
 assert.equal(forwarded,0);assert.ok(response.status>=400);
 await assert.rejects(resolver.confirm('studio','64a'),/bestätigten Ultimate/);
 await assert.rejects(resolver.confirm('studio','other'),/anderes Gerät/);
});
test('old firmware without Ident keeps ordinary DNS behavior; a missing unique ID cannot enroll an alias',async t=>{
 const f=setup(t),resolver=f.make();f.update([]);
 await resolver.confirm('unknown.local');await assert.rejects(resolver.lookup('unknown.local'),/ENOTFOUND/);
 f.update([{hostname:'STUDIO',ip:'192.168.1.12'}]);const found=await resolver.choices();
 assert.equal(found[0].host,found[0].ip);await assert.rejects(resolver.confirm('studio'),/bestätigten Ultimate/);
});

function keyboardFixture(waitForRefresh) {
 const device={hostname:'STUDIO',ip:'192.168.1.12',deviceId:'64a'};
 const calls={scans:0,probes:[],sent:[],events:[]};
 const resolver=createUltimateHostnames({
   storage:new Map([['studio',device.deviceId]]),cacheMs:0,
   scan:async()=>{if(++calls.scans>1)await waitForRefresh;return [{...device}];},
   probe:async ip=>{calls.probes.push(ip);return ip===device.ip?{...device}:null;},
 });
 const service=createServices({lookup:resolver.lookup,timeoutMs:1500,httpRequest:async(url,options)=>{
   const address=await new Promise((resolve,reject)=>options.lookup(url.hostname,{},(err,ip)=>err?reject(err):resolve(ip)));
   calls.sent.push([options.method,address]);
   if(options.body.length)calls.events.push(...JSON.parse(options.body.toString()).events);
   return {status:200,body:Buffer.from('{"keyboard":{"inputs":[]}}')};
 }});
 const request=(method='POST',route='machine:input',events)=>service.handleRequest({
   url:'http://STUDIO.local/v1/'+route,method,headers:{'X-Password':'test'},
   body:events?Buffer.from(JSON.stringify({events})):undefined,
 });
 return {device,calls,request};
}

test('live press and release keep working after expiry while a status request waits for discovery',async t=>{
 const scan=Promise.withResolvers();
 t.after(()=>scan.resolve());
 const {calls,request}=keyboardFixture(scan.promise);
 const keyboard=new LiveKeyboard();
 const id=await keyboard.start({
   origin:'http://studio.local',
   checkKeyboard:()=>request('GET'),
   keyboardEvents:events=>request('POST','machine:input',events),
 });
 const other=request('GET','info');
 assert.equal(calls.scans,2);
 await Promise.all([keyboard.input(id,'KeyA',['a']),keyboard.input(id,'KeyA',[])]);
 await keyboard.stop(id);
 assert.deepEqual(calls.events.map(e=>e.transition),['press','release']);
 scan.resolve();
 await other;
 assert.equal(calls.scans,2,'only initial connection and the normal request need discovery');
 assert.deepEqual(calls.probes,['192.168.1.12','192.168.1.12']);
 assert.equal(calls.sent.filter(([method])=>method==='POST').length,2);
});

test('unpaired keyboard requests use normal DNS without Ident or private lookup options',async()=>{
 const names=createUltimateHostnames({
   storage:new Map(),scan:()=>assert.fail('unpaired host'),
   systemLookup:async(host,options)=>{
     assert.deepEqual(options,{all:true,verbatim:true});
     return [{address:'127.0.0.1',family:4}];
   },
 });
 const service=createServices({lookup:names.lookup,httpRequest:async()=>({status:204,body:Buffer.alloc(0)})});
 assert.equal((await service.handleRequest({url:'http://old.local/v1/machine:input'})).status,204);
});

test('live input follows a confirmed DHCP move and refuses a different Ultimate at the same address',async()=>{
 const {device,calls,request}=keyboardFixture();
 await request('GET');
 device.ip='192.168.1.15';
 assert.equal((await request()).status,200);
 assert.deepEqual(calls.probes,['192.168.1.12']);
 assert.equal(calls.scans,2);
 device.deviceId='other';
 assert.ok((await request()).status>=400);
 assert.deepEqual(calls.sent,[['GET','192.168.1.12'],['POST','192.168.1.15']]);
});
