'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const babel=require('@babel/core');
const root=path.join(__dirname,'..');
const source=fs.readFileSync(path.join(root,'src/disks/disk-workspace.jsx'),'utf8');
const original=fs.readFileSync(path.join(root,'source/original.html'),'utf8');
const detect=original.match(/function detectFormat\(byteLength\) \{[\s\S]*?\n\}/)[0];
const shortcuts=fs.readFileSync(path.join(root,'src/ui/disk-shortcuts.mjs'),'utf8').replace(/^export /gm,'');
const controls=fs.readFileSync(path.join(root,'src/disks/flip-shortcuts.jsx'),'utf8');
const bundle='const NanoDiskKeys=(()=>{'+shortcuts+';return {defaultShortcuts,validShortcut,shortcutFromEvent,shortcutLabel};})();\n'+controls+'\n'+source;
const code=babel.transformSync(bundle,{presets:[['@babel/preset-react',{runtime:'classic'}]],babelrc:false,configFile:false}).code;
function environment(request=async()=>{throw Error('Unexpected request');}){
  const owner={values:[],cursor:0,effects:[]};
  const listeners=new Map(),settings=new Map();
  const useState=value=>{const i=owner.cursor++;if(!(i in owner.values))owner.values[i]=typeof value==='function'?value():value;return[owner.values[i],next=>owner.values[i]=typeof next==='function'?next(owner.values[i]):next];};
  const context=vm.createContext({Uint8Array,URL,crypto,atob,btoa,Blob,ArrayBuffer,File,AbortController,console,setTimeout:(fn,ms)=>{const timer=setTimeout(fn,ms);timer.unref();return timer;},clearTimeout,document:{visibilityState:'hidden',addEventListener(){},removeEventListener(){},querySelector:()=>null,querySelectorAll:()=>[]},window:{addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:(name)=>listeners.delete(name)},appLocalStorage:{getItem:k=>settings.get(k)||null,setItem:(k,v)=>settings.set(k,v)},fetchData:request,readRestResponse:()=>{},CommandI18n:{text:value=>value,pair:de=>de},useState,
    useRef:value=>useState(()=>({current:value}))[0],useEffect:(fn,deps)=>{const i=owner.cursor++,prev=owner.values[i];if(!prev||deps.some((d,j)=>d!==prev[j]))owner.effects.push(fn);owner.values[i]=deps;},React:{createElement:()=>{}}});
  vm.runInContext(detect+'\n'+fs.readFileSync(path.join(root,'src/disks/disk-session.js'),'utf8')+'\n'+code+'\nglobalThis.api={diskSetDocument,parseDiskSet,diskSetHost,mountFlipDisk,useDiskFlip,diskSessionSnapshot,parseDiskSession,diskLiveItemId,liveStartDisk};',context);
  const props={host:'192.168.1.64',password:'',enabled:true};
  return {api:context.api,owner,keydown:event=>listeners.get('keydown')(event),render:()=>{owner.cursor=0;return context.api.useDiskFlip(props);},flush:()=>{for(const effect of owner.effects.splice(0))effect();},props};
}
const local=(name='Side 1.d64',size=174848)=>({id:'qa-one',name,source:'local',bytes:Uint8Array.from({length:size},(_,i)=>i%256)});
const remote=(name='Side 1.d64')=>({id:'qa-remote',name,source:'ultimate',host:'http://192.168.1.64',path:'/USB/Game/Side 1.d64'});
const drives=()=>({drives:[{a:{enabled:true,image_file:'Side 1.d64'}},{b:{enabled:true,image_file:'Side 2.d64'}}],errors:[]});
test('Disk set round trip preserves all local bytes and remote paths, but no passwords',()=>{
  const {api}=environment(),items=[local(),remote('Side 2.d64')],doc=api.diskSetDocument('My game',items),parsed=api.parseDiskSet(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(parsed.items[0].bytes,items[0].bytes);assert.equal(parsed.items[1].path,items[1].path);assert.equal(parsed.name,'My game');assert.equal(JSON.stringify(doc).includes('password'),false);
});
test('D64 D71 D81 set images are validated against original geometry detection',()=>{
  const {api}=environment();for(const [ext,size]of[['d64',174848],['d71',349696],['d81',819200]])assert.equal(api.parseDiskSet(api.diskSetDocument('set',[local(`image.${ext}`,size)])).items[0].type,ext);
  assert.throws(()=>api.parseDiskSet(api.diskSetDocument('set',[local('wrong.d81')])));
});
test('Malformed sets, oversized sets, unsafe paths and invalid image bodies are refused',()=>{
  const {api}=environment(),doc=api.diskSetDocument('game',[local()]);
  for(const bad of [null,{}, {...doc,version:2},{...doc,disks:[]},{...doc,disks:Array(33).fill(doc.disks[0])},{...doc,disks:[{...doc.disks[0],data:'???'}]},{...doc,disks:[{...remote(),path:'/USB/../secret'}]}])assert.throws(()=>api.parseDiskSet(bad));
});
test('Host normalization rejects credentials/path and preserves origin',()=>{
  const {api}=environment();assert.equal(api.diskSetHost('192.168.1.64/'),'http://192.168.1.64');for(const host of ['', 'http://user:password@host','http://host/path','http://host?password=foo'])assert.throws(()=>api.diskSetHost(host));
});
test('Local Disk Flip mounts byte-exactly into drive B, read-only, with no reset',async()=>{
  const {api}=environment(),calls=[],item=local();
  await api.mountFlipDisk({item,drive:'b',host:'192.168.1.64',password:'private',request:async(url,options)=>{calls.push({url,options});return drives();}});
  assert.equal(calls.length,3);assert.equal(calls[1].options.method,'POST');assert.match(calls[1].url,/\/b:mount\?type=d64&mode=readonly$/);assert.deepEqual(calls[1].options.body,item.bytes);assert.equal(calls[1].options.headers['X-Password'],'private');assert.equal(calls.some(c=>/:reset|:on|set_mode/.test(c.url)),false);
});
test('Remote Disk Flip uses the encoded exact path and PUT, never downloads or resets',async()=>{
  const {api}=environment(),calls=[];await api.mountFlipDisk({item:remote(),drive:'a',host:'192.168.1.64',request:async(url,options)=>{calls.push({url,options});return drives();}});
  assert.equal(calls[1].options.method,'PUT');assert.equal(new URL(calls[1].url).searchParams.get('image'),remote().path);assert.equal(calls[1].options.body,undefined);
});
test('Wrong Ultimate host, missing drive and disabled drive cannot trigger mount',async()=>{
  const {api}=environment();for(const data of [{drives:[]},{drives:[{a:{enabled:false}}]}]){let writes=0;await assert.rejects(api.mountFlipDisk({item:remote(),drive:'a',host:'192.168.1.64',request:async(_url,options)=>{if(options.method)writes++;return data;}}));assert.equal(writes,0);}
  let calls=0;await assert.rejects(api.mountFlipDisk({item:remote(),drive:'a',host:'192.168.1.65',request:async()=>{calls++;}}));assert.equal(calls,0);
});
test('Mount failure is not retried and readback failure retains a clear accepted-but-unknown result',async()=>{
  const {api}=environment();let calls=0;await assert.rejects(api.mountFlipDisk({item:local(),drive:'a',host:'192.168.1.64',request:async()=>{if(++calls===2)throw Error('Mount refused');return drives();}}));assert.equal(calls,2);
  calls=0;const result=await api.mountFlipDisk({item:local(),drive:'a',host:'192.168.1.64',request:async()=>{if(++calls===3)throw Error('Offline');return drives();}});assert.match(result.warning,/Mount accepted/);assert.equal(calls,3);
});
test('Disk set selection and reordering never send hardware requests',async()=>{
  const env=environment();let m=env.render();env.flush();m.addCurrent(local().bytes,'d64','Side 1');m=env.render();m.addCurrent(local().bytes,'d64','Side 2');m=env.render();const first=m.items[0].id,second=m.items[1].id;m.setSelected(second);m.move(second,-1);m=env.render();assert.equal(m.items[0].id,second);assert.equal(m.selected,second);m.remove(first);assert.equal(env.render().items.length,1);
});
test('Concurrent Disk Flip clicks are serialized; a failed mount does not advance the set',async()=>{
  let unblock,calls=0;const env=environment(async()=>{calls++;await new Promise(resolve=>{unblock=resolve;});throw Error('Connection lost');});let m=env.render();env.flush();m.addCurrent(local().bytes,'d64','Side 1');m=env.render();const first=m.mount(m.items[0].id);await m.mount(m.items[0].id);assert.equal(calls,1);unblock();await first;m=env.render();assert.equal(m.inserted.a,null);assert.equal(m.busy,false);assert.match(m.notice,/Connection lost/);
});
test('Changing device context aborts old work and cannot falsely advance the new set',async()=>{
  let release;const env=environment(async()=>{await new Promise(resolve=>release=resolve);throw Error('Old device');});let m=env.render();env.flush();m.addCurrent(local().bytes,'d64','Side 1');m=env.render();const pending=m.mount(m.items[0].id);env.props.host='192.168.1.65';env.render();env.flush();release();await pending;m=env.render();assert.equal(m.inserted.a,null);assert.equal(m.notice,'');
});
test('Remote duplicate additions are deduplicated, while editing a workbench snapshot cannot alter the source',()=>{
  const env=environment();let m=env.render();env.flush();m.addRemote({name:'Side 1.d64'},'/USB/Side 1.d64');m=env.render();m.addRemote({name:'Side 1.d64'},'/USB/Side 1.d64');m=env.render();assert.equal(m.items.length,1);const bytes=local().bytes;m.addCurrent(bytes,'d64','Test');bytes[0]=123;assert.equal(env.render().items[1].bytes[0],0);
});

test('recovery preserves local bytes, order, stable mount IDs, selected disk and drive',()=>{
  const {api}=environment(),items=[{...local(),id:crypto.randomUUID()},{...remote(),id:crypto.randomUUID()}];
  const snapshot=api.diskSessionSnapshot('Recovery',items,'b',items[1].id);
  const restored=api.parseDiskSession(JSON.parse(JSON.stringify(snapshot)));
  assert.deepEqual(restored.items[0].bytes,items[0].bytes);
  assert.equal(restored.items[1].path,items[1].path);assert.equal(restored.items[1].id,items[1].id);
  assert.equal(restored.selected,items[1].id);assert.equal(restored.drive,'b');
  const empty=api.parseDiskSession(api.diskSessionSnapshot('Empty',[],'a',null));assert.equal(empty.items.length,0);
  assert.throws(()=>api.parseDiskSession({...snapshot,version:3}));
  assert.throws(()=>api.parseDiskSession({...snapshot,document:{disks:[]}}));
});
test('live matching requires full remote path and host, and handles ejected or disabled drives',()=>{
  const {api}=environment(),item=remote(),host='192.168.1.64';
  const info={enabled:true,image_path:'/USB/Game',image_file:'Side 1.d64'};
  assert.equal(api.diskLiveItemId([item],info,host),item.id);
  assert.equal(api.diskLiveItemId([item],{...info,image_path:'/USB/Other'},host),null);
  assert.equal(api.diskLiveItemId([item],info,'192.168.1.65'),null);
  assert.equal(api.diskLiveItemId([item],{...info,image_file:''},host),null);
  assert.equal(api.diskLiveItemId([item],{...info,enabled:false},host),null);
  const disk=local();assert.equal(api.diskLiveItemId([disk],{enabled:true,image_file:'disk-flip-qa-one.d64'},host),disk.id);
});
test('local temp mount is matched only while the verified path and item remain current',()=>{
  const {api}=environment(),disk=local(),host='192.168.1.64',mapping={id:disk.id,path:'/Temp/temp0005'};
  assert.equal(api.diskLiveItemId([disk],{enabled:true,image_file:'/Temp/temp0005'},host,mapping),disk.id);
  assert.equal(api.diskLiveItemId([disk],{enabled:true,image_file:'/Temp/temp0006'},host,mapping),null);
  assert.equal(api.diskLiveItemId([disk],{enabled:false,image_file:'/Temp/temp0005'},host,mapping),null);
  assert.equal(api.diskLiveItemId([],{enabled:true,image_file:'/Temp/temp0005'},host,mapping),null);
});

test('mount confirmation requires the requested image or a newly allocated Ultimate upload path',async()=>{
  const host='192.168.1.64',{api}=environment();
  for(const [item,before,after,confirmed] of [
    [local(),'/Temp/temp0005','/Temp/temp000D',true],
    [local(),'/Temp/temp0005','/Temp/temp0005',false],
    [local(),'','/Temp/unrelated.d64',false],
    [local(),'','/Temp/disk-flip-qa-one.d64',true],
    [remote(),'','/USB/Game/Side 1.d64',true],
    [remote(),'','/USB/Other/Side 1.d64',false],
    [remote(),'','/Temp/temp000D',false],
    [remote(),'','',false]
  ]){
    const methods=[];
    const result=await api.mountFlipDisk({item,drive:'a',host,request:async(_url,options)=>{
      methods.push(options.method||'GET');
      return {drives:[{a:{enabled:true,image_file:methods.length===1?before:after}}],errors:[]};
    }});
    assert.equal(result.confirmed,confirmed,after);
    assert.deepEqual(methods,['GET',item.source==='local'?'POST':'PUT','GET']);
  }
});

test('1541 exchange artwork uses the actual drive and mounted disk, only after preflight',async()=>{
  for(const [type,ext,enabled,expectArtwork] of [['1541','d64',true,true],['1581','d81',true,false],['1541','d64',false,false]]){
    const events=[],env=environment(async(url,options)=>{
      events.push(options.method||'GET');
      return {drives:[{a:{type,enabled,image_file:'Original.d64'}}],errors:[]};
    });
    let artwork=null;
    env.props.onAnimation=(_kind,props)=>{events.push('ANIMATION');artwork=props.drive1541;return {finish(){}};};
    let m=env.render();env.flush();m.addCurrent(local('image.'+ext,ext==='d64'?174848:819200).bytes,ext,'Next');m=env.render();await m.mount(m.items[0].id);
    assert.equal(Boolean(artwork),expectArtwork);
    assert.deepEqual(events,enabled?['GET','ANIMATION','POST','GET']:['GET']);
    if(expectArtwork){assert.equal(artwork.previous,'Original.d64');assert.equal(artwork.next,'Next.d64');}
  }
});

test('NANO keyboard shortcuts reuse the same mount without reset and can be rebound',async()=>{
  const requests=[];
  const env=environment(async(url,options={})=>{requests.push([url,options.method||'GET']);return drives();});
  let model=env.render();env.flush();
  model.addCurrent(local().bytes,'d64','Side 1');model=env.render();env.flush();
  const keydown=(code,mods={metaKey:true,shiftKey:true})=>{
    let handled=false;env.keydown({code,...mods,target:{closest:()=>false},preventDefault(){handled=true;}});return handled;
  };
  assert.equal(keydown('ArrowRight'),true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(requests.some(([url])=>url.includes(':mount')));
  assert.ok(!requests.some(([url])=>url.includes(':reset')));
  model=env.render();env.flush();
  model.bindings.saveKeys({previous:'Meta+Shift+ArrowLeft',next:'Alt+KeyN'});
  model=env.render();env.flush();
  assert.equal(keydown('ArrowRight'),false);assert.equal(keydown('KeyN',{altKey:true}),true);
  await new Promise(resolve=>setImmediate(resolve));
});

test('reloading a set keeps the verified live side without mounting, including firmware Temp paths',async()=>{
  for(const useTemp of [true,false]){
    let image='',writes=0;
    const env=environment(async(_url,options)=>{
      if(options.method==='POST'){
        writes++;
        image=useTemp?'temp0004':options.headers['Content-Disposition'].match(/filename="([^"]+)"/)[1];
      }
      return {drives:[{a:{enabled:true,image_path:'/Temp',image_file:image}}],errors:[]};
    });
    let model=env.render();env.flush();
    model.addCurrent(local().bytes,'d64','Side A');model=env.render();
    const changed=local().bytes;changed[changed.length-1]^=1;
    model.addCurrent(changed,'d64','Side B');model=env.render();
    await model.mount(model.items[1].id);model=env.render();
    const live=model.liveId;
    assert.equal(live,model.items[1].id);
    const document=env.api.diskSetDocument('Game',model.items);
    const importSet=async doc=>{
      await model.load(new File([JSON.stringify(doc)],'game.c64set'));
      model=env.render();model.confirmImport();model=env.render();
    };
    await importSet(document);assert.equal(model.liveId,live);
    const foreign=structuredClone(document);
    foreign.disks[1].data=foreign.disks[0].data;
    await importSet(foreign);assert.equal(model.liveId,null);
    assert.equal(writes,1);
  }
});

test('Live Disk Flip recognizes only an exact observed start disk before a contiguous remote set',()=>{
  const {api}=environment(),host='192.168.1.64';
  const file=n=>'Concert - Side '+n+'.d64',folder='/SD/DEMOS/Concert/';
  const item=n=>({...remote(file(n)),id:'id-'+n,path:folder+file(n)});
  const info={enabled:true,image_file:folder+file(1)};
  const match=(items=[item(2),item(3)],drive=info)=>api.liveStartDisk(items,drive,host);
  assert.equal(match().path,info.image_file);
  assert.equal(match(undefined,{enabled:true,image_path:folder,image_file:file(1)}).name,file(1));
  assert.equal(match([item('02'),item('03')],{...info,image_file:folder+file('01')}).path,folder+file('01'));
  for(const other of [{enabled:false},{image_file:''},{image_file:file(1)},{image_file:folder+file(2)},
    {image_file:folder+'Another - Side 1.d64'},{image_file:folder+file(1).replace('d64','d71')},
    {image_file:'/USB/'+file(1)}])assert.equal(match(undefined,{...info,...other}),null);
  for(const items of [[item(2)],[item(3),item(2)],[item(2),item(4)],[item(2),item(2)],
    [item(2),{...item(3),host:'http://192.168.1.70'}],[item(2),local(file(3))],
    [{...item(2),path:'/SD/other/'+file(2)},item(3)],[item(2),{...item(3),name:'Wrong.d64'}]])
    assert.equal(match(items),null);
});
test('Live Disk Flip rechecks the physical disk before a stale click and keeps the original set',async()=>{
  let mounted=1;
  const name=n=>'Concert - Side '+n+'.d64',path=n=>'/SD/DEMOS/Concert/'+name(n);
  const writes=[];
  const e=environment(async(url,options)=>{
    if(options.method==='PUT'){writes.push(url);mounted=3;}
    return {drives:[{a:{enabled:true,bus_id:8,image_file:path(mounted)}}]};
  });
  const render=()=>{const m=e.render();e.flush();return m;};
  let m=render();m.addRemoteMany([2,3].map(n=>({entry:{name:name(n)},path:path(n)})));
  m=render();await m.refresh();render();m=render();
  assert.equal(m.live.items.length,3);assert.equal(m.live.liveId,m.live.items[0].id);
  assert.equal(m.items.length,2);assert.equal(m.liveId,null);
  mounted=2;
  await m.live.mount(m.items[0].id);m=render();
  assert.deepEqual(writes,[]);assert.equal(m.live.liveId,m.items[0].id);
  await m.live.mount(m.items[1].id);m=render();
  assert.equal(writes.length,1);assert.equal(new URL(writes[0]).searchParams.get('image'),path(3));
  assert.equal(m.live.liveId,m.items[1].id);
  assert.equal(m.items.length,2);assert.equal(m.live.items.length,3);
  assert.equal(e.api.diskSessionSnapshot(m.name,m.items,m.drive,m.selected).document.disks.length,2);
  m.setDrive('b');m=render();assert.equal(m.live.items.length,2);assert.equal(m.live.liveId,null);
});
