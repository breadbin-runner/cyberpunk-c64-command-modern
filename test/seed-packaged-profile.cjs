'use strict';
const {app,BrowserWindow,session,protocol}=require('electron'),fs=require('node:fs'),path=require('node:path');
const profile=process.env.PCM_PACKAGE_QA_PROFILE;
if(!profile||!path.isAbsolute(profile))throw Error('Provide an absolute QA profile path');
fs.mkdirSync(profile,{recursive:true});app.setPath('userData',profile);app.setPath('sessionData',profile);
fs.writeFileSync(path.join(profile,'install-counter.json'),JSON.stringify({counted:true}));
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
app.whenReady().then(async()=>{
 const ses=session.fromPartition('persist:c64-command');ses.protocol.handle('app',()=>new Response('<!doctype html><title>QA seed</title>',{headers:{'content-type':'text/html'}}));
 const win=new BrowserWindow({show:false,webPreferences:{session:ses,nodeIntegration:false,contextIsolation:true,sandbox:true}});
 await win.loadURL('app://command/index.html');
 await win.webContents.executeJavaScript(`localStorage.setItem('c64-command-language','de');localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64-command-motion','off');localStorage.setItem('c64tool-ultimate-enabled','false');localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,startPage:'pcm',reducedMotion:true}));`);
 ses.flushStorageData();app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
