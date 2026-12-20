; BASIC calls this small routine at $C100 after cc65 has returned normally.
; All internal branches are relative so the routine can be copied into place.
; $C140 holds a complete one-line BASIC program and $C13F its length.
.export _chain, _chain_end
.segment "RODATA"
_chain:
        ldx #0
copy:   lda $c140,x
        sta $0801,x
        inx
        cpx $c13f
        bne copy
        inx                     ; $0801 + program length
        stx $2d                 ; BASIC end of program / start of variables
        lda #$08
        sta $2e
        ldx #3
        lda #13
        sta $027a
        lda #$4e
        sta $0279
        lda #$55
        sta $0278
        lda #$52
        sta $0277
        inx
        stx $c6                 ; type RUN followed by RETURN
        rts
_chain_end:
