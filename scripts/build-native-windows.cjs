'use strict';
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const electron = require('../package.json').devDependencies.electron;
const gyp = process.env.npm_config_node_gyp;
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Requires Windows x64.');
if (!gyp || !fs.existsSync(gyp))
  throw Error('Run with npm run native:windows using npm with bundled node-gyp.');
const result = spawnSync(
  process.execPath,
  [
    gyp,
    'rebuild',
    '--directory',
    'native',
    '--target=' + electron,
    '--dist-url=https://electronjs.org/headers',
    '--arch=x64',
  ],
  { stdio: 'inherit' }
);
if (result.error) throw result.error;
if (result.status !== 0) throw Error('node-gyp failed');
