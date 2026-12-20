'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'command-os-'));
try {
  for (const file of ['command-os.c', 'chain.s','banner.s','banner.h','studio-led.s','command-os.cfg','studio.h','music-studio.inc']) {
    fs.copyFileSync(path.join(root, 'native/command-os', file), path.join(stage, file));
  }
  for (const file of ['worldradio.c','stations.h']) fs.copyFileSync(path.join(root,'weltradio/c64',file),path.join(stage,file));
  fs.copyFileSync(path.join(root,'assets/neonhafen/icons.bin'),path.join(stage,'icons.bin'));
  fs.writeFileSync(path.join(stage, 'banner.bin'), require('../native/command-os/banner-art.cjs'));
  execFileSync(process.env.CL65 || 'cl65', ['-t', 'c64', '-C','command-os.cfg','-m','command-os.map','-O', '-Wc','--disable-opt,OptCmp8','-D','COMMAND_OS_STUDIO', '-Wl', '-D,__HIMEM__=$8000', '-o', 'command-os.prg', 'command-os.c', 'worldradio.c', 'chain.s', 'banner.s', 'studio-led.s'], {cwd: stage, stdio: 'inherit'});
  if(process.env.C64_MAP) fs.copyFileSync(path.join(stage,'command-os.map'),process.env.C64_MAP);
  const built = fs.readFileSync(path.join(stage, 'command-os.prg'));
  const output = path.join(root, 'assets/command-os/command-os.prg');
  if (process.argv.includes('--check')) assert.deepEqual(built, fs.readFileSync(output));
  else fs.writeFileSync(output, built);
} finally {
  fs.rmSync(stage, {recursive: true, force: true});
}
