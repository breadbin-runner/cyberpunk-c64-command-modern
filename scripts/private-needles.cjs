'use strict';
const fs = require('node:fs');
const path = require('node:path');
const localFile = path.resolve(__dirname, '..', '.private-needles');
const skipReason = 'Private Suchbegriffe nicht konfiguriert, Identitätsprüfung übersprungen';
function readConfig({ env = process.env, file = localFile, warn = console.warn } = {}) {
  let raw = env.C64_PRIVATE_NEEDLES;
  if (!raw?.trim()) {
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      raw = '';
    }
  }
  const tokens = [
    ...new Set(
      raw
        .split(/[,\r\n]/)
        .map(s => s.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
  const providers = tokens.filter(s => s.startsWith('provider:'));
  if (providers.length > 1) throw Error('Only one provider can be checked against the pinned framework.');
  const provider = providers[0]?.slice(9).trim() || '';
  const needles = tokens.filter(s => !s.startsWith('provider:'));
  if (!needles.length) warn(skipReason);
  return { needles, provider };
}
function readPrivateNeedles(options) {
  return readConfig(options).needles;
}
function readProvider(options) {
  const { provider } = readConfig(options);
  if (!provider)
    (options?.warn || console.warn)('Kein Anbieter konfiguriert, Framework-Anbieterprüfung übersprungen');
  return provider;
}
function hasPrivateData(bytes, needles) {
  if (!needles.length) return false;
  const text = bytes.toString('utf8').toLowerCase();
  if (needles.some(n => text.includes(n))) return true;
  if (!bytes.includes(0)) return false;
  return [0, 1].some(offset => {
    const wide = bytes.toString('utf16le', offset).toLowerCase();
    return needles.some(n => wide.includes(n));
  });
}
module.exports = { readPrivateNeedles, readProvider, hasPrivateData, skipReason };
