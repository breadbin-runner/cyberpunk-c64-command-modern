#!/usr/bin/env python3
"""Create two small, blank 35-track 1541 disk images for drag-and-drop QA."""
from pathlib import Path
import sys

SECTORS = [0] + [21] * 17 + [19] * 7 + [18] * 6 + [17] * 5
assert len(SECTORS) == 36 and sum(SECTORS) == 683


def disk(name: str, disk_id: str) -> bytes:
    data = bytearray(683 * 256)
    bam_offset = sum(SECTORS[1:18]) * 256
    bam = memoryview(data)[bam_offset:bam_offset + 256]
    bam[0:4] = bytes((18, 1, 0x41, 0))
    for track in range(1, 36):
        sectors = SECTORS[track]
        offset = 4 + (track - 1) * 4
        if track == 18:
            continue  # Reserve the complete directory track, as a formatted 1541 does.
        bam[offset] = sectors
        bits = (1 << sectors) - 1
        bam[offset + 1:offset + 4] = bits.to_bytes(3, 'little')
    bam[0x90:0xA0] = name.encode('ascii').ljust(16, b'\xA0')
    bam[0xA0:0xA2] = b'\xA0\xA0'
    bam[0xA2:0xA4] = disk_id.encode('ascii')
    bam[0xA4:0xA7] = b'\xA0' + b'2A'
    directory_offset = bam_offset + 256
    data[directory_offset:directory_offset + 2] = b'\x00\xFF'
    return bytes(data)


target = Path(sys.argv[1])
target.mkdir(parents=True, exist_ok=True)
for name, disk_id in [('DUMMY-A', 'A1'), ('DUMMY-B', 'B2')]:
    filename = target / f'{name}.d64'
    filename.write_bytes(disk(name, disk_id))
    print(f'{filename.name}: {filename.stat().st_size} bytes, empty 35-track D64')
