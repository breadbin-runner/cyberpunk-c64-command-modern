'use strict';

const path = require('node:path');
const MINI_URL = 'app://command/transfer-mini.html';

// The manager remains mounted in its original window and owns every transfer.
// The mini window receives display values and an opaque ID for the active attempt.
function createTransferMini(owner, { BrowserWindow, screen }) {
  let mini = null,
    snapshot,
    ready = false,
    previousPosition;

  function dismiss({ restore = true, navigate = true } = {}) {
    if (!mini) return;
    const window = mini;
    mini = null;
    ready = false;
    snapshot = undefined;
    if (!window.isDestroyed()) {
      previousPosition = window.getPosition();
      window.destroy();
    }
    if (owner.isDestroyed()) return;
    if (restore) {
      if (owner.isMinimized()) owner.restore();
      owner.show();
      owner.focus();
    }
    if (!owner.webContents.isDestroyed()) {
      owner.webContents.send('c64:mini-closed');
      if (restore && navigate) owner.webContents.send('c64:navigate', 'transfers');
    }
  }

  function update(data) {
    if (!mini || !data?.upload || !data.download) return;
    if (data.needsAction) {
      dismiss({ navigate: false });
      return;
    }
    snapshot = data;
    if (ready) mini.webContents.send('c64:mini-data', snapshot);
  }

  async function open(data) {
    if (mini) return true;
    if (!data?.upload || !data.download || data.needsAction || owner.isDestroyed()) return false;
    const area = screen.getDisplayMatching(owner.getBounds()).workArea;
    const width = Math.min(448, area.width),
      height = 82;
    const [x, y] = previousPosition || [area.x + area.width - width - 16, area.y + area.height - height - 16];
    const window = new BrowserWindow({
      width,
      height,
      x: Math.max(area.x, Math.min(x, area.x + area.width - width)),
      y: Math.max(area.y, Math.min(y, area.y + area.height - height)),
      frame: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      autoHideMenuBar: true,
      backgroundColor: '#0b192a',
      webPreferences: {
        preload: path.join(__dirname, 'transfer-mini-preload.cjs'),
        session: owner.webContents.session,
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        webviewTag: false,
        backgroundThrottling: false,
      },
    });
    mini = window;
    snapshot = data;
    const contents = window.webContents;
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', event => event.preventDefault());
    contents.ipc.on('c64:mini-return', event => {
      if (mini === window && event.senderFrame === contents.mainFrame && event.senderFrame.url === MINI_URL)
        dismiss();
    });
    contents.ipc.on('c64:mini-action', (event, direction, id, action) => {
      if (
        mini !== window ||
        !ready ||
        event.senderFrame !== contents.mainFrame ||
        event.senderFrame.url !== MINI_URL ||
        owner.isDestroyed()
      )
        return;
      if (direction !== 'upload' && direction !== 'download') return;
      const row = snapshot?.[direction];
      if (!id || id !== row?.controlId || !['uploading', 'downloading'].includes(row.state)) return;
      if (action !== 'cancel' && action !== (row.paused ? 'resume' : 'pause')) return;
      owner.webContents.send('c64:mini-action', id, action);
    });
    window.once('closed', () => {
      if (mini === window) dismiss();
    });
    contents.once('render-process-gone', () => {
      if (mini === window) dismiss();
    });
    try {
      await window.loadURL(MINI_URL);
      if (mini !== window || owner.isDestroyed()) return false;
      ready = true;
      update(snapshot);
      owner.minimize();
      window.show();
      return true;
    } catch {
      if (mini === window) dismiss({ restore: false });
      return false;
    }
  }

  owner.on('restore', () => {
    if (ready) dismiss();
  });
  owner.once('closed', () => dismiss({ restore: false }));
  return { open, update, dismiss };
}
module.exports = { createTransferMini };
