'use strict';
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'c64-drag-drop-qa-'));
app.setPath('userData',profile);
app.whenReady().then(()=>{
 const window=new BrowserWindow({width:1440,height:1000,show:false,webPreferences:{nodeIntegration:false,contextIsolation:true}});
 window.loadURL('about:blank');
});
