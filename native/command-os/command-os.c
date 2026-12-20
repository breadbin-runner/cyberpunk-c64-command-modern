/* Command OS for the C64. Build with cc65 2.19, target c64. */
#include <cbm.h>
#include <conio.h>
#include <peekpoke.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "studio.h"

typedef unsigned char byte;
#define BOX OS_MAIL
#define W 36
#define H 12
#define TR(de,en) (english ? en : de)
static byte english, drive = 8, col, row;
static char note[H][W];
/* Both tools run outside the music studio and can use its inactive screen RAM. */
#pragma bss-name(push, "TOOL_WORK")
static char incoming[H][W];
static struct cbm_dirent page[10],entry;
#pragma bss-name(pop)
static char lastName[13];
#include "banner.h"

static void put(byte x, byte y, byte color, const char* s) {
    textcolor(color);
    cputsxy(x,y,s);
}
static void line(byte y) {
    textcolor(COLOR_CYAN); chlinexy(2,y,3);
    textcolor(COLOR_GRAY2); chlinexy(5,y,33);
}
static void shell(const char* page) {
    hideBanner();
    clrscr();
    /* A continuous title strip remains legible on a composite monitor. */
    textcolor(COLOR_LIGHTBLUE); revers(1);
    cclearxy(0,0,40);
    put(2,0,COLOR_LIGHTBLUE,"COMMAND OS");
    put(38-strlen(page),0,COLOR_LIGHTBLUE,page);
    revers(0);
}
static void foot(const char* hint) {
    line(22);
    put(1,23,COLOR_CYAN,hint);
}
static void clearLine(byte y) {
    gotoxy(0,y);
    cclear(40);
}
static void message(const char* s) {
    clearLine(20);
    put(2,20,COLOR_YELLOW,s);
    if(STUDIO_VIEW!=OS_TOOL)neonLine(20);
}
/* Shared by the radio and the studio shell. Publish the playback state before
   applying it, so a later device enable always sees the latest transition. */
void __fastcall__ setStudioLight(byte state) {
    STUDIO_LIGHT=state;
    studioLightTick();
}
static byte key(void) {
    studioLightTick();
    BOX[8] = PEEK(0xa2); /* KERNAL jiffy clock, maintained by the IRQ */
    if (STUDIO_VIEW==STUDIO_HOME && BOX[12]==1) { BOX[12]=0; return '4'; }
    return kbhit() ? cgetc() : 0;
}
static byte waitKey(void) {
    byte k;
    while (!(k=key())) {}
    return k;
}
static byte back(byte k) {
    return k==CH_STOP || k==CH_ESC || k==CH_F7;
}
static void tile(byte y, char n, const char* title, const char* detail) {
    textcolor(COLOR_YELLOW);
    revers(1); gotoxy(2,y); cputc(' '); cputc(n); cputc(' '); revers(0);
    put(10,y,COLOR_WHITE,title);
    put(10,y+1,COLOR_CYAN,detail);
}
static void home(void) {
    clrscr();
    tile(10,'1',TR("Disk-Katalog","Disk directory"),TR("PRG von Laufwerk 8 oder 9","Run programs from IEC 8 or 9"));
    tile(13,'2',TR("Notizblock","Notepad"),TR("Notizen laden und speichern","Write, save and load notes"));
    tile(16,'3',"Modern Link",TR("Werkzeuge in der Mac-App","Open tools on the Mac"));
    tile(19,'4',TR("Musikstudio","Music studio"),TR("Weltradio und PCM/REU","World radio and PCM/REU"));
    put(35,10,COLOR_GRAY3,"F1"); put(35,13,COLOR_GRAY3,"F3"); put(35,16,COLOR_GRAY3,"F5");
    foot(TR("1-4 Oeffnen     G English     Q BASIC","1-4 Open      G Deutsch      Q BASIC"));
    showBanner(0);
}
static const char* fileType(byte type) {
    switch(type) {
        case CBM_T_PRG: return "PRG";
        case CBM_T_SEQ: return "SEQ";
        case CBM_T_USR: return "USR";
        case CBM_T_REL: return "REL";
        case CBM_T_DEL: return "DEL";
        case CBM_T_DIR: return "DIR";
        case CBM_T_CBM: return "CBM";
        default: return "---";
    }
}
/* The new program replaces the shell. Queue the trampoline only after all
   disk I/O and the editor have closed. BASIC itself handles LOAD and RUN. */
