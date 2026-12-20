'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../src/device/light-studio-controller.js'),'utf8');
const items={mode:'LedStrip Mode',music:'LedStrip Auto SID Mode',brightness:'Strip Intensity',color:'Fixed Color'};
const {parseLightFields,unsupportedLightField,lightZoneMatches}=vm.runInNewContext(
  source+'\n;({parseLightFields,unsupportedLightField,lightZoneMatches})',{LED_ITEMS:items});

test('read capabilities retain firmware choice spellings, limits and zero, and omit missing fields',()=>{
  const result=parseLightFields({'LedStrip Mode':'Fixed Color','Strip Intensity':{current:0,min:0,max:15},'Fixed Color':{value:'Cyan'}},{
    'LedStrip Mode':{values:['Off','Fixed Color']},'Fixed Color':{values:['Cyan','Blue']}
  });
  assert.equal(result.values.brightness,0);
  assert.equal(result.values.music,undefined);
  assert.deepEqual(Array.from(result.choices.color),['Cyan','Blue']);
  assert.deepEqual({...result.range.brightness},{min:0,max:15});
  for(const [key,value] of Object.entries({mode:'Rainbow',music:'Enabled',brightness:16,color:'Purple'})){
    assert.equal(unsupportedLightField(result,{[key]:value}),key);
  }
  assert.equal(unsupportedLightField(result,{mode:'Fixed Color',color:'Cyan',brightness:15}),undefined);
});

test('a lighting scene matches confirmed values only and ignores settings outside the scene',()=>{
  const zone={...parseLightFields({'LedStrip Mode':'Fixed Color','Strip Intensity':'12','Fixed Color':'Cyan'},{}),ready:true};
  const scene={mode:'Fixed Color',brightness:12};
  assert.ok(lightZoneMatches(zone,scene));
  assert.equal(lightZoneMatches({...zone,ready:false},scene),false);
  assert.equal(lightZoneMatches(zone,{...scene,brightness:13}),false);
  assert.equal(lightZoneMatches(zone,{...scene,music:'Enabled'}),false);
});
