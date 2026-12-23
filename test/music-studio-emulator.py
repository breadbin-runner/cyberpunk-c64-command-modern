"""Run the shipped Command OS via its BASIC entry. KERNAL, link, REU and sampler are fixtures."""
import runpy
import subprocess
import json
from itertools import groupby
from base64 import b64decode
from functools import lru_cache
from pathlib import Path
from collections import deque
from py65.devices.mpu6502 import MPU

radio = runpy.run_path(str(Path(__file__).with_name('world-radio-emulator.py')))
ROOT = Path(__file__).resolve().parents[1]
MAIL = 0xc000
LIGHT = MAIL + 15
RGB = [
    (0,0,0), (95,32,174), (0,72,125), (255,178,0), (0,205,238),
    (0,20,30), (24,45,198), (255,178,0), (0,196,44), (255,22,12),
]
TAG = b'0123456789abcdef'


@lru_cache(maxsize=1)
def studio_segments():
    generator = """
const fs=require('node:fs'),vm=require('node:vm');
const source=['pcm-audio','pcm-player-graphics','pcm-player'].map(name=>fs.readFileSync('src/pcm/'+name+'.js','utf8')).join('\\n');
const player=vm.runInNewContext(source+'\\nPcmPlayer',{Uint8Array});
const sample=Uint8Array.from({length:32000},(_,i)=>128+Math.round(100*Math.sin(i/15)));
const segments=player.studioPlayer(sample,8000,player.marker('0123456789abcdef'),'Test sample');
console.log(JSON.stringify(segments.map(s=>[s.address,Buffer.from(s.data).toString('base64')])));
"""
    output=subprocess.check_output(['node','-e',generator],cwd=ROOT)
    return [(int(addr,16),b64decode(data)) for addr,data in json.loads(output)]


