"""Run the shipped Weltradio PRG on py65's NMOS 6502.

From the project root: python3 test/world-radio-emulator.py (requires py65 1.2).
The simulated Ultimate validates the bytes the C64 actually sends to the relay.
Screen-editor calls and the audio hardware are stubbed. No ROMs are required.
"""
from collections import deque
from dataclasses import dataclass
from pathlib import Path
import subprocess

from py65.devices.mpu6502 import MPU


PROJECT = Path(__file__).resolve().parents[1]
CONNECT_IP = '192.0.2.5'


def program(station, quality, light, ticket, language):
    script = """
      const {configuredProgram}=require('./src/radio/world-radio.cjs');
      const [ip,station,quality,light,ticket,language]=process.argv.slice(1);
      process.stdout.write(configuredProgram('weltradio/WELTRADIO-TEST.prg',ip,
        {station:Number(station),quality,light:light==='1',ticket:ticket||undefined,language:language||undefined}));
    """
    return subprocess.check_output(['node', '-e', script, CONNECT_IP, str(station),
                                   quality, '1' if light else '0', ticket, language], cwd=PROJECT)


@dataclass
class Session:
    station: int
    control: bytes = b''
    live_key: int = 0
    buffer_key: int = 0
    ack: bytes = b'OK!\n'
    live_controls: bytes = b''
    remote_stop: bool = False
    stream_error: bool = False
    stalled_control: bool = False

    def should_start(self):
        return self.ack.translate(None, b'ed') == b'OK!\n' and not self.buffer_key