extern const byte chain[], chain_end[];
static char launchName[17];
static void chainProgram(void) {
    byte* line=(byte*)0xc140;
    byte n=(byte)strlen(launchName), i=0;
    line[i++]=0; line[i++]=8; line[i++]=10; line[i++]=0;
    line[i++]=0x93; line[i++]='"'; /* BASIC LOAD token */
    memcpy(line+i,launchName,n); i+=n;
    line[i++]='"'; line[i++]=','; line[i++]='0'+drive; line[i++]=0;
    line[0]=1+i; /* address of final null link, low byte */
    line[i++]=0; line[i++]=0;
    POKE(0xc13f,i);
    memcpy((void*)0xc100,chain,(unsigned)(chain_end-chain));
    memcpy((void*)0x277,"sys49408",8);
    POKE(0x27f,CH_ENTER);
    POKE(198,9);
}
static byte offerStart(const struct cbm_dirent* e) {
    char name[21];
    byte header[6],k,i,len=(byte)strlen(e->name);
    if (e->type!=CBM_T_PRG || e->access==CBM_A_WO || !len) {
        message(TR("Nur geschlossene PRGs starten.","Select a closed PRG file.")); return 0;
    }
    for (i=0;i<len;++i) {
        k=e->name[i];
        if (k<32 || (k>=128 && k<160) || strchr("\"*?,:=",k)) {
            message(TR("Name hier nicht startbar.","Unsupported filename.")); return 0;
        }
    }
    strcpy(name,e->name); strcat(name,",p,r");
    i=cbm_open(3,drive,3,name)==0 && cbm_read(3,header,6)==6;
    cbm_close(3);
    if (!i || header[0]!=1 || header[1]!=8 || header[3]<8 ||
        (header[3]==8 && header[2]<7)) {
        message(TR("BASIC-Start bei $0801 erforderlich.","Requires a BASIC start at $0801.")); return 0;
    }
    clearLine(18); put(2,18,COLOR_WHITE,e->name);
    message(TR("OS durch PRG ersetzen? J/N","Replace OS with PRG? Y/N"));
    k=waitKey(); clearLine(18); clearLine(20);
    if (english?(k!='y' && k!='Y'):(k!='j' && k!='J')) return 0;
    strcpy(launchName,e->name); return 1;
}
static void disk(void) {
    char num[7];
    byte count,k,i,status,opened,reload,idx;
    for (;;) {
        shell(TR("DISK-KATALOG","DIRECTORY"));
        put(2,3,COLOR_CYAN,"IEC "); cputc('0'+drive);
        put(2,5,COLOR_LIGHTBLUE,TR("Nr  Bloecke  Dateiname        Typ","No  Blocks   Filename         Type"));
        line(6);
        foot(TR("D IEC  R Neu  SPACE Weiter  F7 Heim","D IEC  R Read  SPACE More  F7 Home"));
        opened=cbm_opendir(2,drive)==0;
        status=opened?0:1;
        do {
            for (i=7;i<=20;++i) clearLine(i);
            count=0;
            while (count<10 && !status) {
                status=cbm_readdir(2,&entry);
                if (status) break;
                if (entry.type==CBM_T_HEADER) { put(10,3,COLOR_WHITE,entry.name); continue; }
                memcpy(&page[count],&entry,sizeof(entry));
                gotoxy(2,7+count); textcolor(COLOR_CYAN); cputc('0'+((count+1)%10));
                put(6,7+count,COLOR_LIGHTBLUE,utoa(entry.size,num,10));
                put(15,7+count,COLOR_WHITE,entry.name);
                put(33,7+count,COLOR_CYAN,fileType(entry.type));
                ++count; BOX[8]=PEEK(0xa2);
            }
            if (status==2) {
                put(2,18,COLOR_LIGHTBLUE,utoa(entry.size,num,10)); cputs(TR(" Bloecke frei"," blocks free"));
            } else if (status) message(TR("Laufwerk oder Disk nicht bereit.","Drive or disk not ready."));
            if (count) put(2,20,COLOR_CYAN,TR("Ziffer druecken, um PRG zu starten.","Press a number to start a PRG."));
            reload=0;
            for (;;) {
                k=waitKey();
                if (k>='0' && k<='9') {
                    idx=(k=='0')?9:k-'1';
                    if (idx<count && offerStart(&page[idx])) { cbm_closedir(2); return; }
                }
                if (back(k) || k=='r' || k=='R' || k=='d' || k=='D') { reload=1; break; }
                if (k==' ' && !status) break;
            }
        } while (!reload);
        if (opened) cbm_closedir(2);
        if (back(k)) return;
        if (k=='d' || k=='D') drive=17-drive;
    }
}
static void cursorCell(byte on) {
    char ch=note[row][col];
    textcolor(on?COLOR_CYAN:COLOR_WHITE);
    revers(on); cputcxy(2+col,5+row,ch); revers(0);
}
static void noteScreen(void) {
    byte r,c;
    shell(TR("NOTIZBLOCK","NOTEPAD"));
    put(2,3,COLOR_CYAN,TR("Notiz im RAM","Note in RAM"));
    if (lastName[0]) put(24,3,COLOR_LIGHTBLUE,lastName);
    for (r=0;r<H;++r) {
        textcolor(COLOR_WHITE); gotoxy(2,5+r);
        for (c=0;c<W;++c) cputc(note[r][c]);
    }
    cursorCell(1);
    foot(TR("F3 Speichern    F5 Laden    F7 Heim","F3 Save        F5 Load      F7 Home"));
}
static byte dosOK(void) {
    char reply[48];
    int n=cbm_read(15,reply,sizeof(reply));
    return n>=2 && reply[0]=='0' && reply[1]=='0';
}
/* Fixed-width PETSCII rows separated by CR can also be read as a SEQ text file.
   Read into a second page so an invalid file never destroys the current note. */
