'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  collectPackage,
  generateList,
  validateWindowsFilename,
} = require('../scripts/generate-windows-uninstall-list.cjs');
const root = path.resolve(__dirname, '..');

function fixture(t) {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-installer-test-'));
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
  const app = path.join(temporary, 'package');
  fs.mkdirSync(path.join(app, 'resources'), { recursive: true });
  fs.writeFileSync(path.join(app, 'Cyberpunk C64 Command.exe'), 'app');
  fs.writeFileSync(path.join(app, 'resources', 'app.asar'), 'payload');
  return { temporary, app };
}

// This exercises the generated deletion plan on a disposable filesystem.
// It is deliberately not a claim of running the Windows NSIS executable.
test('generated removal plan preserves personal files in root and nested app folders', t => {
  const { temporary, app } = fixture(t);
  fs.mkdirSync(path.join(app, 'resources', 'nested'));
  fs.writeFileSync(path.join(app, 'resources', 'nested', 'owned.bin'), 'owned');
  const install = path.join(temporary, 'installed');
  fs.cpSync(app, install, { recursive: true });
  const userFiles = ['games.d64', 'resources/music.sid', 'resources/nested/notes.txt'];
  for (const file of userFiles) fs.writeFileSync(path.join(install, file), `personal:${file}`);
  const plan = generateList(collectPackage(app));
  const deleted = [...plan.matchAll(/^  !insertmacro DeleteOwnedFile "\$INSTDIR\\([^"\r\n]+)"$/gm)].map(
    m => m[1]
  );
  assert.equal(deleted.length, 3);
  for (const file of deleted) fs.rmSync(path.join(install, ...file.split('\\')), { force: true });
  for (const match of plan.matchAll(/^  RMDir "\$INSTDIR\\([^"\r\n]+)"$/gm)) {
    try {
      fs.rmdirSync(path.join(install, ...match[1].split('\\')));
    } catch (error) {
      assert.equal(error.code, 'ENOTEMPTY');
    }
  }
  for (const file of userFiles)
    assert.equal(fs.readFileSync(path.join(install, file), 'utf8'), `personal:${file}`);
  assert.equal(fs.existsSync(path.join(install, 'Cyberpunk C64 Command.exe')), false);
});

test('generated directory removal order supports fully empty nested folders', t => {
  const { app } = fixture(t);
  fs.mkdirSync(path.join(app, 'resources', 'a', 'b'), { recursive: true });
  const { directories } = collectPackage(app);
  assert.ok(directories.indexOf('resources\\a\\b') < directories.indexOf('resources\\a'));
  assert.ok(directories.indexOf('resources\\a') < directories.indexOf('resources'));
});

for (const name of [
  '*.sid',
  'file?.d64',
  '$INSTDIR',
  'quote".txt',
  'file:stream',
  '..\\foreign',
  'space ',
  'trailing.',
  'CON.txt',
  'LPT1',
  'new\nline',
  'Uninstall.exe',
]) {
  test(`reject dangerous or reserved package filename ${JSON.stringify(name)}`, t => {
    const { app } = fixture(t);
    // Windows itself rejects or normalizes several of these names. Test
    // the same guard directly, without opening device names such as CON.
    if (name !== 'Uninstall.exe') {
      assert.throws(() => validateWindowsFilename(name), /Unsafe Windows/);
      if (process.platform === 'win32') return;
    }
    fs.writeFileSync(path.join(app, name), 'must never become a deletion target');
    assert.throws(() => collectPackage(app));
  });
}

for (const kind of ['file', 'directory', 'root']) {
  test(`reject ${kind} symlink in package`, t => {
    const { temporary, app } = fixture(t);
    const external = path.join(temporary, 'external');
    fs.mkdirSync(external);
    if (kind === 'root') {
      const link = path.join(temporary, 'linked-package');
      fs.symlinkSync(app, link, process.platform === 'win32' ? 'junction' : 'dir');
      assert.throws(() => collectPackage(link));
    } else {
      const target = kind === 'file' ? path.join(app, 'resources', 'app.asar') : external;
      try {
        const type = kind === 'file' ? 'file' : process.platform === 'win32' ? 'junction' : 'dir';
        fs.symlinkSync(target, path.join(app, 'linked'), type);
      } catch (error) {
        if (kind === 'file' && process.platform === 'win32' && error.code === 'EPERM') {
          return t.skip('Windows denied creation of the file symlink in the test folder');
        }
        throw error;
      }
      assert.throws(() => collectPackage(app));
    }
  });
}

