'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {NAVIGATION}=require('../src/navigation.cjs');
test('stable navigation uses nine unique number shortcuts and leaves Light Studio unassigned',()=>{
  assert.deepEqual(NAVIGATION.map(p=>[p.id,p.shortcut]),[
    ['home','1'],['files','2'],['flip','3'],['disk','6'],['hvsc','4'],['remote','5'],['transfers','7'],['pcm','8'],['radio','9'],['light',null]]);
  assert.deepEqual(NAVIGATION.filter(p=>p.tool).map(p=>p.id),['flip','disk','hvsc','transfers','pcm','radio','light']);
});

test('Disk Workbench follows Disk Flip in the header and the design editor',()=>{
  const {DESIGN_NAV_ORDER}=require('../src/design/design-tokens.cjs');
  assert.deepEqual(NAVIGATION.filter(p=>p.primary).map(p=>p.id),['home','files','flip','disk','hvsc','remote']);
  assert.deepEqual(NAVIGATION.map(p=>p.id==='home'?'media':p.id),DESIGN_NAV_ORDER);
});
