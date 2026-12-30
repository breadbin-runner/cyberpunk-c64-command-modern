'use strict';
// Echter Durchlauf des Updates per Klick, nur für die leeren Rechner bei GitHub. Ersetzt die installierte App!
// electron test/update-native.cjs <Setup oder DMG> <Programmdatei der installierten App> <Ordner für Bilder>
const { app, screen, session, protocol, BrowserWindow } = require('electron');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), { Readable } = require('node:stream');
const { installProtocol } = require('../src/main.cjs');
const { createLoader } = require('../src/update/loader.cjs');
const [file, exe, results] = process.argv.slice(-3).map(name => path.resolve(name));
if (!process.env.CI) throw Error('Nur für entbehrliche Testrechner.');
const { version } = require('../package.json');
const profile = path.join(results, 'profil');
fs.mkdirSync(profile, { recursive: true });
app.setPath('userData', profile);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const fail = error => { console.error(error); app.exit(1); };
process.on('unhandledRejection', fail);
setTimeout(() => fail(Error('Zeitüberschreitung')), 240000);

app.whenReady().then(async () => {
  const size = fs.statSync(file).size, hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  let calls = 0;
  const loader = createLoader({
    app: { isPackaged: true, getPath: name => (name === 'exe' ? exe : app.getPath(name)),
      once: (...args) => app.once(...args), quit: () => app.quit(), relaunch: () => fail(Error('Helfer startet nicht')) },
    BrowserWindow, screen, language: () => 'de',
    openSession() { const ses = session.fromPartition('test-update'); installProtocol(ses); return ses; },
    // Der erste Versuch scheitert, damit auch „Noch einmal“ geprüft ist.
    fetch: async () => (calls++ ? new Response(Readable.toWeb(fs.createReadStream(file))) : new Response('kaputt')),
  });
  if (!loader.ready()) throw Error('Die App gilt nicht als installiert.');
  loader.open({ version, size, sha256: hash.digest('hex'), downloadURL: 'https://example.invalid/' + path.basename(file) });
  const window = loader.window, page = code => window.webContents.executeJavaScript(code);
  const button = async text => {
    while (!(await page(`document.getElementById('next')?.textContent===${JSON.stringify(text)}`))) await wait(100);
    await wait(300);
    fs.writeFileSync(path.join(results, text.replace(' ', '-') + '.png'), (await window.webContents.capturePage()).toPNG());
    console.log(text + ': ' + (await page("document.getElementById('hint').textContent")));
    await page("document.getElementById('next').click()");
  };
  await button('Noch einmal');
  await button('Installieren');
});
