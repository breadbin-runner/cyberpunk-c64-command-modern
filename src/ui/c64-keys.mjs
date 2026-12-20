const direct = new Map(Object.entries({
  Enter: 'return', Backspace: 'inst_del', Delete: 'inst_del', ' ': 'space',
  ArrowRight: 'cursor_left_right', ArrowDown: 'cursor_up_down',
  Home: 'clr_home', Control: 'ctrl',
  F1: 'f1', F3: 'f3', F5: 'f5', F7: 'f7',
  '+': 'plus', '-': 'minus', '.': 'period', ':': 'colon', '@': 'at', ',': 'comma',
  '£': 'pound', '*': 'star', ';': 'semicolon', '=': 'equals', '/': 'slash',
  '^': 'arrow_up', '↑': 'arrow_up', '←': 'arrow_left',
}));

const shifted = new Map(Object.entries({
  '!': '1', '"': '2', '#': '3', '$': '4', '%': '5', '&': '6', "'": '7', '(': '8', ')': '9',
  '<': 'comma', '>': 'period', '?': 'slash', '[': 'colon', ']': 'semicolon',
  ArrowLeft: 'cursor_left_right', ArrowUp: 'cursor_up_down', Insert: 'inst_del',
  F2: 'f1', F4: 'f3', F6: 'f5', F8: 'f7',
}));

function withShift(key) {
  // SIDPLAY64 v1.21 checks only right Shift when reversing the two C64 cursor keys.
  const cursor = key === 'cursor_up_down' || key === 'cursor_left_right';
  return [cursor ? 'right_shift' : 'left_shift', key];
}

export function c64Keys({ key, code, shiftKey, metaKey, altKey, isComposing }) {
  if (metaKey || isComposing) return null;
  if (shifted.has(key)) return withShift(shifted.get(key));
  if ((key === 'Dead' && code === 'Backquote' && !altKey && !shiftKey)) return ['arrow_up'];
  if (direct.has(key)) {
    const mapped = direct.get(key);
    return shiftKey && ['Home', 'Backspace', 'Delete', 'F1', 'F3', 'F5', 'F7'].includes(key)
      ? withShift(mapped) : [mapped];
  }
  if (altKey) return null;
  if (/^[a-z]$/i.test(key)) return shiftKey ? withShift(key.toLowerCase()) : [key.toLowerCase()];
  return /^[0-9]$/.test(key) ? [key] : null;
}
