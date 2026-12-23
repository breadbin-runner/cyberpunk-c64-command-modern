/* Included in command-os.c to share its keyboard, screen and language. */
static const volatile char studioBoot[]="9907", studioLanguage[]="9908";
enum { RADIO_HOST=5, PCM_INFO=6, PCM_LOAD_PLAYER=8 };
static char radioHost[32];

byte __fastcall__ studioRequest(byte command) {
    byte seq=BOX[6]+1,k,progress=0;
    byte shown=255, percent;
    char digits[4];
    clock_t start=clock();
    if(command==PCM_LOAD_PLAYER){
        STUDIO_UPLOAD_PERCENT=255;
        BOX[12]=PCM_SHOW_PROGRESS;
    }
    if (!seq || seq==255) seq=1;
    BOX[7]=BOX[10]=BOX[13]=0; BOX[9]=255; BOX[6]=seq; BOX[5]=command;
    for (;;) {
        k=key();
        if (command==PCM_INFO && (k=='w'||k=='W')) { BOX[5]=0;return 253; }
        if (command==PCM_INFO && (k=='q'||k=='Q')) { BOX[5]=0;return 254; }
        if (BOX[7]==seq) { BOX[5]=0; return 0; }
        if (BOX[9]==seq) { BOX[5]=0; return BOX[10]?BOX[10]:3; }
        if(command==PCM_LOAD_PLAYER){
            percent=STUDIO_UPLOAD_PERCENT;
            if(percent<100 && percent!=shown){
                put(2,13,COLOR_YELLOW,"Upload ");
                cputs(utoa(percent,digits,10));cputc('%');
                shown=percent;neonLine(13);
            }
        }
        if (BOX[13]!=progress) { progress=BOX[13];start=clock(); }
        if (back(k) || (clock_t)(clock()-start)>(progress?45:9)*CLOCKS_PER_SEC) {
            BOX[5]=0; return back(k)?254:3;
        }
    }
}
static void studioError(byte code) {
    setStudioLight(LIGHT_ERROR);
    switch (code) {
        case 1: message(TR("Dialog in Modern schliessen.","Close the dialog in Modern.")); break;
        case 2: message(TR("Modul in Modern aktivieren.","Enable the module in Modern.")); break;
        case 4: message(TR("In Modern Ausschnitt vorbereiten.","Prepare a sample in Modern.")); break;
        case 5: message(TR("REU, Sampler und DMA am C64 pruefen.","Check REU, sampler and DMA settings.")); break;
        case 6: message(TR("REU belegt. Wiedergabe erst stoppen.","REU busy. Stop playback first.")); break;
        case 7: message(TR("REU-Transfer fehlgeschlagen.","REU transfer failed.")); break;
        case 8: message(TR("Ausschnitt geaendert. RETURN: Laden.","Selection changed. RETURN to load.")); break;
        case 9: message(TR("Player fehlt. RETURN: Erneut laden.","Player missing. RETURN to retry.")); break;
        default: message(TR("Kein Link. In Modern unter F4 koppeln.","No link. Connect under F4 in Modern."));
    }
}
static unsigned long descriptor24(byte offset) {
    return STUDIO_SAMPLE[offset] | ((unsigned long)STUDIO_SAMPLE[offset+1]<<8) |
        ((unsigned long)STUDIO_SAMPLE[offset+2]<<16);
}
static unsigned descriptor16(byte offset) {
    return STUDIO_SAMPLE[offset] | ((unsigned)STUDIO_SAMPLE[offset+1]<<8);
}
static byte verifiedSample(void) {
    byte i, marker[16];
    unsigned dest=(unsigned)marker;
    if(!descriptor24(16) || !descriptor16(19) || PEEK(0xdf21)!=0x10)return 0;
    for(i=0;i<16;++i)marker[i]=~STUDIO_SAMPLE[i];
    POKE(0xdf0a,0); POKE(0xdf02,dest); POKE(0xdf03,dest>>8);
    POKE(0xdf04,0xf0); POKE(0xdf05,0xff); POKE(0xdf06,0xff);
    POKE(0xdf07,16); POKE(0xdf08,0); POKE(0xdf09,0); POKE(0xdf01,0x91);
    return !memcmp(marker,(const char*)STUDIO_SAMPLE,16);
}
/* The computer sends the original bitmap player into reserved RAM with the sample.
   Its entry returns 0 for back, 1 for radio, or 2 for a changed REU / sampler. */
