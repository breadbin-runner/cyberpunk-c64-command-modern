export const usesControl = ['win32', 'linux'].includes(globalThis.c64Desktop?.platform ?? globalThis.process?.platform);
const primary = usesControl ? 'Control' : 'Meta';
export const appShortcuts = {liveKeyboard: primary + '+KeyK', settings: primary + '+Comma'};
export const defaultShortcuts = { previous: primary + '+Shift+ArrowLeft', next: primary + '+Shift+ArrowRight' };

const modifierKeys = ['Meta', 'Control', 'Alt', 'Shift'];
const allowedKey = /^(?:Key[A-Z]|Digit[0-9]|Arrow(?:Left|Right|Up|Down)|F(?:[1-9]|1[0-9]|20)|BracketLeft|BracketRight|Minus|Equal|Comma|Period|Slash|Semicolon|Quote|Backslash|Backquote)$/;
const reserved = new Set([...Object.values(appShortcuts), 'Meta+KeyO', 'Meta+KeyA', 'Meta+KeyC', 'Meta+KeyV', 'Meta+KeyX', 'Meta+KeyZ',
  'Meta+Shift+KeyZ', 'Meta+KeyQ', 'Meta+KeyW', 'Meta+KeyM', 'Meta+KeyH', 'Meta+Alt+KeyH']);
for (let number=1;number<=9;number++) reserved.add(primary+'+Digit'+number);

if (usesControl) {
  for (const key of [...reserved]) reserved.add(key.replace(/^Meta/, 'Control'));
  reserved.add('Alt+F4');
}

export function validShortcut(shortcut) {
  if (typeof shortcut !== 'string') return false;
  const parts = shortcut.split('+');
  const key = parts.pop();
  const modifiers = modifierKeys.filter(modifier => parts.includes(modifier));
  return allowedKey.test(key) &&
    (modifiers.some(modifier => modifier !== 'Shift') || key.startsWith('F')) &&
    modifiers.join('+') === parts.join('+') && !reserved.has(shortcut) && !/^F\d+$/.test(key);
}

export function shortcutFromEvent(event) {
  return [
    event.metaKey && 'Meta', event.ctrlKey && 'Control', event.altKey && 'Alt', event.shiftKey && 'Shift', event.code,
  ].filter(Boolean).join('+');
}

const symbols = {
  Meta: '⌘', Control: '⌃', Alt: '⌥', Shift: '⇧',
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
  BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Comma: ',', Period: '.',
  Slash: '/', Semicolon: ';', Quote: "'", Backslash: '\\', Backquote: '`',
};

export function shortcutLabel(shortcut, language = 'en') {
  if (usesControl) {
    const labels = { ...symbols, Meta: 'Win', Control: language === 'de' ? 'Strg' : 'Ctrl', Alt: 'Alt', Shift: language === 'de' ? 'Umschalt' : 'Shift' };
    return shortcut.split('+').map(key => labels[key] || key.replace(/^(Key|Digit)/, '')).join('+');
  }
  return shortcut.split('+').map(key => symbols[key] || key.replace(/^(Key|Digit)/, '')).join('');
}

export function shortcutAria(shortcut) {
  return shortcut.replace(/\b(?:Key|Digit)/, '').replace(/\bComma$/, ',');
}
