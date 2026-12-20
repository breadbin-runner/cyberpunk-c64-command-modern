; CMOS v4 lighting handshake. The two peaks and key guide occupy the three
; spare bytes before the bitmap player's JMP. Only armed zones receive I/O.
.export _studioStation, _studioLightInit, _studioLightTick, _studioRadioMeterStart

state = $c00f
zones = $c010
latched = $c011
frames = $c012
caseIntensity = $c013
keyIntensity = $c014
leftLevel = $c015
rightLevel = $c016
guide = $c017
trampoline = $c018
pcmPos = $c01b
pcmChannels = $c01e
lightMode = $c01f
stationColors = $c0a0           ; 64 records: assigned, red, green, blue
stationOffset = $c1a0
bandsMode = $b1
radioWindow = $9800             ; after 64 catalogue records, outside both screen matrices
pcmLength = $c050
scratch = $033c                 ; 128 bytes of the idle KERNAL cassette buffer

.rodata
red:   .byte 0,95,0,255,0,0,24,255,0,255
green: .byte 0,32,72,178,205,20,45,178,196,22
blue:  .byte 0,174,125,0,238,30,198,0,44,12
; Bytes per KERNAL jiffy in 16.8 fixed point. Each sampler period includes
; zero. Studio has interleaved little-endian 16-bit L/R frames.
stepFrac: .byte $60,$69,$29,$46
stepLo:   .byte $85,$0a,$e0,$76
stepHi:   .byte $00,$01,$02,$0b
strides:  .byte 1,1,2,4

.bss
appliedZones: .res 1
appliedGuide: .res 1
radioFormat:  .res 1
radioClock:   .res 1
radioPos:     .res 4              ; fraction, low, middle, high byte
drawClock:    .res 1
source:       .res 3
count:        .res 1
stride:       .res 1
peak:         .res 1
colorR:       .res 1
colorG:       .res 1
colorB:       .res 1
bandPower:    .res 1            ; log2 of the actual channel window length
bandCount:    .res 1
bandTier:     .res 1            ; low/medium/high sample rate
wide:         .res 1            ; radio's interleaved 44.1 kHz window
bass:         .res 1
treble:       .res 1
sum:          .res 2
previous:     .res 1
current:      .res 1
edge:         .res 1
scale:        .res 1
factor:       .res 1

.code
_studioLightInit:
    lda #0
    ldx #0
:   sta stationColors,x         ; a detached PRG starts with standard colors
    inx
    bne :-
    sta stationOffset
    sta stationOffset+1
    ldx #8
clear: sta state,x
    dex
    bpl clear
    sta appliedZones
    sta pcmChannels
    lda #$b0                    ; tagged stereo default for compatible bitmap players
    sta lightMode
    lda #$4c
    sta trampoline
    lda #<_studioLightTick
    sta trampoline+1
    lda #>_studioLightTick
    sta trampoline+2
    rts

_studioStation:
    asl
    asl
    sta stationOffset
    lda #255                    ; refresh selection even if S remains the guide
    sta latched
    rts

_studioRadioMeterStart:
    sta radioFormat
    lda #0
    ldx #3
:   sta radioPos,x
    dex
    bpl :-
    lda $a2
    sta radioClock
    rts

; Advance by all elapsed ticks, including time spent waiting for UCI replies.
advanceRadio:
    ldx radioFormat
    ldy $a2
nextTick:
    cpy radioClock
    beq advanced
    inc radioClock
    clc
    lda radioPos
    adc stepFrac,x
    sta radioPos
    lda radioPos+1
    adc stepLo,x
    sta radioPos+1
    lda radioPos+2
    adc stepHi,x
    sta radioPos+2
    lda radioPos+3
    adc #0
    and #$1f                    ; 2 MiB ring, relative to REU $200000
    sta radioPos+3
    jmp nextTick
advanced:
    rts

; Fetch a small window from the same signed PCM data the sampler is playing.
fetchWindow:
    lda #<scratch
    sta $df02
    lda #>scratch
    sta $df03
    lda count
    sta $df07
    lda #0
    sta $df08
fetchSource:
    ldx #2
:   lda source,x
    sta $df04,x
    dex
    bpl :-
    lda #0
    sta $df09
    sta $df0a
    lda #$91
    sta $df01
    rts

; Y selects a channel's high byte. stride skips whole interleaved frames.
readPeak:
    lda lightMode
    cmp #bandsMode
    bne :+
    jmp readBands
:
    lda #0
    sta peak
sample:
    lda scratch,y
    bpl magnitude
    eor #$ff
magnitude:
    cmp peak
    bcc skip
    sta peak
skip:
    tya
    clc
    adc stride
    tay
    cpy count
    bcc sample
    lda peak
    rts

; Select about 3 to 4 ms of consecutive samples at the source rate.
; The low band uses a boxcar FIR. The treble detector measures adjacent
; sample differences. Start each channel afresh: phase and stereo placement
; must not cancel energy, and a discontinuity between windows is not a hit.
prepareBands:
    stx bandTier
    txa
    clc
    adc #5
    sta bandPower
    lda #32
    cpx #0
    beq :+
    asl
    cpx #1
    beq :+
    asl
:   sta bandCount
    rts

readBands:
    lda #<scratch
    ldx #>scratch
    bit wide
    bpl :+
    lda #<radioWindow
    ldx #>radioWindow
:   sta bandSample+1
    stx bandSample+2
    lda #0
    sta sum
    sta sum+1
    sta edge
    ldx bandCount
bandSample:
    lda scratch,y
    eor #$80                    ; offset binary, for exact 16-bit summation
    sta current
    clc
    adc sum
    sta sum
    bcc :+
    inc sum+1
:   cpx bandCount
    beq nextBandSample          ; no predecessor for the first sample
    lda current
    sec
    sbc previous
    bcs :+
    eor #$ff
    adc #1
:   cmp edge
    bcc nextBandSample
    sta edge
nextBandSample:
    lda current
    sta previous
    tya
    clc
    adc stride
    tay
    bcc :+
    inc bandSample+2
:   dex
    bne bandSample
    ldx bandPower
    beq averageReady
divide:
    lsr sum+1
    ror sum
    dex
    bne divide
averageReady:
    lda sum
    eor #$80
    bpl :+
    eor #$ff
:   cmp bass
    bcc highBand
    sta bass
highBand:
    lda edge
    ldx bandTier
    beq halfGain
    dex
    beq limitHigh
    asl
    bcs fullHigh
    bcc limitHigh
halfGain:
    lsr
limitHigh:
    cmp #128
    bcc :+
fullHigh:
    lda #127
:   cmp #5                      ; reject 8-bit quantization and low-tone bleed
    bcc bandsDone
    cmp treble
    bcc bandsDone
    sta treble
bandsDone:
    rts

radioMeter:
    lda radioPos+1
    and #$80                    ; same 128-byte window, including at ring wrap
    sta source
    lda radioPos+2
    sta source+1
    lda radioPos+3
    ora #$20
    sta source+2
    lda #128
    sta count
    lda lightMode
    cmp #bandsMode
    bne narrowRadio
    ldx radioFormat
    beq radioTierReady          ; 8 kHz
    cpx #3
    beq wideRadio               ; 44.1 kHz
    ldx #1                      ; 16 or 22.05 kHz
radioTierReady:
    jsr prepareBands
narrowRadio:
    jsr fetchWindow
    jmp radioSamples
wideRadio:
    ldx #2
    jsr prepareBands
    lda #$80
    sta wide
    lda #0                      ; align 512 bytes inside the REU ring
    sta source
    lda source+1
    and #$fe
    sta source+1
    lda #<radioWindow
    sta $df02
    lda #>radioWindow
    sta $df03
    lda #0
    sta $df07
    lda #2
    sta $df08
    jsr fetchSource
radioSamples:
    ldx radioFormat
    lda strides,x
    sta stride
    ldy #0
    cpx #2
    bcc :+
    iny                         ; high byte of little-endian PCM16
:   jsr readPeak
    sta leftLevel
    ldx radioFormat
    cpx #3
    bne sameRight
    ldy #3
    jsr readPeak
sameRight:
    sta rightLevel
    rts

pcmMeter:
    lda #1
    sta stride
    lda #128
    ldx pcmLength+1
    bne :+
    ldx pcmLength+2
    bne :+
    cmp pcmLength
    bcc :+
    lda pcmLength
:   sta count
    bne :+
    rts
:
    sec
    lda pcmPos
    sbc count
    sta source
    lda pcmPos+1
    sbc #0
    sta source+1
    lda pcmPos+2
    sbc #0
    sta source+2
    bcs :+
    lda #0
    sta source
    sta source+1
    sta source+2
:
    lda lightMode
    cmp #bandsMode
    bne pcmFetch
    ldx #0
    lda pcmLength+4             ; high byte of little-endian sample rate
    cmp #55
    bcc pcmTierReady
    inx
    cmp #110
    bcc pcmTierReady
    inx
pcmTierReady:
    jsr prepareBands
fitWindow:
    lda count
    cmp bandCount
    bcs pcmFetch
    lsr bandCount               ; support clips shorter than a filter window
    dec bandPower
    jmp fitWindow
pcmFetch:
    jsr fetchWindow
    ldy #0
    jsr readPeak
    sta leftLevel
    ldx pcmChannels
    cpx #2
    beq :+
    jmp sameRight
:   clc
    ldx #0
