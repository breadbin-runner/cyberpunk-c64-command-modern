'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { hvscRootFromIndex, hvscPathAllowed } = require('./hvsc.js');

// Only the native directory chooser and the app's own, versioned index can
// grant a root. A scan result can arrive after a different folder was chosen.
function library(indexPath, tr, limit = 50 * 1024 * 1024) {
  let root = '';
  function choose(folder) {
    if (!path.isAbsolute(folder)) throw Error(tr('Choose the HVSC folder'));
    root = folder;
    return { root };
  }
  function check(candidate) {
    if (!root) throw Error(tr('No HVSC folder chosen yet.'));
    if (candidate !== root) throw Error(tr('Choose the HVSC folder'));
    return root;
  }
  function load() {
    const file = indexPath();
    let size;
    try {
      size = fs.statSync(file).size;
    } catch {
      return null;
    }
    if (size > limit) throw Error(tr('The HVSC index is too large.'));
    try {
      const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
      const folder = hvscRootFromIndex(stored);
      if (!folder || !path.isAbsolute(folder) || (root && folder !== root)) return null;
      // On relaunch the list and the permission to read it must return together.
      if (!root) choose(folder);
      return stored;
    } catch {
      return null;
    }
  }
  function save(index) {
    check(hvscRootFromIndex(index));
    const data = JSON.stringify(index);
    if (Buffer.byteLength(data) > limit) throw Error(tr('The HVSC index is too large.'));
    const file = indexPath(),
      tmp = file + '.' + randomUUID() + '.tmp';
    try {
      fs.writeFileSync(tmp, data, { flag: 'wx', mode: 0o600, flush: true });
      fs.renameSync(tmp, file);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
    return true;
  }
  function allows(file) {
    if (!root || !path.isAbsolute(file) || !hvscPathAllowed(root, file)) return false;
    try {
      // The scanner skips symbolic links. Reject later redirects outside the
      // selected directory as well, including links in parent directories.
      const relative = path.relative(fs.realpathSync(root), fs.realpathSync(file));
      return (
        !!relative &&
        !path.isAbsolute(relative) &&
        relative !== '..' &&
        !relative.startsWith('..' + path.sep) &&
        fs.lstatSync(file).isFile()
      );
    } catch {
      return false;
    }
  }
  return { choose, scan: candidate => check(candidate === undefined ? root : candidate), save, load, allows };
}
module.exports = { library };
