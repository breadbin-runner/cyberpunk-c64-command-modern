; Neonhafen. Prepare the next page in the other VIC bank. No raster IRQ.
; Bank 3: matrix $dc00, bitmap $e000. Bank 2: matrix $8000, bitmap $a000.
; Both contain map tiles. The actual PCM player owns bank 2 from
; upload until the PCM page is left. The radio catalogue stays at $8400.
.import _neonMap
.export _neonFence
; Conio remains the source of truth for the lower 17 rows. Only changed
; lines are transferred while a stream or upload is in progress.
.export _neonInit, _showBanner, _hideBanner, _neonLine
.importzp ptr1,ptr2,ptr3,ptr4
.ifdef STANDALONE
.rodata
.else
.segment "ART"
.endif
art: .incbin "banner.bin"
.assert * - art = $1a00, error, "Invalid Neonhafen payload"
.bss
bank:   .res 1
screen: .res 1
sprites:.res 1
title:  .res 1
row:    .res 1
ink:    .res 1
front:  .res 1                 ; CIA2 bank bits for the destination
cached: .res 2                 ; title resident in each bitmap, $ff if stale
plane:  .res 1                 ; bitmap address XOR
matrix: .res 1                 ; offset from conio screen
.code
_neonInit:
    lda $dd00
    and #3
    sta bank
    lda $d018
    sta screen
    lda $d015
    sta sprites
    lda #0
    sta $d015
    lda #$0b                   ; hide the initial conio work surface
    sta $d011
    lda #$ff
    sta cached
    sta cached+1
    sta front
    ; Stage 12 pages of tiles, 4 of colour pairs, 10 of permanent bitmap.
    ; $32 writes beneath I/O while keeping the KERNAL vectors visible.
    ldx #0
    lda #>art
    sta source+2
    lda #$d0
    sta target+2
    ldy #26
page:
    php
    sei
    lda #$32
    sta $01
source:
    lda art,x
target:
    sta $d000,x
    inx
    bne source
    lda #$36
    sta $01
    plp
    inc source+2
    inc target+2
    dey
    bne page
    rts

; Enter the lower border on PAL and NTSC. KERNAL IRQs remain enabled.
_neonFence:
    lda $d012
    cmp #252
    bcc _neonFence
    rts

_hideBanner:
    lda #$ff                   ; text tools may claim the matrix at $8000
    sta cached+1
    sta front
    jsr _neonFence
    lda #$1b
    sta $d011
    lda screen
    sta $d018
    lda $dd00
    and #$fc
    ora bank
    sta $dd00
    rts

.export _neonDone
_neonDone:
    jsr _hideBanner
    lda sprites
    sta $d015
    rts

; RESTORE can trigger an NMI even under SEI. Only the tile reader has
; to bank out the KERNAL, so give it a valid vector during that copy.
restoreNmi:
    rti

; Preserve the RESTORE vector while reading RAM behind ROM/I/O.
openRam:
    sei
    lda #<restoreNmi
    sta $fffa
    lda #>restoreNmi
    sta $fffb
    lda #$34
    sta $01
    rts
closeRam:
    lda #$36
    sta $01
    lda #0
    sta $fffa
    sta $fffb
    rts

; Repopulate the second bank only after text tools or a PCM upload.
; Give the KERNAL time between pages, just as at boot. Only the two map
; halves are adjacent to the bitmap in both banks (the pin is separate).
copyArt:
    ldx #0
    lda #$e0
    sta sourceHead+2
    lda #$a0
    sta destHead+2
nextHead:
    php
    jsr openRam
sourceHead:
    lda $e000,x
destHead:
    sta $a000,x
    inx
    bne sourceHead
    jsr closeRam
    plp
    inc sourceHead+2
    inc destHead+2
    lda destHead+2
    cmp #$aa
    bne nextHead
    php
    jsr openRam
:   lda $dc00,x
    sta $8000,x
    lda $dd00,x
    sta $8100,x
    lda $df00,x
    sta $8300,x
    lda $ff00,x
    sta $bf00,x
    inx
    bne :-
    jsr closeRam
    plp
    ldx #63
:   lda $c1c0,x
    sta $bfc0,x
    dex
    bpl :-
    stx $83f8                  ; $ff selects $bfc0 in bank 2
    lda cached
    sta cached+1
    rts

_showBanner:
    sta title
    ldx #0
    lda front
    bne chosen
.ifndef STANDALONE
    ; A second PCM draw precedes every upload. Stay on bank 3 while
    ; the player occupies bank 2, including after a pause or replay.
    lda title
    cmp #3
    bne other
    cmp cached
    beq pcmRefresh
other:
.endif
    inx
    lda cached+1
    bpl chosen
    jsr copyArt
    ldx #1
chosen:
    stx front
    lda planes,x
    sta plane
    lda matrices,x
    sta matrix
.ifndef STANDALONE
    cpx #0
    bne checkTitle
    lda title
    cmp #3
    bne checkTitle
    lda #$ff
    sta cached+1
    bne checkTitle
pcmRefresh:
    ; Preserve the player in bank 2. G inside the player may also have
    ; changed the language of the controls since the previous draw.
    ldx #8
:   txa
    pha
    lda pcmRows,x
    jsr _neonLine
    pla
    tax
    dex
    bpl :-
    rts
