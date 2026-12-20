'use strict';
const {app,BrowserWindow}=require('electron'),fs=require('fs'),path=require('path');
const base=__dirname,profile=path.join(base,'results','qa-profile-'+Date.now());fs.mkdirSync(profile,{recursive:true});
app.setPath('userData',profile);app.setPath('sessionData',profile);
app.commandLine.appendSwitch('remote-debugging-port','0');
app.commandLine.appendSwitch('remote-debugging-address','127.0.0.1');
app.setName('C64 Branding 3.3.1 QA');
const log=path.join(base,'results','qa-console.txt');fs.writeFileSync(log,'');
for(const name of ['log','error']){const original=console[name];console[name]=(...args)=>{fs.appendFileSync(log,args.map(String).join(' ')+'\n');original(...args);};}
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1440,height:1000,show:true,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 await win.loadURL('about:blank');
 const marker=path.join(profile,'DevToolsActivePort');
 for(let i=0;i<100&&!fs.existsSync(marker);i++)await new Promise(r=>setTimeout(r,50));
 process.env.COMMAND_ELECTRON_CDP='http://127.0.0.1:'+fs.readFileSync(marker,'utf8').split('\n')[0];
 const report=path.join(base,'results/ui-3.3.1/report.json');
 fs.rmSync(report,{force:true});
 require(path.join(base,'ui-review.cjs'));
 const timer=setInterval(()=>{if(fs.existsSync(report)){clearInterval(timer);setTimeout(()=>app.quit(),1500);}},1000);
 setTimeout(()=>app.quit(),600000).unref();
});
app.on('window-all-closed',()=>app.quit());
