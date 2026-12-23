#ifndef COMMAND_STUDIO_H
#define COMMAND_STUDIO_H
/* CMOS v4 adds the studio's current lighting state after the v3 player fields. */
#define OS_MAIL ((volatile unsigned char*)0xc000)
#define STUDIO_VIEW OS_MAIL[11]
#define STUDIO_LIGHT OS_MAIL[15]
enum {
    LIGHT_OUTSIDE, LIGHT_MENU, LIGHT_PCM_READY, LIGHT_PCM_LOADING,
    LIGHT_PCM_PLAYING, LIGHT_PCM_PAUSED, LIGHT_RADIO_SELECT,
    LIGHT_RADIO_BUFFERING, LIGHT_RADIO_LIVE, LIGHT_ERROR
};
#define STUDIO_HOME 0
#define STUDIO_MENU 1
#define STUDIO_RADIO 2
#define STUDIO_RECEIVER 3
#define STUDIO_PCM 4
/* PCM advertises a loadable screen before accepting the desktop button. */
#define PCM_CAN_LOAD 64
#define PCM_LOAD_KEY 65
#define PCM_LOADED 66
#define PCM_SHOW_PROGRESS 67
/* After the 94-byte sample descriptor and before the color table at $c0a0. */
#define STUDIO_UPLOAD_PERCENT (*(volatile unsigned char*)0xc09e)
#define OS_TOOL 5
#define STUDIO_PLAYER 6
#define STUDIO_ADDRESS ((char*)0xc020)
#define STUDIO_SAMPLE ((volatile unsigned char*)0xc040)
void __fastcall__ studioRadioMeterStart(unsigned char format);
#define STUDIO_GUIDE OS_MAIL[23]
#define STUDIO_COLOR_DIRTY OS_MAIL[0x1a1]
/* The bitmap player recognizes these two values before using the mode byte. */
#define STUDIO_MODE OS_MAIL[31]
#define STUDIO_BANDS 0xb1
const char* __fastcall__ studioModeName(unsigned char english);
unsigned char __fastcall__ studioRequest(unsigned char command);
void __fastcall__ studioStation(unsigned char station);
void studioLightInit(void);
void studioLightTick(void);
void __fastcall__ setStudioLight(unsigned char state);
/* Direct radio uses the idle PCM descriptor for one visit: zero-based slot, ASCII quality, 16-byte relay ticket. */
#define STUDIO_RADIO_START STUDIO_SAMPLE
unsigned char studioRadio(unsigned char* language, char* host, unsigned char direct);
#endif
