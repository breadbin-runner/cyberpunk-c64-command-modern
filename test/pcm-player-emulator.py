"""Execute the exported PRG on py65's NMOS 6502. UCI, sampler and Kernal are simulated.
This verifies instruction flow, not electrical timing, firmware DMA or physical audio.
Run with py65 1.2.0 available; fixtures are emitted by pcm-player.test.cjs.
"""
from pathlib import Path
from collections import deque
import base64
import re
from py65.devices.mpu6502 import MPU
import zipfile

class Device:
    def __init__(self, scenario, count):
        self.ram=[0]*65536; self.scenario=scenario; self.count=count; self.command=[]
        self.data=deque(); self.status=deque(); self.state=0; self.commands=[]; self.writes=[]
        self.loaded=False; self.played=0; self.volume=0; self.aborts=0; self.starts=[]
    def __getitem__(self,address):
        if isinstance(address,slice): return self.ram[address]
        if address==0xdf1d: return 0 if self.scenario=='no-uci' else 0xc9
        if address==0xdf21: return 0 if self.scenario=='no-audio' else 0x10
        if address==0xdf1c: return self.state | (0x80 if self.data else 0) | (0x40 if self.status else 0)
        if address==0xdf1e: return self.data.popleft() if self.data else 0
        if address==0xdf1f: return self.status.popleft() if self.status else 0
        return self.ram[address]
    def __setitem__(self,address,value):
        if isinstance(address,slice): self.ram[address]=value; return
        self.ram[address]=value
        if address>=0xdf20 and address<=0xdf3f:
            self.writes.append((address,value))
            if address==0xdf21:self.volume=value
            if address==0xdf20 and value==1:
                assert self.loaded, 'Playback started before a successful load'
                self.played+=1
                self.starts.append((self.ram[0xdf24:0xdf28],self.ram[0xdf29:0xdf2c]))
        if address==0xdf1d:self.command.append(value)
        if address==0xdf1c:
            if value&4:
                self.aborts+=1;self.state=0;self.status.clear();self.data.clear();self.command=[]
            elif value&2:
                self.state=0;self.status.clear();self.data.clear()
            elif value&1:
                assert self.state==0, 'Command pushed before idle'
                c=self.command;self.commands.append(c);self.command=[];self.state=0x20
                self.status=deque(b'00,OK');self.data.clear()
                if c[1]==2:
                    assert c[:3]==[1,2,1]
                    assert bytes(c[3:])==b'/Usb0/audio-12345678.pcm'
                    if self.scenario=='missing-file':self.status=deque(b'62,FILE NOT FOUND')
                if c[1]==7:
                    count=self.count+(1 if self.scenario=='wrong-length' else 0)
                    self.data=deque(count.to_bytes(4,'little')+b'\x00'*8)
                if c[1]==0x21:
                    assert c[2:6]==[0,0,0,0]
                    assert int.from_bytes(bytes(c[6:10]),'little')==self.count
                    if self.scenario in ['timeout','cancel-load']:self.state=0x10;self.status.clear()
                    elif self.scenario=='truncated':self.status=deque(b'02,REQUEST TRUNCATED')
                    else:self.loaded=True;self.data=deque(b'LOADED')

