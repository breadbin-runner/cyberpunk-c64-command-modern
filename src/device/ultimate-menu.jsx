const ULTIMATE_MENU_COLUMNS = 40;
const ULTIMATE_MENU_ROWS = 25;
const ULTIMATE_MENU_CELLS = ULTIMATE_MENU_COLUMNS * ULTIMATE_MENU_ROWS;
const ULTIMATE_MENU_INK = [
  '#060c1a', '#bef6f7', '#ff7e92', '#61eff0', '#e799ff', '#86dc8a', '#9caaff', '#ffe53f',
  '#ffaa59', '#b69065', '#ffb3bf', '#9aa4b4', '#b0b5c8', '#bbf7b1', '#b5caff', '#d9dfed',
];
const ULTIMATE_MENU_SURFACE = [
  '#060c1a', '#bef6f7', '#57243a', '#2d7783', '#553165', '#285a44', '#0b1430', '#ffe53f',
  '#714629', '#453725', '#975666', '#232939', '#3d475d', '#4b7955', '#25365e', '#8392a6',
];
// The firmware sends printable ASCII plus its own low-valued UI characters.
const ULTIMATE_MENU_GLYPHS = ' ┌─┐│└┘╭┬╮├▇┤┴╰╯αβ▀◆';
const ULTIMATE_MENU_KEYS = {
  ArrowUp: ['left_shift', 'cursor_up_down'],
  ArrowDown: ['cursor_up_down'],
  ArrowLeft: ['left_shift', 'cursor_left_right'],
  ArrowRight: ['cursor_left_right'],
  Enter: ['return'],
  Escape: ['arrow_left'],
  Backspace: ['inst_del'],
  ' ': ['space'],
  '.': ['period'],
  ',': ['comma'],
  '-': ['minus'],
  '/': ['slash'],
  F1: ['f1'],
  F2: ['left_shift', 'f1'],
  F3: ['f3'],
  F4: ['left_shift', 'f3'],
  F5: ['f5'],
  F6: ['left_shift', 'f5'],
  F7: ['f7'],
  F8: ['left_shift', 'f7'],
};

function ultimateMenuKeyInputs(key) {
  if (Object.hasOwn(ULTIMATE_MENU_KEYS, key)) return ULTIMATE_MENU_KEYS[key];
  if (/^[a-z0-9]$/.test(key)) return [key];
  if (/^[A-Z]$/.test(key)) return ['left_shift', key.toLowerCase()];
  return null;
}

async function readUltimateMenuFrame(response) {
  if (response.status === 404) {
    const payload = await response.json().catch(() => null);
    // A closed menu and a firmware without this endpoint both use HTTP 404.
    if (payload?.errors?.some(message => /menu screen unavailable|no (?:readable|active) menu/i.test(message))) {
      return { kind: 'closed' };
    }
    return { kind: 'unsupported' };
  }
  if (response.status === 501) return { kind: 'unsupported' };
  if (!response.ok) await readRestResponse(response);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== ULTIMATE_MENU_CELLS * 2) {
    throw new Error('The Ultimate returned an invalid menu screen.');
  }
  return { kind: 'open', bytes };
}

// The C64U banner spans cells. Draw it on the canvas grid so that the bars
// and the two halves of each symbol meet even at fractional display scales.
// Character assignments: GideonZ/1541ultimate, fpga/ip/video/vhdl_gen/font_pkg.vhd
function drawUltimateBannerCell(ctx, code, x, y, width, height) {
  if (code !== 11 && code !== 18 && (code < 20 || code > 31)) return false;
  const span = (line, start, end) => {
    const left = Math.round(start * width / 12);
    const top = Math.round(line * height / 8);
    ctx.fillRect(x + left, y + top, Math.round(end * width / 12) - left,
      Math.round((line + 1) * height / 8) - top);
  };
  for (let row = 0; row < 8; row++) {
    // Fold the lower half onto the upper half.
    const r = [11, 22, 24, 25, 29, 31].includes(code) ? 7 - row : row;
    if (code === 11 || code === 18) {
      if (r < 7) span(row, 0, 12);
    } else if (code >= 28) {
      const taper = Math.floor(r * 1.5);
      if (r < 7) span(row, code < 30 ? 0 : Math.ceil(r * 1.5), code < 30 ? 12 - taper : 12);
    } else if (code === 20 || code === 24) {
      if (r >= 3) span(row, 12 - Math.min(4, Math.floor(1.5 * (r - 2))), 12);
    } else if (code === 21 || code === 22) {
      if (r > 0) span(row, r === 1 ? 3 : 0, r < 4 ? 12 : Math.max(2, 6 >> (r - 4)));
    } else if (code === 23 || code === 25) {
      if (r >= 5) span(row, 0, 9 - Math.floor((r - 5) * 1.5));
    } else if (code === 26 && r > 0 && r < 7) {
      const corner = r === 1 || r === 6;
      span(row, corner ? 3 : 2, corner ? 9 : 11);
    }
  }
  return true;
}

