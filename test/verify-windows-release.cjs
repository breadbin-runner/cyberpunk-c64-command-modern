'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),asar=require('@electron/asar');
const root=path.resolve(__dirname,'..'),version=require('../package.json').version;
function fixedVersion(file){
 const buffer=fs.readFileSync(file),key=Buffer.from('VS_VERSION_INFO\0','utf16le'),locations=[];
 let position=-1;
 while((position=buffer.indexOf(key,position+1))>=0){const location=(position+key.length+3)&~3;if(location+52<=buffer.length&&buffer.readUInt32LE(location)===0xfeef04bd&&[0,0x10000].includes(buffer.readUInt32LE(location+4)))locations.push(location);}
 assert.equal(locations.length,1,'Expected one PE version resource: '+file);const location=locations[0];
 const parts=offset=>{const high=buffer.readUInt32LE(location+offset),low=buffer.readUInt32LE(location+offset+4);return [high>>>16,high&65535,low>>>16,low&65535].join('.');};
 return {file:parts(8),product:parts(16)};
}
const {getCurrentFuseWire,FuseV1Options:f,FuseState}=require('@electron/fuses');
const {collectPackage}=require('../scripts/generate-windows-uninstall-list.cjs');
const {verifyWindowsAddon,verifyWindowsLan}=require('../scripts/windows-native.cjs');
const release=path.join(root,'release','v'+version);
const setup=path.join(release,'Cyberpunk-C64-Command-'+version+'-Windows-x64-Setup.exe');
const extracted=process.argv[2]&&path.resolve(process.argv[2]);
const payload=extracted?path.join(extracted,'$PLUGINSDIR','payload'):path.join(release,'Cyberpunk C64 Command-win32-x64');
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const fileHash=file=>hash(fs.readFileSync(file));
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const same=(a,b)=>assert.equal(fileHash(a),fileHash(b),path.basename(a));
async function verify(){
  const audit=read(path.join(release,'installer-r13-audit.json'));
  assert.equal(audit.installerRevision,13);
  const {NtExecutable,NtExecutableResource}=require('resedit');
  const {buildDialogs}=require('../scripts/windows-modern/dialogs.cjs');
  const resources=buf=>NtExecutableResource.from(NtExecutable.from(buf)).entries;
  const dialogs=buildDialogs();
  assert.equal(hash(dialogs),audit.modern.dialogsSha256);
  const dialogFiles=extracted?[setup,path.join(payload,'Uninstall.exe')]:[setup];
  for(const file of dialogFiles){
    const compiled=resources(fs.readFileSync(file));
    for(const expected of resources(dialogs)){
      const actual=compiled.find(r=>r.type===5&&r.id===expected.id);
      assert.ok(actual,'Missing Windows dialog '+expected.id);
      const a=Buffer.from(actual.bin),b=Buffer.from(expected.bin);
      // NSIS can remove the obsolete DS_3DLOOK style when applying the font.
      a[12]&=~8;b[12]&=~8;
      assert.ok(a.equals(b),'Windows dialog changed during build: '+expected.id);
    }
  }
  const artwork=path.join(root,'scripts','windows-modern','modern.bmp');
  assert.equal(fileHash(artwork),audit.modern.artworkSha256);
  if(extracted)same(path.join(extracted,'$PLUGINSDIR','command-modern.bmp'),artwork);
  const sha256=fileHash(setup);
  assert.equal(sha256,audit.sha256);
  assert.equal(sha256,fs.readFileSync(setup+'.sha256','utf8').trim().split(' ')[0]);
  const manifest=read(path.join(release,'windows-install-manifest.json'));
  assert.equal(manifest.version,version);
  assert.deepEqual(manifest.files,audit.payload);
  if(extracted){
    assert.deepEqual(read(path.join(payload,'.c64-install.json')),manifest);
    same(path.join(payload,'legacy-3.12.1.json'),path.join(root,'scripts','legacy-windows-3.12.1.json'));
    same(path.join(extracted,'$PLUGINSDIR','install-transaction.ps1'),path.join(root,'scripts','windows-install-transaction.ps1'));
  }
  const names=collectPackage(path.join(release,'Cyberpunk C64 Command-win32-x64')).files.map(n=>n.replaceAll('\\','/'));
  assert.deepEqual(names.sort(),Object.keys(manifest.files).sort());
  if(extracted){
    const files=fs.readdirSync(payload,{recursive:true}).filter(n=>fs.statSync(path.join(payload,n)).isFile())
      .map(n=>n.replaceAll('\\','/')).filter(n=>!['.c64-install.json','legacy-3.12.1.json','Uninstall.exe'].includes(n));
    assert.deepEqual(files.sort(),names.sort());
  }
  const {readPrivateNeedles,hasPrivateData}=require('../scripts/private-needles.cjs');
  const needles=readPrivateNeedles();
  for(const name of names){
    const data=fs.readFileSync(path.join(payload,name));
    assert.equal(hash(data),manifest.files[name],name);
    assert.ok(!hasPrivateData(data,needles),'Personal identity in '+name);
  }
  const exe=path.join(payload,'Cyberpunk C64 Command.exe'),archive=path.join(payload,'resources/app.asar');
  const appBytes=fs.readFileSync(exe);
  const target=version.includes('-beta.')?version.replace('-beta.','.'):version+'.0';
  assert.equal(fixedVersion(exe).file,target);
  assert.deepEqual(fixedVersion(setup),{file:target,product:target});
  const headerHash=hash(asar.getRawHeader(archive).headerString);
  assert.ok(appBytes.includes(Buffer.from(headerHash)),'App must contain ASAR hash');
  const fuse=await getCurrentFuseWire(exe);
  for(const k of [f.EnableEmbeddedAsarIntegrityValidation,f.OnlyLoadAppFromAsar,f.RunAsNode])assert.equal(fuse[k],FuseState.ENABLE);
  for(const k of [f.EnableNodeOptionsEnvironmentVariable,f.EnableNodeCliInspectArguments,f.GrantFileProtocolExtraPrivileges])assert.equal(fuse[k],FuseState.DISABLE);
  const entries=asar.listPackage(archive).map(n=>n.replaceAll('\\','/').replace(/^\//,''));
  let sources=0;
  for(const entry of entries){
    assert.ok(!/(^|\/)(?:test|experiments|scripts|release|\.git|\.env|\.DS_Store|node_modules\/(?!basic-ftp)|credentials\.enc\.json|install-counter\.json|native-archive-drop\.ps1|ffmpeg$)|\.map$/.test(entry),entry);
    const origin=path.join(root,entry);
    if(fs.statSync(origin).isFile()){
      // Electron Packager removes development-only manifest fields.
      // Compare the exact emitted bytes against the expected runtime manifest.
      let expected=fs.readFileSync(origin);
      if(entry==='package.json'){
        const {private:isPrivate,scripts,devDependencies,...runtime}=JSON.parse(expected);
        expected=Buffer.from(JSON.stringify(runtime,null,2)+'\n');
      }
      assert.equal(hash(asar.extractFile(archive,path.normalize(entry))),hash(expected),entry);
      sources++;
    }
  }
  for(const name of ['package.json','dist/app.js','src/main.cjs','src/preload.cjs','src/windows/windows-ole-drop.cjs','src/live/vic-capture.cjs','src/live/worker.cjs','src/live/windows-lan.cjs','src/live/video.cjs','src/live/device.cjs','src/live/vic-stream.cjs','src/radio/world-radio.cjs','src/radio/world-radio-dma.cjs','node_modules/basic-ftp/package.json'])
    assert.ok(entries.includes(name),name);
  assert.ok(entries.some(n=>n.endsWith('/complete-source.tar.gz')));
  const lan=verifyWindowsLan(path.join(payload,'resources/c64-windows-lan.exe'));
  assert.equal(lan.sha256,audit.nativeLan.sha256);
  same(lan.file,path.join(root,'native','build','Release','c64-windows-lan.exe'));
  const addon=verifyWindowsAddon(path.join(payload,'resources/native_ole_drop.node'));
  assert.equal(addon.sha256,audit.nativeAddon.sha256);
  same(addon.file,path.join(root,'native','build','Release','native_ole_drop.node'));
  for(const name of ['ffmpeg.exe','ffmpeg-7.1.6.tar.xz','FFMPEG-LICENSE.txt','FFMPEG-BUILD.txt'])
    same(path.join(payload,'resources','ffmpeg',name),path.join(root,'release','ffmpeg-windows',name));
  for(const name of ['Anleitung-Cyberpunk-C64-Command-DE.pdf','Manual-Cyberpunk-C64-Command-EN.pdf']) {
    const source=path.join(root,'docs','pdf',name);
    same(path.join(payload,name),source);
    assert.equal(hash(asar.extractFile(archive,path.join('docs','pdf',name))),fileHash(source),name);
  }
  same(path.join(payload,'Neuerungen-'+version+'.txt'),path.join(root,'docs','Neuerungen-'+version+'.txt'));
  console.log(JSON.stringify({version,sha256,bytes:fs.statSync(setup).size,installerExtracted:!!extracted,
    modernDialogResources:[105,106],verifiedDialogs:dialogFiles.map(file=>path.basename(file)),artworkExtracted:!!extracted,checkedFiles:names.length,matchedSourceFiles:sources,headerHash,verifiedFuses:true,nativeLan:lan.sha256,
    searchedPersonalNameHits:needles.length?0:null,nativeWindowsTested:false,codeSigned:false},null,2));
}
verify().catch(e=>{console.error(e);process.exitCode=1;});
