'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { LiveKeyboard } = require('../src/device/live-keyboard.cjs');

const keyEvent = (inputs, transition) => ({ kind: 'keyboard', inputs, transition });

function fixture() {
  const events = [];
  return {
    events,
    keyboard: new LiveKeyboard(),
    target: {
      origin: 'http://127.0.0.1',
      async checkKeyboard() {},
      async keyboardEvents(batch) { events.push(...batch); },
    },
  };
}

test('shared C64 modifiers remain held until their last Mac key is released', async () => {
  const { keyboard, target, events } = fixture();
  const id = await keyboard.start(target);
  await Promise.all([
    keyboard.input(id, 'Digit2', ['left_shift', '2']),
    keyboard.input(id, 'Digit8', ['left_shift', '8']),
    keyboard.input(id, 'Digit2', []),
    keyboard.input(id, 'Digit8', []),
  ]);
  await keyboard.stop(id);
  assert.deepEqual(events, [
    keyEvent(['left_shift', '2'], 'press'), keyEvent(['8'], 'press'),
    keyEvent(['2'], 'release'), keyEvent(['left_shift', '8'], 'release'),
  ]);
});

test('closing a session releases its own keys, drops queued presses and ignores stale key-up events', async () => {
  const { keyboard, target, events } = fixture();
  const first = await keyboard.start(target);
  await keyboard.input(first, 'KeyA', ['a']);
  const pending = keyboard.input(first, 'KeyB', ['b']);
  await Promise.all([pending, keyboard.stop(first)]);
  const second = await keyboard.start(target);
  await keyboard.input(first, 'KeyA', []);
  await keyboard.input(second, 'cap:restore', ['restore']);
  await keyboard.stop(second);
  assert.deepEqual(events, [
    keyEvent(['a'], 'press'), keyEvent(['a'], 'release'), keyEvent(['restore'], 'tap'),
  ]);
});

test('an unconfirmed release is retried when the same Ultimate is reachable again', async () => {
  const { keyboard, target, events } = fixture();
  const id = await keyboard.start(target);
  await keyboard.input(id, 'KeyA', ['a']);
  const original = target.keyboardEvents;
  target.keyboardEvents = async () => { throw Error('Verbindung unterbrochen'); };
  await assert.rejects(keyboard.stop(id), /Loslassen.*nicht bestätigt/);
  await keyboard.retry({
    ...target, origin: 'http://127.0.0.2',
    keyboardEvents() { assert.fail('A different device must not receive the release'); },
  });
  target.keyboardEvents = original;
  await keyboard.retry(target);
  assert.deepEqual(events, [keyEvent(['a'], 'press'), keyEvent(['a'], 'release')]);
});

test('Mac character mapping follows the C64 key combinations for BASIC', async () => {
  const { c64Keys } = await import('../src/ui/c64-keys.mjs');
  assert.deepEqual(c64Keys({ key: '"' }), ['left_shift', '2']);
  assert.deepEqual(c64Keys({ key: '?', code: 'Minus' }), ['left_shift', 'slash']);
  assert.deepEqual(c64Keys({ key: '@', code: 'KeyL', altKey: true }), ['at']);
  assert.deepEqual(c64Keys({ key: '+', shiftKey: true }), ['plus']);
  assert.deepEqual(c64Keys({ key: 'y', code: 'KeyZ' }), ['y']);
  assert.deepEqual(c64Keys({ key: 'F2' }), ['left_shift', 'f1']);
  assert.deepEqual(c64Keys({ key: 'A', shiftKey: true }), ['left_shift', 'a']);
  assert.deepEqual(c64Keys({ key: '↑' }), ['arrow_up']);
  assert.deepEqual(c64Keys({ key: '←' }), ['arrow_left']);
  assert.equal(c64Keys({ key: 'w', metaKey: true }), null);
});

test('cursor keys use the shift side recognised by SIDPLAY64 and release both keys', async () => {
  const { c64Keys } = await import('../src/ui/c64-keys.mjs');
  const { keyboard, target, events } = fixture();
  const id = await keyboard.start(target);
  const expected = [];
  for (const [key, inputs] of [
    ['ArrowUp', ['right_shift', 'cursor_up_down']],
    ['ArrowDown', ['cursor_up_down']],
    ['ArrowLeft', ['right_shift', 'cursor_left_right']],
    ['ArrowRight', ['cursor_left_right']],
  ]) {
    await keyboard.input(id, key, c64Keys({ key }));
    await keyboard.input(id, key, []);
    expected.push(keyEvent(inputs, 'press'), keyEvent(inputs, 'release'));
  }
  await keyboard.stop(id);
  assert.deepEqual(events, expected);
});

test('one radio cursor press uses one tap while normal keyboard input can still be held',async()=>{
  const {keyboard,target,events}=fixture();
  const id=await keyboard.start(target);
  const right=['cursor_left_right'],left=['right_shift',...right],legacy=['left_shift',...right];
  for(const keys of [right,left,legacy]){
    await keyboard.input(id,'arrow',keys,true);
    await keyboard.input(id,'arrow',[]);
  }
  await keyboard.input(id,'arrow',right);
  await keyboard.input(id,'arrow',[]);
  await keyboard.stop(id);
  assert.deepEqual(events,[keyEvent(right,'tap'),keyEvent(left,'tap'),keyEvent(legacy,'tap'),keyEvent(right,'press'),keyEvent(right,'release')]);
});
