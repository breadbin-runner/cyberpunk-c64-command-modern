/* World Radio experimental native C64 client. Audio source: local relay. */
#include <conio.h>
#include "banner.h"
#include <string.h>
#include <stdlib.h>
#include <time.h>
#include <stdint.h>
#include <peekpoke.h>
#define CTRL (*(volatile unsigned char*)0xdf1c)
#define CMD (*(volatile unsigned char*)0xdf1d)
#define DAT (*(volatile unsigned char*)0xdf1e)
#define STAT (*(volatile unsigned char*)0xdf1f)
#define AUDIO ((volatile unsigned char*)0xdf20)
/* The relay sends a four-byte acknowledgement, then single control bytes.
   The UCI reader still drains every response, including surplus data. */
#define READ_SIZE 4
#define PORT 6467
/* Only the two-digit UCI status is inspected. The largest command is
   CONNECT with a 31-character hostname and its terminator. */
static unsigned char data[READ_SIZE+2], status[3], cmd[4+32];
#ifndef COMMAND_OS_STUDIO
static const char bootstrap[] = "000.000.000.000";
static const volatile char boot_catalog[]="9909";
static const volatile char boot_station[]="9901";
static const volatile char boot_quality[]="9902";
static const volatile char boot_action[]="9903";
static const volatile char boot_light[]="9904";
static const volatile char boot_language[]="9906";
static const volatile char boot_ticket[]="9905990599059905";
#endif
static unsigned char light=0;
static unsigned char favorite[20];
static unsigned char quality=72;
static unsigned int datalen;
static unsigned char sock=255, action=0, audio_running=0;
#include "stations.h"
enum { WAIT, MENU, PREVIOUS, NEXT, REMOTE_STOP, PROFILE_DENIED };
static unsigned char english;
#define TR(de,en) (english ? (en) : (de))
/* Relay commands are ASCII, independent of the C64 execution character set. */
static const unsigned char relay_stop[] = {0x53,0x54,0x4f,0x50,0x0a};
static const unsigned char relay_next[] = {0x4e,0x45,0x58,0x54,0x0a};
static const char* const countries[2][5] = {
  {"USA","Deutschland","Frankreich","Spanien","Japan"}, {"USA","Germany","France","Spain","Japan"}
};
enum { NO_NOTICE, NO_APP, START_ERROR, STREAM_ENDED, APP_STOP, LOCAL_STOP, CANCELLED,
       NO_INTERFACE, FAVORITE_ADDED, FAVORITE_REMOVED, HOST_SET, CHECK_PROFILE, LIGHT_NEEDS_APP, PROFILE_SET, LIGHT_SET };
static const char* const notices[2][13] = {
  {"", "App fehlt. M: Adresse pruefen.", "Startfehler. App-Diagnose pruefen.",
   "Stream beendet. RETURN: Neu starten.", "Von der App gestoppt.", "Wiedergabe gestoppt.",
   "Start abgebrochen.", "Ultimate: Command Interface aktivieren", "Favorit gesetzt.",
   "Favorit entfernt.", "App-Adresse uebernommen.", "Profil in Command Modern neu starten.",
   "SID aus. Licht in der App aktivieren."},
  {"", "App offline. M: Check address.", "Start failed. Check app diagnostics.",
   "Stream ended. RETURN to restart.", "Stopped by the app.", "Playback stopped.",
   "Start cancelled.", "Enable the Ultimate Command Interface.", "Favorite added.",
   "Favorite removed.", "App address updated.", "Restart profile in Command Modern.",
   "SID off. Enable lights in the app."}
};

/* The Mac supplies a snapshot after the PCM bitmap releases $8400.
   A detached receiver retains its original twenty built-in stations. */
