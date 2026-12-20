'use strict';
// C64 Ultimate 1.2.1, Commodore menu. The screen is 1,000 characters
// followed by 1,000 colour bytes. Never use a fixed number of key presses.
// GET configs/WiFi settings exposes DHCP and static addresses only on 1.2.1.
// Only explicit pause/recovery may navigate. The LAN path leaves even an
// already open menu untouched. Refuse unfamiliar pages rather than guessing.
const { setTimeout: pause } = require('node:timers/promises');
const invalid = () => Error('Zustand nicht bestätigt. Unbekannte oder veränderte Ultimate-Menüansicht.');
function decode(raw) {
  if (raw.length !== 2000) throw invalid();
  const lines = Array.from({ length: 25 }, (_, row) => Buffer.from(raw.subarray(row * 40, row * 40 + 40)));
  const text = lines.map(row =>
    row
      .map(c => c & 127)
      .toString('ascii')
      .replace(/[\x00-\x1f]/g, ' ')
      .trim()
  );
  const cursor = [];
  const inner = lines.slice(3, 23);
  for (const [index, line] of inner.entries()) {
    if (line.subarray(1, 39).every(c => c & 128)) cursor.push(index + 3);
  }
  const current = cursor.length === 1 ? cursor[0] : -1;
  const screen =
    text[0].includes('COMMODORE 64') &&
    text[1].includes('ULTIMATE') &&
    text[24].includes('F7=Help') &&
    lines[2][0] === 7 &&
    lines[2][39] === 9 &&
    lines[23][0] === 14 &&
    lines[23][39] === 15 &&
    inner.every(
      row =>
        row[0] === 4 &&
        row[39] === 4 &&
        !row.subarray(1, 39).some(c => [1, 3, 5, 6, 7, 9, 14, 15].includes(c & 127))
    );
  const standard = screen && text[24].includes('<-Back') && text[24].includes('WASD=Nav');
  const index = label => text.indexOf(label);
  const browser = index('DISK FILE BROWSER'),
    settings = index('WI-FI NETWORK SETUP');
  const home =
    standard &&
    browser === 3 &&
    settings > browser &&
    index('WIRED NETWORK SETUP') === settings - 1 &&
    index('VIDEO SETUP') > browser &&
    index('AUDIO SETUP') > browser &&
    index('SYSTEM INFORMATION') > settings;
  const enabled = index('Enable'),
    disabled = index('Disable');
  const verified =
    standard &&
    enabled === 3 &&
    disabled === enabled + 1 &&
    index('Disconnect') === enabled + 2 &&
    index('Select AP from list') === enabled + 4 &&
    index('Forget APs') === enabled + 6 &&
    text[11].startsWith('Use DHCP');
  const files = screen && text[24].startsWith('/') && text[24].endsWith('F7=Help');
  const kind = verified ? 'wifi' : home ? 'home' : files ? 'files' : 'unknown';
  const status = verified && text[17].startsWith('Status') ? [text[17]] : [];
  // The path never leaves the navigation guard. A file is never activated.
  const flashChoice =
    kind === 'unknown' &&
    text[0].includes('COMMODORE 64') &&
    text[1].includes('ULTIMATE') &&
    enabled === 3 &&
    disabled === 4 &&
    index('Disconnect') === 5 &&
    index('Select AP from list') === 7 &&
    text[11].includes('Save changes to Flash?') &&
    /\bYes\s+No\b/.test(text[13]);
  return {
    kind,
    current,
    browser,
    settings,
    enabled,
    disabled,
    verified,
    status,
    flashChoice,
    link: status.some(line => /^Status\s+Link Up$/.test(line)),
    off: status.some(line => /^Status\s+Disabled$/.test(line)),
    path: files ? text[24] : '',
  };
}
async function snapshot(d) {
  const res = await d.read('machine:menu_screen');
  if (res.status !== 200) throw invalid();
  return decode(res.body);
}
function same(a, b) {
  return a.kind === b.kind && a.current === b.current && a.path === b.path;
}
async function move(d, kind, row, stopped = () => false) {
  const seen = new Set();
  for (let i = 0; i < 21; i++) {
    const s = await snapshot(d);
    if (stopped()) throw Error('Abbruch');
    if (s.kind !== kind || s.current < 3 || row < 3 || row > 22 || seen.has(s.current)) throw invalid();
    if (s.current === row) return s;
    seen.add(s.current);
    const down = s.current < row;
    await d.key(down ? 'down' : 'up');
    const next = await waitFor(d, n => n.kind === kind && n.current >= 3 && n.current !== s.current);
    if (
      down ? next.current > row || next.current < s.current : next.current < row || next.current > s.current
    )
      throw invalid();
  }
  throw invalid();
}
async function waitFor(d, match) {
  for (let i = 0; i < 9; i++) {
    await pause(i === 0 ? 105 : 75);
    const s = await snapshot(d);
    if (match(s)) return s;
  }
  throw invalid();
}
async function changePage(d, from, to, stopped = () => false) {
  const state = await snapshot(d);
  if (stopped() || state.kind !== from) throw invalid();
  if (to === 'home' && (from === 'files' || from === 'wifi')) {
    await d.key('back');
    // Firmware 1.2.1 can ask to save after the temporary Wi-Fi switch.
    // Only decline our own exit prompt. Never use Return on a dialog.
    if (from === 'wifi') {
      const next = await waitFor(d, s => s.kind === 'home' || s.flashChoice);
      if (next.kind === 'home') return next;
      if (stopped() || !(await snapshot(d)).flashChoice) throw invalid();
      await d.key('declineFlash');
    }
  } else if (from === 'home' && ['wifi', 'files'].includes(to)) {
    // Confirm the exact menu label again immediately before Return.
    const field = to === 'wifi' ? 'settings' : 'browser';
    await move(d, 'home', state[field], stopped);
    const check = await snapshot(d);
    if (stopped() || check.kind !== 'home' || check.current !== check[field] || check.current < 3)
      throw invalid();
    await d.key('ok');
  } else throw invalid();
  return waitFor(d, s => s.kind === to);
}
async function toWifi(d, stopped) {
  let s = await snapshot(d);
  if (s.kind === 'files') s = await changePage(d, 'files', 'home', stopped);
  if (s.kind === 'home') s = await changePage(d, 'home', 'wifi', stopped);
  if (!s.verified || s.current < 3) throw invalid();
  return s;
}
async function restorePage(d, original) {
  let s = await snapshot(d);
  if (same(s, original)) return;
  if (original.kind === 'wifi') {
    if (!s.verified) throw invalid();
    s = await move(d, 'wifi', original.current);
  } else {
    if (s.kind === 'wifi') s = await changePage(d, 'wifi', 'home');
    if (s.kind !== 'home') throw invalid();
    if (original.kind === 'home') s = await move(d, 'home', original.current);
    else if (original.kind === 'files') s = await changePage(d, 'home', 'files');
    else throw invalid();
  }
  if (!same(s, original)) throw invalid();
}
module.exports = { decode, snapshot, same, move, toWifi, restorePage };