test('script guards destinations and keeps registration/uninstaller until payload deletion succeeds', () => {
  const script = fs.readFileSync(path.join(root, 'scripts/windows-installer.nsi'), 'utf8');
  assert.doesNotMatch(script, /RMDir\s+\/r\b|Delete\s+"[^"\r\n]*[?*]/i);
  assert.doesNotMatch(script, /MUI_PAGE_DIRECTORY/);
  assert.match(script, /StrCpy \$INSTDIR "\$LOCALAPPDATA\\Programs\\\$\{APP_NAME\}"/);
  assert.match(script, /Function un\.onInit[\s\S]*?ReadRegDWORD.*"SafeUninstall"[\s\S]*?FunctionEnd/);
  assert.match(script, /IntOp \$9 \$8 & 0x410/);
  assert.match(script, /AllowSkipFiles off/);
  assert.match(script, /GetFileAttributesW[^\n]+\?e/);
  assert.match(script, /!macro DeleteOwnedFile TARGET\s+ClearErrors\s+Delete/);
  const uninstall = script.slice(script.indexOf('Section "Uninstall"'));
  const payload = uninstall.indexOf('!insertmacro UninstallPackage');
  const failureGate = uninstall.indexOf('StrCmp $UninstallFailed 0 0 uninstall_failed', payload);
  const selfRemoval = uninstall.indexOf('DeleteOwnedFile "$INSTDIR\\Uninstall.exe"');
  const registry = uninstall.indexOf('DeleteRegKey');
  assert.ok(payload >= 0 && failureGate > payload && selfRemoval > failureGate && registry > selfRemoval);
  assert.match(uninstall, /SetOutPath "\$TEMP"/);
});

test('installer extracts to staging before the transaction and offers the desktop option', () => {
  const script = fs.readFileSync(path.join(root, 'scripts/windows-installer.nsi'), 'utf8');
  const ui = fs.readFileSync(path.join(root, 'scripts/windows-modern/pages.nsh'), 'utf8');
  assert.match(script, /!include "windows-modern\\pages.nsh"/);
  assert.match(script, /NSD_CreateCheckbox.*\$\(DesktopOption\)/);
  assert.match(ui, /TextPair DesktopOption "Desktop-Verknüpfung erstellen" "Create a desktop shortcut"/);
  assert.match(ui, /Page custom InstallOptions InstallOptionsLeave/);
  assert.match(script, /nsExec::ExecToStack.*install-transaction.ps1/);
  const section = script.slice(script.indexOf('Section "Install"'), script.indexOf('Section "Uninstall"'));
  assert.doesNotMatch(section, /WriteReg|SetOutPath "\$INSTDIR/);
  assert.ok(section.indexOf('File /r') < section.indexOf('nsExec::ExecToStack'));
});

// These checks cover NSIS integration that cannot execute on the macOS builder.
test('installer owns each error check and captures helper startup failures', () => {
  const script = fs.readFileSync(path.join(root, 'scripts/windows-installer.nsi'), 'utf8');
  const section = script.slice(script.indexOf('Section "Install"'), script.indexOf('Section "Uninstall"'));
  assert.match(script, /desktop_option_done:\s*(?:;[^\n]*\n\s*)?ClearErrors\s+Return/);
  assert.ok(section.indexOf('FileWriteUTF16LE /BOM') < section.indexOf('InitPluginsDir'));
  for (const operation of [
    'InitPluginsDir',
    'File /r',
    'WriteUninstaller',
    'File /oname=install-transaction.ps1',
  ]) {
    const index = section.indexOf(operation),
      start = section.lastIndexOf('ClearErrors', index);
    assert.ok(start >= 0 && !section.slice(start, index).includes('IfErrors'), operation);
    assert.match(section.slice(index).split('\n').slice(1, 2).join(''), /IfErrors install_failed/);
  }
  assert.match(section, /nsExec::ExecToStack[^\n]+-LogPath "\$InstallLog"/);
  assert.match(section, /Pop \$HelperResult\s+Pop \$HelperOutput/);
  assert.match(section, /Push "HELPER EXIT: \$HelperResult/);
  assert.match(section, /Schritt \/ Step: \$InstallStep/);
  assert.match(section, /\$HelperResult == "error"/);
  assert.match(section, /\$HelperResult == "timeout"/);
});

test('Modern install and uninstall share the native shell and require confirmation', () => {
  const ui = fs.readFileSync(path.join(root, 'scripts/windows-modern/pages.nsh'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'scripts/windows-installer.nsi'), 'utf8');
  assert.match(
    ui,
    /Page custom InstallOptions InstallOptionsLeave\nPage instfiles "" ModernProgress\nPage custom ModernDone/
  );
  assert.match(
    ui,
    /UninstPage custom un\.ModernConfirm\nUninstPage instfiles "" un\.ModernProgress\nUninstPage custom un\.ModernDone/
  );
  assert.match(ui, /If\} \$OptionsDialog == error[\s\S]*?SetErrorLevel 2\s+Quit/);
  assert.match(ui, /SystemParametersInfoW\(i 66/);
  assert.match(app, /NSD_SetState\} \$DesktopCheckbox \$DesktopChoice/);
  assert.match(app, /NSD_GetState\} \$DesktopCheckbox \$DesktopChoice/);
  assert.match(app, /GetOptions\} \$0 "\/DESKTOP="/);
  assert.match(app, /RequestExecutionLevel user/);
  assert.doesNotMatch(
    ui,
    /\b(?:Exec|ExecWait|ExecShell|WriteReg\w*|DeleteReg\w*|RMDir|Delete|SetOutPath)\s/i
  );
});