class Ultimate:
    def __init__(self, host, sessions, interface):
        self.interface = interface
        self.screens = []
        self.presented = False
        self.highlighted_profiles = set()
        self.host = host.encode('ascii')
        self.sessions = sessions
        self.session = None
        self.socket = None
        self.events = []
        self.stalled_since = None
        self.ticks = 0
        self.ram = bytearray(65536)
        self.under_io = bytearray(4096)
        self.audio = bytearray(64)
        self.command = bytearray()
        self.data = deque()
        self.status = deque()
        self.reply_ready = False
        self.received = 0
        self.stream_reads = 0
        self.starts = []
        self.closes = 0

    def __getitem__(self, addr):
        if 0xd000 <= addr < 0xe000:
            if self.ram[1]&7 == 4:
                return self.under_io[addr-0xd000]
            if self.ram[1]&7 == 2:
                return 0  # Character ROM. Pixel output is verified separately in VICE.
        if addr == 0xd012:
            # Progress through the simulated raster when polling the VIC.
            self.ram[addr]=(self.ram[addr]+1)&255
            return self.ram[addr]
        if addr == 0xdf1c:
            if self.stalled_since is not None:
                return 0x10
            return (0x20 if self.reply_ready else 0) | (0x80 if self.data else 0) | (0x40 if self.status else 0)
        if addr == 0xdf1d:
            return 0xc9 if self.interface else 0xff
        if addr == 0xdf1e:
            return self.data.popleft()
        if addr == 0xdf1f:
            return self.status.popleft()
        return self.ram[addr]

    def __setitem__(self, addr, value):
        if 0xd000 <= addr < 0xe000 and self.ram[1]&7 in (2,4):
            self.under_io[addr-0xd000] = value
            return
        if addr == 0xd011:
            self.presented = value == 0x3b
        if addr == 0xdf1d:
            self.command.append(value)
        elif addr == 0xdf1c:
            if value == 1:
                self.reply(bytes(self.command))
                self.command.clear()
            elif value in (2, 4):
                if self.stalled_since is not None:
                    assert value == 4 and 0 < self.ticks - self.stalled_since <= 18, 'Shutdown hint blocked the C64'
                    self.stalled_since = None
                self.reply_ready = False
        elif 0xdf20 <= addr < 0xdf60:
            self.audio[addr - 0xdf20] = value
            if addr in (0xdf20, 0xdf40) and value & 1:
                assert self.session.should_start() and self.received == len(self.session.ack), 'Sampler enabled before the relay confirmed'
                self.starts.append((self.session.station, addr))
        else:
            self.ram[addr] = value

    def press(self, key):
        assert self.ram[0xc6] == 0, 'C64 keyboard buffer still occupied'
        self.ram[0x277] = key
        self.ram[0xc6] = 1

    def screen_line(self, y):
        row = self.ram[0x400 + 40*y:0x400 + 40*(y+1)]
        return ''.join(chr(code + 64 if code < 32 else code) for code in (v & 0x7f for v in row))

    def record_screen(self):
        screen = [self.screen_line(y) for y in range(25)]
        if screen[1].rstrip().endswith(('SETTINGS', 'EINSTELLUNGEN', 'APP-ADRESSE', 'APP ADDRESS', 'SENDERWAHL', 'STATIONS')):
            assert self.ram[0xd011] & 0x30 == 0x30
            assert (self.ram[0xdd00]&3, self.ram[0xd018]) in ((0,0x78),(1,8))
        if screen[1].rstrip().endswith(('SETTINGS', 'EINSTELLUNGEN')):
            marked = [y for y in range(9, 13) if self.ram[0x400 + 40*y + 4] & 0x80]
            assert len(marked) == 1, ('Expected one active profile', screen)
            self.highlighted_profiles.add(screen[marked[0]][1])
            assert self.ram[0xd015] & 7 == 0, 'Atlas is visible over settings'
        if not self.screens or self.screens[-1] != screen:
            self.screens.append(screen)

    def check_atlas(self, station, receiver, color):
        ram = self.ram
        assert ram[0xd015] == 7, 'Radio map requires a pin and two visible map tiles'
        size = 6 if receiver else 0
        assert ram[0xd017] & 7 == ram[0xd01d] & 7 == size
        assert ram[0xd01b] & 7 == ram[0xd01c] & 7 == 0
        assert ram[0xd027:0xd02a] == bytes((color, 14, 14))
        secondary = ram[0xdd00]&3 == 1
        base = 0x8000 if secondary else 0xc000
        assert ram[0xd018] == (8 if secondary else 0x78)
        pin, west, east = ram[0x83f8:0x83fb] if secondary else self.under_io[0xff8:0xffb]
        assert (west, east, pin) == (253,254,255 if secondary else 7)
        assert base+pin*64+62 < 0xfffa, "The pin must not include the RESTORE vector"
        for sprite in (west, east, pin):
            assert any(ram[base+sprite*64:base+sprite*64+63]), 'Empty map or locator sprite'
        country = (station-1)//4
        scale = 2 if receiver else 1
        left, top = (216, 121) if receiver else (200, 60)
        pin_x = left + scale*(11,25,24,23,42)[country] - 3
        pin_y = top + scale*(7,5,5,6,7)[country] - 3
        for index, (x, y) in enumerate(((pin_x,pin_y),(left,top),(left+24*scale,top))):
            actual_x = ram[0xd000+2*index] + (256 if ram[0xd010] & (1<<index) else 0)
            assert (actual_x, ram[0xd001+2*index]) == (x,y)

    def reply(self, command):
        assert not self.reply_ready and not self.data and not self.status
        self.reply_ready = True
        self.status.extend(b'00')
        target, operation = command[:2]
        assert target == 3, command
        if operation == 7:
            assert command[2:] == (6467).to_bytes(2, 'little') + self.host + b'\0', command
            assert self.socket is None and self.closes < len(self.sessions), 'Unexpected reconnect'
            self.session = self.sessions[self.closes]
            self.socket = 17 + self.closes
            self.data.append(self.socket)
            self.events.append('connect')
            self.received = self.stream_reads = 0
        elif operation == 17:
            assert command[2] == self.socket
            payload = command[3:]
            self.events.append(payload)
            if payload in (b'STOP\n', b'NEXT\n'):
                assert all(self.audio[i] == 0 for i in (0, 1, 32, 33)), 'Sent shutdown hint before silencing sampler'
                if self.session.stalled_control:
                    self.status.clear()
                    self.reply_ready = False
                    self.stalled_since = self.ticks
        elif operation == 16:
            assert command[2] == self.socket
            count = int.from_bytes(command[3:5], 'little')
            self.record_screen()
            if self.received < len(self.session.ack):
                assert 'LIVE' not in self.screen_line(12)
                self.check_atlas(self.session.station, receiver=True, color=7)
                if self.received == 0 and self.session.buffer_key:
                    self.press(self.session.buffer_key)
                payload = self.session.ack[self.received:self.received + min(2, count)]
                self.received += len(payload)
            else:
                assert 'LIVE' in self.screen_line(12)
                self.check_atlas(self.session.station, receiver=True, color=13)
                payload = b'1'
                self.stream_reads += 1
                controls = self.session.live_controls
                if 2 <= self.stream_reads < 2 + len(controls):
                    payload = controls[self.stream_reads-2:self.stream_reads-1]
                elif self.stream_reads == 2 + len(controls):
                    if self.session.stream_error:
                        self.status.clear()
                        self.status.extend(b'99')
                        return
                    if self.session.remote_stop:
                        payload = b'X'
                    else:
                        assert self.session.live_key, 'No user input defined for LIVE session'
                        self.press(self.session.live_key)
            self.data.extend(len(payload).to_bytes(2, 'little') + payload)
        else:
            assert operation == 9 and command[2:] == bytes([self.socket]), command
            self.events.append('close')
            self.socket = None
            self.closes += 1


