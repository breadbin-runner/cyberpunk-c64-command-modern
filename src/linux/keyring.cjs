'use strict';
const { execFileSync } = require('node:child_process');

// Electron verschlüsselt Kennwörter unter Linux mit dem Schlüsselbund. Neonkern entsperrt ihn
// bei der Anmeldung mit Kennwort. Nach einer automatischen Anmeldung bliebe er gesperrt und
// würde bei jedem Start der App ein Kennwort verlangen. Dann verzichtet sie auf das Speichern.
function keyringOpen(run = execFileSync) {
  const property = [
    'org.freedesktop.secrets',
    '/org/freedesktop/secrets/aliases/default',
    'org.freedesktop.Secret.Collection',
    'Locked',
  ];
  try {
    const reply = run('busctl', ['--user', 'get-property', ...property], {
      encoding: 'utf8',
      timeout: 1500,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return reply.trim() === 'b false';
  } catch {
    return false;
  }
}
module.exports = { keyringOpen };
