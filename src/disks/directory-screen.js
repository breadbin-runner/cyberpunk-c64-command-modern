// The drive returns a small BASIC program for LOAD "$",8. Its line numbers
// contain the file sizes. The name fields retain PETSCII graphics through LIST.
// References: mist64/dos1541 trnsfr.s and lstdir.s, mist64/c64rom basic/code3.s
// and kernal/editor.1.s. No disk bytes or file chains are modified here.
function directoryScreenRows(bytes, format, diskInfo) {
  const columns = 40;
  const rows = [];
  const colors = [];
  const colorKeys = [0x90,0x05,0x1c,0x9f,0x9c,0x1e,0x1f,0x9e,0x81,0x95,0x96,0x97,0x98,0x99,0x9a,0x9b];
  let row = 0, column = 0, ink = 14;
  let reverse = false, quoted = false;
  rows.colors = colors;
  rows.lowerCase = false;

  function ensureRow() {
    while (row >= rows.length) {
      rows.push(new Uint8Array(columns).fill(0x20));
      colors.push(new Uint8Array(columns).fill(ink));
    }
  }
  function put(code) {
    ensureRow();
    rows[row][column] = reverse ? code | 0x80 : code;
    colors[row][column] = ink;
    if (++column === columns) { column = 0; row++; }
  }
  function newLine() {
    row++;
    column = 0;
    reverse = false;
    quoted = false;
  }
  function print(byte) {
    if (byte === 0x0d || byte === 0x8d) { newLine(); return; }
    // DELETE operates even in the screen editor's quote mode. Some artists
    // use it to erase the opening quote and draw over the block-count field.
    if (byte === 0x14) {
      if (!column && !row) return;
      if (!column) { row--; column = columns; }
      column--;
      ensureRow();
      rows[row].copyWithin(column, column + 1);
      colors[row].copyWithin(column, column + 1);
      rows[row][columns - 1] = 0x20;
      colors[row][columns - 1] = ink;
      return;
    }
    if (byte < 0x20 || (byte >= 0x80 && byte < 0xa0)) {
      if (quoted) {
        put(byte < 0x20 ? byte | 0x80 : byte | 0x40);
        return;
      }
      switch (byte) {
        case 0x12: reverse = true; break;
        case 0x92: reverse = false; break;
        case 0x0e: rows.lowerCase = true; break;
        case 0x8e: rows.lowerCase = false; break;
        case 0x11: row++; break;
        case 0x91: row = Math.max(0, row - 1); break;
        case 0x1d: if (++column === columns) { column = 0; row++; } break;
        case 0x9d:
          if (column) column--;
          else if (row) { row--; column = columns - 1; }
          break;
        case 0x13: row = Math.max(0, rows.length - 25); column = 0; break;
        default: {
          const color = colorKeys.indexOf(byte);
          if (color !== -1) ink = color;
        }
      }
      return;
    }
    if (byte === 0x22) quoted = !quoted;
    if (byte < 0x60) put(byte & 0x3f);
    else if (byte < 0x80) put(byte & 0x5f);
    else if (byte === 0xff) put(0x5e);
    else put((byte & 0x7f) | 0x40);
  }
  function ascii(text) {
    for (const char of text) print(char.charCodeAt(0));
  }
  function listLine(number, content) {
    ascii(String(number) + ' ');
    // BASIC's quote flag and the screen editor's quote mode are independent.
    // A literal CR can reset the editor while LIST is still inside a string.
    let literal = false;
    for (const byte of content) {
      if (byte === 0) break;
      if (byte === 0x22) literal = !literal;
      const keyword = !literal && byte >= 0x80 && byte !== 0xff && BASIC_TOKENS[byte];
      if (keyword) ascii(keyword);
      else print(byte);
    }
    newLine();
  }

  const header = sectorOffset(format, format === 'd81' ? 40 : 18, 0);
  const nameAt = header + (format === 'd81' ? 4 : 0x90);
  const title = [0x12, 0x22];
  for (let i = 0; i < 16; i++) {
    const byte = bytes[nameAt + i];
    title.push(byte === 0xa0 ? 0x20 : byte);
  }
  title.push(0x22, 0x20);
  for (let i = 18; i < 23; i++) {
    const byte = bytes[nameAt + i];
    title.push(byte === 0xa0 ? (i === 22 && format !== 'd81' ? 0x31 : 0x20) : byte);
  }
  listLine(0, title);

  for (const entry of diskInfo.files) {
    const at = entry.entryOffset, type = bytes[at + 2];
    // A scratched slot has type $00 but often retains its name and track.
    // A *closed DEL* ($80) is a real listing entry and commonly carries art.
    if (!type) continue;
    const size = entry.sizeBlocks;
    const lastType = size < 10 ? 24 : size < 100 ? 23 : 22;
    const line = new Uint8Array(27).fill(0x20);
    const opening = lastType - 21;
    line[opening] = 0x22;
    line.set(bytes.subarray(at + 5, at + 21), opening + 1);
    line[opening + 17] = 0xa0;
    if (!(type & 0x80)) line[lastType - 3] = 0x2a;
    const typeName = FILE_TYPES[type & 0x0f] || '???';
    for (let i = 0; i < 3; i++) line[lastType - 2 + i] = typeName.charCodeAt(i);
    if (type & 0x40) line[lastType + 1] = 0x3c;
    // DOS changes the first shifted space into a closing quote; it strips
    // bit 7 from everything after that (including remaining padding).
    let close = opening + 1;
    while (line[close] !== 0xa0 && line[close] !== 0x22) close++;
    line[close] = 0x22;
    for (let i = close + 1; i < line.length; i++) line[i] &= 0x7f;
    listLine(size, line);
  }
  ascii(String(diskInfo.freeBlocks ?? '?') + ' BLOCKS FREE.');
  newLine();
  ascii('READY.');
  return rows;
}

if (typeof module === 'object' && module.exports) module.exports = {directoryScreenRows};