#define CATALOG ((unsigned char*)0x8400)
#define RECORD(n) ((unsigned char*)0x8800 + ((unsigned)(n)<<6))
static unsigned char catalogActive, page;
static unsigned char* descriptor(void) {return CATALOG+16+((unsigned)page<<3);}
static unsigned char pageSize(void) {return catalogActive ? descriptor()[3] : 4;}
static unsigned char slot(unsigned char row) {return catalogActive ? descriptor()[4+row]-1 : page*4+row;}
static unsigned char pageCount(void) {return catalogActive ? CATALOG[5] : 5;}
static unsigned char count(void) {return catalogActive ? CATALOG[4] : 20;}
static unsigned char step(unsigned char n,unsigned char limit,unsigned char forward) {
  if(forward) return ++n==limit ? 0 : n;
  return n ? n-1 : limit-1;
}
static unsigned char rowOf(unsigned char station) {
  unsigned char i;
  for(i=0;i<pageSize();++i) if(slot(i)==station) return i;
  return 255;
}
static void locate(unsigned char station) {
  unsigned char n=pageCount();
  while(n-- && rowOf(station)==255) page=step(page,pageCount(),1);
}
static unsigned char mapOf(unsigned char n) {return catalogActive ? RECORD(n)[56] : n/4;}
static const char* countryOf(unsigned char n) {
  unsigned char m=mapOf(n);
  return m<5 ? countries[english][m] : (const char*)RECORD(n)+52;
}
static const char* nameOf(unsigned char n) {return catalogActive ? (const char*)RECORD(n) : names[n];}
static const char* genreOf(unsigned char n) {
  if(catalogActive) return (const char*)RECORD(n)+(english?18:35);
  return TR(genres_de[n],genres[n]);
}
static unsigned char* favOf(unsigned char n) {return catalogActive ? RECORD(n)+57 : favorite+n;}
#ifndef COMMAND_OS_STUDIO
/* Detached receivers keep their own favorites for the current PRG session. */
static void rebuildFavoritePages(void) {
  unsigned char old=0,total=0,n,i,p;
  unsigned char* pages=CATALOG+16;
  while(old<pageCount() && pages[(unsigned)old*8])++old;
  for(n=0;n<count();++n)if(*favOf(n))++total;
  p=(total+3)/4;
  memmove(pages+(unsigned)p*8,pages+(unsigned)old*8,(unsigned)(pageCount()-old)*8);
  CATALOG[5]+=p-old;
  memset(pages,0,(unsigned)p*8);
  for(i=n=0;n<count();++n)if(*favOf(n)){
    unsigned char* d=pages+(unsigned)(i/4)*8;
    d[0]=1;d[1]=i/4+1;d[2]=p;d[3]++;
    d[4+(i++%4)]=n+1;
  }
  page=0;
}
#endif
static void catalogStart(unsigned char enabled) {
  page=0;
  catalogActive=enabled && CATALOG[0]==67 && CATALOG[1]==65 && CATALOG[2]==84 &&
    CATALOG[3]==49 && CATALOG[4] && CATALOG[4]<=64 && CATALOG[5] && CATALOG[5]<=80;
}

static unsigned char notice;
static unsigned char notice_error;

#ifdef COMMAND_OS_STUDIO
#include "studio.h"
enum { LEAVE_RADIO=6, SWITCH_PCM };
static unsigned char confirmPcm, ticketedRadio;
static unsigned char lightColumn, shownLight, streamLight;
#define PROGRAMMATIC (OS_MAIL[16])
static void radioLightTick(void);
static void sid_light_pulse(unsigned char level);
static unsigned char studioReadKey(void) {
  do {
    radioLightTick();
    if (STUDIO_VIEW==STUDIO_RADIO && STUDIO_COLOR_DIRTY) {
      STUDIO_COLOR_DIRTY=0;
      return 255;
    }
  } while (!kbhit());
  return cgetc();
}
#define cgetc studioReadKey
#else
#define streamLight light
#define radioLightTick() ((void)0)
#endif

/* $fffa/$fffb must remain usable for RESTORE even with a visible map.
   Keep the pin in the unused gap after the station table and before PCM.
   Bank 2 uses its own pin below $c000. */
#ifdef COMMAND_OS_STUDIO
#pragma rodata-name(push, "ART")
#else
#pragma rodata-name(push, "RODATA")
#endif
static const unsigned char atlas[3*64]={
  0x00,0x01,0xf8,0x00,0xfc,0xf8,0x39,0xff,0x70,0x3f,0xff,0x20,
  0x03,0xff,0x81,0x01,0xfe,0x00,0x00,0xfc,0x01,0x00,0xfc,0x03,
  0x00,0x78,0x03,0x00,0x20,0x03,0x00,0x00,0x03,0x00,0x07,0x01,
  0x00,0x07,0xc0,0x00,0x07,0xe0,0x00,0x03,0xe0,0x00,0x03,0xe0,
  0x00,0x03,0xc0,0x00,0x03,0x80,0x00,0x03,0x00,0x00,0x03,0x00,
  0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x01,0xff,0x80,0x73,0xff,
  0xfe,0x67,0xff,0xfc,0x7f,0xff,0xe0,0xff,0xff,0xc0,0x1f,0xff,
  0x20,0xef,0xff,0x20,0xff,0xff,0x00,0xfe,0x36,0x00,0xf8,0x24,
  0x00,0xfc,0x00,0x00,0x7c,0x05,0x00,0x78,0x00,0x30,0x3a,0x00,
  0x40,0x30,0x01,0xf0,0x30,0x01,0xf0,0x30,0x01,0x30,0x00,0x00,
  0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x10,0x00,0x00,0x10,
  0x00,0x00,0x28,0x00,0x00,0xd6,0x00,0x00,0x28,0x00,0x00,0x10,
  0x00,0x00,0x10,0x00,0x00,
};
#pragma rodata-name(pop)
void neonAtlas(void) {
  memcpy((void*)0xff40,atlas,128);
  memcpy((void*)0xc1c0,atlas+128,64);
}
#define RADIO_VIC(reg) (*(volatile unsigned char*)(0xd000u+(reg)))
static const unsigned char spriteRegs[]={0,1,2,3,4,5,16,23,27,28,29,39,40,41,21};
static unsigned char savedVIC[sizeof(spriteRegs)];
static void atlasBegin(void) {
  asm("ldx #%b",sizeof(spriteRegs)-1);
saveRegisters:
  asm("ldy %v,x",spriteRegs);
  asm("lda $d000,y");
  asm("sta %v,x",savedVIC);
  asm("dex");
  asm("bpl %g",saveRegisters);
  RADIO_VIC(21)=0;
  RADIO_VIC(27)&=0xf8; RADIO_VIC(28)&=0xf8;
  RADIO_VIC(40)=RADIO_VIC(41)=COLOR_LIGHTBLUE;
}
static unsigned char mapMode, mapCountry;
static void atlasEnd(void) {
  RADIO_VIC(21)&=0xf8;
  /* Restore sprite enables last, after pointers, positions and bitmasks. */
  asm("ldx #0");
restoreRegisters:
  asm("ldy %v,x",spriteRegs);
  asm("lda %v,x",savedVIC);
  asm("sta $d000,y");
  asm("inx");
  asm("cpx #%b",sizeof(spriteRegs));
  asm("bne %g",restoreRegisters);
}
/* Stage the pin and scale. The banner driver applies them with the bank
   switch, so the previous page keeps its own map throughout the redraw. */
