'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

async function checkCompactDecision(dialog, name, {scrolls=false}={}) {
  const page = dialog.page(), previous = page.viewportSize();
  await page.setViewportSize({width:900,height:570});
  try {
    await dialog.waitFor();
    const layout = await dialog.evaluate((modal, scrolls)=>{
      const card = modal.querySelector('.compact-decision');
      const title = card.querySelector('h2'), body = card.querySelector('.c64-dialog-body'), footer = card.querySelector('.c64-dialog-footer');
      const buttons = [...card.querySelectorAll('button')];
      const css = getComputedStyle, bounds = card.getBoundingClientRect();
      const inside = (r,b)=>r.left>=b.left-1 && r.top>=b.top-1 && r.right<=b.right+1 && r.bottom<=b.bottom+1;
      const hidden = [];
      const walker = document.createTreeWalker(card,NodeFilter.SHOW_TEXT);
      for (let node=walker.nextNode(); node; node=walker.nextNode()) {
        if (!node.textContent.trim()) continue;
        const element=node.parentElement;
        if (scrolls && body.contains(element)) {
          body.scrollTop += element.getBoundingClientRect().top-body.getBoundingClientRect().top-16;
        }
        const range=document.createRange();
        range.selectNodeContents(node);
        const clip=(body.contains(element)?body:card).getBoundingClientRect();
        const rects=[...range.getClientRects()].filter(r=>r.width && r.height);
        if (!rects.length || rects.some(r=>!inside(r,clip) || !element.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))) {
          hidden.push(node.textContent.trim());
        }
      }
      body.scrollTop=0;
      const buttonStyles=buttons.map(button=>{
        const s=css(button);
        return [s.fontFamily,s.fontSize,s.fontWeight,s.lineHeight,s.padding,s.minHeight,s.borderRadius];
      });
      return {
        fits:inside(bounds,{left:0,top:0,right:innerWidth,bottom:innerHeight}),
        hidden, scrolls:body.scrollHeight>body.clientHeight+1, horizontalOverflow:body.scrollWidth>body.clientWidth+1,
        frame:[css(modal).backgroundColor,css(card).borderRadius,css(title).fontSize,css(title).fontWeight,css(title).padding,css(body).padding,css(footer).padding,css(footer).gap],
        buttonStyles, actions:[...footer.querySelectorAll('button')].map(button=>button.getBoundingClientRect().top)
      };
    },scrolls);
    assert.ok(layout.fits,name+' fits the viewport');
    assert.deepEqual(layout.hidden,[],name+' exposes every line of text');
    assert.equal(layout.scrolls,scrolls,name+' scrolls only for long content');
    assert.equal(layout.horizontalOverflow,false,name+' fits all columns');
    assert.deepEqual(layout.frame,['rgba(6, 7, 30, 0.85)','0px','14px','700','12px 16px','16px','16px','8px'],name+' uses the standard frame');
    for (const style of layout.buttonStyles) assert.deepEqual(style,layout.buttonStyles[0],name+' uses matching buttons');
    assert.equal(new Set(layout.actions).size,1,name+' aligns footer actions');
    const output=path.resolve('test/results/compact-decisions');
    await fs.mkdir(output,{recursive:true});
    await page.screenshot({path:path.join(output,name+'.png'),scale:'css'});
    if (scrolls) {
      const region=dialog.getByRole('region'), footer=dialog.locator('.c64-dialog-footer');
      const before=await footer.boundingBox();
      await region.press('End');
      await page.waitForFunction(()=>{
        const body=document.querySelector('dialog:modal .c64-dialog-body');
        return body.scrollTop+body.clientHeight>=body.scrollHeight-1;
      });
      assert.deepEqual(await footer.boundingBox(),before,name+' keeps its actions in place at the last entry');
      await page.screenshot({path:path.join(output,name+'-ende.png'),scale:'css'});
      await region.press('Home');
    }
  } finally {
    await page.setViewportSize(previous);
  }
}

module.exports={checkCompactDecision};
