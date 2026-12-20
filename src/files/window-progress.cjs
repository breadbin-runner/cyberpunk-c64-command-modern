'use strict';
// The index can emit synchronously during cancellation after a window closes.
function sendIndexProgress(win, contents, status) {
  if (win.isDestroyed() || contents.isDestroyed()) return false;
  try {
    contents.send('c64:file-index-progress', status);
    return true;
  } catch (error) {
    if (win.isDestroyed() || contents.isDestroyed()) return false;
    throw error;
  }
}
module.exports = { sendIndexProgress };