test('Modern setup covers both translations and distinct actions for installed versions', () => {
  const ui = fs.readFileSync(path.join(root, 'scripts/windows-modern/pages.nsh'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'scripts/windows-installer.nsi'), 'utf8');
  const keys = new Map(
    [...ui.matchAll(/^!insertmacro TextPair (\w+) "([^"]+)" "([^"]+)"/gm)].map(([, id, de, en]) => [
      id,
      [de, en],
    ])
  );
  for (const [, id] of (app + ui).matchAll(/\$\((\w+)\)/g)) assert.ok(keys.has(id), id);
  assert.deepEqual(keys.get('ActionRepair'), ['Reparieren', 'Repair']);
  assert.deepEqual(keys.get('ActionUpdate'), ['Aktualisieren', 'Update']);
  assert.deepEqual(keys.get('ActionRemove'), ['Deinstallieren', 'Uninstall']);
  assert.match(
    app,
    /InstalledVersion == ""[\s\S]*ActionInstall[\s\S]*InstalledVersion == "\$\{APP_VERSION\}"[\s\S]*ActionRepair[\s\S]*ActionUpdate/
  );
});

test('Modern template contains no executable section and both dialog resources fit', () => {
  const { layout, buildDialogs } = require('../scripts/windows-modern/dialogs.cjs');
  const { NtExecutable, NtExecutableResource } = require('resedit');
  const pe = NtExecutable.from(buildDialogs());
  assert.deepEqual(
    pe.getAllSections().map(s => s.info.name),
    ['.rsrc']
  );
  const resources = NtExecutableResource.from(pe).entries;
  assert.deepEqual(
    resources.map(r => [r.type, r.id]),
    [
      [5, 105],
      [5, 106],
    ]
  );
  assert.deepEqual(layout[0].items.find(([id]) => id === 1018).slice(-2), layout[1].size);
  for (const { items, size } of layout) {
    assert.equal(new Set(items.map(([id]) => id)).size, items.length);
    for (const [id, , , x, y, w, h] of items) {
      assert.ok(x >= 0 && y >= 0 && x + w <= size[0] && y + h <= size[1], String(id));
    }
  }
  const bmp = fs.readFileSync(path.join(root, 'scripts/windows-modern/modern.bmp'));
  assert.equal(bmp.toString('ascii', 0, 2), 'BM');
  assert.equal(bmp.readUInt32LE(2), bmp.length);
  assert.deepEqual([bmp.readUInt32LE(18), bmp.readUInt32LE(22), bmp.readUInt16LE(28)], [756, 1260, 24]);
});
