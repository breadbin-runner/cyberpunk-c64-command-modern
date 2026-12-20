'use strict';
const fs = require('node:fs');
const path = require('node:path');
const MAX_BYTES = 5 * 1024 * 1024;
const formats = {
  '.ttf': { signature: ['00010000', '74727565'], mime: 'font/ttf' },
  '.otf': { signature: ['4f54544f'], mime: 'font/otf' },
  '.woff': { signature: ['774f4646'], mime: 'font/woff' },
  '.woff2': { signature: ['774f4632'], mime: 'font/woff2' },
};
function validateFont(name, bytes) {
  const format = formats[path.extname(name).toLowerCase()];
  if (
    !format ||
    !Buffer.isBuffer(bytes) ||
    bytes.length < 12 ||
    bytes.length > MAX_BYTES ||
    !format.signature.includes(bytes.subarray(0, 4).toString('hex'))
  )
    throw Error('Unsupported or invalid font file (maximum 5 MB).');
  return format;
}
function createFontStore(userData) {
  const folder = path.join(userData, 'fonts'),
    file = path.join(folder, 'custom-font'),
    config = path.join(folder, 'selection.json');
  function read() {
    try {
      const meta = JSON.parse(fs.readFileSync(config, 'utf8'));
      if (meta.selected !== 'custom' || typeof meta.ext !== 'string') return null;
      const stat = fs.statSync(file);
      if (stat.size > MAX_BYTES) throw Error('Font too large');
      const data = fs.readFileSync(file),
        format = validateFont('font' + meta.ext, data);
      return { url: `data:${format.mime};base64,${data.toString('base64')}` };
    } catch {
      return null;
    }
  }
  function choose(source) {
    const stat = fs.statSync(source);
    if (!stat.isFile() || stat.size > MAX_BYTES)
      throw Error('Unsupported or invalid font file (maximum 5 MB).');
    const data = fs.readFileSync(source);
    validateFont(source, data);
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, data, { mode: 0o600 });
    fs.renameSync(tmp, file);
    fs.writeFileSync(
      config,
      JSON.stringify({ selected: 'custom', ext: path.extname(source).toLowerCase() }),
      { mode: 0o600 }
    );
    return read();
  }
  function reset() {
    for (const target of [file, config])
      try {
        fs.unlinkSync(target);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
  }
  return { read, choose, reset };
}
module.exports = { MAX_BYTES, validateFont, createFontStore };