static const char* noteFile(byte save, const char* name) {
    char filename[24], cr=13, end;
    byte r,ok;
    strcpy(filename,"n."); strcat(filename,name);
    strcat(filename,save?",s,w":",s,r");
    if (cbm_open(15,drive,15,"")) return TR("Laufwerk nicht bereit.","Drive not ready.");
    ok=cbm_open(2,drive,2,filename)==0;
    if (ok) ok=dosOK();
    for (r=0;ok && r<H;++r) {
        if (save) ok=cbm_write(2,note[r],W)==W && cbm_write(2,&cr,1)==1;
        else ok=cbm_read(2,incoming[r],W)==W && cbm_read(2,&end,1)==1 && end==13;
    }
    cbm_close(2);
    if (ok) ok=dosOK();
    cbm_close(15);
    if (!ok) return save?TR("Schreibfehler. Neuer Name? Disk voll?","Write failed. Name taken? Disk full?"):
                          TR("Notiz fehlt oder Format ungueltig.","Note missing or invalid format.");
    if (!save) {
        byte c,v;
        for (r=0;r<H;++r) for (c=0;c<W;++c) {
            v=incoming[r][c];
            if (v<32 || (v>=128 && v<160)) return TR("Ungueltiges Notizformat.","Invalid note format.");
        }
        memcpy(note,incoming,sizeof(note)); row=col=0;
    }
    strcpy(lastName,name);
    return save?TR("Notiz gespeichert.","Note saved."):TR("Notiz geladen.","Note loaded.");
}
static void filePrompt(byte save) {
    char name[13];
    byte n=0,k;
    const char* result;
    shell(save?TR("SPEICHERN","SAVE"):TR("LADEN","LOAD"));
    put(2,4,COLOR_CYAN,"IEC "); cputc('0'+drive);
    put(2,7,COLOR_WHITE,save?TR("Neue Notiz anlegen","Create a new note"):
        TR("Notiz im RAM ersetzen","Replace the note in RAM"));
    put(2,9,COLOR_LIGHTBLUE,TR("Name (1-12 Zeichen)","Name (1-12 characters)"));
    foot(TR("RETURN Bestaetigen     F7 Abbrechen","RETURN Confirm          F7 Cancel"));
    for (;;) {
        name[n]=0;
        clearLine(12); put(2,12,COLOR_CYAN,"N."); cputs(name); cputc('_');
        k=waitKey();
        if (back(k)) { noteScreen(); return; }
        if (k==CH_ENTER && n) break;
        if (k==CH_DEL && n) --n;
        if (n<12 && ((k>=65&&k<=90)||(k>=193&&k<=218)||(k>='0'&&k<='9')||k=='-'))
            name[n++]=k & 127;
    }
    result=noteFile(save,name);
    noteScreen(); message(result);
}
static void notepad(void) {
    byte k;
    noteScreen();
    for (;;) {
        k=waitKey();
        if (back(k)) return;
        if (k==CH_F3 || k==CH_F5) { filePrompt(k==CH_F3); continue; }
        cursorCell(0);
        if (k==CH_CURS_LEFT && col) --col;
        else if (k==CH_CURS_RIGHT && col<W-1) ++col;
        else if (k==CH_CURS_UP && row) --row;
        else if (k==CH_CURS_DOWN && row<H-1) ++row;
        else if (k==CH_ENTER && row<H-1) { ++row; col=0; }
        else if (k==CH_HOME) { col=0; row=0; }
        else if (k==CH_DEL) {
            if (col) --col;
            else if (row) { --row; col=W-1; }
            note[row][col]=' ';
        } else if ((k>=32 && k<128) || k>=160) {
            note[row][col]=k; cursorCell(0);
            if (col<W-1) ++col; else if (row<H-1) { ++row; col=0; }
        }
        cursorCell(1);
    }
}
enum { REPLY_DIALOG=1, REPLY_DISABLED=2, WANT_REASON=255 };
static void linkMenu(void) {
    byte k,seq=0;
    clock_t started=0;
    shell("MODERN LINK");
    put(2,3,COLOR_LIGHTBLUE,TR("Auf dem Computer oeffnen","Open on the computer"));
    tile(5,'1',TR("Dateimanager","File manager"),"");
    tile(8,'2',TR("Disk-Werkstatt","Disk workbench"),"");
    tile(11,'3',TR("Weltradio","World radio"),"");
    tile(14,'4',TR("Geraet steuern","Device control"),"");
    put(2,18,COLOR_LIGHTBLUE,TR("In Modern unter F4 verbinden.","Connect in Modern under F4."));
    foot(TR("1-4 Auswaehlen                F7 Heim","1-4 Select                    F7 Home"));
    for (;;) {
        k=key();
        if (back(k)) { BOX[5]=0; return; }
        if (seq && BOX[7]==seq) {
            seq=0; BOX[5]=0; message(TR("In Modern geoeffnet.","Opened in Modern."));
        } else if (seq && BOX[9]==seq) {
            seq=0; BOX[5]=0;
            switch (BOX[10]) {
                case REPLY_DIALOG: message(TR("Dialog in Modern schliessen.","Close the dialog in Modern.")); break;
                case REPLY_DISABLED: message(TR("Modern: Modul in Einstellungen an.","Enable module in Modern settings.")); break;
                default: message(TR("Modul und Dialog in Modern pruefen.","Check module and dialog in Modern."));
            }
        } else if (seq && clock()-started>6*CLOCKS_PER_SEC) {
            seq=0; BOX[5]=0; message(TR("Keine Antwort. Link in F4 pruefen.","No reply. Check the link under F4."));
        }
        if (!seq && k>='1' && k<='4') {
            seq=BOX[6]+1; if (!seq || seq==WANT_REASON) seq=1;
            /* Old hosts return just the sequence. Publish the command last. */
            BOX[7]=BOX[10]=0; BOX[9]=WANT_REASON; BOX[6]=seq; BOX[5]=k-'0';
            started=clock(); message(TR("Warte auf Command Modern ...","Waiting for Command Modern ..."));
        }
    }
}
#include "music-studio.inc"

