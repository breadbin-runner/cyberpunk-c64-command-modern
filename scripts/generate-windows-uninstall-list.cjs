'use strict';

const fs = require('node:fs');
const path = require('node:path');

function validateWindowsFilename(name) {
  // Windows aliases and NSIS interpolation/wildcards must never reach Delete.
  if (
    /[<>:"/\\|?*$\x00-\x1f]/.test(name) ||
    /[. ]$/.test(name) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
  ) {
    throw new Error(`Unsafe Windows/NSIS filename: ${name}`);
  }
}

function collectPackage(appDir) {
  if (!fs.lstatSync(appDir).isDirectory() || fs.lstatSync(appDir).isSymbolicLink()) {
    throw new Error('APP_DIR must be a real directory');
  }
  const files = [];
  const directories = [];
  const names = new Set();
  function visit(directory, relative = '') {
    for (const entry of fs
      .readdirSync(directory, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
      validateWindowsFilename(entry.name);
      const name = relative ? `${relative}\\${entry.name}` : entry.name;
      const key = name.toLowerCase();
      if (names.has(key)) throw new Error(`Case-insensitive duplicate: ${name}`);
      names.add(key);
      const absolute = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Unexpected symlink: ${absolute}`);
      if (entry.isDirectory()) {
        visit(absolute, name);
        directories.push(name);
      } else if (entry.isFile()) {
        files.push(name);
      } else {
        throw new Error(`Unexpected package entry: ${absolute}`);
      }
    }
  }
  visit(path.resolve(appDir));
  if (!files.includes('Cyberpunk C64 Command.exe') || !files.includes('resources\\app.asar')) {
    throw new Error('APP_DIR is not a complete Cyberpunk C64 Command Windows package');
  }
  if (names.has('legacy-3.12.1.json')) throw new Error('Package must not contain legacy manifest');
  if (names.has('.c64-install.json')) throw new Error('Package must not contain ownership manifest');
  if (names.has('uninstall.exe')) throw new Error('Package must not contain Uninstall.exe');
  return { files: files.sort(), directories };
}

function generateList({ files, directories }) {
  return [
    '; Generated from the exact Windows package. Do not edit by hand.',
    '!macro ValidatePackagePaths FAILURE',
    '  !insertmacro RequirePlainPath "$INSTDIR" 16 "${FAILURE}"',
    ...directories.map(dir => `  !insertmacro RequirePlainPath "$INSTDIR\\${dir}" 16 "\${FAILURE}"`),
    ...files.map(file => `  !insertmacro RequirePlainPath "$INSTDIR\\${file}" 0 "\${FAILURE}"`),
    '  !insertmacro RequirePlainPath "$INSTDIR\\Uninstall.exe" 0 "${FAILURE}"',
    '  !insertmacro RequirePlainPath "$INSTDIR\\.c64-install.json" 0 "${FAILURE}"',
    '!macroend',
    '!macro UninstallPackage',
    ...files.map(file => `  !insertmacro DeleteOwnedFile "$INSTDIR\\${file}"`),
    ...directories.map(dir => `  RMDir "$INSTDIR\\${dir}"`),
    '!macroend',
    '',
  ].join('\n');
}

if (require.main === module) {
  const [appDir, outputFile] = process.argv.slice(2);
  if (!appDir || !outputFile)
    throw new Error('Usage: generate-windows-uninstall-list.cjs APP_DIR OUTPUT_FILE');
  const inventory = collectPackage(appDir);
  fs.writeFileSync(outputFile, generateList(inventory));
  console.log(
    `Uninstall list: ${inventory.files.length} files, ${inventory.directories.length} empty-directory removals`
  );
}

module.exports = { collectPackage, generateList, validateWindowsFilename };
