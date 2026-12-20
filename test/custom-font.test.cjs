'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFontStore,validateFont,MAX_BYTES}=require('../src/design/custom-font.cjs');

test('only permitted font signatures and size are accepted',()=>{
  const fake=Buffer.concat([Buffer.from('00010000','hex'),Buffer.alloc(20)]);
  assert.doesNotThrow(()=>validateFont('sample.ttf',fake));
  for(const [name,data] of [['image.ttf',Buffer.from('89504e470000000000000000','hex')],['font.png',fake],['huge.ttf',Buffer.alloc(MAX_BYTES+1)]])assert.throws(()=>validateFont(name,data));
});

test('valid font is copied, persisted and reset; missing data falls back',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'c64-font-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const source=path.join(__dirname,'../assets/Command-Latin.woff2'),store=createFontStore(dir);
  const selected=store.choose(source);assert.match(selected.url,/^data:font\/woff2;base64,/);
  assert.equal(createFontStore(dir).read().url,selected.url);
  const invalid=path.join(dir,'fake.ttf');fs.writeFileSync(invalid,Buffer.from('89504e470000000000000000','hex'));
  assert.throws(()=>store.choose(invalid));assert.equal(store.read().url,selected.url);
  fs.unlinkSync(path.join(dir,'fonts','custom-font'));assert.equal(store.read(),null);
  store.choose(source);store.reset();assert.equal(store.read(),null);assert.ok(fs.existsSync(source));
});
test('a real TrueType font is accepted', {skip:!fs.existsSync('/System/Library/Fonts/Supplemental/Arial.ttf')}, t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'c64-font-ttf-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  assert.match(createFontStore(dir).choose('/System/Library/Fonts/Supplemental/Arial.ttf').url,/^data:font\/ttf;base64,/);
});