function drawUltimateMenu(canvas, bytes) {
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const pixelRatio = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(bounds.width * pixelRatio);
  const pixelHeight = Math.round(bounds.height * pixelRatio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

  const context = canvas.getContext('2d');
  const width = canvas.width / ULTIMATE_MENU_COLUMNS;
  const height = canvas.height / ULTIMATE_MENU_ROWS;
  if (!bytes) {
    context.fillStyle = ULTIMATE_MENU_SURFACE[6];
    context.fillRect(0, 0, canvas.width, canvas.height);
    return;
  }

  const fontSize = Math.floor(Math.min(height * 0.77, width));
  const pixelFont = fontSize + 'px "C64 Pro Mono", ui-monospace, monospace';
  const symbolFont = fontSize + 'px monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';

  for (let index = 0; index < ULTIMATE_MENU_CELLS; index++) {
    const code = bytes[index];
    const raw = code & 0x7f;
    const colors = bytes[index + ULTIMATE_MENU_CELLS];
    const reverse = Boolean(code & 0x80);
    const foreground = colors & 15;
    const background = colors >> 4;
    const column = index % ULTIMATE_MENU_COLUMNS;
    const row = Math.floor(index / ULTIMATE_MENU_COLUMNS);
    const x = Math.round(column * width);
    const y = Math.round(row * height);
    const cellWidth = Math.round((column + 1) * width) - x;
    const cellHeight = Math.round((row + 1) * height) - y;
    const glyph = raw >= 32 && raw <= 126 ? String.fromCharCode(raw) : ULTIMATE_MENU_GLYPHS[raw] ?? '?';
    // Menu emphasis often arrives as inverse light text on its dark background.
    const highlight = reverse && (background === 0 || background === 6)
      && (foreground === 1 || foreground === 3 || foreground === 7 || foreground === 15);
    context.fillStyle = ULTIMATE_MENU_SURFACE[highlight ? 7 : reverse ? foreground : background];
    context.fillRect(x, y, cellWidth, cellHeight);
    if (glyph !== ' ') {
      context.font = raw < 32 ? symbolFont : pixelFont;
      context.fillStyle = highlight ? ULTIMATE_MENU_INK[0]
        : reverse ? ULTIMATE_MENU_SURFACE[background] : ULTIMATE_MENU_INK[foreground];
      if (!drawUltimateBannerCell(context, raw, x, y, cellWidth, cellHeight)) {
        context.fillText(glyph, x + cellWidth / 2, y + cellHeight / 2, cellWidth);
      }
    }
  }
}

function UltimateMenuView({ base, password, ready, children }) {
  const [visible, setVisible] = useState(false);
  return visible
    ? <UltimateMenuRemote base={base} password={password} ready={ready} closeView={() => setVisible(false)} />
    : children(() => setVisible(true));
}

function UltimateMenuRemote({ base, password, ready, closeView }) {
  const [frame, setFrame] = useState({ kind: 'loading' });
  const [sending, setSending] = useState(false);
  const [commandError, setCommandError] = useState('');
  const canvas = useRef(null);
  const frameBytes = useRef();
  const focusOnOpen = useRef(true);
  const run = useRef(null);

  useEffect(() => {
    frameBytes.current = frame.bytes;
    drawUltimateMenu(canvas.current, frame.bytes);
  }, [frame.bytes]);

  useEffect(() => {
    const screen = canvas.current;
    const redraw = () => drawUltimateMenu(screen, frameBytes.current);
    const observer = new ResizeObserver(redraw);
    observer.observe(screen);
    document.fonts.addEventListener('loadingdone', redraw);
    window.addEventListener('resize', redraw);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', redraw);
      window.removeEventListener('resize', redraw);
    };
  }, []);

  const open = frame.kind === 'open';
  useEffect(() => {
    if (open && focusOnOpen.current) {
      canvas.current.focus({ preventScroll: true });
      focusOnOpen.current = false;
    } else if (frame.kind === 'closed') {
      focusOnOpen.current = false;
    }
  }, [open, frame.kind]);

  useEffect(() => {
    setSending(false);
    setCommandError('');
    setFrame({ kind: ready ? 'loading' : 'offline' });
    if (!ready || !base) return;

    const controller = new AbortController();
    const signal = controller.signal;
    const headers = password ? { 'X-Password': password } : {};
    let timer;
    let currentRead;
    let writing = false;

    const request = (path, options, reader) => fetchData(base + path, {
      ...options, headers: { ...headers, ...options.headers }, signal,
    }, reader, 4000);

    const readScreen = () => request('/v1/machine:menu_screen', {}, readUltimateMenuFrame);
    const showFrame = next => {
      if (signal.aborted) return;
      setFrame(previous => {
        if (previous.kind === 'open' && next.kind === 'open' &&
            previous.bytes.every((value, index) => value === next.bytes[index])) return previous;
        if (previous.kind === next.kind && next.kind !== 'open' && previous.detail === next.detail) return previous;
        return next;
      });
    };

    const poll = async () => {
      if (signal.aborted || writing) return;
      let next;
      currentRead = readScreen()
        .then(result => { next = result; })
        .catch(error => { next = { kind: 'error', detail: error.message }; });
      await currentRead;
      currentRead = null;
      showFrame(next);
      if (!signal.aborted && !writing && next.kind !== 'unsupported') {
        timer = setTimeout(poll, next.kind === 'open' ? 350 : 1000);
      }
    };

    run.current = async ({ inputs, open }) => {
      if (writing || signal.aborted) return;
      writing = true;
      clearTimeout(timer);
      setSending(true);
      setCommandError('');
      try {
        await currentRead;
        if (signal.aborted) return;
        const latest = await readScreen();
        showFrame(latest);
        if (signal.aborted || latest.kind === 'unsupported') return;

        if (inputs && latest.kind === 'open') {
          await request('/v1/machine:input', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ events: [{ kind: 'keyboard', inputs, transition: 'tap' }] }),
          }, readRestResponse);
        } else if (!inputs && (latest.kind === 'open') !== open) {
          await request('/v1/machine:menu_button', { method: 'PUT' }, readRestResponse);
        }
      } catch (error) {
        if (!signal.aborted) setCommandError(error.message);
      } finally {
        writing = false;
        if (!signal.aborted) {
          setSending(false);
          void poll();
        }
      }
    };

    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
      run.current = null;
    };
  }, [base, password, ready]);

  const canToggle = ready && !sending && (open || frame.kind === 'closed');
  const canSend = ready && open && !sending;
  const sendKey = key => run.current?.({ inputs: ULTIMATE_MENU_KEYS[key] });
  const onScreenKey = event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.nativeEvent.isComposing) return;
    const inputs = ultimateMenuKeyInputs(event.key);
    if (!inputs) return;
    event.preventDefault();
    event.stopPropagation();
    if (canSend && !event.repeat) void run.current?.({ inputs });
  };
  const status = {
    loading: 'Reading the Ultimate menu…',
    closed: 'The menu is closed on the Ultimate.',
    offline: 'Connect to the Ultimate first.',
    error: 'The menu could not be read.',
    unsupported: 'The connected firmware does not provide the menu screen.',
  }[frame.kind];

  return <section className="ultimate-menu u64-section" aria-label="Ultimate menu remote control">
    <header className="ultimate-menu-header">
      <h2>Ultimate menu</h2>
      <WorkspaceButton icon="previous" onClick={closeView}>Back to C64 controls</WorkspaceButton>
    </header>
    <div className="ultimate-menu-grid">
      <div className="ultimate-menu-display">
        <canvas ref={canvas} width="640" height="480" tabIndex={open ? 0 : -1}
          aria-label="Live Ultimate menu screen" onKeyDown={onScreenKey} />
        {status && <div className="ultimate-menu-placeholder" role="status">{status}</div>}
      </div>
      <div className="ultimate-menu-controls" role="group" aria-label="Menu controls">
        <WorkspaceButton icon="settings" primary disabled={!canToggle}
          onClick={() => {
            focusOnOpen.current = !open;
            void run.current?.({ open: !open });
          }}>
          {open ? 'Close Ultimate menu' : 'Open Ultimate menu'}
        </WorkspaceButton>
        <div className="ultimate-menu-arrows">
          {[
            ['ArrowUp', '↑', 'Up'], ['ArrowLeft', '←', 'Left'],
            ['ArrowRight', '→', 'Right'], ['ArrowDown', '↓', 'Down'],
          ].map(([key, symbol, label]) =>
            <WorkspaceButton key={key} data-direction={key}
              aria-label={label} disabled={!canSend} onClick={() => sendKey(key)}>{symbol}</WorkspaceButton>
          )}
        </div>
        <div className="ultimate-menu-key-row">
          <WorkspaceButton disabled={!canSend} onClick={() => sendKey('Enter')}>Return</WorkspaceButton>
          <WorkspaceButton disabled={!canSend} onClick={() => sendKey('Escape')}>Back in menu</WorkspaceButton>
        </div>
        <div className="ultimate-menu-key-row">
          {['F1', 'F2', 'F3', 'F5', 'F7'].map(key =>
            <WorkspaceButton key={key} disabled={!canSend} onClick={() => sendKey(key)}>{key}</WorkspaceButton>
          )}
        </div>
        {open && <p className="u64-note">Click the menu screen to return keyboard control to the Ultimate.</p>}
        {(commandError || frame.detail) && <p className="dw-notice is-error" role="alert">
          {commandError || frame.detail}
        </p>}
      </div>
    </div>
  </section>;
}