void neonMap(void) {
  unsigned char country=mapCountry, large=mapMode==2;
  static const unsigned char longitude[]={11,25,24,23,42}, latitude[]={7,5,5,6,7};
  unsigned char x=0,y=0;
  unsigned char high,expand=0;
  if(!mapMode)return;
  if(mapMode==3){mapMode=0;atlasEnd();return;}
  if(mapMode==4){mapMode=0;RADIO_VIC(21)=0;return;}
  mapMode=0;
  if(country<5){x=longitude[country];y=latitude[country];}
  high=RADIO_VIC(16)&0xf8;
  RADIO_VIC(21)&=0xf8;
  if(large) {
    /* Receiver: map at (216,121), doubled. Pin stays seven pixels wide. */
    RADIO_VIC(2)=216; RADIO_VIC(4)=8; RADIO_VIC(3)=RADIO_VIC(5)=121;
    RADIO_VIC(0)=213+(x<<1); RADIO_VIC(1)=118+(y<<1);
    high|=country?5:4; expand=6;
  } else {
    /* The compact map sits between the wordmark and the sunset. */
    RADIO_VIC(2)=200; RADIO_VIC(4)=224; RADIO_VIC(3)=RADIO_VIC(5)=60;
    RADIO_VIC(0)=197+x; RADIO_VIC(1)=57+y;
  }
  RADIO_VIC(16)=high;
  RADIO_VIC(23)=(RADIO_VIC(23)&0xf8)|expand;
  RADIO_VIC(29)=(RADIO_VIC(29)&0xf8)|expand;
  RADIO_VIC(39)=COLOR_CYAN;
  RADIO_VIC(21)|=(country<5 ? 7 : 6);
}

