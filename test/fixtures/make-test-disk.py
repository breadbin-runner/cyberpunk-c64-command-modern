#!/usr/bin/env python3
"""Builds the 40-track test image used by the disk tests.

Written from scratch so the project carries no third-party disk image. The
previous fixture was a real demo release - fine for private testing, not
something to publish in a repository. This one contains nothing but bytes
this script puts there.

The layout follows a 1541 disk extended to 40 tracks the way SPEED DOS does
it: the standard BAM at track 18 sector 0, plus entries for tracks 36-40 in
the area a stock 1541 leaves unused.

    python3 test/fixtures/make-test-disk.py
"""
import os
import struct

TRACKS = 40
# Sectors per track on a 1541: four zones with decreasing density.
def sectors_on(track):
    if track <= 17: return 21
    if track <= 24: return 19
    if track <= 30: return 18
    return 17

def offset_of(track, sector):
    """Byte offset of a sector, counting every track before it."""
    return (sum(sectors_on(t) for t in range(1, track)) + sector) * 256

SIZE = sum(sectors_on(t) for t in range(1, TRACKS + 1)) * 256   # 196608 for 40 tracks

def petscii(text, length):
    """Disk and file names are PETSCII, padded with $A0 like a real 1541."""
    raw = text.upper().encode('ascii', 'replace')[:length]
    return raw + b'\xa0' * (length - len(raw))

def build():
    image = bytearray(b'\x00' * SIZE)

    # --- BAM, track 18 sector 0 ------------------------------------------
    bam = offset_of(18, 0)
    image[bam + 0] = 18          # first directory track
    image[bam + 1] = 1           # first directory sector
    image[bam + 2] = 0x41        # DOS version 'A'
    image[bam + 3] = 0x80        # non-zero here is what marks the extended
                                 # 40-track format for SPEED DOS
    image[bam + 0x90:bam + 0xA0] = petscii('TESTDISK 40T', 16)
    image[bam + 0xA0:bam + 0xA2] = b'\xa0\xa0'
    image[bam + 0xA2:bam + 0xA4] = petscii('40', 2)          # disk ID
    image[bam + 0xA4] = 0xA0
    image[bam + 0xA5:bam + 0xA7] = b'2A'                     # DOS type
    image[bam + 0xA7:bam + 0xAA] = b'\xa0\xa0\xa0'

    def free_all(track, entry_at):
        """Marks every sector of a track free: a count plus a bitmap."""
        count = sectors_on(track)
        image[entry_at] = count
        bits = (1 << count) - 1
        image[entry_at + 1] = bits & 0xFF
        image[entry_at + 2] = (bits >> 8) & 0xFF
        image[entry_at + 3] = (bits >> 16) & 0xFF

    for track in range(1, 36):
        free_all(track, bam + 4 + (track - 1) * 4)
    # Tracks 36-40 sit at $C0 in the SPEED DOS layout.
    for track in range(36, 41):
        free_all(track, bam + 0xC0 + (track - 36) * 4)

    def take(track, sector):
        """Marks one sector as used, in whichever BAM area covers it."""
        entry = bam + 4 + (track - 1) * 4 if track < 36 else bam + 0xC0 + (track - 36) * 4
        image[entry] -= 1
        byte = entry + 1 + (sector // 8)
        image[byte] &= ~(1 << (sector % 8)) & 0xFF

    take(18, 0)   # the BAM itself
    take(18, 1)   # the first directory sector

    # --- Directory ---------------------------------------------------------
    # Eight entries fit in a sector, so sixteen files need two of them,
    # chained the way the 1541 does it: 18/1 points on to 18/4.
    DIRECTORY_SECTORS = [(18, 1), (18, 4)]
    for index, (track, sector) in enumerate(DIRECTORY_SECTORS):
        here = offset_of(track, sector)
        if index + 1 < len(DIRECTORY_SECTORS):
            image[here], image[here + 1] = DIRECTORY_SECTORS[index + 1]
        else:
            image[here] = 0x00
            image[here + 1] = 0xFF
        if (track, sector) != (18, 1):
            take(track, sector)

    # Laid out so the extended tracks have something worth testing:
    #   track 36 + 37 completely full (EXT A), track 38 all but one sector
    #   (EXT B), tracks 39 and 40 untouched. That leaves 1 + 17 + 17 = 35
    #   free blocks out on the extra tracks, and gives the delete tests a
    #   file whose chain really does run through them.
    # A placeholder entry - DEL type, zero blocks - is the decoration real
    # disks carry in their directory. The app has to dim those and refuse to
    # read the BAM as if it were file content, so the fixture carries one.
    files = [
        ('FORTY TRACK', 19, 0, 1),
        ('ALGORITHM 2014', 0, 0, 0),     # decoration: no type, no blocks
    ]
    files += [('FILLER %d' % index, 19, index, 1) for index in range(1, 13)]
    files.append(('EXT A', 36, 0, 34))   # fills tracks 36 and 37
    files.append(('EXT B', 38, 0, 16))   # track 38, one sector left free
    for index, (name, track, sector, blocks) in enumerate(files):
        dir_track, dir_sector = DIRECTORY_SECTORS[index // 8]
        entry = offset_of(dir_track, dir_sector) + 2 + (index % 8) * 32
        image[entry] = 0x82 if blocks else 0x80   # closed PRG, or closed DEL (decoration)
        image[entry + 1] = track
        image[entry + 2] = sector
        image[entry + 3:entry + 19] = petscii(name, 16)
        struct.pack_into('<H', image, entry + 28, blocks)

    # --- File contents ----------------------------------------------------
    # A tiny BASIC program: 10 PRINT "HELLO"  -  enough for the preview to
    # have something real to decode, and entirely our own.
    basic = bytes([
        0x01, 0x08,                                 # load address $0801
        0x0B, 0x08,                                 # next line pointer
        0x0A, 0x00,                                 # line number 10
        0x99,                                       # PRINT token
        0x22, ord('H'), ord('I'), 0x22,             # "HI"
        0x00,                                       # end of line
        0x00, 0x00,                                 # end of program
    ])
    def chain_of(track, sector, blocks):
        """Walks forward sector by sector, rolling onto the next track when
        the current one runs out - the way a real file is laid down."""
        out = []
        while len(out) < blocks:
            if sector >= sectors_on(track):
                track += 1
                sector = 0
            out.append((track, sector))
            sector += 1
        return out

    for name, track, sector, blocks in files:
        if not blocks:
            continue
        chain = chain_of(track, sector, blocks)
        for step, (this_track, this_sector) in enumerate(chain):
            here = offset_of(this_track, this_sector)
            last = step == len(chain) - 1
            if last:
                image[here] = 0x00
                image[here + 1] = len(basic) + 1
            else:
                next_track, next_sector = chain[step + 1]
                image[here] = next_track
                image[here + 1] = next_sector
            if step == 0:
                image[here + 2:here + 2 + len(basic)] = basic
            take(this_track, this_sector)

    return bytes(image)

if __name__ == '__main__':
    data = build()
    target = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'test-disk-40t.d64')
    with open(target, 'wb') as handle:
        handle.write(data)
    print(f'{os.path.basename(target)}  ({len(data)} bytes, {TRACKS} tracks)')
