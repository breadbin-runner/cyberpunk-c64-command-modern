'use strict';
// Separate, persistent development profile. Never load the installed app profile.
const {app,BrowserWindow,session}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const results=path.resolve(__dirname,'../test/results');
fs.mkdirSync(results,{recursive:true});
const profile=process.env.PCM_LOCAL_HEADLESS==='1'?fs.mkdtempSync(path.join(results,'pcm-local-qa-')):path.join(results,'pcm-local-profile');
fs.mkdirSync(profile,{recursive:true});
app.setPath('userData',profile);app.setPath('sessionData',profile);
app.setName('C64 Command Audio Studio Test');
const {createDesktopWindow,setMenu,applyAboutPanel,APP_URL}=require('../src/main.cjs');
const i18n=require('../src/i18n/runtime.cjs');
const partition='persist:pcm-local';
let mainWindow;
app.whenReady().then(async()=>{
  const ses=session.fromPartition(partition);
  // Seed the origin before loading any app scripts or device services.
  await ses.protocol.handle('app',()=>new Response('<!doctype html><title>Audio Studio</title>',{headers:{'Content-Type':'text/html','Content-Security-Policy':"default-src 'none'"}}));
  const seed=new BrowserWindow({show:false,webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false}});
  try{
    await seed.loadURL(APP_URL);
    const language=await seed.webContents.executeJavaScript(`(()=>{
      if(!localStorage.getItem('pcm-local-initialized')){
        localStorage.setItem('c64-command-language','de');
        localStorage.setItem('c64-command-setup-done','1');
        localStorage.setItem('c64-command-motion','off');
        localStorage.setItem('c64tool-ultimate-enabled','false');
        localStorage.setItem('c64-command-preferences',JSON.stringify({autoConnect:false,startPage:'pcm',reducedMotion:true}));
        localStorage.setItem('pcm-local-initialized','1');
      }
      return localStorage.getItem('c64-command-language')||'de';
    })()`);
    i18n.setLanguage(language);applyAboutPanel(language);
    ses.protocol.unhandle('app');
    setMenu();mainWindow=createDesktopWindow({partition,show:process.env.PCM_LOCAL_HEADLESS!=='1'});
    mainWindow.on('closed',()=>app.quit());
  }finally{seed.destroy();}
}).catch(error=>{console.error(error);app.exit(1);});
