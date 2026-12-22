'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const i18n=require('../src/i18n/runtime.cjs');
test('Both catalogs have identical keys and preserve all interpolation parameters',()=>{
 const {en,de}=i18n.catalog;assert.deepEqual(Object.keys(en).sort(),Object.keys(de).sort());assert.ok(Object.keys(en).length>600);
 for(const key of Object.keys(en)){assert.ok(de[key].trim());assert.deepEqual((en[key].match(/\{\d+\}/g)||[]).sort(),(de[key].match(/\{\d+\}/g)||[]).sort(),en[key]);}
});
test('Translation covers dynamic errors, settings, LED labels and file names without changing data',()=>{
 i18n.setLanguage('de');assert.equal(i18n.text('Fixed Color'),'Feste Farbe');assert.equal(i18n.text('Settings'),'Einstellungen');
 assert.equal(i18n.text('Enter a direct HTTP or HTTPS stream URL.'),'Eine direkte HTTP- oder HTTPS-Streamadresse angeben.');
 assert.equal(i18n.text('Save to computer'),'Auf diesem Computer speichern');
 assert.equal(i18n.text('Prepare local files'),'Lokale Dateien bereitlegen');
 assert.equal(i18n.text('Download failed: Request cancelled.'),'Download fehlgeschlagen: Anfrage abgebrochen.');
 assert.equal(i18n.text('"Save" deleted.'),'„Save“ gelöscht.');assert.equal(i18n.text('Grüße.d64'),'Grüße.d64');
 i18n.setLanguage('en');assert.equal(i18n.text('Settings'),'Settings');
});
test('Build keeps original option values and uses presentation-only translation',()=>{
 const source=fs.readFileSync(require.resolve('../dist/adapted-source.jsx'),'utf8');
 assert.match(source,/<option key=\{(\w+)\} value=\{\1\}>\{CommandI18n\.text\(\1\)\}<\/option>/);
 assert.ok(!source.includes('CommandI18n.text(C64_STYLES)'));
 // The ZIP-drop controller legitimately observes geometry/modal changes. The
 // translation pipeline itself must never observe and rewrite the DOM.
 for(const module of ['../scripts/localize.cjs','../src/i18n/runtime.cjs'])
  assert.ok(!fs.readFileSync(require.resolve(module),'utf8').includes('MutationObserver'));
 assert.ok(!/Mac files|from the Mac|FROM MAC/.test(source),'cross-platform UI must not call local files Mac files');
});
test('Native menus follow the application locale',()=>{
 let captured;const fakeApp={name:'Cyberpunk C64 Command'};
 const code=fs.readFileSync(require.resolve('../src/main.cjs'),'utf8');
 const box={module:{exports:{}},require:p=>p==='electron'?{app:fakeApp,protocol:{registerSchemesAsPrivileged(){}},Menu:{buildFromTemplate:t=>t,setApplicationMenu:t=>captured=t}}:p==='./i18n/runtime.cjs'?i18n:p==='./services.cjs'?{}:p==='./files/file-transfers.cjs'?{}:require(p.startsWith('./')?require('node:path').join(__dirname,'../src',p):p),process:{platform:'darwin'},WeakSet,Map,Set};
 vm.runInNewContext(code,box);i18n.setLanguage('de');box.module.exports.setMenu();assert.ok(captured.some(m=>m.label==='Datei'));assert.ok(captured.some(m=>m.label==='Darstellung'));assert.ok(captured.find(m=>m.label==='Bearbeiten').submenu.some(m=>m.label==='Kopieren'));
 const macAbout=captured[0].submenu.find(item=>item.id==='app-about');
 assert.equal(macAbout.label,'Über diese App');assert.equal(typeof macAbout.click,'function');assert.equal(macAbout.role,undefined);
 const settings=captured[0].submenu.find(item=>item.accelerator==='CmdOrCtrl+,');assert.ok(settings);assert.match(settings.label,/Einstellungen/);
 const navigation=require('../src/navigation.cjs').NAVIGATION;
 const menu=captured.find(item=>item.label==='Arbeitsbereiche').submenu;
 assert.deepEqual(Array.from(menu,item=>[item.label,item.accelerator||null]),navigation.map(item=>[item.de,item.shortcut?'CmdOrCtrl+'+item.shortcut:null]));
 assert.ok(captured.find(m=>m.label==='Darstellung').submenu.some(m=>m.label==='Themeeditor …'),'the design editor menu entry is not translated');
 assert.ok(!captured.find(m=>m.label==='Darstellung').submenu.some(m=>m.label==='Entwicklerwerkzeuge'));
 assert.ok(!captured.flatMap(m=>m.submenu||[]).some(m=>m.accelerator==='Alt+CmdOrCtrl+I')); 
 i18n.setLanguage('en');box.module.exports.setMenu();assert.ok(captured.some(m=>m.label==='File'));
 assert.ok(captured.find(m=>m.label==='File').submenu.some(m=>m.label==='Repair network access…'));
 box.process.platform='win32';box.module.exports.setMenu();
 assert.ok(captured.find(m=>m.label==='Help').submenu.some(item=>item.id==='app-about'&&item.label==='About this app'));
 assert.ok(!captured.find(m=>m.label==='File').submenu.some(m=>m.label==='Repair network access…'),
  'Windows must not offer the macOS privacy settings link');
 box.process.platform='linux';box.module.exports.setMenu();
 assert.deepEqual(Array.from(captured.find(m=>m.label==='Help').submenu,item=>item.label),['Check for updates…','About this app']);
});
