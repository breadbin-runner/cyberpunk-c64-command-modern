'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sendIndexProgress}=require('../src/files/window-progress.cjs');
test('index cancellation after window destruction does not send to destroyed contents',()=>{
 let sends=0;const win={isDestroyed:()=>true},contents={isDestroyed:()=>true,send(){sends++;throw Error('Object has been destroyed');}};
 assert.equal(sendIndexProgress(win,contents,{phase:'cancelled'}),false);assert.equal(sends,0);
});
test('live window receives progress and unrelated send failures are not hidden',()=>{
 const win={isDestroyed:()=>false},sent=[];const contents={isDestroyed:()=>false,send:(...args)=>sent.push(args)};
 assert.equal(sendIndexProgress(win,contents,{phase:'scanning'}),true);assert.equal(sent[0][1].phase,'scanning');
 contents.send=()=>{throw Error('other failure');};assert.throws(()=>sendIndexProgress(win,contents,{}),/other failure/);
});
