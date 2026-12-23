"""Exercise the actual Command OS and generated PCM player with simulated I/O.
Run from the project root with py65 installed. No ROM, audio or network required.
"""
from collections import deque
from pathlib import Path
import json
import runpy
import subprocess

from py65.devices.mpu6502 import MPU

radio = runpy.run_path(str(Path(__file__).with_name('world-radio-emulator.py')))
player = json.loads(subprocess.check_output(['node', '-e', r"""
const fs=require('node:fs'),vm=require('node:vm');
const source=['pcm-audio','pcm-player-graphics','pcm-player']
  .map(name=>fs.readFileSync('src/pcm/'+name+'.js','utf8')).join('\n');
const pcm=vm.runInNewContext(source+'\nPcmPlayer',{Uint8Array,DataView,TextEncoder});
const silence=new Uint8Array(110250).fill(128);
const data=pcm.studioPlayer(silence,11025,pcm.marker('1234567800000000'),'TEST.WAV');
console.log(JSON.stringify(data.map(({address,data})=>[address,Array.from(data)])));
"""]))


class Studio(radio['Ultimate']):
    def __getitem__(self, addr):
        if addr == 0xdf21 and self.ram[1]&7 == 6:
            return 0x10
        return super().__getitem__(addr)

    def __setitem__(self, addr, value):
        if self.ram[1]&7 == 6:
            if addr == 0xd011 and value == 0x3b:
                assert self.ram[0xd012] >= 252, 'VIC updated before the lower border'
            if self.ram[0xd011] == 0x3b:
                active = 0xa000 if self.ram[0xdd00]&3==1 else 0xe000
                assert not active <= addr < active+0xa00, 'Visible title overwritten'
            if addr == 0xdf01 and value == 0x91:
                dest = int.from_bytes(self.ram[0xdf02:0xdf04], 'little')
                assert self.ram[0xdf04:0xdf09] == bytes([240,255,255,16,0])
                self.ram[dest:dest+16] = b'1234567800000000'
                return
            if 0xdf20 <= addr < 0xdf60:
                self.audio[addr-0xdf20] = value
                return
        super().__setitem__(addr, value)


hw = Studio('', [], False)
ram = hw.ram
prg = Path('assets/command-os/command-os.prg').read_bytes()
address = int.from_bytes(prg[:2], 'little')
ram[address:address+len(prg)-2] = prg[2:]
ram[0], ram[1], ram[0x288], ram[0xcc] = 0x2f, 0x37, 4, 1
ram[0xdd00], ram[0xd018], ram[0xd011] = 3, 0x16, 0x1b
entry = prg.index(b'\x9e', 2, 16)+1
cpu = MPU(memory=hw, pc=int(prg[entry:prg.index(0,entry)]))
keys = deque([ord('4'),ord('2'),13,32])
transport = deque([32,32,ord('G'),136])

def header(name):
    # The shared background is from OS. Each view swaps two cropped tiles.
    image = bytearray(Path('assets/neonhafen/os.bin').read_bytes()[320:])
    variant = Path('assets/neonhafen/'+name+'.bin').read_bytes()[320:]
    for column, width, rows in ((0,24,3),(29,6,4)):
        for y in range(1,rows+1):
            area = slice(320*y+8*column,320*y+8*(column+width))
            image[area] = variant[area]
    return image


banners = {0:header('os'),1:header('studio'),4:header('pcm')}
views = [0,1,4,4,4,1,0]
seen = []
boot = None
restore_tested = False
for step in range(2_000_000):
    if not restore_tested and ram[1] == 0x34:
        # A RESTORE interrupt must return even while the KERNAL is banked out.
        pc = cpu.pc
        cpu.nmi()
        cpu.step()
        assert cpu.pc == pc, 'RESTORE interrupted the tile reader'
        restore_tested = True
    if step % 100 == 0:
        ram[0xa2] = (cpu.processorCycles//16420)&255
        command = ram[0xc005]
        seq = ram[0xc006]
        if command in (6,8) and seq and ram[0xc007] != seq:
            if command == 8:
                for base, payload in player:
                    start = int(base,16)
                    ram[start:start+len(payload)] = bytes(payload)
            ram[0xc040:0xc050] = b'1234567800000000'
            ram[0xc050:0xc055] = (110250).to_bytes(3,'little') + (11025).to_bytes(2,'little')
            ram[0xc05a:0xc063] = b'TEST.WAV\0'
            ram[0xc007] = seq
    if cpu.pc == 0xffe1:  # STOP
        cpu.p &= ~2
        cpu.pc = cpu.stPopWord()+1
    elif cpu.pc == 0xffe4:  # GETIN in the active PCM player
        assert ram[0xc00b] == 6 and ram[0xd018] == 8 and ram[0xdd00]&3 == 1
        assert ram[0xd011] == 0x3b
        assert hw.audio[0] == (0 if len(transport)==3 else 1)
        cpu.a = transport.popleft()
        if not transport:
            keys.extend([136,136,ord('Q')])
        cpu.pc = cpu.stPopWord()+1
    elif cpu.pc >= 0xe000:
        if cpu.pc == 0xe5b4:
            view = ram[0xc00b]
            assert (ram[0xdd00]&3,ram[0xd018]) in ((0,0x78),(1,8))
            bitmap=0xa000 if ram[0xdd00]&3==1 else 0xe000
            assert ram[1] == 0x36
            assert ram[0xd011] == 0x3b
            assert ram[bitmap:bitmap+0xa00] == banners[view], 'Incorrect header in active bank'
            if boot is None:
                boot = bytes(hw.under_io[:3072])
                home = bytes(ram[0xe000:0xea00])
            assert boot == hw.under_io[:3072], 'Player or colour writes damaged title tiles'
            if view == 0:
                assert home == ram[bitmap:bitmap+0xa00]
            if view == 4:
                assert 'TEST.WAV' in hw.screen_line(9), (seen, hw.screen_line(9), ram[0xc005:0xc00e], list(keys))
                if len(seen)==4:
                    assert 'SAMPLE FROM MODERN' in hw.screen_line(8)
                    assert 'LOAD SELECTION' in hw.screen_line(17)
                    # Verify the bitmap's colour matrix too, not just the conio text.
                    assert hw.under_io[0xc00+8*40+2+len('SAMPLE FROM MODERN')] == 0, 'Stale German title'
                if len(seen)>2:
                    assert ram[0xc00c] == 66 and '100%' in hw.screen_line(13)
            seen.append(view)
            if len(seen)==7:
                break
        radio['kernal'](cpu, hw, deque())
    else:
        cpu.step()
    if keys and not ram[0xc6] and not ram[0xc005] and ram[0xc00b] == views[len(seen)]:
        if ram[0xc00b] != 4 or ram[0xc00c] == (64 if len(seen)==2 else 66):
            hw.press(keys.popleft())
assert seen == views, (seen,hex(cpu.pc),list(keys),list(transport))
assert restore_tested and ram[0xfffa:0xfffc] == b'\0\0'
assert not transport and hw.audio[0] == 0
print('PASS Command OS / studio / PCM info, upload, pause, resume / studio / home, both VIC banks and artwork intact')