def kernal(cpu, hw, startup_keys):
    # Minimal C64 screen and keyboard services used by the cc65 runtime.
    pc = cpu.pc
    if pc == 0xe544:  # CLRSCR edits the back buffer
        hw.presented = False
        hw.ram[0x400:0x7e8] = bytes([0x20])*1000
    elif pc == 0xfff0:  # PLOT
        if cpu.p & cpu.CARRY:
            cpu.x, cpu.y = hw.ram[0xd6], hw.ram[0xd3]
        else:
            hw.ram[0xd1:0xd3] = (0x400 + 40*cpu.x).to_bytes(2, 'little')
            hw.ram[0xd3], hw.ram[0xd6] = cpu.y, cpu.x
            hw.ram[0xf3:0xf5] = (0xd800 + 40*cpu.x).to_bytes(2, 'little')
    elif pc == 0xe5b4:  # dequeue one PETSCII key
        hw.record_screen()
        cpu.a = hw.ram[0x277]
        hw.ram[0xc6] = 0
        if startup_keys:
            hw.press(startup_keys.popleft())
    elif pc == 0xffde:  # RDTIM
        ticks = hw.ticks = cpu.processorCycles // 16420
        cpu.a, cpu.x, cpu.y = ticks & 255, (ticks >> 8) & 255, (ticks >> 16) & 255
    else:
        assert pc in (0xffd2, 0xea24), f'Unexpected KERNAL call at ${pc:04x}'
    cpu.pc = (cpu.stPopWord()+1) & 0xffff


def check(quality, light, sessions, notice, manual_host='', ticket='', replay_after=0,
          language='', menu_keys=(), expected_screens=(), interface=True, error_notice=False,
          initial_quality=None, initial_light=None, highlighted_profiles=None):
    hw = Ultimate(manual_host.lower() or CONNECT_IP, sessions, interface)
    prg = program(sessions[0].station if sessions else 1, initial_quality or quality,
                  light if initial_light is None else initial_light, ticket, language)
    address = int.from_bytes(prg[:2], 'little')
    hw.ram[address:address + len(prg)-2] = prg[2:]
    # Run the actual BASIC SYS entry, including cc65 startup and the sender menu.
    sys_at = prg.index(b'\x9e', 2, 16) + 1
    entry = int(prg[sys_at:prg.index(0, sys_at)])
    cpu = MPU(memory=hw, pc=entry)
    hw.ram[0], hw.ram[1], hw.ram[0x288], hw.ram[0xcc] = 0x2f, 0x37, 4, 1
    # Simulate previously configured sprites, including foreign enable bits.
    registers = [0xd000+i for i in (0,1,2,3,4,5,16,21,23,27,28,29,39,40,41)] + list(range(0x7f8,0x7fb))
    previous_sprites = bytes((i*11+3)&127 for i in range(len(registers)))
    for addr, value in zip(registers, previous_sprites):
        hw.ram[addr] = value
    # In the mixed-case C64 charset, unshifted PETSCII letters are $41..$5a;
    # shifted uppercase letters are $c1..$da.
    host_keys = [ord(ch) | 0x80 if ch.isupper() else ord(ch.upper()) for ch in manual_host]
    startup = deque(list(menu_keys) + ([ord('M'), *host_keys, 13] if manual_host else []) + [13])
    hw.press(startup.popleft())
    for step in range(3_000_000):
        if cpu.pc >= 0xe000:
            kernal(cpu, hw, startup)
        else:
            cpu.step()
        if step % 1000 == 0 and hw.presented:
            if hw.closes == len(sessions) and notice in hw.screen_line(23):
                break
            if replay_after and hw.closes == replay_after and 'GESTOPPT' in hw.screen_line(23):
                hw.press(13)
                replay_after = 0
    else:
        raise AssertionError(('PRG did not return to sender selection', hex(cpu.pc), hw.events))

    hw.record_screen()
    if highlighted_profiles is not None:
        assert hw.highlighted_profiles == highlighted_profiles, hw.highlighted_profiles
    for fragments in expected_screens:
        assert any(all(fragment in screen[row] for row, fragment in fragments.items())
                   for screen in hw.screens), (fragments, hw.screens[-1])
    for screen in hw.screens:
        assert all(row[0] == ' ' and row[-1] == ' ' for row in screen), ('Text crosses screen margin', screen)
    if error_notice:
        assert hw.ram[0xd800 + 23*40 + 1] == 10, 'Error notice must be light red'
    events = []
    voices = [0xdf20, 0xdf40] if quality == 'T' else [0xdf20]
    starts = []
    for session in sessions:
        request = (f'{session.station:02d}{quality}' + ('B' if light else '') +
                   ('#' + ticket if ticket else ('@' if language else '')) + '\n').encode('ascii')
        events.extend(['connect', request])
        if session.control:
            events.append(session.control)
        events.append('close')
        if session.should_start():
            starts.extend((session.station, voice) for voice in voices)
    assert hw.events == events, (hw.events, events)
    assert hw.starts == starts, hw.starts
    assert all(hw.audio[i] == 0 for i in (0, 1, 32, 33)), 'Sampler channels still active after stop'

    hw.check_atlas(sessions[-1].station if sessions else 1, receiver=False, color=3)
    hw.press(ord('Q'))
    for step in range(200_000):
        if cpu.pc >= 0xe000:
            kernal(cpu, hw, startup)
        else:
            cpu.step()
        if hw.ram[0xd015] == previous_sprites[registers.index(0xd015)]:
            assert bytes(hw.ram[addr] for addr in registers) == previous_sprites, 'Sprite state leaked on exit'
            break
    else:
        raise AssertionError('Standalone radio did not restore sprites')


