'use strict';
const { ipcRenderer } = require('electron');

const COLORS = [
  '#000000',
  '#ffffff',
  '#813338',
  '#75cec8',
  '#8e3c97',
  '#56ac4d',
  '#2e2c9b',
  '#edf171',
  '#8e5029',
  '#553800',
  '#c46c71',
  '#4a4a4a',
  '#7b7b7b',
  '#a9ff9f',
  '#706deb',
  '#b2b2b2',
];

window.addEventListener('DOMContentLoaded', () => {
  const find = id => document.getElementById(id);
  const border = find('border'),
    paint = border.getContext('2d'),
    still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let loading = false;
  const stripes = () => {
    if (!loading || still.matches) return paint.clearRect(0, 0, border.width, border.height);
    for (let y = 0; y < border.height;) {
      const height = 4 + Math.floor(Math.random() * 18);
      paint.fillStyle = COLORS[Math.floor(Math.random() * COLORS.length)];
      paint.fillRect(0, y, border.width, height);
      y += height;
    }
  };
  setInterval(stripes, 340); // Höchstens drei Wechsel je Sekunde, das schont lichtempfindliche Augen.
  for (const name of ['next', 'close'])
    find(name).addEventListener('click', () => ipcRenderer.send('c64:update-action', name));
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !find('close').hidden) ipcRenderer.send('c64:update-action', 'close');
  });
  ipcRenderer.on('c64:update-state', (_event, state) => {
    document.documentElement.lang = state.language;
    find('screen').textContent = state.lines.join('\n');
    find('cursor').hidden = state.loading !== null;
    find('cursor').style.top = state.lines.length * 16 + 'px';
    find('bar').hidden = state.loading === null;
    find('bar').value = state.loading ?? 0;
    find('bar').setAttribute('aria-label', state.hint);
    if (find('hint').textContent !== state.hint) find('hint').textContent = state.hint;
    find('hint').classList.toggle('error', state.error);
    const focus = find('next').hidden && state.action;
    find('next').textContent = state.action;
    find('next').hidden = !state.action;
    find('close').textContent = state.close;
    find('close').hidden = !state.close;
    if (focus) find('next').focus();
    if (loading !== (state.loading !== null)) {
      loading = state.loading !== null;
      stripes();
    }
  });
});
