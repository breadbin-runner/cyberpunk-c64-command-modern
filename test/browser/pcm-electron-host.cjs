'use strict';
const {app,BrowserWindow}=require('electron');
const path=require('node:path');
app.setPath('userData',path.resolve(__dirname,'../results/pcm-studio/electron-profile'));
app.whenReady().then(()=>{const window=new BrowserWindow({width:1382,height:1040,show:false,webPreferences:{nodeIntegration:false,contextIsolation:true}});window.loadURL('about:blank');});