static void label(unsigned char x, unsigned char y, unsigned char color, const char* text) {
  textcolor(color);
  cputsxy(x,y,text);
}
static const char* light_name(unsigned char mode) {
  if (mode==2) return "Programmatic";
  return mode ? TR("SID: Ein","SID: On") : TR("SID: Aus","SID: Off");
}
#ifdef COMMAND_OS_STUDIO
static void radioLightTick(void) {
  unsigned char mode;
  OS_MAIL[8]=PEEK(0xa2);
  studioLightTick();
  if (!lightColumn) return;
  if (PROGRAMMATIC && streamLight) {
    if (audio_running) { sid_light_pulse(0); cclearxy(22,17,8); }
    streamLight=0;
  }
  mode=PROGRAMMATIC ? 2+(STUDIO_MODE&1) : (lightColumn==1 ? streamLight : light);
  if (mode==shownLight) return;
  shownLight=mode;
  cclearxy(lightColumn,17,16);
  if (mode>=2) {
    cputcxy(1,17,'B');
    label(lightColumn==1 ? 4 : lightColumn,17,COLOR_CYAN,studioModeName(english));
  } else {
    label(lightColumn,17,COLOR_CYAN,light_name(mode));
    if (lightColumn!=1) cputcxy(1,17,'B');
  }
  if(!mapMode)neonLine(17);
}
static void lightLabel(unsigned char x) {
  lightColumn=x; shownLight=255; radioLightTick();
}
#endif
/* Bracketed words identify the actual PETSCII keys in both languages. */
static void keyLine(unsigned char row,const char* text) {
  gotoxy(1,row);
  textcolor(COLOR_WHITE);
  while(*text) {
    if (*text=='[') {textcolor(COLOR_YELLOW);revers(1);}
    else if (*text==']') {revers(0);textcolor(COLOR_WHITE);}
    else if (*text=='\n') gotoxy(1,++row);
    else cputc(*text);
    ++text;
  }
}
static void rule(unsigned char y) {
  textcolor(COLOR_LIGHTBLUE);
  chlinexy(1,y,38);
}
static void heading(const char* section) {
#ifdef COMMAND_OS_STUDIO
  lightColumn=0;
#endif
  mapMode=4;
  clrscr();
  revers(1);
  label(1,1,COLOR_CYAN,TR(" WELTRADIO "," WORLD RADIO "));
  revers(0);
  label(39-strlen(section),1,COLOR_WHITE,section);
  rule(2);
}
static const unsigned char profiles[]={84,72,83,76};
static const char* format_name(unsigned char q) {
  switch (q) {
    case 84: return TR("Studio   44,1 kHz  Stereo","Studio   44.1 kHz  Stereo");
    case 72: return TR("HQ      22,05 kHz  Mono","HQ      22.05 kHz  Mono");
    case 83: return "Eco        16 kHz  Mono";
    default: return TR("Spar        8 kHz  Mono","Low         8 kHz  Mono");
  }
}
static unsigned char has_interface(void) {
  unsigned char id=CMD;
  return id==0xc9 || id==0x49;
}
static unsigned char uci_for(unsigned char* msg, unsigned char size, clock_t limit){
  unsigned char i, state, sl=0; clock_t start;
  if((CTRL & 0x30)!=0)return 0;
  for(i=0;i<size;i++)CMD=msg[i];
  CTRL=1;datalen=0;status[0]=0;start=clock();
  do{
    while(((state=CTRL)&0x30)<0x20){radioLightTick();if((clock_t)(clock()-start)>limit){CTRL=4;return 0;}}
    while(CTRL&0x80){unsigned char v=DAT;if(datalen<sizeof(data))data[datalen++]=v;}
    while(CTRL&0x40){unsigned char v=STAT;if(sl<sizeof(status)-1)status[sl++]=v;}
    status[sl]=0;state=CTRL&0x30;CTRL=2;
  }while(state==0x30);
  start=clock();while(CTRL&0x30){radioLightTick();if((clock_t)(clock()-start)>limit){CTRL=4;return 0;}}
  return 1;
}
static unsigned char uci(unsigned char* msg, unsigned char size) {
  return uci_for(msg,size,10*CLOCKS_PER_SEC);
}
static unsigned char ok(void){return status[0]=='0'&&status[1]=='0';}
static void disconnect(void) {
#ifdef COMMAND_OS_STUDIO
  unsigned char was_live=audio_running;
#endif
  if (audio_running) {
    AUDIO[0]=0; AUDIO[1]=0; AUDIO[32]=0; AUDIO[33]=0;
    audio_running=0;
  }
#ifdef COMMAND_OS_STUDIO
  /* The relay may take time to close. Once muted, publish the destination
     immediately. A failed connection may still retry in the buffering state. */
  if (was_live || action!=WAIT) {
    switch (action) {
      case LEAVE_RADIO: setStudioLight(LIGHT_MENU); break;
      case SWITCH_PCM: setStudioLight(LIGHT_PCM_READY); break;
      case PREVIOUS: case NEXT: setStudioLight(LIGHT_RADIO_BUFFERING); break;
      case WAIT: case PROFILE_DENIED: setStudioLight(LIGHT_ERROR); break;
      default: setStudioLight(LIGHT_RADIO_SELECT); break;
    }
  }
#endif
  if (sock!=255) {
    if (action==MENU || action==PREVIOUS || action==NEXT
#ifdef COMMAND_OS_STUDIO
        || action==LEAVE_RADIO || action==SWITCH_PCM
#endif
    ) {
      cmd[0]=3; cmd[1]=17; cmd[2]=sock;
#ifdef COMMAND_OS_STUDIO
      memcpy(cmd+3,action==NEXT || action==PREVIOUS ? relay_next : relay_stop,sizeof(relay_stop));
#else
      memcpy(cmd+3,action==MENU ? relay_stop : relay_next,sizeof(relay_stop));
#endif
      uci_for(cmd,3+sizeof(relay_stop),CLOCKS_PER_SEC/4);
    }
    cmd[0]=3; cmd[1]=9; cmd[2]=sock;
    uci(cmd,3); sock=255;
  }
}
/* Normalize PETSCII letters to the ASCII form expected by the network target. */
static unsigned char host_byte(unsigned char c) {
  c &= 0x7f;
  if (c>=65 && c<=90) c+=32;
  return c;
}
static unsigned char connect_to(const char* host) {
  unsigned char i,n=(unsigned char)strlen(host);
  cmd[0]=3; cmd[1]=7; cmd[2]=PORT&255; cmd[3]=PORT>>8;
  for (i=0;i<n;i++) cmd[i+4]=host_byte(host[i]);
  cmd[n+4]=0;
  if (!uci(cmd,n+5) || !ok() || !datalen) return 0;
  sock=data[0];
  return 1;
}
static unsigned char send_station(unsigned char station) {
  unsigned char size=6;
#ifndef COMMAND_OS_STUDIO
  unsigned char i;
#endif
  cmd[0]=3; cmd[1]=17; cmd[2]=sock;
  cmd[3]='0'+(station+1)/10; cmd[4]='0'+(station+1)%10; cmd[5]=quality;
#ifdef COMMAND_OS_STUDIO
  streamLight=light && !PROGRAMMATIC;
#endif
  if (streamLight) cmd[size++]=66;
#ifdef COMMAND_OS_STUDIO
  if(ticketedRadio){
    cmd[size++]=0x23;
    memcpy(cmd+size,(const char*)STUDIO_RADIO_START+2,16);size+=16;
  }else cmd[size++]=0x40;
#else
  if (boot_ticket[0]=='1') {
    cmd[size++]=0x23;
    for (i=0;i<16;i++) cmd[size++]=boot_ticket[i];
  } else if (boot_language[0]==0x45 || boot_language[0]==0x44) {
    cmd[size++]=0x40; /* Localized standalone export can receive live language changes. */
  }
#endif
  cmd[size++]=10;
  return uci(cmd,size) && ok();
}
static int read_sock(unsigned int len){unsigned int n;cmd[0]=3;cmd[1]=16;cmd[2]=sock;cmd[3]=len&255;cmd[4]=len>>8;if(!uci(cmd,5))return -1;if(status[0]=='0'&&status[1]=='2')return 0;if(!ok()||datalen<2)return -1;n=data[0]+((unsigned int)data[1]<<8);if(n>datalen-2||n>len)return -1;return (int)n;}
#ifdef COMMAND_OS_STUDIO
static void pcmQuestion(void) {
  cclearxy(1,23,38);
  label(1,23,COLOR_YELLOW,TR("Radio stoppen und zum PCM? J/N","Stop radio and open PCM? Y/N"));neonLine(23);
}
#endif
static void tune_key(void) {
  unsigned char key;
  radioLightTick();
  if (!kbhit()) return;
  key=cgetc();
#ifdef COMMAND_OS_STUDIO
  if (confirmPcm) {
    if (key==CH_F7) action=LEAVE_RADIO;
    else if (english?(key=='y'||key=='Y'):(key=='j'||key=='J')) action=SWITCH_PCM;
    else if (key!='n' && key!='N' && key!=CH_STOP) return;
    confirmPcm=0; cclearxy(1,23,38);neonLine(23);
    return;
  }
#endif
  switch (key) {
    case 'q': case 'Q': case 3: case ' ': action=MENU; break;
#ifdef COMMAND_OS_STUDIO
    case 'b': case 'B': if (PROGRAMMATIC) STUDIO_MODE^=1; break;
    case CH_F7: action=LEAVE_RADIO; break;
    case 'p': case 'P':
      confirmPcm=1; pcmQuestion();
      break;
#endif
    case 157: action=PREVIOUS; break;
    case 29: action=NEXT; break;
  }
}
static void receiver(unsigned char station);
static void state_line(unsigned char color,const char* text);
static void buffer_state(void) {
  state_line(COLOR_YELLOW,TR("Warte auf den REU-Audiopuffer ...","Waiting for the REU audio buffer ..."));
}
/* Language bytes are lowercase ASCII so they never match OK! or ERR. */
static unsigned char relay_control(unsigned char value,unsigned char station,unsigned char live) {
  unsigned char next_language;
  if (value==0x58 || value==0x50) {
    action=(value==0x58) ? REMOTE_STOP : PROFILE_DENIED;
    return 1;
  }
  if (value!=0x65 && value!=0x64) return 0;
  next_language=(value==0x65);
  if (english!=next_language) {
    english=next_language;
    receiver(station);
    if (live) state_line(COLOR_LIGHTGREEN,"LIVE");
    else buffer_state();
  }
  return 1;
}
static unsigned char receive_ack(unsigned char station) {
  unsigned char ack[4], got=0, i;
  clock_t last=clock();
  while (got<4 && action==WAIT) {
    int n=read_sock(4-got);
    if (n<0) return 0;
    if (n) {
      for (i=0;i<n;i++) {
        if (relay_control(data[2+i],station,0)) {
          if (action!=WAIT) return 0;
        } else {
          ack[got++]=data[2+i]; last=clock();
        }
      }
    }
    else if ((clock_t)(clock()-last)>55*CLOCKS_PER_SEC) return 0;
    tune_key();
  }
  return got==4 && ack[0]==79 && ack[1]==75 && ack[2]==33 && ack[3]==10;
}
static void setup_channel(volatile unsigned char* a,unsigned char right){
  unsigned int divider=(quality==84)?141:(quality==72?282:(quality==76?780:390));
  a[0]=0;a[1]=48;a[2]=(quality==84)?(right?15:0):7;
  a[4]=1;a[5]=32;a[6]=0;a[7]=(quality==84&&right)?2:0;
  a[9]=255;a[10]=255;a[11]=252;a[14]=divider>>8;a[15]=divider&255;
  a[17]=0;a[18]=0;a[19]=0;a[21]=32;a[22]=0;a[23]=0;a[31]=1;
}
static void start_audio(void){
  volatile unsigned char* right=AUDIO+32;
  setup_channel(AUDIO,0);
  if(quality==84){setup_channel(right,1);AUDIO[0]=0x53;right[0]=0x53;}
  else {right[0]=0;right[1]=0;AUDIO[0]=(quality==72)?0x13:0x03;}
}
static void sid_light_init(void){POKE(0xd400,0);POKE(0xd401,0x18);POKE(0xd40e,0);POKE(0xd40f,0x20);POKE(0xd405,0x12);POKE(0xd406,0x80);POKE(0xd413,0x12);POKE(0xd414,0x80);POKE(0xd404,0x10);POKE(0xd412,0x10);}
static void sid_light_pulse(unsigned char level){POKE(0xd404,level?0x11:0x10);POKE(0xd412,level?0x11:0x10);}
static void receiver(unsigned char station) {
#ifdef COMMAND_OS_STUDIO
  STUDIO_VIEW=STUDIO_RECEIVER;
#endif
  heading(TR("Empfang","Receiver"));
  mapCountry=mapOf(station);mapMode=2;
  label(1,8,COLOR_CYAN,countryOf(station));
  label(1,9,COLOR_WHITE,nameOf(station));
  label(1,10,COLOR_GRAY3,genreOf(station));

  label(1,15,COLOR_LIGHTBLUE,format_name(quality));
#ifdef COMMAND_OS_STUDIO
  lightLabel(1);
#else
  label(1,17,COLOR_LIGHTBLUE,light ? TR("Lichtimpulse: ein","Light pulses: on") : TR("Lichtimpulse: aus","Light pulses: off"));
#endif
  rule(19);
  keyLine(20,TR("[Links/Rechts] Sender wechseln\n[Leertaste/Q] Stopp",
                "[Left/Right] Change station\n[Space/Q] Stop"));
#ifdef COMMAND_OS_STUDIO
  keyLine(22,TR("[P] PCM/REU    [F7] Musikstudio","[P] PCM/REU    [F7] Music studio"));
  if(confirmPcm) pcmQuestion();
#endif
  showBanner(2);
}
static void state_line(unsigned char color,const char* text) {
  cclearxy(1,12,38);
  RADIO_VIC(39)=color;
  revers(audio_running);
  label(1,12,color,text);
  revers(0);
  neonLine(12);
}
static void play(unsigned char station,const char* host) {
  unsigned char attempt,ready=0;
  int n;
  action=WAIT;
#ifdef COMMAND_OS_STUDIO
  confirmPcm=0;
  streamLight=0;
  studioStation(station);
  setStudioLight(LIGHT_RADIO_BUFFERING);
#endif
  receiver(station);
  for (attempt=0; attempt<2 && action==WAIT; attempt++) {
    state_line(COLOR_YELLOW,attempt ? TR("Neuer Versuch ...","Reconnecting ...") : TR("Verbinde mit der App ...","Connecting to the app ..."));
    notice=NO_APP;
    if (connect_to(host)) {
      notice=START_ERROR;
      if (send_station(station)) {
        buffer_state();
        if (receive_ack(station) && action==WAIT) { ready=1; break; }
      }
    }
    disconnect();
    if (action==WAIT) tune_key();
  }
  if (ready) {
    if (streamLight) sid_light_init();
    start_audio();
    audio_running=1;
#ifdef COMMAND_OS_STUDIO
    studioRadioMeterStart(quality==84 ? 3 : quality==72 ? 2 : quality==83 ? 1 : 0);
    setStudioLight(LIGHT_RADIO_LIVE);
#endif
    state_line(COLOR_LIGHTGREEN,"LIVE");
    while (action==WAIT) {
      n=read_sock(1);
      if (n<0) { notice=STREAM_ENDED; break; }
      if (n==1 && !relay_control(data[2],station,1) && streamLight && (data[2]==49 || data[2]==48)) {
        unsigned char beat=data[2]==49;
        sid_light_pulse(beat);
        label(22,17,beat ? COLOR_YELLOW : COLOR_GRAY2,beat ? TR("* Impuls","* Beat") : "        ");neonLine(17);
      }
      if (action==WAIT) tune_key();
    }
    if (streamLight) sid_light_pulse(0);
    disconnect();
  }
  notice_error=(action==WAIT || action==PROFILE_DENIED);
  if (action==PROFILE_DENIED) notice=CHECK_PROFILE;
  if (action==REMOTE_STOP) notice=APP_STOP;
  if (action==MENU) notice=ready ? LOCAL_STOP : CANCELLED;
}

