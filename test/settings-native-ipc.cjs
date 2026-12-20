'use strict';
const {app,clipboard}=require('electron');const path=require('node:path');const fs=require('node:fs');const os=require('node:os');const assert=require('node:assert/strict');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'c64-settings-qa-'));app.setPath('userData',profile);app.setPath('sessionData',profile);
let captured='';clipboard.writeText=text=>{captured=text;};
const {createDesktopWindow}=require('../src/main.cjs');
(async()=>{await app.whenReady();const win=createDesktopWindow({show:false,persistBounds:false,partition:`qa-settings-${Date.now()}`});await new Promise((resolve,reject)=>{if(!win.webContents.isLoading())return resolve();win.webContents.once('did-finish-load',resolve);win.webContents.once('did-fail-load',(_e,code,description)=>reject(Error(`${code} ${description}`)));});
const ok=await win.webContents.executeJavaScript("window.c64Desktop.copyConnectionStatus('OFFLINE','OFFLINE')");assert.equal(ok,true);assert.match(captured,/Ultimate: OFFLINE\nFTP: OFFLINE/);assert.doesNotMatch(captured,/192\.168|password/i);
const rejected=await win.webContents.executeJavaScript("window.c64Desktop.copyConnectionStatus('OFFLINE','secret')");assert.equal(rejected,false);console.log('PASS offline connection status IPC, without using the system clipboard');win.destroy();app.quit();})().catch(e=>{console.error(e);app.exit(1);});
