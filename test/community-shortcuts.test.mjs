import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validShortcut,defaultShortcuts,usesControl} from '../src/ui/disk-shortcuts.mjs';

test('disk shortcuts cannot steal numbered navigation or function keys',()=>{
  const primary=usesControl?'Control':'Meta';
  for(let n=1;n<=9;n++)assert.equal(validShortcut(`${primary}+Digit${n}`),false);
  for(const key of ['F1','F12','Meta+F8'])assert.equal(validShortcut(key),false);
  assert.equal(validShortcut(defaultShortcuts.previous),true);
  assert.equal(validShortcut(defaultShortcuts.next),true);
});