static byte runPcmPlayer(void) {
    byte bank=PEEK(0xdd00), mode=PEEK(0xd011)&0x7f, width=PEEK(0xd016);
    byte screen=PEEK(0xd018), border=PEEK(0xd020), bg=PEEK(0xd021), result;
    STUDIO_VIEW=STUDIO_PLAYER;
    BOX[12]=0; BOX[14]=english;
    result=((byte (*)(void))0x8400)();
    english=BOX[14];
    neonFence();
    POKE(0xdd00,(PEEK(0xdd00)&0xfc)|(bank&3));
    POKE(0xd018,screen); POKE(0xd016,width); POKE(0xd011,mode);
    POKE(0xd020,border); POKE(0xd021,bg);
    return result;
}
static void pcmScreen(byte loaded,byte light) {
    STUDIO_VIEW=STUDIO_PCM;
    setStudioLight(light);
    clrscr();
    put(2,8,COLOR_CYAN,TR("AUSSCHNITT AUS MODERN","SAMPLE FROM MODERN"));
    line(12);
    put(2,17,COLOR_WHITE,TR("RETURN  Ausschnitt laden","RETURN  Load selection"));
    put(2,18,COLOR_LIGHTBLUE,TR("W       Zum Weltradio","W       World radio"));
    if(loaded){
        put(2,13,COLOR_LIGHTGREEN,"Upload 100%");
        put(2,15,COLOR_LIGHTGREEN,TR("Bereit","Ready"));
        put(10,15,COLOR_YELLOW,TR("SPACE  Player starten","SPACE  Start player"));
    }
    foot(TR("F7 Musikstudio","F7 Music studio"));
    showBanner(3);
}
static void displaySample(void) {
    unsigned long length=descriptor24(16);
    unsigned rate=descriptor16(19), duration;
    byte x;
    char number[6];
    STUDIO_SAMPLE[57]=0;
    put(2,9,COLOR_WHITE,(const char*)STUDIO_SAMPLE+26);neonLine(9);
    if(!rate || !length)return;
    duration=(unsigned)(length/rate);
    gotoxy(2,10);textcolor(COLOR_GRAY3);
    cputs(utoa(rate,number,10)); cputs(" Hz   ");
    cputs(utoa(duration/60,number,10)); cputc(':');
    x=duration%60; cputc('0'+x/10); cputc('0'+x%10);neonLine(10);
}
static byte studioPcm(void) {
    byte k,result,loaded=0,retry;
    clock_t lastInfo;
readInfo:
    BOX[12]=0;pcmScreen(0,LIGHT_PCM_READY);
    message(TR("WAV oder Projekt in Modern waehlen.","Choose a WAV or project in Modern."));
    result=studioRequest(PCM_INFO);clearLine(20);neonLine(20);
    if(result==254)return 0;
    if(result==253)return 1;
    retry=(result==3 || result==4);lastInfo=clock();
    if(result)studioError(result);else displaySample();
    for(;;) {
        if(BOX[12]!=PCM_LOAD_KEY)BOX[12]=loaded?PCM_LOADED:PCM_CAN_LOAD;
        k=key();
        if(back(k)||k=='q'||k=='Q') return 0;
        if(k=='w'||k=='W') return 1;
        if(k==CH_ENTER || BOX[12]==PCM_LOAD_KEY){
            BOX[12]=0;loaded=0;retry=0;pcmScreen(0,LIGHT_PCM_LOADING);
            message(TR("Lade Sample und Player ...","Loading sample and player ..."));
            result=studioRequest(PCM_LOAD_PLAYER);clearLine(20);clearLine(13);neonLine(13);
            if(result==254)return 0;
            if(result){
                if(result==8)displaySample();
                retry=(result==3||result==4);lastInfo=clock();studioError(result);
            }else if(!verifiedSample()){studioError(5);}
            else{
                loaded=1;pcmScreen(1,LIGHT_PCM_READY);displaySample();
            }
        }else if(k==' ' && loaded){
            result=runPcmPlayer();
            if(result==1)return 1;
            loaded=result==0;pcmScreen(loaded,loaded?LIGHT_PCM_READY:LIGHT_ERROR);displaySample();
            if(!loaded)message(TR("REU oder Sampler pruefen. RETURN laden","Check REU and sampler. RETURN to load"));
        }else if(!k && retry && (clock_t)(clock()-lastInfo)>3*CLOCKS_PER_SEC)goto readInfo;
    }
}
const char* __fastcall__ studioModeName(unsigned char english) {
    return STUDIO_MODE==STUDIO_BANDS ? TR("Bass/Hoehen","Bass/Treble") : "Stereo L/R";
}
static void musicStudio(byte directRadio) {
    byte k,result;
    for (;;) {
        BOX[12]=0;STUDIO_VIEW=STUDIO_MENU;setStudioLight(LIGHT_MENU);
        clrscr();
        tile(9,'1',TR("Weltradio","World radio"),TR("Land und Sender waehlen","Choose country and station"));
        put(10,11,COLOR_GRAY3,"Radio   P > PCM/REU");
        line(12);
        tile(14,'2',"PCM/REU",TR("Ausschnitt aus Modern spielen","Play a sample from Modern"));
        put(10,16,COLOR_GRAY3,TR("Player  W > Weltradio","Player  W > World radio"));
        put(2,19,COLOR_CYAN,TR("B  Licht","B  Light"));
        put(13,19,COLOR_YELLOW,studioModeName(english));
        foot(TR("1-2 Oeffnen          F7 Command OS","1-2 Open             F7 Command OS"));
        showBanner(1);
        k=directRadio?'1':waitKey();
        while(k=='b'||k=='B'){
            STUDIO_MODE^=1;
            cclearxy(13,19,12);put(13,19,COLOR_YELLOW,studioModeName(english));
            neonLine(19);k=waitKey();
        }
        if(back(k)){setStudioLight(LIGHT_OUTSIDE);return;}
        while(k=='1' || k=='2') {
            if(k=='1') {
                setStudioLight(LIGHT_MENU);
                message(TR("Adresse des Radios abfragen ...","Checking the relay address ..."));
                *(unsigned char*)0x8400=0;
                BOX[12]=directRadio?126:127;
                result=studioRequest(RADIO_HOST);
                if(directRadio && result){directRadio=0;studioError(result);waitKey();break;}
                if(result==254)break;
                if(result && result!=3){studioError(result);waitKey();break;}
                if(!result){STUDIO_ADDRESS[31]=0;strcpy(radioHost,STUDIO_ADDRESS);}
                BOX[12]=127;
                k=studioRadio(&english,radioHost,directRadio)?'2':0;
                directRadio=0;
                BOX[12]=0;
            } else { k=studioPcm()?'1':0; }
        }
    }
}