static void pageNumber(unsigned char n){
  if(n>=10)cputc('0'+n/10);
  cputc('0'+n%10);
}
static void station_list(unsigned char station) {
  static const char bands[]="USDEFRESJP"; /* Two letters per country. */
  static unsigned char i,number,active,y,country;
  country=mapOf(station);
  heading(TR("Senderwahl","Stations"));
  mapCountry=country;mapMode=1;
  label(1,8,COLOR_WHITE,catalogActive && descriptor()[0] ? (const char*)TR("Favoriten","Favorites") : countryOf(station));
  if(catalogActive){
    gotoxy(22,8);textcolor(COLOR_CYAN);
    cputs(TR("Seite ","Page "));pageNumber(descriptor()[1]);cputc('/');pageNumber(descriptor()[2]);
  }else
  for (i=0;i<5;++i) {
    revers(i==country);
    textcolor(i==country ? COLOR_CYAN : COLOR_LIGHTBLUE);
    gotoxy(20+i*4,8);
    cputc(bands[i*2]); cputc(bands[i*2+1]);
  }
  revers(0);
  for (i=0;i<pageSize();++i) {
    number=slot(i); active=(station==number); y=10+i*2;
    gotoxy(1,y); textcolor(COLOR_YELLOW);
    cputc('1'+i); cputc(*favOf(number) ? '*' : ' ');
    revers(active);
    label(4,y,active ? COLOR_CYAN : COLOR_WHITE,nameOf(number));
    revers(0);
    label(22,y,COLOR_GRAY3,genreOf(number));
  }
  keyLine(18,TR("[RETURN] Hoeren     [1-4] Direktstart\n[Hoch/Runter] Sender  [Links/Rechts] Seite",
                "[RETURN] Listen     [1-4] Play now\n[Up/Down] station    [Left/Right] page"));
  rule(20);
#ifdef COMMAND_OS_STUDIO
  keyLine(21,TR("[S] Optionen [F] Favorit [C] Farbe","[S] Settings [F] Favorite [C] Color"));
#else
  keyLine(21,TR("[S] Einstellungen   [F] Favorit","[S] Settings    [F] Favorite"));
#endif
#ifdef COMMAND_OS_STUDIO
  keyLine(22,TR("[P] PCM/REU    [F7] Musikstudio","[P] PCM/REU    [F7] Music studio"));
#else
  keyLine(22,TR("[Q] Ende","[Q] Quit"));
#endif
}