int main(void) {
    byte k, oldBorder=bordercolor(COLOR_BLACK), oldBg=bgcolor(COLOR_BLACK);
    byte oldText=textcolor(COLOR_WHITE);
    neonInit();neonAtlas();
    memset(note,' ',sizeof(note));
    BOX[0]=0; BOX[1]=77; BOX[2]=79; BOX[3]=83;
    BOX[11]=BOX[12]=0; BOX[14]=0; STUDIO_LIGHT=LIGHT_OUTSIDE;
    BOX[4]=4; BOX[5]=BOX[6]=BOX[7]=BOX[9]=0; BOX[8]=PEEK(0xa2); studioLightInit(); BOX[0]=67;
    english=(studioLanguage[0]==0x45);
    if(studioBoot[0]=='1' || studioBoot[0]=='2') musicStudio(studioBoot[0]=='2');
    for (;;) {
        STUDIO_VIEW=STUDIO_HOME; home(); k=waitKey(); STUDIO_VIEW=OS_TOOL;
        if (k=='1' || k==CH_F1) { disk(); if (launchName[0]) break; }
        else if (k=='2' || k==CH_F3) notepad();
        else if (k=='3' || k==CH_F5) linkMenu();
        else if (k=='4') musicStudio(0);
        else if (k=='g' || k=='G') english=!english;
        else if (k=='q' || k=='Q') {
            message(TR("RAM-Notiz verwerfen? J/N","Discard RAM note and quit? Y/N"));
            neonLine(20); k=waitKey();
            if (english?(k=='y'||k=='Y'):(k=='j'||k=='J')) break;
        }
    }
    setStudioLight(LIGHT_OUTSIDE); BOX[0]=0;
    neonDone();
    bordercolor(oldBorder); bgcolor(oldBg); textcolor(oldText); clrscr();
    cbm_k_bsout(CH_FONT_UPPER);
    if (launchName[0]) chainProgram();
    return 0;
}