pcmRows: .byte 8,9,10,13,15,17,18,20,23
checkTitle:
.endif
    lda title
    cmp cached,x
    beq body
    sta cached,x
    asl
    clc
    adc title
    clc
    adc #$d0
    sta ptr1+1
    lda #0
    sta ptr1
    php
    jsr openRam
    ldx #0
tile:
    lda patchLo,x
    sta ptr2
    lda patchHi,x
    eor plane
    sta ptr2+1
    ldy lengths,x
:   dey
    lda (ptr1),y
    sta (ptr2),y
    cpy #0
    bne :-
    clc
    lda ptr1
    adc lengths,x
    sta ptr1
    bcc :+
    inc ptr1+1
:   inx
    cpx #7
    bne tile
    jsr closeRam
    plp
body:
    lda #8
:   jsr _neonLine
    lda row
    clc
    adc #1
    cmp #25
    bcc :-
.ifndef STANDALONE
    lda title
    cmp #2
    bcc :+
    jmp ready
:
    ; Each menu glyph occupies four full cells. Their offsets are relative
    ; to the conio grid, so radio / PCM and text tools keep all 40 columns.
    ldx #0
    cmp #0
    beq drawIcon
    ldx #4
drawIcon:
    lda iconRows,x
    sta row
    txa
    asl
    asl
    asl
    asl
    asl
    clc
    adc #<icons
    sta iconData+1
    lda #>icons
    adc #0
    sta iconData+2
    txa
    pha
    ldx #2
half:
    ldy row
    lda lineLo-8,y
    sta ptr1
    lda lineHi-8,y
    clc
    adc matrix
    sta ptr1+1
    clc
    lda bitmapLo-8,y
    adc #48
    sta ptr2
    lda bitmapHi-8,y
    eor plane
    adc #0
    sta ptr2+1
    php
    sei
    lda #$32
    sta $01
    ldy #6
    lda #$30
    sta (ptr1),y
    iny
    sta (ptr1),y
    ldy #15
iconData:
    lda icons,y
    sta (ptr2),y
    dey
    bpl iconData
    lda #$36
    sta $01
    plp
    clc
    lda iconData+1
    adc #16
    sta iconData+1
    bcc :+
    inc iconData+2
:   inc row
    dex
    bne half
    pla
    tax
    inx
    cpx #4
    beq ready
    cpx #6
    beq ready
    jmp drawIcon
ready:
.endif
    jsr _neonFence
    jsr _neonMap
    ldx front
    lda $dd00
    and #$fc
    ora front
    sta $dd00
    lda layouts,x
    sta $d018
    lda #$3b
    sta $d011
    rts

; A = logical conio row. Use C64 ROM capitals, keeping reverse-video
; and the per-cell colour. No character ROM is embedded in the PRG.
_neonLine:
    sta row
    tax
    lda lineLo-8,x
    sta ptr1
    sta ptr2
    sta ptr3
    lda lineHi-8,x
    sta ptr1+1
    clc
    adc #$d4
    sta ptr2+1
    lda lineHi-8,x
    adc matrix
    sta ptr3+1
    lda bitmapLo-8,x
    sta write+1
    lda bitmapHi-8,x
    eor plane
    sta write+2
    ldy #0
char:
    ; A blank normal cell needs just two black colours. Reverse spaces
    ; are meaningful (menu selection) and follow the regular path.
    lda (ptr1),y
    cmp #$20
    bne glyph
    php
    sei
    lda #$32
    sta $01
    lda #0
    sta (ptr3),y
    beq restoreIO
glyph:
    lda (ptr2),y
    and #15
    sta ink
    lda (ptr1),y
    bmi reverse
    asl ink
    asl ink
    asl ink
    asl ink
reverse:
    and #$7f
    cmp #$41
    bcc normal
    cmp #$5b
    bcs normal
    and #$3f
normal:
    ldx #$1a
    stx ptr4+1
    asl
    rol ptr4+1
    asl
    rol ptr4+1
    asl
    rol ptr4+1
    sta ptr4
    php
    sei
    lda #$32                    ; character ROM at $d000, RAM on write
    sta $01
    lda ink
    sta (ptr3),y
    tya
    pha
    ldy #7
:   lda (ptr4),y
write:
    sta $ea00,y
    dey
    bpl :-
    pla
    tay
restoreIO:
    lda #$36
    sta $01
    plp
    clc
    lda write+1
    adc #8
    sta write+1
    bcc :+
    inc write+2
:   iny
    cpy #40
    beq :+
    jmp char
:   rts
.rodata
layouts:  .byte $78,$08
planes:   .byte 0,$40
matrices: .byte $d8,$7c
lengths:  .byte 192,192,192,48,48,48,48
patchLo:  .lobytes $e140,$e280,$e3c0,$e228,$e368,$e4a8,$e5e8
patchHi:  .hibytes $e140,$e280,$e3c0,$e228,$e368,$e4a8,$e5e8
lineLo:   .repeat 17,i
             .byte <($400+40*(i+8))
          .endrepeat
lineHi:   .repeat 17,i
             .byte >($400+40*(i+8))
          .endrepeat
bitmapLo: .repeat 17,i
             .byte <($e000+320*(i+8))
          .endrepeat
bitmapHi: .repeat 17,i
             .byte >($e000+320*(i+8))
          .endrepeat

.ifndef STANDALONE
iconRows: .byte 10,13,16,19,9,14
icons: .incbin "icons.bin"
.endif
