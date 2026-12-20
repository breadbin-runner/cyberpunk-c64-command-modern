'use strict';

// Keep large directory walks off Electron's main thread. The worker never
// follows symlinks and sends only occasional progress updates to the window.
const { parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs');
const path = require('node:path');

const MAX_FILES = 200000;
const files = [];
const folders = [workerData.root];
let foldersRead = 0;
let lastProgress = 0;
let truncated = false;

while (folders.length && !truncated) {
  const dir = folders.pop();
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    continue;
  }
  foldersRead++;
  for (const entry of entries) {
    if (files.length >= MAX_FILES) {
      truncated = true;
      break;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) folders.push(full);
    else if (entry.isFile() && /\.sid$/i.test(entry.name)) {
      let size = 0;
      try {
        size = fs.statSync(full).size;
      } catch {
        continue;
      }
      files.push({ path: full, size });
    }
  }
  const now = Date.now();
  if (now - lastProgress >= 200) {
    parentPort.postMessage({ type: 'progress', files: files.length, folders: foldersRead });
    lastProgress = now;
  }
}

parentPort.postMessage({ type: 'done', files, root: workerData.root, folders: foldersRead, truncated });
