'use strict';
const { launchPackaged } = require('./launch-packaged.cjs');
const fs = require('node:fs'),
  path = require('node:path'),
  net = require('node:net'),
  assert = require('node:assert/strict');
const version = require('../../package.json').version;
const output = path.resolve('test/results/mac-packaged');
fs.mkdirSync(output, { recursive: true });
async function ftpFixture() {
  const sockets = new Set(),
    servers = new Set(),
    commands = [];
  const tree = {
    '/': [
      { name: 'SD', dir: true },
      { name: 'USB0', dir: true },
    ],
    '/SD': [
      { name: 'GAMES', dir: true },
      { name: 'Empty', dir: true },
    ],
    '/SD/GAMES': [
      { name: 'Adventure.d64', date: '20261027120000' },
      { name: 'Locked.sid', date: '20251027120000' },
    ],
    '/SD/Empty': [],
    '/USB0': [{ name: 'Adventure.d64', date: '20241027120000' }],
  };
  const track = socket => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
    return socket;
  };
  const control = net.createServer(socket => {
    track(socket);
    socket.setEncoding('utf8');
    let input = '',
      cwd = '/',
      passive = null;
    const reply = line => {
      if (!socket.destroyed) socket.write(line + '\r\n');
    };
    reply('220 Local Mac QA FTP');
    async function command(line) {
      const split = line.indexOf(' '),
        verb = (split < 0 ? line : line.slice(0, split)).toUpperCase(),
        arg = split < 0 ? '' : line.slice(split + 1);
      commands.push({ verb, arg });
      if (verb === 'USER') return reply('331 Password required');
      if (verb === 'PASS') return reply('230 Logged in');
      if (verb === 'FEAT') return reply('211-Features\r\n UTF8\r\n MLST type*;size*;modify*;\r\n211 End');
      if (verb === 'SYST') return reply('215 UNIX Type: L8');
      if (verb === 'PWD') return reply(`257 "${cwd}"`);
      if (verb === 'EPSV' || verb === 'PASV') {
        const server = net.createServer();
        servers.add(server);
        const connected = new Promise(resolve => server.once('connection', data => resolve(track(data))));
        await new Promise((resolve, reject) => {
          server.once('error', reject);
          server.listen(0, '127.0.0.1', resolve);
        });
        passive = { server, connected };
        const port = server.address().port;
        return reply(
          verb === 'EPSV'
            ? `229 Entering Extended Passive Mode (|||${port}|)`
            : `227 Entering Passive Mode (127,0,0,1,${port >> 8},${port & 255})`
        );
      }
      if (verb === 'MLSD' || verb === 'LIST') {
        const folder = arg || cwd;
        if (!tree[folder] || !passive) return reply('550 Folder unavailable');
        const transfer = passive;
        passive = null;
        reply('150 Opening data connection');
        const data = await transfer.connected;
        const lines = tree[folder]
          .map(
            entry =>
              `type=${entry.dir ? 'dir' : 'file'};size=${entry.dir ? 0 : 174848};modify=${entry.date || '20260101120000'}; ${entry.name}\r\n`
          )
          .join('');
        data.end(lines, () => {
          reply('226 Transfer complete');
          transfer.server.close();
          servers.delete(transfer.server);
        });
        return;
      }
      if (verb === 'CWD') {
        if (!tree[arg]) return reply('550 Folder unavailable');
        cwd = arg;
        return reply('250 Directory changed');
      }
      if (verb === 'DELE') {
        const entries = tree[cwd],
          index = entries.findIndex(entry => entry.name === arg && !entry.dir);
        if (index < 0 || arg === 'Locked.sid') return reply('550 File is locked or missing');
        entries.splice(index, 1);
        return reply('250 Deleted');
      }
      if (verb === 'RMD') {
        const folder = path.posix.join(cwd, arg);
        if (!tree[folder] || tree[folder].length) return reply('550 Folder not empty');
        tree[cwd] = tree[cwd].filter(entry => entry.name !== arg);
        delete tree[folder];
        return reply('250 Removed');
      }
      if (verb === 'QUIT') {
        reply('221 Bye');
        socket.end();
        return;
      }
      reply('200 OK');
    }
    let queue = Promise.resolve();
    socket.on('data', chunk => {
      input += chunk;
      while (input.includes('\r\n')) {
        const index = input.indexOf('\r\n'),
          line = input.slice(0, index);
        input = input.slice(index + 2);
        queue = queue.then(() => command(line)).catch(() => reply('451 QA fixture error'));
      }
    });
  });
  await new Promise((resolve, reject) => {
    control.once('error', reject);
    control.listen(0, '127.0.0.1', resolve);
  });
  return {
    config: { host: '127.0.0.1', port: control.address().port, username: 'anonymous', password: '' },
    commands,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      for (const server of servers) server.close();
      await new Promise(resolve => control.close(resolve));
    },
  };
}
(async () => {
  const executable = process.env.MAC_PACKAGE_EXECUTABLE,
    profile = process.env.MAC_PACKAGE_QA_PROFILE;
  assert.ok(
    executable && profile && path.isAbsolute(profile),
    'Provide packaged executable and isolated profile'
  );
  fs.mkdirSync(profile, { recursive: true });
  assert.deepEqual(fs.readdirSync(profile), [], 'Use a new empty QA profile');
  fs.writeFileSync(path.join(profile, 'install-counter.json'), JSON.stringify({ counted: true }));
  const fixture = await ftpFixture(),
    checks = [],
    errors = [];
  let electron;
  try {
    electron = await launchPackaged(executable, profile);
    const page = await electron.firstWindow({ timeout: 25000 });
    page.setDefaultTimeout(20000);
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => location.protocol === 'app:' && !!window.c64Desktop);
    await page.evaluate(() => {
      localStorage.setItem('c64-command-language', 'de');
      localStorage.setItem('c64-command-setup-done', '1');
      localStorage.setItem('c64-command-motion', 'off');
      localStorage.setItem('c64tool-ultimate-enabled', 'false');
      localStorage.setItem(
        'c64-command-preferences',
        JSON.stringify({ autoConnect: false, startPage: 'pcm', reducedMotion: true })
      );
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.cc-module-nav');
    const metadata = await electron.evaluate(({ app, BrowserWindow }) => ({
      version: app.getVersion(),
      arch: process.arch,
      packaged: app.isPackaged,
      profile: app.getPath('userData'),
      appPath: app.getAppPath(),
      security: BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(),
    }));
    assert.equal(metadata.version, version);
    assert.equal(metadata.arch, 'arm64');
    assert.equal(metadata.packaged, true);
    assert.equal(metadata.profile, path.resolve(profile));
    assert.equal(metadata.security.sandbox, true);
    assert.equal(metadata.security.contextIsolation, true);
    assert.equal(metadata.security.nodeIntegration, false);
    assert.deepEqual(
      await page.evaluate(() => ({
        version: window.c64Desktop.version,
        platform: window.c64Desktop.platform,
      })),
      { version: version, platform: 'darwin' }
    );
    checks.push('Final packaged arm64 app starts with real preload, sandbox and an isolated profile');
    const menu = await electron.evaluate(({ Menu }) => {
      const collect = items =>
        items.flatMap(item => [
          { label: item.label, role: item.role, accelerator: item.accelerator },
          ...(item.submenu ? collect(item.submenu.items) : []),
        ]);
      return collect(Menu.getApplicationMenu().items);
    });
    assert.ok(
      menu.some(item => item.accelerator === 'CmdOrCtrl+,'),
      'Expected the settings shortcut'
    );
    for (const item of menu) {
      assert.doesNotMatch(
        item.accelerator || '',
        /^(?:CmdOrCtrl|CommandOrControl|Cmd|Command|Ctrl|Control)\+R$/i
      );
      assert.doesNotMatch(item.label || '', /^(?:Reload App|App neu laden)$/i);
      assert.doesNotMatch(item.role || '', /^(?:reload|forceReload)$/i);
    }
    checks.push('Packaged native menu has no reload command or plain Cmd/Ctrl+R binding');
    const photoSizes = await page.evaluate(async () =>
      Promise.all(
        ['1541', 'disk', 'c64-keyboard'].map(async name => {
          const photo = new Image();
          photo.src = 'assets/originals/' + name + '.webp';
          await photo.decode();
          return photo.naturalWidth;
        })
      )
    );
    assert.ok(photoSizes.every(width => width > 100));
    checks.push('The packaged renderer opens and decodes all three hardware photographs');
    await page.evaluate(async config => {
      window.__macIndexProgress = [];
      window.__macIndexOff = window.c64Desktop.onFileIndexProgress(status =>
        window.__macIndexProgress.push(status)
      );
      const result = await window.c64Desktop.fileIndex('start', config);
      if (!result.ok) throw Error(result.error);
    }, fixture.config);
    await page.waitForFunction(
      () => window.__macIndexProgress.some(status => status.phase === 'complete'),
      null,
      { timeout: 15000 }
    );
    const indexed = await page.evaluate(
      config => window.c64Desktop.fileIndex('search', config, { query: 'Adventure', sort: 'date' }),
      fixture.config
    );
    assert.equal(indexed.ok, true);
    assert.equal(indexed.total, 2);
    assert.deepEqual(
      indexed.results.map(entry => entry.path),
      ['/SD/GAMES/Adventure.d64', '/USB0/Adventure.d64']
    );
    assert.equal(indexed.results[0].datePrecision, 'exact');
    await page.evaluate(() => window.__macIndexOff());
    checks.push('Real sandboxed index IPC scans SD/USB paths over local FTP and sorts MLSD timestamps');
    const remove = async (remote, directory) =>
      page.evaluate(
        async ({ config, remote, directory }) => {
          const result = await window.c64Desktop.request(crypto.randomUUID(), {
            url: 'http://127.0.0.1:6464/delete',
            method: 'DELETE',
            headers: { 'X-U64-Config': JSON.stringify(config) },
            body: new TextEncoder().encode(JSON.stringify({ path: remote, directory })),
          });
          if (!result.ok) throw Error(result.error);
          return { status: result.status, data: JSON.parse(new TextDecoder().decode(result.body)) };
        },
        { config: fixture.config, remote, directory }
      );
    assert.equal((await remove('/SD/GAMES/Adventure.d64', false)).status, 200);
    assert.equal((await remove('/SD/Empty', true)).status, 200);
    const locked = await remove('/SD/GAMES/Locked.sid', false);
    assert.equal(locked.status, 400);
    assert.match(locked.data.error, /550.*locked/i);
    checks.push(
      'Packaged native IPC deletes a file/empty folder using CWD and preserves a server deletion error'
    );
    await page.keyboard.press('Meta+8');
    const studio = page.locator('.pcm-studio');
    await studio.waitFor({ state: 'visible' });
    const wav = Buffer.alloc(8044, 128);
    wav.write('RIFF');
    wav.writeUInt32LE(8036, 4);
    wav.write('WAVE', 8);
    wav.write('fmt ', 12);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24);
    wav.writeUInt32LE(8000, 28);
    wav.writeUInt16LE(1, 32);
    wav.writeUInt16LE(8, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(8000, 40);
    for (let i = 0; i < 8000; i++) wav[44 + i] = 128 + Math.round(Math.sin(i / 7) * 70);
    await studio
      .locator('input[accept^=".wav"]')
      .setInputFiles({ name: 'Mac-Pakettest.wav', mimeType: 'audio/wav', buffer: wav });
    await studio.getByText('Sample bereit', { exact: true }).waitFor();
    await studio.locator('.pcm-project summary').click();
    await studio.locator('.pcm-columns details summary').click();
    const download = async (label, name) => {
      const target = path.join(output, name);
      const pending = electron.evaluate(
        ({ BrowserWindow }, target) =>
          new Promise(resolve =>
            BrowserWindow.getAllWindows()[0].webContents.session.once('will-download', (_event, item) => {
              item.setSavePath(target);
              item.once('done', (_event, state) => resolve(state));
            })
          ),
        target
      );
      pending.catch(() => {});
      await electron.evaluate(() => true);
      await studio.getByRole('button', { name: label, exact: true }).click({ noWaitAfter: true });
      assert.equal(await pending, 'completed');
      return fs.readFileSync(target);
    };
    const before = await download('PCM exportieren', 'before.pcm');
    assert.ok(before.length > 0 && before.some(byte => byte !== 128));
    const project = await download('Audio-Projekt speichern', 'mac.pcmstudio');
    assert.equal(project.subarray(0, 8).toString(), 'PCMSTUD1');
    await studio.getByRole('button', { name: 'Audio entfernen', exact: true }).click();
    await studio
      .locator('input[accept=".pcmstudio"]')
      .setInputFiles({ name: 'mac.pcmstudio', mimeType: 'application/octet-stream', buffer: project });
    await studio.getByText('Sample bereit', { exact: true }).waitFor();
    assert.ok((await download('PCM exportieren', 'after.pcm')).equals(before));
    checks.push(
      'Final Mac UI imports WAV, exports through native download, restores a project and reproduces PCM bytes'
    );
    await page.getByRole('button', { name: 'Über die App', exact: true }).click();
    await page.locator('#cx-about-title').waitFor({ state: 'visible' });
    // Electron and the preload expose the exact package version (checked above).
    // About shows the shorter, human-readable name used by the manuals.
    const [base, beta] = version.split('-beta.');
    const label = beta && base.endsWith('.0') ? base.slice(0, -2) + ' Beta ' + beta : version;
    assert.equal(await page.locator('.cx-about-dialog .cx-app-version').innerText(), 'Version ' + label);
    await page.keyboard.press('Escape');
    await page.screenshot({ path: path.join(output, 'mac-packaged.png') });
    assert.deepEqual(errors, []);
    checks.push('The packaged version appears in About; no renderer errors');
    await page.getByRole('button', { name: 'Einstellungen', exact: true }).click();
    const openFromMenu = () =>
      electron.evaluate(({ Menu, BrowserWindow }) => {
        const item = Menu.getApplicationMenu().getMenuItemById('app-about');
        item.click(item, BrowserWindow.getFocusedWindow());
      });
    await openFromMenu();
    await openFromMenu();
    const about = page.locator('dialog[data-about-overlay][open]');
    await about.waitFor();
    assert.equal(await about.count(), 1);
    const portrait = about.locator('img[src$="breadbin-runner.jpg"]');
    assert.ok(
      await portrait.evaluate(async image => {
        await image.decode();
        return image.naturalWidth > 0;
      })
    );
    await page.keyboard.press('Escape');
    await about.waitFor({ state: 'detached' });
    assert.ok(await page.locator('.cx-settings').isVisible());
    await page.keyboard.press('Escape');
    checks.push('Native menu, repeated opening, original profile and return to Settings');
    // macOS keeps the menu after its last window closes. Exercise that route with
    // an unfinished first run in this isolated profile, before React is mounted.
    await page.evaluate(() => localStorage.removeItem('c64-command-setup-done'));
    const context = page.context();
    await electron.evaluate(
      ({ BrowserWindow }) =>
        new Promise(resolve => {
          const win = BrowserWindow.getAllWindows()[0];
          win.once('closed', () => resolve(true));
          win.close();
        })
    );
    const nextPage = context.waitForEvent('page');
    await openFromMenu();
    const reopened = await nextPage;
    reopened.setDefaultTimeout(18000);
    await reopened.locator('dialog[data-about-overlay][open]').waitFor();
    await reopened.keyboard.press('Escape');
    await reopened.locator('.cx-firstrun-backdrop').waitFor();
    assert.equal(await reopened.evaluate(() => localStorage.getItem('c64-command-setup-done')), null);
    checks.push('The app menu recreates a closed window and preserves the first-run wizard');
    fs.writeFileSync(
      path.join(output, 'report.json'),
      JSON.stringify(
        {
          success: true,
          version: metadata.version,
          architecture: metadata.arch,
          packaged: true,
          profileIsolated: true,
          hardwareTested: false,
          localFTPOnly: true,
          checks,
          errors,
        },
        null,
        2
      ) + '\n'
    );
    console.log(checks.join('\n'));
  } finally {
    if (electron) {
      await electron
        .evaluate(({ app }) => {
          setTimeout(() => app.quit(), 50);
          return true;
        })
        .catch(() => {});
      await electron.close();
    }
    await fixture.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
