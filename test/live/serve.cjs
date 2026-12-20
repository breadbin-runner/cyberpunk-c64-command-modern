'use strict';
const fs=require('node:fs'),path=require('node:path');
async function serveLabApp(page) {
  const root=fs.realpathSync('dist')+path.sep;
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!=='https://cyberpunk.test' || route.request().method()!=='GET') return route.abort();
    try {
      const file=fs.realpathSync(path.resolve(root,'.'+decodeURIComponent(u.pathname)));
      if(!file.startsWith(root) || !fs.statSync(file).isFile()) return route.abort();
      await route.fulfill({path:file});
    } catch {await route.abort().catch(()=>{});}
  });
}
module.exports={serveLabApp};