static void radio_settings(const char* host) {
  static unsigned char i;
  heading(TR("Einstellungen","Settings"));
  label(1,8,COLOR_WHITE,TR("Klangprofil","Audio profile"));
  for (i=0;i<4;++i) {
    gotoxy(1,9+i); textcolor(COLOR_CYAN);
    cputc("THEL"[i]);
    revers(profiles[i]==quality);
    label(4,9+i,profiles[i]==quality ? COLOR_CYAN : COLOR_LIGHTBLUE,format_name(profiles[i]));
    revers(0);
  }
  keyLine(13,TR("[M]  App-Adresse","[M]  App address"));
  label(4,14,COLOR_WHITE,host[0] ? host : (const char*)TR("Nicht gesetzt","Not set"));
  keyLine(15,TR("[G]  Sprache     Deutsch","[G]  Language    English"));
  label(4,17,COLOR_LIGHTBLUE,TR("Licht","Light"));
#ifdef COMMAND_OS_STUDIO
  lightLabel(17);
#else
  label(17,17,COLOR_CYAN,light_name(light));
  cputcxy(1,17,'B');
#endif
  rule(20);
  keyLine(21,TR("[RETURN] Senderwahl","[RETURN] Stations"));
}

static void draw_menu(unsigned char settings,unsigned char station,const char* host) {
#ifdef COMMAND_OS_STUDIO
  studioStation(station);
  STUDIO_VIEW=STUDIO_RADIO;
  STUDIO_GUIDE=settings ? 22 : 33; /* BlingBoard direct LED order: RETURN / S */
  setStudioLight(notice_error ? LIGHT_ERROR : LIGHT_RADIO_SELECT);
#endif
  if (settings) radio_settings(host); else station_list(station);
#ifdef COMMAND_OS_STUDIO
  if (notice==NO_NOTICE && !settings) {
    unsigned char i;
    const unsigned char* color=(const unsigned char*)0xc0a0+station*4;
    static const char digits[]="0123456789ABCDEF";
    label(1,23,COLOR_LIGHTBLUE,TR("Lichtfarbe: ","Light color: "));
    if (*color) {
      cputc('#');
      for (i=1;i<=3;++i) {
        cputc(digits[color[i]>>4]);
        cputc(digits[color[i]&15]);
      }
    } else cputs(TR("Standard","Default"));
    return;
  }
#endif
  if (notice==PROFILE_SET) label(1,23,COLOR_CYAN,format_name(quality));
  else if (notice==LIGHT_SET) label(1,23,COLOR_CYAN,light_name(light));
  else label(1,23,notice_error ? COLOR_LIGHTRED : COLOR_LIGHTGREEN,notices[english][notice]);
}

