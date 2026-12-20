'use strict';
// Built with cc65 V2.19. Pass --check to verify without replacing the distributed files.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const radio = path.join(__dirname, '../weltradio');
const stations = require('../weltradio/stations.json');
const countries = ['US', 'DE', 'FR', 'ES', 'JP'];
if (stations.length !== 20 || stations.some((s, i) => s.country !== countries[Math.floor(i / 4)] ||
    ![s.name, s.genre, s.genreDe || s.genre].every(text => text.length <= 16 && /^[A-Z0-9 /&.-]+$/.test(text)))) {
  throw Error('The C64 radio screen needs four stations per country and up to 16 printable characters per label.');
}
const table = (symbol, values) => 'static const char* const ' + symbol + '[] = {\n' +
  values.map(text => '  ' + JSON.stringify(text) + ',').join('\n') + '\n};\n';
const header = '/* Generated from stations.json by scripts/build-radio-c64.cjs. */\n' +
  table('names', stations.map(s => s.name)) + table('genres', stations.map(s => s.genre)) +
  table('genres_de', stations.map(s => s.genreDe || s.genre));
const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'c64-world-radio-'));
try {
  fs.copyFileSync(path.join(radio, 'c64/worldradio.c'), path.join(stage, 'worldradio.c'));
  fs.writeFileSync(path.join(stage, 'stations.h'), header);
  for (const file of ['banner.h','banner.s']) fs.copyFileSync(path.join(radio,'../native/command-os',file),path.join(stage,file));
  fs.writeFileSync(path.join(stage,'banner.bin'),require('../native/command-os/banner-art.cjs'));
  execFileSync(process.env.CL65 || 'cl65', ['-t', 'c64', '-O', '-Wc','--disable-opt,OptCmp8', '--asm-define','STANDALONE=1','-o', 'WELTRADIO.prg', 'worldradio.c','banner.s'], {cwd:stage, stdio:'inherit'});
  const output = path.join(radio, 'WELTRADIO-TEST.prg');
  const headerPath = path.join(radio, 'c64/stations.h');
  if (process.argv.includes('--check')) {
    assert.equal(fs.readFileSync(headerPath, 'utf8'), header, 'Station header differs from stations.json');
    assert.deepEqual(fs.readFileSync(output), fs.readFileSync(path.join(stage, 'WELTRADIO.prg')), 'Rebuilt PRG differs');
  } else {
    fs.copyFileSync(path.join(stage, 'WELTRADIO.prg'), output);
    fs.writeFileSync(headerPath, header);
  }
} finally {
  fs.rmSync(stage, {recursive:true, force:true});
}
