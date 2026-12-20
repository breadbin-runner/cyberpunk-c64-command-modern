'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

for (const customProfile of [null, '/private/tmp/c64-packaged-qa'])
  test(
    (customProfile ? 'Explicit user-data-dir isolates packaged QA: ' : '') +
      'Renamed app reuses the established profile and session before acquiring its instance lock',
    () => {
      const calls = [];
      const app = {
        commandLine: {
          getSwitchValue: key => {
            assert.equal(key, 'user-data-dir');
            return customProfile || '';
          },
        },
        getPath: key => {
          assert.equal(key, 'appData');
          return '/isolated/Application Support';
        },
        setPath: (key, value) => calls.push([key, value]),
        setName: value => calls.push(['name', value]),
        requestSingleInstanceLock: () => {
          calls.push(['lock']);
          return false;
        },
        quit: () => calls.push(['quit']),
      };
      const entry = { exports: {} };
      const fakeRequire = name =>
        name === 'electron'
          ? { app, protocol: { registerSchemesAsPrivileged() {} } }
          : name === 'node:fs'
            ? { ...fs, mkdirSync: (folder, options) => calls.push(['mkdir', folder, options.recursive]) }
            : name.startsWith('./')
              ? {}
              : require(name);
      fakeRequire.main = entry;
      vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/main.cjs'), 'utf8'), {
        require: fakeRequire,
        module: entry,
        __dirname: path.join(__dirname, '../src'),
        process,
      });
      // The legacy name is intentionally tested only as the persistent profile identity.
      const profile = customProfile
        ? path.resolve(customProfile)
        : path.join('/isolated/Application Support', 'CYBERPUNK 2077 COMMAND');
      assert.deepEqual(calls, [
        ['mkdir', profile, true],
        ['userData', profile],
        ['sessionData', profile],
        ['name', 'Cyberpunk C64 Command'],
        ['lock'],
        ['quit'],
      ]);
    }
  );
