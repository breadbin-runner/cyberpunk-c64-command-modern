'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process'),
  asar = require('@electron/asar');
const app = path.resolve(process.argv[2] || '');
if (!app.endsWith('.app')) throw Error('Provide the extracted .app path.');
const allowVerifiedFramework = process.argv.slice(3).includes('--allow-verified-framework');
if (process.argv.slice(3).some(arg => arg !== '--allow-verified-framework'))
  throw Error('Unknown verification option.');
const contents = path.join(app, 'Contents'),
  archive = path.join(contents, 'Resources/app.asar');
const plist = JSON.parse(
  execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', path.join(contents, 'Info.plist')], {
    encoding: 'utf8',
  })
);
const version = require('../package.json').version;
assert.equal(plist.CFBundleShortVersionString, version);
assert.equal(plist.CFBundleVersion, version);
const hash = crypto.createHash('sha256').update(asar.getRawHeader(archive).headerString).digest('hex');
assert.equal(plist.ElectronAsarIntegrity['Resources/app.asar'].hash, hash);
assert.equal(JSON.parse(asar.extractFile(archive, 'package.json')).version, version);
for (const manual of ['Anleitung-Cyberpunk-C64-Command-DE.pdf', 'Manual-Cyberpunk-C64-Command-EN.pdf']) {
  const original = fs.readFileSync(path.join(__dirname, '..', 'docs', 'pdf', manual));
  assert.ok(asar.extractFile(archive, 'docs/pdf/' + manual).equals(original), manual);
}
const entries = asar.listPackage(archive);
assert.ok(entries.includes('/weltradio/CC65-LICENSE.txt'));
assert.ok(entries.some(name => name.endsWith('/complete-source.tar.gz')));
assert.ok(!entries.some(name => /native-archive-drop\.ps1|windows-ole-drop\.cjs/.test(name)));
execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app]);
const ffmpeg = path.join(contents, 'Resources/app.asar.unpacked/weltradio/ffmpeg');
const license = execFileSync(ffmpeg, ['-L'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
assert.match(license, /GNU Lesser General Public/);
const { readPrivateNeedles, readProvider, hasPrivateData } = require('./private-needles.cjs');
const needles = readPrivateNeedles(),
  provider = readProvider();
let files = 0,
  providerOccurrences = 0,
  providerFile = null;
function scan(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      scan(file);
      continue;
    }
    if (!entry.isFile()) continue;
    const data = fs.readFileSync(file);
    assert.ok(!hasPrivateData(data, needles), 'Private identity found in ' + path.relative(app, file));
    if (provider && data.toString('latin1').toLowerCase().includes(provider)) {
      providerOccurrences++;
      providerFile = file;
    }
    files++;
  }
}
scan(app);
let vendorEvidence = null;
if (provider && allowVerifiedFramework) {
  const expected = path.join(
    contents,
    'Frameworks/Electron Framework.framework/Versions/A/Electron Framework'
  );
  if (providerOccurrences !== 1 || providerFile !== expected)
    throw Error('Provider text occurs outside the verified Electron framework.');
  vendorEvidence = require('./provider-audit.cjs').inspectFramework(providerFile);
}
console.log(
  JSON.stringify(
    {
      version,
      asarHeaderSha256: hash,
      filesScanned: files,
      privateIdentityHits: needles.length ? 0 : null,
      filesContainingFormerProviderName: provider ? providerOccurrences : null,
      vendorEvidence,
      ffmpeg: 'LGPL-2.1-or-later',
      signature: 'ad-hoc',
    },
    null,
    2
  )
);
if (providerOccurrences && !allowVerifiedFramework) {
  console.error('Strict provider-name check failed; the release is not cleared.');
  process.exitCode = 1;
}
