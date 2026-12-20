'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {releaseCandidate,checkForUpdates,RELEASES_URL}=require('../src/updates.cjs');
const {createMacUpdateAction}=require('../src/macos/macos-updates.cjs');
function release(version,asset='macOS-Apple-Silicon.zip') {const tag=`v${version}`,name=`Cyberpunk-C64-Command-${version}-${asset}`;return {tag_name:tag,prerelease:version.includes('-'),draft:false,published_at:'2026-10-28T00:00:00Z',body:'Changes',assets:[{name,state:'uploaded',size:100,browser_download_url:`${RELEASES_URL}/download/${tag}/${name}`}]};}
const fetchList=items=>async()=>new Response(JSON.stringify(items));
test('Apple Silicon updates require a matching published asset and respect channels',async()=>{
 const r=release('3.12.4');assert.ok(releaseCandidate(r,false,'mac-arm64').downloadURL.endsWith('macOS-Apple-Silicon.zip'));assert.equal(releaseCandidate(r,false,'windows'),null);
 const modern=release('3.22.0');modern.assets[0].name=modern.assets[0].name.replace('Command-3','Command-Modern-3');modern.assets[0].browser_download_url=modern.assets[0].browser_download_url.replace('Command-3','Command-Modern-3');assert.ok(releaseCandidate(modern,false,'mac-arm64').downloadURL.endsWith(modern.assets[0].name));
 assert.equal(releaseCandidate(release('3.12.4','macOS-Intel.zip'),false,'mac-arm64'),null);
 const evil=release('3.12.4');evil.assets[0].browser_download_url='https://evil.example/file.zip';assert.equal(releaseCandidate(evil,false,'mac-arm64'),null);
 const results=[release('3.12.5-beta.1'),release('3.12.4'),release('3.12.6','macOS-Intel.zip')];
 assert.equal((await checkForUpdates('3.12.3',{fetch:fetchList(results),platform:'mac-arm64'})).latest.version,'3.12.4');
 assert.equal((await checkForUpdates('3.12.3-beta.1',{fetch:fetchList(results),platform:'mac-arm64'})).latest.version,'3.12.5-beta.1');
 assert.equal((await checkForUpdates('3.12.3',{fetch:fetchList([release('3.12.4','macOS-Intel.zip')]),platform:'mac-arm64'})).status,'no-release');
});
test('dialog opens only the selected matching download or release notes',async()=>{
 for(const response of [0,1,2]){const opened=[],boxes=[];const latest=releaseCandidate(release('3.12.4'),true,'mac-arm64');const action=createMacUpdateAction({app:{getVersion:()=> '3.12.3'},language:()=> 'de',dialog:{showMessageBox:async options=>{boxes.push(options);return {response};}},shell:{openExternal:async url=>opened.push(url)},check:async()=>({status:'available',betaChannel:false,currentVersion:'3.12.3',latest})});await action();assert.match(boxes[0].detail,/ZIP entpacken/);assert.deepEqual(opened,response===2?[]:[response===0?latest.downloadURL:latest.releaseURL]);}
});
test('offline errors are shown and repeated clicks share one check',async()=>{let done,count=0;const gate=new Promise(r=>done=r),busy=[],boxes=[];const action=createMacUpdateAction({app:{getVersion:()=> '3.12.3'},language:()=> 'de',onBusy:v=>busy.push(v),dialog:{showMessageBox:async box=>{boxes.push(box);return {response:0};}},shell:{},check:async()=>{count++;await gate;throw Error('offline');}});const a=action(),b=action();assert.equal(a,b);done();await a;assert.equal(count,1);assert.deepEqual(busy,[true,false]);assert.equal(boxes[0].type,'warning');});
test('native update menu appears for Apple Silicon and Windows, not Intel Mac',()=>{
 let template;const electron={app:{name:'test'},protocol:{registerSchemesAsPrivileged(){}},Menu:{buildFromTemplate:t=>t,setApplicationMenu:t=>{template=t;}}};const i18n=require('../src/i18n/runtime.cjs');i18n.setLanguage('en');const entry={exports:{}};const fakeRequire=name=>name==='electron'?electron:name==='./i18n/runtime.cjs'?i18n:name==='./navigation.cjs'?require('../src/navigation.cjs'):name.startsWith('./')?{}:require(name);const processInfo={platform:'darwin',arch:'arm64'};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/main.cjs'),'utf8'),{require:fakeRequire,module:entry,__dirname:path.join(__dirname,'../src'),process:processInfo});
 entry.exports.setMenu();assert.equal(template.find(item=>item.label==='Help').submenu[0].label,'Check for updates…');processInfo.arch='x64';entry.exports.setMenu();assert.equal(template.some(item=>item.label==='Help'),false);processInfo.platform='win32';entry.exports.setMenu();assert.equal(template.find(item=>item.label==='Help').submenu[0].label,'Check for updates…');
});