def run(scenario,fixture='short',count=11025):
    device=Device(scenario,count)
    raw=(Path(__file__).parent/'results/pcm-player'/f'{fixture}.prg').read_bytes()
    assert raw[:2]==b'\x01\x08';device.ram[0x0801:0x0801+len(raw)-2]=raw[2:]
    cpu=MPU(memory=device,pc=0x080d);cpu.stPushWord(0x01ff)
    output=[];keys=deque([32,82,81] if scenario=='keys' else [81]);started_at=None
    for step in range(3000000):
        device.ram[0xd012]=(step//4)&255
        device.ram[0xa2]=(step//100)&255
        if cpu.pc==0x0200:break
        if cpu.pc in [0xffd2,0xffe1,0xffe4]:
            if cpu.pc==0xffd2:output.append(chr(cpu.a))
            if cpu.pc==0xffe1:
                stopping=(scenario=='cancel-load' and device.state==0x10) or (scenario=='run-stop' and device.played>0)
                cpu.p=(cpu.p|2) if stopping else (cpu.p&~2)
            if cpu.pc==0xffe4:
                if scenario=='natural' and device.volume!=0:cpu.a=0
                else:cpu.a=keys.popleft() if keys else 81
                cpu.p=(cpu.p|2) if cpu.a==0 else (cpu.p&~2)
            cpu.pc=(cpu.stPopWord()+1)&0xffff
        else:cpu.step()
    else:raise AssertionError(f'{scenario}: never returned to BASIC, PC={cpu.pc:04x}')
    text=''.join(output)
    german=fixture.endswith('-de')
    if scenario in ['ok','keys','natural','run-stop']:
        assert [c[1] for c in device.commands]==[2,7,0x21,3],device.commands
        assert device.volume==0 and device.ram[0xdf20]==0
        assert device.played==(2 if scenario=='keys' else 1)
        assert device.ram[0xdf24:0xdf28]==[1,0,0,0]
        assert device.ram[0xdf29:0xdf2c]==list(count.to_bytes(3,'big'))
        assert device.ram[0xdf2e:0xdf30]==[2,54]
        assert device.ram[0xdf22]==7
        assert ('LADE SAMPLE IN DIE REU' if german else 'LOADING SAMPLE INTO REU') in text
        assert ('LEERTASTE: STOPP' if german else 'SPACE: STOP') in text
        if scenario=='natural':assert ('GESTOPPT' if german else 'STOPPED') in text
    else:
        assert device.played==0
        if scenario in ['no-uci','no-audio']:
            assert not device.commands and not device.writes
            assert ('COMMAND INTERFACE UND ULTIMATE AUDIO' if german else 'ENABLE COMMAND INTERFACE') in text
        else:
            assert ('LADEN FEHLGESCHLAGEN' if german else 'LOAD FAILED') in text and device.aborts>0 and device.volume==0
        if scenario=='wrong-length':assert 0x21 not in [c[1] for c in device.commands]
        if scenario in ['wrong-length','truncated','timeout','cancel-load']:assert device.commands[-1]==[1,3]
    print('PASS',scenario,fixture,step,'instructions')

for fixture in ['short','short-de']:
    for scenario in ['ok','keys','natural','run-stop','no-uci','no-audio','missing-file','wrong-length','truncated','timeout','cancel-load']:
        run(scenario,fixture)
run('ok','banked',0x123456)

class DirectDevice(Device):
    def __init__(self,scenario):
        super().__init__(scenario,3)
        self.marker=b'1234567800000000' if scenario!='empty-reu' else b'\0'*16
    def __setitem__(self,address,value):
        super().__setitem__(address,value)
        if address==0xdf01 and value==0x91:
            assert self.ram[0xdf02:0xdf0a]==[0x34,0x03,0xf0,0xff,0xff,16,0,0]
            self.ram[0x0334:0x0344]=self.marker
            self.loaded=self.scenario!='empty-reu'

# The player now draws glyphs into the VIC-II's $2000 hi-res bitmap.
# Screen RAM holds color pairs; decode the actual visible cells instead.
font_record = (Path(__file__).resolve().parents[1] / 'src/pcm/pcm-player-graphics.js').read_text()
font_bytes = base64.b64decode(re.search(r"const GLYPHS_B64='([^']+)'", font_record).group(1))
font_lookup = {font_bytes[(ord(c)-32)*8:(ord(c)-31)*8]: c
               for c in ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:-/'}


def bitmap_text(device, row, col, width):
    start = 0x2000 + (row * 40 + col) * 8
    return ''.join(font_lookup.get(bytes(device.ram[i:i+8]), '?')
                   for i in range(start, start + width * 8, 8)).strip()


def run_direct(scenario,fixture='direct'):
    device=DirectDevice(scenario)
    raw=(Path(__file__).parent/'results/pcm-player'/f'{fixture}.prg').read_bytes()
    device.ram[0x0801:0x0801+len(raw)-2]=raw[2:]
    cpu=MPU(memory=device,pc=0x080d);cpu.stPushWord(0x01ff)
    output=[];keys=deque([81]);started_at=None
    plans={
        'controls':deque([(8,32),(25,32),(40,83),(85,82),(100,76),(125,81)]),
        'natural':deque([(140,81)]),
        'loop':deque([(1,76),(80,81)]),
    }
    for step in range(300000):
        device.ram[0xd012]=(step//4)&255
        device.ram[0xa2]=(step//100)&255
        if device.played and started_at is None:started_at=step//100
        if cpu.pc==0x0200:break
        if cpu.pc in [0xffd2,0xffe1,0xffe4,0xe544]:
            if cpu.pc==0xffd2:output.append(chr(cpu.a))
            if cpu.pc==0xffe1:cpu.p &= ~2
            if cpu.pc==0xffe4:
                if scenario in plans:
                    plan=plans[scenario]
                    cpu.a=plan.popleft()[1] if plan and started_at is not None and step//100-started_at>=plan[0][0] else 0
                else:cpu.a=keys.popleft() if keys else 81
            cpu.pc=(cpu.stPopWord()+1)&0xffff
        else:cpu.step()
    else:raise AssertionError(f'{scenario}: player did not exit')
    text=''.join(output)
    assert not device.commands
    if scenario=='empty-reu':assert device.played==0 and 'NO MATCHING REU SAMPLE' in text
    elif scenario=='no-audio':assert device.played==0 and 'ENABLE ULTIMATE AUDIO' in text
    else:
        assert device.played>=1 and device.volume==0 and device.ram[0xdf20]==0
        # Pixel title, sunset and skyline occupy six complete display rows.
        art=(Path(__file__).resolve().parents[1]/'assets/neonhafen/pcm.bin').read_bytes()
        for row,source in enumerate((0,1,2,3,5,6)):
            target=0x2000+row*320
            assert bytes(device.ram[target:target+320])==art[(source+1)*320:(source+2)*320]
        assert bitmap_text(device,6,32,5)=='8-BIT'
        assert bitmap_text(device,21,2,9)=='SPACE'
        if fixture=='direct-long':
            assert bitmap_text(device,8,3,34)=='UBERFLUG 01'
            assert bitmap_text(device,11,29,9)=='11025 HZ'
            assert any(device.ram[0x2000+(r*40+c)*8+i] for r in range(13,15)
                       for c in range(3,37) for i in range(8))
        if scenario=='controls':
            assert device.played==3,device.starts
            assert device.starts[1][0]!=[1,0,0,0],device.starts
            assert int.from_bytes(bytes(device.starts[1][1]),'big')<11025
            resumed=device.starts[1][0]
            assert 0<resumed[1]*65536+resumed[2]*256+resumed[3]<700
            assert device.starts[2][0]==[1,0,0,0]
            assert bitmap_text(device,10,29,9)=='LOOP: ON'
        if scenario=='natural':
            assert bitmap_text(device,19,29,10)=='FINISHED'
            assert device.ram[0x0400+14*40+3:0x0400+14*40+37]==[0xa0]*34
        if scenario=='loop':assert device.played>=2
    print('PASS direct',scenario,step,'instructions')
    return device

for scenario in ['ok','empty-reu','no-audio']:run_direct(scenario)
for scenario in ['controls','natural']:run_direct(scenario,'direct-long')
run_direct('loop','direct-short')
with zipfile.ZipFile(Path(__file__).parent/'results/pcm-player/package.zip') as archive:
    assert archive.testzip() is None
    image=archive.read('audio-12345678.reu')
    assert len(image)==0x1000000 and image[:3]==bytes([128,0,127]) and image[-16:]==b'1234567800000000'
print('PASS ZIP independently opened and CRC checked')
