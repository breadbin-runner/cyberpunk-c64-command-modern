'use strict';
const { ipcRenderer } = require('electron');

window.addEventListener('DOMContentLoaded', () => {
  const restore = () => ipcRenderer.send('c64:mini-return');
  const expand = document.querySelector('.expand');
  expand.addEventListener('click', restore);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' || (event.key === 'Enter' && event.target === document.body)) restore();
  });
  const label = (button, text) => {
    button.title = text;
    button.setAttribute('aria-label', text);
  };
  const views = ['upload', 'download'].map(direction => {
    const row = document.getElementById(direction);
    const find = name => row.querySelector('.' + name);
    const details = find('details'),
      actions = find('actions'),
      toggle = find('toggle'),
      cancel = find('cancel');
    const meter = row.querySelector('progress'),
      eta = find('eta'),
      time = find('time');
    details.addEventListener('click', restore);
    let current, pressed;
    for (const button of [toggle, cancel]) {
      button.addEventListener('pointerdown', () => {
        pressed = current;
      });
      button.addEventListener('click', event => {
        if (!current?.controlId || (event.detail && pressed?.controlId !== current.controlId)) return;
        if (
          button === toggle &&
          (current.pausePending || (event.detail && pressed.paused !== current.paused))
        )
          return;
        const action = button === cancel ? 'cancel' : current.paused ? 'resume' : 'pause';
        ipcRenderer.send('c64:mini-action', direction, current.controlId, action);
      });
    }
    return data => {
      const item = (current = data[direction]);
      row.dataset.state = item.state;
      row.dataset.paused = String(!!item.paused);
      for (const key of ['label', 'count', 'name', 'rate', 'status']) {
        const node = find(key);
        if (node.textContent !== item[key]) node.textContent = item[key];
      }
      const remaining = item.eta ? data.etaLabel + ' ' + item.eta : '';
      eta.hidden = !remaining;
      if (time.textContent !== (item.eta || '')) time.textContent = item.eta || '';
      eta.setAttribute('aria-label', remaining);
      meter.hidden = item.percent == null;
      meter.value = item.percent ?? 0;
      meter.setAttribute('aria-label', item.label);
      const description = [item.label, item.count, item.name, item.detail, item.rate, remaining, data.restore]
        .filter(Boolean)
        .join(' · ');
      label(details, description);
      row.title = description;
      if (!item.controlId && actions.contains(document.activeElement)) details.focus();
      actions.hidden = !item.controlId;
      if (item.controlId) {
        find('pause').toggleAttribute('hidden', !!item.paused);
        find('resume').toggleAttribute('hidden', !item.paused);
        toggle.setAttribute('aria-disabled', String(!!item.pausePending));
        label(toggle, [item.paused ? data.resume : data.pause, item.name].join(' · '));
        label(cancel, [data.cancel, item.name].join(' · '));
      }
    };
  });
  ipcRenderer.on('c64:mini-data', (_event, data) => {
    document.documentElement.lang = data.language;
    document.body.classList.toggle('paper', data.paper);
    const { theme, scanlines, accent } = data.look || {};
    Object.assign(document.documentElement.dataset, { commandTheme: theme, scanlines });
    if (/^#[0-9a-f]{6}$/i.test(accent)) document.documentElement.style.setProperty('--nk-accent', accent);
    document.title = data.title;
    label(expand, data.restore);
    for (const render of views) render(data);
  });
});