if __name__ == '__main__':
    check('H', False, [Session(1, b'STOP\n', live_key=32)], 'GESTOPPT')
    check('T', True, [Session(20, b'NEXT\n', live_key=29),
                      Session(1, b'NEXT\n', live_key=157),
                      Session(20, b'STOP\n', live_key=ord('Q'))], 'GESTOPPT', manual_host='C64-Desk.local')
    check('H', False, [Session(1, ack=b'ERR\n'), Session(1, ack=b'ERR\n')], 'STARTFEHLER')
    check('H', True, [Session(1, b'NEXT\n', buffer_key=157),
                      Session(20, b'NEXT\n', buffer_key=29),
                      Session(1, b'STOP\n', buffer_key=3)], 'ABGEBROCHEN')
    check('H', True, [Session(1, ack=b'X')], 'APP GESTOPPT')
    check('H', True, [Session(1, ack=b'OKX')], 'APP GESTOPPT')
    check('T', True, [Session(20, remote_stop=True)], 'APP GESTOPPT')
    check('H', True, [Session(1, b'STOP\n', live_key=32, stalled_control=True)], 'GESTOPPT')
    check('T', True, [Session(20, b'STOP\n', live_key=32),
                      Session(20, b'NEXT\n', live_key=29),
                      Session(1, b'STOP\n', live_key=32)], 'GESTOPPT',
          ticket='1abc234567890def', replay_after=1)
    check('H', False, [Session(1, b'STOP\n', buffer_key=32)], 'ABGEBROCHEN', ticket='1abcdef012345678')
    check('H', True, [Session(5, b'STOP\n', live_key=32)], 'PLAYBACK STOPPED', language='en',
          manual_host='C64-Desk.local', menu_keys=(ord('F'), ord('S'), 13),
          expected_screens=({1:'STATIONS', 8:'GERMANY', 10:'RADIO HAMBURG', 16:'ALTERNATIVE', 18:'PLAY NOW', 21:'S SETTINGS', 22:'Q QUIT'},
                            {1:'SETTINGS', 8:'AUDIO PROFILE', 14:CONNECT_IP, 15:'LANGUAGE', 17:'SID: ON', 21:'RETURN STATIONS'},
                            {1:'WORLD RADIO', 8:'GERMANY', 10:'1*', 23:'FAVORITE ADDED'},
                            {1:'APP ADDRESS', 8:'COMMAND APP IP ADDRESS', 15:'STOP BACK'},
                            {1:'RECEIVER', 12:'WAITING FOR THE REU', 17:'LIGHT PULSES: ON'},
                            {1:'RECEIVER', 12:'LIVE', 17:'* BEAT', 20:'CHANGE STATION'}))
    check('H', True, [Session(5, b'STOP\n', live_key=32, ack=b'OeK!\n', live_controls=b'de')],
          'PLAYBACK STOPPED', language='de', ticket='1abc234567890def',
          expected_screens=({1:'WELTRADIO', 8:'DEUTSCHLAND', 12:'WARTE AUF'},
                            {1:'WORLD RADIO', 8:'GERMANY', 12:'WAITING FOR THE REU'},
                            {1:'WELTRADIO', 8:'DEUTSCHLAND', 12:'LIVE'},
                            {1:'WORLD RADIO', 8:'GERMANY', 12:'LIVE'}))
    check('L', False, [Session(14, b'STOP\n', live_key=32)], 'PLAYBACK STOPPED', menu_keys=(ord('G'),),
          expected_screens=({1:'SENDERWAHL',8:'SPANIEN',12:'KLASSIK',21:'S EINSTELLUNGEN'},
                            {1:'STATIONS',8:'SPAIN',12:'CLASSICAL',21:'S SETTINGS'}))
    # Change stored preferences, cancel an address edit and return to the
    # same station. The relay request and sampler assertions verify the result.
    check('S', True, [Session(5, b'STOP\n', live_key=32)], 'GESTOPPT',
          initial_quality='H', initial_light=False, highlighted_profiles={'H', 'T', 'L', 'E'},
          menu_keys=(0xd3, ord('T'), ord('L'), ord('E'), ord('B'), ord('M'), ord('X'), 3,
                     29, ord('1'), 13),
          expected_screens=({1:'EINSTELLUNGEN', 8:'KLANGPROFIL', 14:CONNECT_IP, 17:'SID: EIN'},
                            {1:'SENDERWAHL', 8:'DEUTSCHLAND', 18:'DIREKTSTART'}))
    # A ticket without SID approval must never add the B flag, even after
    # toggling lighting from the station list or the settings page.
    check('T', False, [Session(2, b'STOP\n', live_key=32)], 'GESTOPPT',
          ticket='1abc234567890def', menu_keys=(ord('B'),),
          expected_screens=({1:'SENDERWAHL',23:'SID AUS. LICHT IN DER APP AKTIVIEREN'},))
    check('T', False, [Session(2, b'STOP\n', live_key=32)], 'PLAYBACK STOPPED',
          ticket='1abc234567890def', language='en', menu_keys=(ord('S'), 0xc2, 13),
          expected_screens=({1:'SETTINGS',17:'SID: OFF',23:'SID OFF. ENABLE LIGHTS IN THE APP'},))
    check('T', False, [Session(1, b'STOP\n', live_key=32)], 'GESTOPPT',
          ticket='1abc234567890def', initial_light=True, menu_keys=(ord('B'),),
          expected_screens=({23:'SID: AUS'},))
    check('T', True, [Session(1, b'STOP\n', live_key=32)], 'GESTOPPT',
          ticket='1abc234567890def', menu_keys=(ord('B'),ord('B')),
          expected_screens=({23:'SID: AUS'}, {23:'SID: EIN'}))
    check('H', False, [Session(1, ack=b'eP')], 'RESTART PROFILE', error_notice=True)
    check('H', False, [Session(1, live_controls=b'P')], 'PROFIL IN COMMAND', error_notice=True)
    check('H', False, [Session(1, ack=b'ERR\n'), Session(1, ack=b'ERR\n')], 'START FAILED',
          language='en', error_notice=True)
    check('H', True, [Session(1, b'STOP\n', buffer_key=32, ack=b'eOK!\n')], 'START CANCELLED')
    check('H', True, [Session(1, stream_error=True)], 'STREAM ENDED', language='en', error_notice=True)
    check('H', True, [], 'ENABLE THE ULTIMATE COMMAND INTERFACE', language='en', interface=False, error_notice=True)
    print('PASS native Weltradio PRG: station bytes, IPv4/hostname, ACK/ERR, mono/stereo, '
          'STOP/NEXT before close in LIVE and buffer, wrap both ways, stalled write, remote X in LIVE and partial ACK, '
          'ticketed retune and RETURN, DE/EN menus, editing, errors, 40-column margins, live language changes, map pins, receiver colors and VIC restoration.')