class StudioDevice(radio['Ultimate']):
    def __init__(self):
        super().__init__('192.0.2.5', [radio['Session'](1, live_key=ord('P'))], True)
        self.footer = bytes(16)
        self.pcm_starts = []
        self.light_states = []
        self.light_entry = None
        self.light_ticks = [0]*7
        self.ticked_states = []
        self.led_frames = []
        self.led_zones = []
        self.led_writes = []
        self.led_unlocked = False
        self.defer_reply = False
        self.hold_upload = False

    def __getitem__(self, addr):
        if addr == 0xdf1c and self.defer_reply and self.reply_ready:
            return 0x10
        if addr == 0xdf21:
            return 0x10
        return super().__getitem__(addr)

    def __setitem__(self, addr, value):
        # The banner copies graphics under the I/O area while RAM is banked in.
        # Only validate actual I/O writes as LED or sampler transactions.
        if 0xd000 <= addr < 0xe000 and self.ram[1]&7 in (2,4):
            return super().__setitem__(addr,value)
        if addr == 0xd037 and value == 0x11:
            assert self.ram[MAIL+16] in (1,2,3) and not self.led_unlocked
            self.led_unlocked = True
        if 0xd200 <= addr < 0xd400:
            keyboard = addr >= 0xd300
            zone = 2 if keyboard else 1
            offset = addr & 255
            assert self.led_unlocked and self.ram[MAIL+16] & zone
            self.led_writes.append(offset)
            if offset == 255:
                # The last register commits a complete frame after the pixel
                # payload and intensity have been written for this zone.
                base,count = (0xd300,71) if keyboard else (0xd200,84)
                state = self.ram[LIGHT]
                r,g,b = RGB[state]
                level = self.ram[MAIL+22 if keyboard else MAIL+21]
                if state == 4:
                    r,g,b = 0,level,2*level
                elif state == 8:
                    r,g,b = 0,2*level,level//2
                color = 0xc0a0 + self.ram[0xc1a0]
                assigned = self.ram[color]
                if assigned and (state == 8 or keyboard and state in (6,7)):
                    scale = 2*level if state == 8 else 36
                    r,g,b = (component*scale//256 for component in self.ram[color+1:color+4])
                triplet = (g,r,b) if keyboard else (r,g,b)
                pixels = bytearray(triplet*count)
                writes = list(range(3*count))
                if keyboard and state == 6:
                    if not assigned: pixels[:] = bytes(len(pixels))
                    guide = self.ram[MAIL+23]
                    if guide in (22,33):
                        index = 3*guide
                        pixels[index:index+3] = bytes([235,255,128])
                        writes.extend(range(index,index+3))
                assert self.led_writes == writes+[253,254,255]
                assert self.ram[base:base+3*count] == pixels
                assert self.ram[base+253] == 0
                assert self.ram[base+254] == value == self.ram[MAIL+18+zone]
                self.led_zones.append(zone)
                self.led_writes.clear()
        if addr == MAIL+18 and self.led_unlocked:
            mask = self.ram[MAIL+16]
            assert self.led_zones == [z for z in (1,2) if mask & z]
            assert value == (self.ram[MAIL+18]+1)%256
            assert self.ram[MAIL+17] == self.ram[LIGHT]
            self.led_frames.append((self.ram[LIGHT],mask))
            self.led_zones.clear()
            self.led_unlocked = False
        if addr == MAIL and value == ord('C'):
            assert self.ram[MAIL+24] == 0x4c, 'CMOS published before the lighting trampoline'
            self.light_entry = int.from_bytes(self.ram[MAIL+25:MAIL+27], 'little')
            assert 0x0800 <= self.light_entry < 0x8000
        if addr == LIGHT:
            if value == 8:  # Radio may only announce LIVE after the ACK and sampler start.
                assert self.socket is not None and self.received == len(self.session.ack)
                assert self.audio[0] & 1
            elif value == 4:
                assert self.socket is None and self.audio[0] == 1
            elif value == 5:
                assert self.audio[0] == 0
            if not self.light_states or self.light_states[-1] != value:
                self.light_states.append(value)
        if addr == 0xdf01 and value == 0x91:
            dest = int.from_bytes(self.ram[0xdf02:0xdf04], 'little')
            pos = int.from_bytes(self.ram[0xdf04:0xdf07], 'little')
            size = int.from_bytes(self.ram[0xdf07:0xdf09], 'little')
            if pos == 0xfffff0:
                assert size == 16
                self.ram[dest:dest+size] = self.footer
            else:
                assert size in (128,512) and dest in (0x033c,0x9800)
                assert pos+size<=32000 or 0x200000<=pos<0x400000
                self.ram[dest:dest+size] = bytes([64])*size
        if 0xdf20 <= addr < 0xdf60 and self.socket is None:
            self.audio[addr-0xdf20] = value
            if addr == 0xdf20 and value == 1:
                self.pcm_starts.append((int.from_bytes(self.audio[5:8], 'big'), int.from_bytes(self.audio[9:12], 'big')))
            return
        super().__setitem__(addr,value)


def boot(direct=False, selection_ready=lambda:True, station_colors=None, radio_slot=None):
    hw = StudioDevice()
    data = (ROOT / 'assets/command-os/command-os.prg').read_bytes()
    if radio_slot is not None:
        data = data.replace(b'9907\0', b'2907\0')
        hw.sessions = [radio['Session'](radio_slot+1, live_key=32)]
        catalog = subprocess.check_output(['node', '-e',
            "process.stdout.write(require('./src/radio/radio-catalog.cjs').catalogImage(require('./weltradio/stations.json')))"], cwd=ROOT)
    elif direct:
        assert data.count(b'9907\0') == 1
        data = data.replace(b'9907\0', b'1907\0')
    offset = int.from_bytes(data[:2], 'little')
    hw.ram[offset:offset+len(data)-2] = data[2:]
    start = data.index(b'\x9e', 2, 16)+1
    cpu = MPU(memory=hw, pc=int(data[start:data.index(0,start)]))
    hw.ram[0],hw.ram[1],hw.ram[0x288],hw.ram[0xcc]=0x2f,0x37,4,1
    requests=[]
    stack_guard=bytes(range(16))
    guard_set=False
    def until(check, limit=600000):
        nonlocal guard_set
        for i in range(limit):
            if not guard_set and hw.ram[MAIL:MAIL+4]==b'CMOS':
                hw.ram[0x7ce0:0x7cf0]=stack_guard
                guard_set=True
            if guard_set and not i%512:
                assert hw.ram[0x7ce0:0x7cf0]==stack_guard, 'cc65 software stack exhausted'
            hw.ram[0xa2]=(cpu.processorCycles//16420)&255
            if cpu.pc == hw.light_entry:
                hw.light_ticks[hw.ram[MAIL+11]] += 1
                phase=hw.ram[LIGHT]
                if not hw.ticked_states or hw.ticked_states[-1] != phase:
                    hw.ticked_states.append(phase)
            if cpu.pc==0xffe1:  # STOP
                cpu.p &= ~cpu.ZERO
                cpu.pc=cpu.stPopWord()+1
            elif cpu.pc==0xffe4:  # GETIN used by the original bitmap player
                cpu.a=hw.ram[0x277] if hw.ram[0xc6] else 0
                hw.ram[0xc6]=0
                cpu.pc=cpu.stPopWord()+1
            elif cpu.pc >= 0xe000:
                radio['kernal'](cpu, hw, deque())
            else:
                cpu.step()
            cmd,seq=hw.ram[MAIL+5:MAIL+7]
            if cmd==6 and not selection_ready():
                hw.ram[MAIL+13]=(hw.ram[0xa2]//20)%254+1
            elif cmd==8 and hw.hold_upload:
                assert hw.ram[MAIL+12]==67
            elif cmd in (5,6,8,9) and seq!=hw.ram[MAIL+7]:
                requests.append(cmd)
                if cmd==9:
                    station=hw.ram[MAIL+12]-128
                    assert station==4
                    hw.ram[0xc0b0:0xc0b4]=bytes([1,32,112,255])
                elif cmd==5:
                    if hw.ram[MAIL+12]==126:
                        assert radio_slot is not None
                        hw.ram[0x8400:0x8400+len(catalog)]=catalog
                        hw.ram[MAIL+19:MAIL+21]=bytes([3,5])
                        hw.ram[MAIL+16]=3
                        hw.ram[0xc040:0xc052]=bytes([radio_slot,ord('T')])+b'1234567890abcdef'
                    if station_colors is not None:
                        assert hw.ram[MAIL+12]==127
                        for station,rgb in station_colors.items():
                            pos=0xc0a0+4*station
                            hw.ram[pos:pos+4]=bytes([1,*rgb])
                    hw.ram[0xc020:0xc02a]=b'192.0.2.5\0'
                else:
                    desc=TAG+(32000).to_bytes(3,'little')+(8000).to_bytes(2,'little')+(780).to_bytes(2,'little')+(34144).to_bytes(3,'little')+b'TEST SAMPLE\0'
                    hw.ram[0xc040:0xc040+len(desc)]=desc
                    hw.ram[0xc040+58:0xc040+94]=bytes([1,0,3]*12)
                    if cmd==8:
                        hw.footer=TAG
                        for address,segment in studio_segments():
                            hw.ram[address:address+len(segment)]=segment
                hw.ram[MAIL+7]=seq
            if not (i%64) and check():return
        raise AssertionError((hex(cpu.pc),hw.ram[MAIL:MAIL+14],hw.ram[0xc6],[hw.screen_line(y) for y in range(25)]))
    def screen(text,y):
        until(lambda:text in hw.screen_line(y))
    def press(key):
        hw.press(key if isinstance(key,int) else ord(key))
    return hw,requests,until,screen,press


if __name__=='__main__':
    # No key or cursor movement: launch the 18th station at the requested quality.
    direct,requests,wait,screen,press=boot(radio_slot=17)
    wait(lambda:direct.closes==1)
    assert b'18T#1234567890abcdef\n' in direct.events and b'STOP\n' in direct.events
    assert requests==[5] and (8,3) in direct.led_frames
    screen('SENDERWAHL',1)
    # A direct studio ticket does not grant SID access if both zones are turned off.
    wait(lambda:not direct.led_unlocked)
    direct.ram[MAIL+16]=0
    press('B');screen('SID AUS. LICHT IN DER APP AKTIVIEREN',23)
    press('S');screen('SID: AUS',17)
    print('PASS direct Programmatic station 18, stereo, both zones, session ticket and stop')
    hw,requests,until,screen,press=boot()
    screen('MUSIKSTUDIO',19)
    assert hw.ram[MAIL+4] == 4 and hw.ram[LIGHT] == 0
    press('2');screen('NOTIZBLOCK',0);press('A');until(lambda:hw.ram[0xc6]==0)
    press(136);screen('MUSIKSTUDIO',19)
    press('4');screen('WELTRADIO',9)
    assert not hw.led_frames and not hw.led_unlocked
    hw.ram[MAIL+19:MAIL+21] = bytes([8,12])
    hw.ram[MAIL+16] = 3
    until(lambda:hw.led_frames == [(1,3)])
    press('1');screen('SENDERWAHL',1)
    assert hw.ram[MAIL+11] == 2
    press('S');screen('STEREO L/R',17)
    assert hw.screen_line(17)[1]=='B'
    press('B');screen('BASS/HOEHEN',17)
    until(lambda:hw.light_ticks[2] >= 3)
    press(13);screen('SENDERWAHL',1);press('1');screen('RADIO STOPPEN',23)
    assert b'01H@\n' in hw.events and 'BASS/HOEHEN' in hw.screen_line(17)
    assert hw.light_states == [0,1,6,7,8]
    def transitions(frames):return [key for key,_ in groupby(frames)]
    assert transitions(hw.led_frames) == [(1,3),(6,3),(7,3),(8,3)]
    press('N');until(lambda:'RADIO STOPPEN' not in hw.screen_line(23) and hw.ram[0xc6]==0)
    assert hw.ram[LIGHT] == 8 and hw.audio[0] & 1 and not hw.closes
    assert transitions(hw.led_frames)[-1] == (8,3)
    assert hw.ram[MAIL+21:MAIL+23] == bytes([64,0])
    press('P');screen('RADIO STOPPEN',23);press('J');screen('TEST SAMPLE',9)
    assert hw.closes==1 and b'STOP\n' in hw.events and hw.ram[LIGHT] == 2
    hw.hold_upload=True
    press(13);until(lambda:hw.ram[MAIL+5]==8)
    for percent in (0,7,43,99):
        hw.ram[0xc09e]=percent
        screen('UPLOAD '+str(percent)+'%',13)
        assert hw.ram[LIGHT]==3
    hw.hold_upload=False
    screen('BEREIT',15);screen('UPLOAD 100%',13);assert not hw.pcm_starts
    assert hw.light_states[-3:] == [2,3,2]
    assert all(value==0x20 for row in (14,16) for value in hw.ram[0x400+40*row:0x400+40*(row+1)])
    state_cell=0x8000+19*40+29
    def player(color):
        until(lambda:hw.ram[MAIL+11]==6 and hw.ram[0xd011]==0x3b and hw.ram[state_cell]==color)
        assert hw.ram[0xdd00]&3==1 and hw.ram[0xd018]==8
        assert hw.ram[LIGHT] == {0x0d:4, 0x07:5, 0x0f:2}[color]
    press(' ');player(0x0d)
    assert hw.pcm_starts==[(0,32000)]
    until(lambda:hw.ram[MAIL+21:MAIL+23]==bytes([64,0]))
    press('B');until(lambda:hw.ram[MAIL+31]==0xb0 and hw.ram[MAIL+21:MAIL+23]==bytes([64,64]))
    assert hw.pcm_starts==[(0,32000)]
    until(lambda:hw.light_ticks[6] >= 3)
    tick=hw.ram[0xa2]
    until(lambda:(hw.ram[0xa2]-tick)%256>=12)
    press(' ');player(0x07);press(' ');player(0x0d)
    assert 0<hw.pcm_starts[-1][0]<32000
    press('S');player(0x0f);assert hw.audio[0]==0
    press('G');until(lambda:hw.ram[MAIL+14]==1)
    press(136);screen('READY',15);assert hw.audio[0]==0
    hw.footer=b'x'*16;press(' ');screen('CHECK REU',20)
    assert hw.ram[LIGHT] == 9
    press(13);screen('READY',15);press(' ');player(0x0d)
    press('G');until(lambda:hw.ram[MAIL+14]==0)
    prompt=0xa000+(22*40+2)*8
    caption=bytes(hw.ram[prompt:prompt+160])
    frame_count=len(hw.led_frames)
    press('W');until(lambda:hw.ram[prompt:prompt+160]!=caption);press('N')
    until(lambda:hw.ram[prompt:prompt+160]==caption)
    assert hw.audio[0]==1 and hw.ram[LIGHT] == 4
    assert all(state==4 for state,_ in hw.led_frames[frame_count:])
    press('W');until(lambda:hw.ram[prompt:prompt+160]!=caption);press('J');screen('SENDERWAHL',1)
    assert hw.audio[0]==0 and hw.ram[LIGHT] == 6
    press('P');screen('TEST SAMPLE',9);press(136);screen('WELTRADIO',9)
    assert hw.ram[LIGHT] == 1
    press(136);screen('MUSIKSTUDIO',19)
    assert hw.ram[LIGHT] == 0
    press('2');screen('NOTIZBLOCK',0);screen('A',5)
    assert hw.ticked_states == hw.light_states
    assert transitions(state for state,mask in hw.led_frames) == hw.light_states[1:]
    assert requests==[5,6,8,8,5,6]
    h,_,wait,s,k=boot(True);s('WELTRADIO',9)
    # Late zone permissions must apply the current colour even when the user
    # leaves the cursor still. Each independent zone uses its own intensity.
    h.ram[MAIL+19:MAIL+21]=bytes([3,5])
    h.ram[MAIL+16]=1;wait(lambda:h.led_frames==[(1,1)])
    h.ram[MAIL+16]=2;wait(lambda:h.led_frames==[(1,1),(1,2)])
    h.ram[MAIL+16]=0;k(136);s('MUSIKSTUDIO',19)
    assert h.led_frames==[(1,1),(1,2)]
    h.ram[MAIL+12]=1;s('WELTRADIO',9)
    # A SID preference from before the host's grant must never ask the relay
    # for the competing SID profile while a Programmatic zone is active.
    k('1');s('SENDERWAHL',1);k('S');s('SID: AUS',17);wait(lambda:h.screen_line(17)[1]=='B');k('B');s('SID: EIN',17)
    h.ram[MAIL+16]=1;s('STEREO L/R',17)
    h.ram[MAIL+16]=0;s('SID: EIN',17)
    h.ram[MAIL+16]=1;s('STEREO L/R',17)
    k(13);s('SENDERWAHL',1);h.defer_reply=True;k('1');wait(lambda:h.reply_ready and h.socket is not None)
    beat=h.ram[MAIL+8];wait(lambda:(h.ram[MAIL+8]-beat)%256>20)
    h.ram[MAIL+16]=0;s('SID: AUS',17)
    h.ram[MAIL+16]=1;s('STEREO L/R',17)
    h.defer_reply=False;s('RADIO STOPPEN',23)
    assert b'01H@\n' in h.events and 'STEREO L/R' in h.screen_line(17)
    # The receiver follows a late revocation too. The current stream was
    # requested without SID pulses, regardless of the stored menu preference.
    h.ram[MAIL+16]=0;s('SID: AUS',17);assert not h.ram[0xd404]
    h.sessions.append(radio['Session'](1,live_key=ord('P')))
    k(136);s('WELTRADIO',9);k('1');s('SENDERWAHL',1);k('S');s('SID: EIN',17)
    k(13);s('SENDERWAHL',1);k('1');s('RADIO STOPPEN',23);assert b'01HB@\n' in h.events
    available=False
    h,requests,wait,s,k=boot(True,lambda:available);s('WELTRADIO',9);k('2')
    s('WAV ODER PROJEKT',20);wait(lambda:h.ram[MAIL+5]==6)
    beat=h.ram[MAIL+8];wait(lambda:(h.ram[MAIL+8]-beat)%256>35)
    k('W');s('SENDERWAHL',1);k('P');wait(lambda:h.ram[MAIL+5]==6)
    k(136);s('WELTRADIO',9);assert requests==[5]
    k('2');wait(lambda:h.ram[MAIL+5]==6);available=True
    s('TEST SAMPLE',9);wait(lambda:h.ram[MAIL+12]==64)
    h.ram[MAIL+12]=65;s('BEREIT',15);wait(lambda:h.ram[MAIL+12]==66)
    assert requests==[5,6,8] and not h.pcm_starts
    k(' ');wait(lambda:h.ram[state_cell]==0x0d);assert h.pcm_starts==[(0,32000)]
    k('L');wait(lambda:h.ram[0xc6]==0);wait(lambda:len(h.pcm_starts)==2,2000000)
    k('L');wait(lambda:h.ram[state_cell]==0x03,2000000);assert h.audio[0]==0 and h.ram[LIGHT]==2
    k('R');wait(lambda:len(h.pcm_starts)==3);k('Q')
    wait(lambda:h.ram[MAIL+11]==4 and h.ram[MAIL+12]==66);s('BEREIT',15)
    assert h.audio[0]==0
    # A new desktop app may send this player to a linked v3 studio. It owns neither
    # the lighting byte nor a driver entry point in that older mailbox.
    h.ram[MAIL+4]=3; h.ram[LIGHT]=0xa5; h.ram[MAIL+24:MAIL+27]=bytes(3)
    k(' ');wait(lambda:h.ram[MAIL+11]==6 and h.audio[0]==1 and h.ram[state_cell]==0x0d)
    k(' ');wait(lambda:h.ram[state_cell]==0x07)
    assert h.ram[LIGHT]==0xa5 and h.audio[0]==0
    h,requests,wait,s,k=boot(True,station_colors={0:(171,54,255)})
    s('WELTRADIO',9);h.ram[MAIL+16]=3
    k('1');s('#AB36FF',23)
    k(29);s('STANDARD',23);k('C');s('#2070FF',23)
    assert requests==[5,9]
    k(157);s('#AB36FF',23);k(13);s('RADIO STOPPEN',23)
    assert any(state==8 and mask==3 for state,mask in h.led_frames)
    print('PASS Station color selection, C64 palette, live tint and key guides.')
    print('PASS Command OS / studio direct start, confirmed and cancelled handovers, sampler registers, CMOS v4 light states, pause/resume, marker mismatch, back and retained note.')
