/* The unchanged C64 Pro Mono font bundled with this app exposes the two C64
 * character-generator banks in screen-code order at U+EE00 and U+EF00.
 * Bit 7 is part of the screen code and selects the inverse glyph in each bank.
 * See https://style64.org/petscii/ and the existing notice in assets/license.txt.
 */
const directoryGlyphAtlases = new Map();

const C64DirectoryGlyphs = {
  character(screenCode, lowerCase = false) {
    const bank = lowerCase ? 0xef00 : 0xee00;
    return String.fromCharCode(bank + (screenCode & 0xff));
  },
  // Screen code n occupies cell (n % 16, n >> 4) in this 128 × 128
  // white-on-transparent atlas. Use drawImage with smoothing disabled.
  atlas(lowerCase = false) {
    if (!directoryGlyphAtlases.has(lowerCase)) {
      const pending = makeDirectoryGlyphAtlas(lowerCase).catch(error => {
        directoryGlyphAtlases.delete(lowerCase);
        throw error;
      });
      directoryGlyphAtlases.set(lowerCase, pending);
    }
    return directoryGlyphAtlases.get(lowerCase);
  }
};

async function makeDirectoryGlyphAtlas(lowerCase) {
  // At 32 px the original 8 × 8 pixels each occupy four device pixels.
  // Sampling their centers avoids platform-specific edge antialiasing.
  const glyphSize = 32;
  const atlasSize = 128;
  const font = glyphSize + 'px "C64 Pro Mono"';
  const face = await document.fonts.load(font, C64DirectoryGlyphs.character(1, lowerCase));
  if (!face.length) throw new Error('C64 Pro Mono is unavailable');
  const enlarged = document.createElement('canvas');
  enlarged.width = enlarged.height = 16 * glyphSize;
  const context = enlarged.getContext('2d');
  context.font = font;
  context.textBaseline = 'alphabetic';
  context.fillStyle = 'white';
  for (let code = 0; code < 256; code++) {
    // The face ascends 7/8 em and descends 1/8 em.
    context.fillText(C64DirectoryGlyphs.character(code, lowerCase),
      (code % 16) * glyphSize, (code >> 4) * glyphSize + 28);
  }
  const source = context.getImageData(0, 0, enlarged.width, enlarged.height).data;
  const atlas = document.createElement('canvas');
  atlas.width = atlas.height = atlasSize;
  const output = atlas.getContext('2d');
  const mask = output.createImageData(atlasSize, atlasSize);
  for (let y = 0; y < atlasSize; y++) {
    for (let x = 0; x < atlasSize; x++) {
      const alpha = source[4 * ((y * 4 + 2) * enlarged.width + x * 4 + 2) + 3];
      if (alpha >= 128) {
        const start = 4 * (y * atlasSize + x);
        mask.data.fill(255, start, start + 4);
      }
    }
  }
  output.putImageData(mask, 0, 0);
  return atlas;
}

if (typeof module === 'object' && module.exports) {
  module.exports = C64DirectoryGlyphs;
}
