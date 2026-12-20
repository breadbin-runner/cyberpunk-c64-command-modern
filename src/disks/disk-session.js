/* Local recovery storage. IndexedDB keeps full disk images outside the small
   localStorage quota. A transaction commits a complete snapshot or none of it. */
function openDiskSessionDB() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('c64-command-disk-session',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('session');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Disk-set storage is busy. Close other app windows and retry.'));
  });
}
async function readDiskSession() {
  const db=await openDiskSessionDB();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('session','readonly'),request=tx.objectStore('session').get('current');
    tx.oncomplete=()=>resolve(request.result||null);tx.onabort=()=>reject(tx.error||new Error('Disk-set recovery failed.'));
  });}finally{db.close();}
}
async function writeDiskSession(snapshot) {
  const db=await openDiskSessionDB();
  try{await new Promise((resolve,reject)=>{
    const tx=db.transaction('session','readwrite');tx.objectStore('session').put(snapshot,'current');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||new Error('Disk-set autosave failed.'));
  });}finally{db.close();}
}
function diskSessionSnapshot(name,items,drive,selected) {
  return {version:1,document:diskSetDocument(name,items),ids:items.map(item=>item.id),drive,selected};
}
function parseDiskSession(snapshot) {
  if(!snapshot||snapshot.version!==1||!snapshot.document||snapshot.document.format!=='c64-command-disk-set'||snapshot.document.version!==1||!Array.isArray(snapshot.document.disks))throw Error('The saved disk set could not be recovered.');
  const parsed=snapshot.document.disks.length?parseDiskSet(snapshot.document):{name:String(snapshot.document.name||'My disk set').slice(0,80),items:[]};
  const ids=new Set();
  parsed.items=parsed.items.map((item,index)=>{
    const id=snapshot.ids?.[index];
    if(typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)&&!ids.has(id)){ids.add(id);return {...item,id};}
    return item;
  });
  return {...parsed,drive:['a','b'].includes(snapshot.drive)?snapshot.drive:'a',selected:parsed.items.some(item=>item.id===snapshot.selected)?snapshot.selected:null};
}
// A portable C64SET stores disk contents, without the IDs used by the live
// drive. Reuse an existing local ID only when the imported image still matches.
function reconcileDiskSetItems(incoming,current) {
  const available=current.filter(item=>item.source==='local');
  return incoming.map(item=>{
    if(item.source!=='local')return item;
    const matches=old=>old.name===item.name&&old.bytes.length===item.bytes.length&&old.bytes.every((byte,i)=>byte===item.bytes[i]);
    let index=available.findIndex(old=>old.id===item.id&&matches(old));
    if(index<0)index=available.findIndex(matches);
    if(index<0)return item;
    const [original]=available.splice(index,1);
    return {...item,id:original.id};
  });
}
/* Match paths, not just names: two folders can contain SIDE-A.D64. Local
   mounts use our generated upload filename, whose ID survives recovery. */
function diskLiveItemId(items,info,host,localMount=null) {
  if(!diskDriveEnabled(info)||!diskMountedName(info))return null;
  const filename=diskMountedName(info),fullPath=diskMountedPath(info);
  if(localMount?.path && fullPath===localMount.path && items.some(item=>item.id===localMount.id&&item.source==='local')) return localMount.id;
  return items.find(item=>item.source==='local'
    ? filename.split('/').pop()===`disk-flip-${item.id.replace(/[^a-z0-9-]/gi,'')}.${diskFileType(item.name)}`
    : fullPath&&diskSetHost(item.host)===diskSetHost(host)&&item.path.toLowerCase()===fullPath.toLowerCase())?.id||null;
}

// A demo may be started in Media while only the follow-up disks are in
// Disk Flip. Use the actual path reported by the drive, never a guessed file.
function liveStartDisk(items,info,host) {
  if(items.length<2||!diskDriveEnabled(info))return null;
  const path=diskMountedPath(info);
  if(!path||isInternalDiskPath(path))return null;
  const name=path.split('/').pop();
  const match=/^(.+?[ _.-]+(?:side|seite|disk|disc)[ _.-]*)(0*1)(\.d(?:64|71|81))$/i.exec(name);
  if(!match)return null;
  try{
    diskSetPath(path);
    const origin=diskSetHost(host),dir=path.slice(0,-name.length);
    const follows=items.every((item,i)=>{
      const next=match[1]+String(i+2).padStart(match[2].length,'0')+match[3];
      return item.source==='ultimate'&&diskSetHost(item.host)===origin&&
        item.name.toLowerCase()===next.toLowerCase()&&item.path.toLowerCase()===(dir+next).toLowerCase();
    });
    if(follows)return {id:'live-start',source:'ultimate',type:diskFileType(name),host:origin,name,path};
  }catch{} // An invalid or incomplete drive report cannot authorize a flip.
  return null;
}

/* Named sessions are independent from the automatically recovered working set. */
function openNamedDiskSessions() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('c64-command-named-sessions',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('sessions',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(Error('Session storage is busy.'));
  });
}
async function namedDiskSessionTransaction(mode,action) {
  const db=await openNamedDiskSessions();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('sessions',mode),request=action(tx.objectStore('sessions'));
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error||Error('Session storage failed.'));
  });}finally{db.close();}
}

async function changeNamedDiskSession(name,expected,record) {
  let changed = false;
  await namedDiskSessionTransaction('readwrite',store=>{
    const read=store.getAll();
    read.onsuccess=()=>{
      const matches=read.result.filter(session=>session.name.toLocaleLowerCase()===name.toLocaleLowerCase());
      if (expected ? matches.length!==1 || matches[0].id!==expected.id || matches[0].updatedAt!==expected.updatedAt : matches.length!==0) return;
      if (record) store.put(record);
      else store.delete(expected.id);
      changed=true;
    };
    return read;
  });
  if (!changed) throw Error(CommandI18n.message('pair.3ca4bdf943de'));
}
