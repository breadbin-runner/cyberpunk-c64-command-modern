'use strict';
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {chromium}=require('playwright');

async function launchPackaged(executable, profile) {
  const child=spawn(executable,['--inspect=127.0.0.1:0','--remote-debugging-port=0','--use-mock-keychain','--user-data-dir='+profile],{stdio:['ignore','ignore','pipe']});
  let browser,inspector;
  const pending=new Map();
  try {
    const endpoints=await new Promise((resolve,reject)=>{
      let log='';
      const limit=setTimeout(()=>reject(Error('Packaged application did not expose its test endpoints')),25000);
      function finish(fn,val){clearTimeout(limit);child.stderr.off('data',listen);child.off('exit',exit);fn(val);}
      function exit(code){finish(reject,Error('Packaged application exited: '+code));}
      function listen(data){
        log=(log+data.toString()).slice(-10000);
        const main=log.match(/Debugger listening on (ws:\/\/127\.0\.0\.1:\d+\/[\w-]+)/);
        const renderer=log.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+)/);
        if(main&&renderer)finish(resolve,{main:main[1],renderer:renderer[1]});
      }
      child.stderr.on('data',listen);child.once('exit',exit);
    });
    inspector=new WebSocket(endpoints.main);
    await once(inspector,'open');
    let seq=0;
    inspector.onmessage=({data})=>{
      const reply=JSON.parse(data),wait=pending.get(reply.id);if(!wait)return;
      pending.delete(reply.id);
      const error=reply.error?.message||reply.result?.exceptionDetails?.exception?.description;
      if(error)wait.reject(Error(error));else wait.resolve(reply.result.result.value);
    };
    browser=await chromium.connectOverCDP(endpoints.renderer);
    const firstWindow=async()=>{
      const context=browser.contexts()[0];
      return context.pages().find(p=>p.url().startsWith('app:'))||context.pages()[0]||await context.waitForEvent('page',{timeout:25000});
    };
    return {
      firstWindow,
      evaluate(fn,arg){
        const expression='('+fn.toString()+')(process.getBuiltinModule("module").createRequire(process.resourcesPath + "/app.asar/package.json")("electron"),'+(JSON.stringify(arg)??'undefined')+')';
        return new Promise((resolve,reject)=>{
          const id=++seq;pending.set(id,{resolve,reject});inspector.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression,returnByValue:true,awaitPromise:true}}));
        });
      },
      async close(){
        if(child.exitCode===null&&child.signalCode===null){
          const exited=once(child,'exit');
          const timeout=setTimeout(()=>child.kill('SIGKILL'),5000);
          try{
            const id=++seq;
            inspector.send(JSON.stringify({id,method:'Runtime.evaluate',params:{expression:'process.getBuiltinModule("module").createRequire(process.resourcesPath + "/app.asar/package.json")("electron").app.exit(0)'}}));
            await exited;
          }finally{clearTimeout(timeout);}
        }
        inspector.close();
        await browser.close();
      }
    };
  }catch(error){inspector?.close();await browser?.close();if(child.exitCode===null)child.kill('SIGKILL');throw error;}
}
module.exports={launchPackaged};