/* Return keeps the displayed address. First typed character replaces it.
   STOP cancels without changing the previous value. Host names still work. */
static unsigned char edit_host(char* host) {
  char edited[32];
  unsigned char key,len,replace=1;
  strcpy(edited,host);
  len=strlen(edited);
  heading(TR("App-Adresse","App address"));
  label(1,8,COLOR_WHITE,TR("IP oder Hostname der Command-App:","Command app IP address or host name:"));
  label(1,13,COLOR_LIGHTBLUE,TR("Tippen ersetzt. DEL loescht.","Type to replace. DEL erases."));
  keyLine(15,TR("[RETURN] Uebernehmen    [STOP] Zurueck","[RETURN] Accept    [STOP] Back"));
  showBanner(2);
  for (;;) {
    cclearxy(1,9,36);
    label(1,9,COLOR_CYAN,edited);
    cputc('_');neonLine(9);
    key=cgetc();
    if (key==3 || key==27) return 0;
    if (key==13 && len) { strcpy(host,edited); return 1; }
    if (key==20 && len) { replace=0; edited[--len]=0; }
    else if ((key>='0' && key<='9') || (key>='a' && key<='z') ||
             (key>='A' && key<='Z') || key=='.' || key=='-') {
      if (replace) { len=0; replace=0; }
      if (len<sizeof(edited)-1) { edited[len++]=key; edited[len]=0; }
    }
  }
}

static unsigned char tune(unsigned char station,char* host) {
  if (!has_interface()) {
    notice_error=1;
    notice=NO_INTERFACE;
    return station;
  }
  if (!host[0] && !edit_host(host)) {
    notice_error=0; notice=CANCELLED;
    return station;
  }
  for (;;) {
    play(station,host);
    if (action==PREVIOUS) station=step(station,count(),0);
    else if (action==NEXT) station=step(station,count(),1);
    else return station;
  }
}

