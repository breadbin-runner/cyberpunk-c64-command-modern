#!/usr/bin/env python3
"""Recreate directory-art.d64. Original cassette artwork drawn with PETSCII.

A stock 1541, LOAD "$",8 and LIST are sufficient to see the artwork.
The title line tests reverse video, the rings, shading and border use
graphics bytes, and a cursor-down byte inside quotes tests a reverse glyph.
The deliberately unused slot in the first sector must not end the listing.

Independent references beside the generated disk come from VICE x64sc 3.9
with a PAL C64, the standard 901225-01 character ROM and a 1541 drive.
After LOAD "$",8 and LIST, save the unfiltered borderless 320x200 screen
(VICIIFilter=0 and VICIIBorderMode=3). directory-art-reference.png crops
rows 13 through 23 inclusive from this capture, the header through READY.
From the same machine use monitor command bsave "screen.bin" 0 0400 07e7.
directory-art-screen.hex is the matching 11 rows of 40 bytes from this dump.
"""
from pathlib import Path

SECTORS = [0] + [21] * 17 + [19] * 7 + [18] * 6 + [17] * 5


def offset(track, sector):
    return (sum(SECTORS[:track]) + sector) * 256


def make_image():
    image = bytearray(sum(SECTORS) * 256)
    bam = offset(18, 0)
    image[bam:bam + 4] = bytes([18, 1, 0x41, 0])
    for track, count in enumerate(SECTORS[1:], 1):
        entry = bam + track * 4
        image[entry] = count
        image[entry + 1:entry + 4] = ((1 << count) - 1).to_bytes(3, 'little')

    def allocate(track, sector):
        entry = bam + track * 4
        image[entry] -= 1
        image[entry + 1 + sector // 8] &= ~(1 << (sector % 8))

    image[bam + 0x90:bam + 0xab] = b'PETSCII MIXTAPE'.ljust(18, b'\xa0') + b'64\xa02A\xa0\xa0\xa0\xa0'
    for sector in (0, 1, 4):
        allocate(18, sector)
    first, last = offset(18, 1), offset(18, 4)
    image[first:first + 2] = bytes([18, 4])
    image[last:last + 2] = bytes([0, 255])

    horizontal, vertical = b'\xc0', b'\xc2'
    top_left, top_right, bottom_left, bottom_right = b'\xb0', b'\xae', b'\xad', b'\xbd'
    ring, stipple = b'\xd7', b'\xa6'
    panel = [
        top_left + horizontal * 14 + top_right,
        vertical + b'  ' + ring + horizontal * 8 + ring + b'  ' + vertical,
        vertical + b'  ' + b'\xce' + stipple * 8 + b'\xcd' + b'  ' + vertical,
        vertical + b'    MIX 64    ' + vertical,
        vertical + b'  ' + top_left + horizontal * 8 + top_right + b'  ' + vertical,
        bottom_left + horizontal * 2 + b'\xb1' + horizontal * 8 + b'\xb1' + horizontal * 2 + bottom_right,
    ]
    assert all(len(line) == 16 for line in panel)
    entries = [(0x80, line, 0, 0) for line in panel]
    entries += [(0x80, b'KEY \x11', 0, 0), (0x82, b'PLAY MIX', 1, 1)]
    # One vacant slot among the picture rows, and the PRG in the next sector.
    for (kind, name, track, blocks), slot in zip(entries, [0, 1, 3, 4, 5, 6, 7, 8]):
        base = (first if slot < 8 else last) + (slot % 8) * 32 + 2
        image[base:base + 3] = bytes([kind, track, 0])
        image[base + 3:base + 19] = name.ljust(16, b'\xa0')
        image[base + 28:base + 30] = blocks.to_bytes(2, 'little')
    # A runnable one-line 10 PRINT"MIX" program, stored in one data sector.
    program = bytes.fromhex('01 08 0c 08 0a 00 99 22 4d 49 58 22 00 00 00')
    allocate(1, 0)
    image[:2] = bytes([0, 1 + len(program)])
    image[2:2 + len(program)] = program
    assert len(image) == 174848
    return image


if __name__ == '__main__':
    Path(__file__).with_name('directory-art.d64').write_bytes(make_image())
