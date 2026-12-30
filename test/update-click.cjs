'use strict';
// VORUEBERGEHEND: klickt sich in der gepackten App durch das Update, wie ein Mensch.
const { execFileSync } = require('node:child_process');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function evaluate(page, expression) {
  const list = await (await fetch('http://127.0.0.1:9333/json')).json();
  const target = list.find(item => item.url.endsWith(page));
  if (!target) return null;
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const answer = new Promise(resolve => { socket.onmessage = event => resolve(JSON.parse(event.data)); });
  socket.send(JSON.stringify({ id: 1, method: expression ? 'Runtime.evaluate' : 'Page.reload', params: expression ? { expression } : {} }));
  const result = await answer;
  socket.close();
  return result.result?.result?.value ?? null;
}
async function until(page, expression, ms = 120000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(500)) {
    const value = await evaluate(page, expression).catch(() => null);
    if (value) return value;
  }
  throw Error('Nicht gefunden: ' + expression);
}
(async () => {
  await until('index.html', "document.readyState==='complete'");
  await wait(3000);
  await evaluate('index.html', "localStorage.setItem('c64-command-setup-done','1');localStorage.setItem('c64tool-ultimate-enabled','false')");
  await evaluate('index.html', '');
  console.log('Knopf:', await until('index.html', "document.querySelector('.modern-update')?.title"));
  await evaluate('index.html', "document.querySelector('.modern-update').click()");
  await wait(4000);
  if (process.platform === 'win32')
    execFileSync('powershell', ['-NoProfile', '-Command', "$s=New-Object -ComObject WScript.Shell; Get-Process | ? { $_.MainWindowTitle } | % { $_.Name+' ['+$_.MainWindowTitle+']' }; [void]$s.AppActivate('Check for updates'); Start-Sleep 1; $s.SendKeys('{ENTER}')"], { stdio: 'inherit' });
  else execFileSync('osascript', ['-e', 'tell application "System Events" to keystroke return'], { stdio: 'inherit' });
  console.log('Lader:', await until('update.html', "!document.getElementById('next').hidden&&document.getElementById('next').textContent+' | '+document.getElementById('hint').textContent", 240000));
  await evaluate('update.html', "document.getElementById('next').click()");
})().catch(error => { console.error(error); process.exit(1); });
