'use strict';
// Developer-only checks using the runtime modules from the x64 installer.
// Run after verify:windows with the same trusted 7-Zip extraction directory.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const asar=require('@electron/asar');
const root=path.resolve(__dirname,'..');
const payload=path.resolve(process.argv[2],'$PLUGINSDIR','payload');
const file=path.join(payload,'resources','app.asar');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'c64-packed-'));
const tests=['test/windows-lan.test.cjs','test/live-main.test.cjs','test/livebild.test.cjs','test/wifi-live.test.cjs',
  'test/world-radio-profile.test.cjs','test/pcm-radio-coordination.test.cjs','weltradio/test/dma.test.cjs',
  'weltradio/test/recovery.test.cjs','weltradio/test/recovery-limits.test.cjs'];
try{
  const files=new Set();
  for(const entry of asar.listPackage(file)){
    const name=entry.replaceAll('\\','/').replace(/^\//,'');
    if(!/^(src|weltradio|node_modules\/basic-ftp)\//.test(name))continue;
    assert.ok(!name.includes('..')&&!name.includes(':'));
    const stat=asar.statFile(file,path.normalize(name));
    if(stat.files)continue;
    assert.ok(!stat.link);
    const data=asar.extractFile(file,path.normalize(name));
    assert.ok(data.equals(fs.readFileSync(path.join(root,name))),name+' differs from source');
    const dest=path.join(dir,name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,data);
    files.add(name);
  }
  for(const name of ['src/live/windows-lan.cjs','src/live/device.cjs','src/live/video.cjs','src/live/vic-stream.cjs',
    'src/radio/world-radio-dma.cjs','src/radio/world-radio.cjs','src/main.cjs'])assert.ok(files.has(name),name);
  for(const name of [...tests,'test/live']){
    fs.cpSync(path.join(root,name),path.join(dir,name),{recursive:true});
  }
  console.log('Verified runtime files before testing:',files.size);
  const run=spawnSync(process.execPath,['--test',...tests],{cwd:dir,stdio:'inherit'});
  if(run.error)throw run.error;
  process.exitCode=run.status??1;
}finally{fs.rmSync(dir,{recursive:true,force:true});}
