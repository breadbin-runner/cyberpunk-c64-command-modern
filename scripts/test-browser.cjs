'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  { spawnSync } = require('node:child_process');
const fullSuite = process.argv[2] === '--all';
const root = path.resolve(__dirname, '..'),
  output = path.join(root, 'test/results', fullSuite ? 'browser' : 'windows-release');
fs.mkdirSync(output, { recursive: true });
const tests = fullSuite
  ? require('../test/browser/suite.json')
  : [
      ['counter-consent'],
      ['directory-designer'],
      ['modern-navigation'],
      ['community-navigation'],
      ['header-layout'],
      ['app-smoke', 'dist'],
      ['editor', 'dist'],
      ['mount-by-path', 'dist', 'test/fixtures/test-disk-40t.d64'],
      ['d64-40track', 'dist', 'test/fixtures/test-disk-40t.d64'],
      ['directory-inspector', 'dist', 'test/fixtures/test-disk-40t.d64'],
      ['hvsc', 'dist'],
      ['info-merge', 'dist'],
      ['first-run-splash', 'dist'],
      ['first-run-setup', 'dist'],
      ['drag-drop', 'dist'],
      ['beta4'],
      ['beta5'],
      ['file-manager-selection'],
      ['file-manager-index'],
      ['pcm-studio'],
      ['pcm-player'],
      ['pcm-project'],
    ];
const only = new Set(process.argv.slice(fullSuite ? 3 : 2));
for (const name of only)
  if (!tests.some(test => test[0] === name)) throw Error('Unknown browser test: ' + name);
const reportFile = path.join(output, 'report.json');
const results =
  only.size && fs.existsSync(reportFile)
    ? JSON.parse(fs.readFileSync(reportFile)).tests.filter(test => !only.has(test.name))
    : [];
for (const [name, ...args] of tests.filter(test => !only.size || only.has(test[0]))) {
  const start = Date.now();
  const run = spawnSync(process.execPath, [path.join(root, `test/browser/${name}.cjs`), ...args], {
    cwd: root,
    encoding: 'utf8',
    timeout: 180000,
    maxBuffer: 8 * 1024 * 1024,
  });
  const log = [run.stdout || '', run.stderr || '', run.error?.stack || ''].join('\n');
  fs.writeFileSync(path.join(output, `${name}.log`), log);
  const result = {
    name,
    passed: run.status === 0 && !run.error,
    exitCode: run.status,
    durationMs: Date.now() - start,
  };
  results.push(result);
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${name} (${Math.round(result.durationMs / 1000)}s)`);
  if (!result.passed) console.log(log.slice(-5000));
  fs.writeFileSync(
    reportFile,
    JSON.stringify(
      {
        version: require('../package.json').version,
        completed: results.length === tests.length,
        passed: results.filter(x => x.passed).length,
        failed: results.filter(x => !x.passed).length,
        tests: results,
      },
      null,
      2
    ) + '\n'
  );
}
if (results.some(x => !x.passed)) process.exitCode = 1;