addPlane:
    lda source,x
    adc pcmLength,x
    sta source,x
    inx
    txa                         ; preserve carry across the three-byte addition
    eor #3
    bne addPlane
    jsr fetchWindow
    ldy #0
    jsr readPeak
    sta rightLevel
meterDone:
    rts

_studioLightTick:
    lda state
    cmp #8
    bne :+
    lda $a2
    cmp radioClock
    beq :+
    txa
    pha
    tya
    pha
    jsr advanceRadio
    pla
    tay
    pla
    tax
:   lda zones
    beq disarmed
    cmp #4
    bcs disarmed
    cmp appliedZones
    bne changed
    lda state
    cmp latched
    bne changed
    cmp #6
    bne checkLive
    lda guide
    cmp appliedGuide
    bne changed
    rts
checkLive:
    cmp #8
    beq checkTime
    cmp #4
    bne done
checkTime:
    lda $a2
    sec
    sbc drawClock
    cmp #3
    bcs changed
done:
    rts
disarmed:
    lda #0
    sta appliedZones
    rts

changed:
    lda state
    cmp #10
    bcs done
    txa
    pha
    tya
    pha
    lda $a2
    sta drawClock
    lda #0
    sta wide
    sta bass
    sta treble
    lda state
    cmp #8
    bne :+
    jsr radioMeter
:   lda state
    cmp #4
    bne :+
    jsr pcmMeter
:   lda lightMode
    cmp #bandsMode
    bne levelsReady
    lda state
    cmp #4
    beq publishBands
    cmp #8
    bne levelsReady
publishBands:
    lda bass
    sta leftLevel
    lda treble
    sta rightLevel
levelsReady:
    ldy state
    lda guide
    sta appliedGuide
    lda zones
    sta appliedZones
    lda #$11
    sta $d037                   ; Ultimate VIC split I/O
    lda appliedZones
    and #1
    beq keyboard
    lda leftLevel
    jsr colors
    ldx #0
caseLoop:
    lda colorR
    sta $d200,x
    lda colorG
    sta $d201,x
    lda colorB
    sta $d202,x
    inx
    inx
    inx
    cpx #252
    bne caseLoop
    lda #0
    sta $d2fd
    lda caseIntensity
    sta $d2fe
    sta $d2ff
keyboard:
    lda appliedZones
    and #2
    beq committed
    lda rightLevel
    jsr colors
    cpy #7
    beq preview
    cpy #6
    bne fillKeys
preview:
    lda #36                     ; keep the warm white guide distinct
    jsr stationTint
    bcs fillKeys
    cpy #7
    beq fillKeys
    lda #0                      ; spotlight the actual next key on a dark board
    sta colorG
    sta colorR
    sta colorB
fillKeys:
    ldx #0
keyLoop:
    lda colorG
    sta $d300,x
    lda colorR
    sta $d301,x
    lda colorB
    sta $d302,x
    inx
    inx
    inx
    cpx #213
    bne keyLoop
    cpy #6
    bne keyLatch
    lda guide
    cmp #22                     ; RETURN
    beq highlight
    cmp #33                     ; S
    bne keyLatch
highlight:
    asl
    clc
    adc guide
    tax
    lda #235
    sta $d300,x                 ; warm white, GRB order
    lda #255
    sta $d301,x
    lda #128
    sta $d302,x
keyLatch:
    lda #0
    sta $d3fd
    lda keyIntensity
    sta $d3fe
    sta $d3ff
committed:
    sty latched
    inc frames
    pla
    tay
    pla
    tax
    rts

; Modulate RGB while retaining each zone's configured intensity ceiling.
colors:
    cpy #4
    beq pcmColor
    cpy #8
    beq radioColor
    lda red,y
    sta colorR
    lda green,y
    sta colorG
    lda blue,y
    sta colorB
    rts
pcmColor:
    asl
    sta colorB
    lsr
    sta colorG
    bpl noRed
radioColor:
    pha
    asl
    jsr stationTint
    pla
    bcs tintDone
    asl
    sta colorG
    lsr
    lsr
    sta colorB
noRed:
    lda #0
    sta colorR
    rts

; A = brightness (0..254). Return carry set when a custom color was written.
; Scale three components by A/256, keeping Y (the lighting state) intact.
stationTint:
    ldx stationOffset
    sta scale
    lda stationColors,x
    beq noTint
    sty restoreY+1
    ldy #0
component:
    inx
    lda stationColors,x
    sta factor
    lda #0
    sty restoreComponent+1
    ldy #8
multiply:
    lsr factor
    bcc :+
    clc
    adc scale
:   ror
    dey
    bne multiply
restoreComponent:
    ldy #0
    sta colorR,y
    iny
    cpy #3
    bne component
restoreY:
    ldy #0
    sec
tintDone:
    rts
noTint:
    clc
    rts
