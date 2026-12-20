#!/usr/bin/env python3
"""Compile the production C64 bitmap and 8x8 font into the desktop player."""

import base64
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
art = ROOT / 'assets/neonhafen'
payload = (art / 'pcm.bin').read_bytes()
glyphs = (art / 'glyphs.bin').read_bytes()
assert len(payload) == 2880 and len(glyphs) == 59 * 8
# The transport uses row 6 onwards. Keep complete 8x8 cells and their inks.
screen = bytearray(1000)
bitmap = bytearray(8000)
for dest, row in enumerate((0, 1, 2, 3, 5, 6)):
    screen[40*dest:40*(dest+1)] = payload[40*row:40*(row+1)]
    bitmap[320*dest:320*(dest+1)] = payload[320*(1+row):320*(2+row)]
target = ROOT / 'src/pcm/pcm-player-graphics.js'
text = target.read_text()
for name, data in [('SCREEN', screen), ('BITMAP', bitmap), ('GLYPHS', glyphs)]:
    pattern = rf"(?m)^  const {name}_B64='[^']*';$"
    replacement = f"  const {name}_B64='{base64.b64encode(data).decode()}';"
    text, count = re.subn(pattern, replacement, text)
    if count != 1:
        raise RuntimeError(f'Could not locate unique {name} asset in {target}')
target.write_text(text)
print(f'Compiled {len(screen)} screen, {len(bitmap)} bitmap and {len(glyphs)} font bytes')