#ifdef COMMAND_OS_STUDIO
unsigned char studioRadio(unsigned char* language, char* host, unsigned char direct) {
  static unsigned char station;
  unsigned char key,redraw=1,settings=0;
  catalogStart(1);
  if(catalogActive)station=slot(0);else {station%=20;page=station/4;}
  atlasBegin();
  english=*language;
  action=WAIT;
  notice=NO_NOTICE; notice_error=0;
  ticketedRadio=direct;
  if(direct && catalogActive && PROGRAMMATIC && STUDIO_RADIO_START[0]<count()){
    station=STUDIO_RADIO_START[0];
    quality=STUDIO_RADIO_START[1];
    light=0;
    station=tune(station,host);
  }
#else
int main(void) {
  char host[32];
  unsigned char station=0,initial,key,redraw=1,settings=0;
  neonInit();neonAtlas();
  catalogStart(boot_catalog[0]==49);
  station=slot(0);
  atlasBegin();
  bgcolor(COLOR_BLACK); bordercolor(COLOR_BLACK); textcolor(COLOR_CYAN);
  strcpy(host,bootstrap);
  if (host[0]=='0') host[0]=0;
  if (boot_station[0]>='0' && boot_station[0]<='9' && boot_station[1]>='0' && boot_station[1]<='9') {
    initial=(boot_station[0]-'0')*10+boot_station[1]-'0';
    if (initial>=1 && initial<=count()) station=initial-1;
  }
  if (boot_quality[0]==84 || boot_quality[0]==72 || boot_quality[0]==83 || boot_quality[0]==76)
    quality=boot_quality[0];
  english=(boot_language[0]==0x45);
  light=(boot_light[0]=='1');
  if (boot_action[0]=='1') station=tune(station,host);
#endif
  for (;;) {
#ifdef COMMAND_OS_STUDIO
    if (action==LEAVE_RADIO || action==SWITCH_PCM) break;
#endif
    if (redraw) locate(station);
    if (redraw) {
      draw_menu(settings,station,host);
      showBanner(2);
    }
    key=cgetc(); redraw=1;
    /* Fold shifted PETSCII letters while preserving cursor and F-keys. */
    if (key>='A' && key<='Z') key&=0x7f;
    notice=NO_NOTICE; notice_error=0;
#ifdef COMMAND_OS_STUDIO
    if(key==255) continue;
    if(key==CH_F7) break;
    if(key=='p'){action=SWITCH_PCM;break;}
    if(key=='c' && !settings){
      OS_MAIL[12]=128+station;
      if(studioRequest(9)){notice=NO_APP;notice_error=1;}
      OS_MAIL[12]=127;
      continue;
    }
#endif
    if (key=='s') { settings=!settings; continue; }
    if (settings && (key==13 || key==3 || key=='q')) { settings=0; continue; }
    if (key=='q' || key==3) break;
    switch (key) {
      case 'g': english=!english; continue;
      case 'b':
#ifdef COMMAND_OS_STUDIO
        if (PROGRAMMATIC) { STUDIO_MODE^=1; redraw=0; continue; }
        /* Direct studio tickets authorize programmatic LEDs, never SID. */
        if (ticketedRadio) {
#else
        /* B may toggle an approved SID profile, but cannot extend a ticket.
           Unticketed standalone exports keep the manual lighting control. */
        if (boot_ticket[0]=='1' && boot_light[0]!='1') {
#endif
          light=0;
          notice=LIGHT_NEEDS_APP;
          continue;
        }
        light=!light;
        if (!settings) notice=LIGHT_SET;
        continue;
      case 't': case 'h': case 'e': case 'l':
        /* The relay uses ASCII S for the Eco profile. */
        quality=(key=='e') ? 83 : key;
        if (!settings) notice=PROFILE_SET;
        continue;
      case 'm':
        if (edit_host(host)) notice=HOST_SET;
        continue;
    }
    if (settings) { redraw=0; continue; }
    switch (key) {
      case 17: case 145:
        if(!catalogActive){station=step(station,count(),key==17);break;}
        station=slot(step(rowOf(station),pageSize(),key==17));break;
      case 29: case 157:
        page=step(page,pageCount(),key==29);station=slot(0);break;
      case 'f':
        #ifdef COMMAND_OS_STUDIO
        if(catalogActive){
          OS_MAIL[12]=station;
          if(studioRequest(10)){notice=NO_APP;notice_error=1;}
          OS_MAIL[12]=127;page=0;locate(station);
          if(notice_error)break;
        }else
#endif
        *favOf(station)^=1;
#ifndef COMMAND_OS_STUDIO
        if(catalogActive)rebuildFavoritePages();
#endif
        notice=*favOf(station) ? FAVORITE_ADDED : FAVORITE_REMOVED;
        break;
      case '1': case '2': case '3': case '4':
        if(key-'1'>=pageSize())break;
        station=slot(key-'1');
        /* fall through to start the chosen station */
      case 13: station=tune(station,host); break;
      default: redraw=0;
    }
  }
#ifdef COMMAND_OS_STUDIO
  mapMode=3;
  *language=english;
  return action==SWITCH_PCM;
#else
  neonFence();atlasEnd();neonDone();
  textcolor(COLOR_LIGHTBLUE);
  clrscr();
  return 0;
#endif
}
