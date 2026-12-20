'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const {createUpdateAction}=require('../src/updates.cjs');
test('Windows help menu uses German text, does not check on startup and disables duplicate checks', async()=>{
  let template, checks=0, finish;
  const waiting=new Promise(resolve=>{finish=resolve;});
  const i18n=require('../src/i18n/runtime.cjs');i18n.setLanguage('de');
  const electron={app:{getVersion:()=> '3.12.1'},protocol:{registerSchemesAsPrivileged(){}},
    Menu:{buildFromTemplate:t=>t,setApplicationMenu:t=>{template=t;}},dialog:{showMessageBox:async()=>({response:0})},shell:{openExternal:async()=>{}}};
  const entry={exports:{}};
  const fakeRequire=name=>name==='electron'?electron:name==='./i18n/runtime.cjs'?i18n:name==='./navigation.cjs'?require('../src/navigation.cjs'):name==='./updates.cjs'?{
    createUpdateAction:options=>createUpdateAction({...options,check:async()=>{checks++;await waiting;return {status:'current',currentVersion:'3.12.1',betaChannel:false};}})
  }:name.startsWith('./')?{}:require(name);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8'),
    {require:fakeRequire,module:entry,__dirname:path.join(__dirname,'../src'),process:{platform:'win32'}});
  entry.exports.setMenu();assert.equal(checks,0);
  const help=()=>template.find(item=>item.label==='Hilfe');assert.ok(help());
  assert.equal(help().submenu[0].label,'Nach Updates suchen…');help().submenu[0].click();
  assert.equal(checks,1);assert.equal(help().submenu[0].enabled,false);assert.equal(help().submenu[0].label,'Suche nach Updates…');
  finish();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(help().submenu[0].enabled,true);i18n.setLanguage('en');
});
for(const locale of ['de-DE','en-US'])test('packaged app refuses to start while installation recovery is pending '+locale, async()=>{
  let quit=false, shown=false, checkedPath;
  const entry={exports:{}};
  const electron={app:{isPackaged:true,getLocale:()=>locale,getPath:()=> '/test/app/Cyberpunk C64 Command.exe',whenReady:()=>Promise.resolve(),quit:()=>{quit=true;}},
    protocol:{registerSchemesAsPrivileged(){}},dialog:{showErrorBox:(title,message)=>{shown={title,message};}}};
  const fakeRequire=name=>name==='electron'?electron:name==='node:fs'?{existsSync:p=>{checkedPath=p;return true;}}:
    name==='./i18n/runtime.cjs'?require('../src/i18n/runtime.cjs'):name.startsWith('./')?{}:require(name);
  fakeRequire.main=entry;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8'),
    {require:fakeRequire,module:entry,__dirname:path.join(__dirname,'../src'),process:{platform:'win32'}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(checkedPath,'/test/app.update-backup/journal.json');assert.ok(quit&&shown);
  assert.equal(shown.title,'Installation / Update');
  assert.match(shown.message,locale==='de-DE'?/^Bitte das Setup/:/^Rerun setup/);
});
