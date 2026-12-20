"""Original 8x8 pixel glyphs for German UI letters; no original font outlines are copied."""
from pathlib import Path
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
root=Path(__file__).resolve().parent.parent
patterns={
'ä':['00000000','00100100','00000000','00111100','00000110','00111110','01100110','00111110'],
'ö':['00000000','00100100','00000000','00111100','01100110','01100110','01100110','00111100'],
'ü':['00000000','00100100','00000000','01100110','01100110','01100110','01100110','00111110'],
'Ä':['00100100','00000000','00111100','01100110','01100110','01111110','01100110','01100110'],
'Ö':['00100100','00000000','00111100','01100110','01100110','01100110','01100110','00111100'],
'Ü':['00100100','00000000','01100110','01100110','01100110','01100110','01100110','00111100'],
'ß':['00000000','00111000','01101100','01101100','01111000','01101100','01101100','01111000']}
names={c:'uni%04X'%ord(c) for c in patterns};glyphs={'.notdef':TTGlyphPen(None).glyph()}
for c,rows in patterns.items():
 pen=TTGlyphPen(None)
 for row,bits in enumerate(rows):
  for col,bit in enumerate(bits):
   if bit=='1':
    x=col*256;y=(7-row)*256
    pen.moveTo((x,y));pen.lineTo((x,y+256));pen.lineTo((x+256,y+256));pen.lineTo((x+256,y));pen.closePath()
 glyphs[names[c]]=pen.glyph()
f=FontBuilder(2048,isTTF=True);f.setupGlyphOrder(['.notdef',*names.values()]);f.setupCharacterMap({ord(c):n for c,n in names.items()});f.setupGlyf(glyphs);f.setupHorizontalMetrics({n:(2048,0) for n in glyphs});f.setupHorizontalHeader(ascent=1792,descent=-256);f.setupNameTable({'familyName':'Command German Pixels','styleName':'Regular','uniqueFontIdentifier':'Command German Pixels 1.0','fullName':'Command German Pixels','psName':'CommandGermanPixels','version':'Version 1.0','copyright':'Original supplementary pixel glyphs, 2026. MIT license.'});f.setupOS2(sTypoAscender=1792,sTypoDescender=-256,usWinAscent=2048,usWinDescent=256);f.setupPost();f.font.flavor='woff2';f.save(root/'assets/Command-German.woff2')
