#!/usr/bin/env python3
"""Build both illustrated user guides for Modern 4.0 Beta 2."""
import argparse
from pathlib import Path
from html import escape
import re
from reportlab.pdfgen.canvas import Canvas
from reportlab import rl_config
rl_config.useA85 = False
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Paragraph
from reportlab.pdfbase import pdfmetrics as fm
from reportlab.pdfbase.ttfonts import TTFont

HERE=Path(__file__).resolve().parent
PROJECT=HERE.parents[1]
ART=PROJECT/'assets'
SHOTS=HERE/'assets'/'modern'
W,H=A4
M=39
R=W-M
CW=R-M
INK='#091830'
PAPER='#F6F9FC'
NAVY='#061327'
WHITE='#FFFFFF'
YELLOW='#FFDA37'
CYAN='#44E5E8'
CORAL='#FF559D'
PINK='#AF1457'
BLUE='#124CB8'
MUTE='#455875'
files={'de':'Anleitung-Cyberpunk-C64-Command-DE.pdf','en':'Manual-Cyberpunk-C64-Command-EN.pdf'}

def fonts():
    """The first name is the macOS font. The others are free replacements with the same or similar metrics."""
    folders=[Path('/usr/share/fonts'),Path.home()/'.local/share/fonts',Path('/System/Library/Fonts/Supplemental')]
    found={p.stem:p for folder in folders for p in folder.rglob('*.ttf')}
    for key,*names in [('Body','Arial','LiberationSans-Regular'),('Strong','Arial Bold','LiberationSans-Bold'),
                       ('Head','DIN Alternate Bold','DINish-SemiBold','LiberationSans-Bold'),
                       ('Heavy','Arial Black','ArchivoBlack-Regular','DejaVuSans-Bold'),
                       ('Code','Courier New Bold','FreeMonoBold','LiberationMono-Bold')]:
        fm.registerFont(TTFont(key,str(next(found[name] for name in names if name in found))))
    fm.registerFontFamily('Body',normal='Body',bold='Strong')
    fm.registerFontFamily('Strong',normal='Strong',bold='Strong')

def read(lang):
    parts=(HERE/f'guide_{lang}.txt').read_text(encoding='utf-8').strip().split('\n\n')
    chapters=[]
    for part in parts:
        meta,lead,*steps,last=part.splitlines()
        assert meta.startswith('@') and lead.startswith('>') and last.startswith('!')
        tag,title,image,*keys=meta[1:].split('|')
        chapters.append(dict(tag=tag,title=title,image=image,key=keys[0] if keys else None,
                            intro=lead[1:],steps=[s.split('|') for s in steps],note=last[1:].split('|')))
    assert len(chapters)==21
    return chapters

class Guide:
    def __init__(self,lang,folder):
        self.lang=lang
        self.chapters=read(lang)
        self.last=len(self.chapters)+3
        self.c=Canvas(str(folder/files[lang]),pagesize=A4,pageCompression=1,lang=lang)
        self.c.setAuthor('Breadbin Runner')
        self.c.setTitle('Cyberpunk C64 Command Modern 4.0 Beta 2 | '+self.t('Anleitung','User guide'))
        self.c.setSubject(self.t('Bedienung unter Windows, macOS und Linux','Using the app on Windows, macOS and Linux'))
        self.c.setCreator('Cyberpunk C64 Command Modern')
        self.c.setViewerPreference('DisplayDocTitle','true')
        self.ctrl=self.t('Strg','Ctrl')
        self.shift=self.t('Umschalt','Shift')
        self.index=self.t('Inhalt','Contents')
    def t(self,de,en):
        return de if self.lang=='de' else en
    def box(self,x,y,w,h,fill):
        self.c.setFillColor(HexColor(fill))
        self.c.rect(x,H-y-h,w,h,stroke=0,fill=1)
    def text(self,s,x,y,font,size,color,align='left',limit=None):
        if limit:
            size=min(size,size*limit/max(.1,fm.stringWidth(s,font,size)))
        width=fm.stringWidth(s,font,size)
        if align=='right': x-=width
        if align=='center': x-=width/2
        if x<-.5 or x+width>W+.5: raise ValueError((s,x,width))
        self.c.setFillColor(HexColor(color))
        self.c.setFont(font,size)
        self.c.drawString(x,H-y,s)
        return width
    def para(self,s,width,size=12,leading=16,color=INK,font='Body'):
        content=escape(s,quote=False).replace(' &gt; ',' <b>›</b> ')
        content=re.sub(r'\*\*(.*?)\*\*',r'<b>\1</b>',content)
        # Keep printed page references readable and clickable in both editions.
        def reference(match):
            dest=int(match[2])
            assert 2<=dest<=self.last
            return f'<link href="#p{dest}"><u>{match[1]}&nbsp;{dest}</u></link>'
        content=re.sub(r'\b(Seite|page) ([1-9]\d?)\b',reference,content)
        obj=Paragraph(content,ParagraphStyle('copy',fontName=font,fontSize=size,leading=leading,
                     textColor=HexColor(color),splitLongWords=False,spaceBefore=0,spaceAfter=0))
        obj.wrap(width,1000)
        if obj.minWidth()>width+1: raise ValueError((s,width))
        return obj
    def put(self,obj,x,y):
        obj.drawOn(self.c,x,H-y-obj.height)
    def art(self,path,x,y,w):
        a,b=ImageReader(str(path)).getSize()
        h=b/a*w
        self.c.drawImage(str(path),x,H-y-h,width=w,height=h,mask='auto')
        return h
    def shot(self,name):
        return SHOTS/f'{self.lang}-{name}.png'
    def link(self,page,x,y,w,h):
        self.c.linkRect('',f'p{page}',(x,H-y-h,x+w,H-y),relative=0,thickness=0)
    def page(self,n,name,color):
        self.c.bookmarkPage(f'p{n}',fit='Fit')
        self.c.addOutlineEntry(f'{n:02d}   {name}',f'p{n}',level=0)
        self.box(-1,-1,W+2,H+2,color)
    def bars(self,x,y,w=42,h=5):
        for i,col in enumerate((CYAN,YELLOW,CORAL)):
            self.box(x+i*w/3,y,w/3,h,col)
    def bottom(self,n,dark):
        col=WHITE if dark else INK
        tiny='#ABBCD5' if dark else MUTE
        self.box(M,794,CW,1,'#29415D' if dark else '#BDCBDB')
        self.bars(M,794,54,3)
        self.text('CYBERPUNK C64 COMMAND MODERN',M,817,'Code',9.6,tiny)
        self.text('4.0 BETA 2',M+173,817,'Code',9.6,tiny)
        if n!=2:
            self.text('‹  '+self.index.upper(),R-93,818,'Strong',10.2,CYAN if dark else BLUE,'right')
            self.link(2,R-182,799,94,32)
        if n>2:
            self.text('‹',R-67,819,'Strong',18,col,'center')
            self.link(n-1,R-80,798,23,34)
        self.text(f'{n:02d}',R-34,819,'Heavy',15,col,'center')
        if n<self.last:
            self.text('›',R-5,819,'Strong',18,col,'center')
            self.link(n+1,R-17,798,27,34)
    def cover(self):
        self.page(1,self.t('Anleitung','User guide'),'#000000')
        self.art(ART/'sid-scene-cyberpunk.png',-1,174,W+2)
        self.box(-1,746,W+2,97,'#000000')
        self.bars(M,34,64,7)
        self.text('COMMUNITY EDITION',M+77,42,'Code',12,WHITE)
        self.text('4.0 BETA 2   /   '+self.lang.upper(),R,42,'Code',12,YELLOW,'right')
        self.text('CYBERPUNK',M,89,'Heavy',30,YELLOW)
        name='C64 COMMAND'
        size=100*CW/fm.stringWidth(name,'Heavy',100)
        self.text(name,M+1.5,145.5,'Heavy',size,'#D20A72')
        self.text(name,M-1,143,'Heavy',size,WHITE)
        self.text('MODERN',M,180,'Heavy',31,CYAN)
        self.text('WINDOWS  /  macOS  /  LINUX',R,178,'Code',12,WHITE,'right')
        self.text(self.t('ANLEITUNG','USER GUIDE'),M,783,'Heavy',33,WHITE)
        self.text(self.index.upper()+'  ›',R,782,'Strong',14,CYAN,'right')
        self.link(2,M,715,CW,77)
        self.box(M,798,CW,.7,'#405575')
        self.text('BREADBIN RUNNER',M,819,'Code',11,YELLOW)
        self.text(self.t('DEUTSCH','ENGLISH'),R,819,'Code',11,WHITE,'right')
        self.c.showPage()
    def toc(self):
        self.page(2,self.index,NAVY)
        self.art(ART/'modern-logo.png',M,29,106)
        self.text(self.t('ANLEITUNG  /  DE','USER GUIDE  /  EN'),R,51,'Code',11.4,CYAN,'right')
        self.text(self.index,M,117,'Head',43,WHITE)
        self.text('Windows x64  /  macOS Apple silicon  /  Linux x64',R,117,'Code',10.7,CYAN,'right',limit=320)
        self.text(self.t('Kapitel anklicken und direkt loslegen.','Click any chapter to jump straight to it.'),M,145,'Body',14,'#BFD2E8')
        titles=[ch['title'] for ch in self.chapters]+[self.t('Tastenkürzel','Keyboard shortcuts')]
        groups=[(3,6,'Einstieg','Getting started'),(7,12,'Am Ultimate','On the Ultimate'),
                (13,16,'Livebild','Live video'),(17,18,'Tastatur & OS','Keyboard & OS'),
                (19,22,'Musik & Licht','Music & light'),(23,self.last,'Hilfe','Reference')]
        y=164
        row=25.3
        for i,(start,end,de,en) in enumerate(groups):
            accent=[YELLOW,CYAN,CORAL,CYAN,YELLOW,CYAN][i]
            self.box(M,y,CW,1,'#2A425D')
            self.box(M,y,46,3,accent)
            self.link(start,M,y,122,row)
            self.text(self.t(de,en).upper(),M,y+19,'Code',11.8,accent,limit=123)
            for n in range(start,end+1):
                self.text(f'{n:02d}',M+134,y+19,'Code',13.5,accent)
                self.text(titles[n-3],M+170,y+19,'Strong',13.1,WHITE,limit=CW-192)
                self.text('›',R-2,y+20,'Strong',16,accent,'right')
                self.link(n,M+124,y+1,CW-124,row-1)
                y+=row
            y+=10
        self.bottom(2,True)
        self.c.showPage()
    def header(self,n,ch,dark):
        col=WHITE if dark else INK
        sub=CYAN if dark else BLUE
        self.box(0,0,W,7,INK if not dark else '#193854')
        self.bars(M,0,95,7)
        self.text(ch['tag'].upper(),M,42,'Code',12.3,sub,limit=300)
        if ch['key']:
            k=ch['key']
            self.text(f'{self.ctrl} + {k}    /    Cmd + {k}',R,42,'Code',11.4,col,'right')
            self.link(self.last,R-168,22,171,29)
        else:
            self.text(self.t('ANLEITUNG','USER GUIDE')+'   /   '+self.lang.upper(),R,42,'Code',11.4,col,'right')
        self.text(ch['title'],M-1,92,'Head',36.8,col,limit=CW)
        intro=self.para(ch['intro'],CW,14,18.3,'#C9D8F1' if dark else '#344963')
        self.put(intro,M,109)
        self.bottom(n,dark)
        pos=110+intro.height
        if 13<=n<=16:
            pos=self.video_navigation(n,pos+11,dark)
        return pos
    def video_navigation(self,n,top,dark):
        names=self.t(('Livebild','Aufnehmen','Disk Flip','Bild & Ton'),
                     ('Live video','Record','Disk Flip','Picture & sound'))
        for i,name in enumerate(names):
            current=n==13+i
            color=INK if current else (WHITE if dark else BLUE)
            base=CYAN if current else ('#153150' if dark else '#E1EBF7')
            w=(CW-9)/4
            x=M+i*(w+3)
            self.box(x,top,w,25,base)
            self.text(f'{13+i}  '+name,x+w/2,top+16.7,'Strong',10.7,color,'center',limit=w-10)
            if not current:self.link(13+i,x,top,w,25)
        return top+25
    def figure(self,code,top):
        path=self.shot(code)
        a,b=ImageReader(str(path)).getSize()
        maxh={'intro':54,'after':155,'work':75,'series':199,'connect':157,'start':188,
              'files':141,'mini':97,'remote':191,'keysbar':48,'sid':176,'radio':146,
              'pcm':83,'scenes':143,'monitor':323,'tools':132,'assist':155,'special':45}.get(code,170)
        width=min(CW-16,maxh*a/b)
        h=width*b/a
        if code=='monitor':
            x=(W-width)/2
            self.art(path,x,top,width)
            self.link(14,x+width*.025,top+h*.665,width*.71,h*.112)
            self.link(15,x+width*.745,top+h*.17,width*.221,h*.055)
            self.link(15,x+width*.025,top+h*.786,width*.95,h*.088)
            self.link(18,x+width*.24,top+h*.213,width*.52,h*.377)
            return top+h
        self.box(M,top,CW,h+16,'#102542' if code!='after' else '#3433CE')
        x=(W-width)/2
        y=top+8
        self.art(path,x,y,width)
        if code=='remote':
            self.link(17,x+.018*width,y+.25*h,.148*width,.108*h)
            self.link(13,x+.168*width,y+.25*h,.086*width,.108*h)
            self.link(18,x+.018*width,y+.395*h,.39*width,.335*h)
            self.link(22,x+.018*width,y+.74*h,.39*width,.23*h)
        if code=='keysbar':self.link(13,x+.375*width,y,.225*width,h)
        if code=='keyboard':self.link(17,x,y,width,h)
        if code=='tools':self.link(15,x,y+.38*h,width,.31*h)
        return top+h+16
    def notes(self,info,dark,record=False):
        heading,txt=info
        p=self.para(txt,CW-34,11.55,15.15,INK)
        ht=46+p.height
        y=772-ht
        self.box(M,y,CW,ht,'#FFF1BC' if not dark else YELLOW)
        self.box(M,y,4,ht,'#EEA31D' if not dark else CORAL)
        self.text(heading,M+16,y+21,'Strong',12.6,INK,limit=CW-(160 if record else 30))
        if record:
            self.art(self.shot('rec'),R-135,y+6,120)
        self.put(p,M+16,y+29)
        return y
    def steps(self,n,entries,start,end,dark,side=None):
        textcol='#E1EBF7' if dark else INK
        accent=CYAN if dark else BLUE
        wid=236 if side=='flip' else 246
        picheight=0
        if side:
            img=self.shot(side)
            a,b=ImageReader(str(img)).getSize()
            picheight=wid*b/a
        def layout(size):
            pieces=[]
            for j,(head,txt) in enumerate(entries):
                half=bool(side and j<2)
                width=CW-36-(wid+16 if half else 0)
                ph=self.para(head,width,size+1.95,size+4.4,WHITE if dark else INK,'Strong')
                pt=self.para(txt,width,size,round(size*1.315,2),textcol)
                pieces.append((ph,pt,ph.height+pt.height+3.2))
            return pieces
        def extent(pieces,space):
            total=sum(x[2] for x in pieces)+(len(pieces)-1)*space
            if side:total+=max(0,picheight+10-(pieces[0][2]+pieces[1][2]+space))
            return total
        size=12.65
        while size>10.55 and extent(layout(size),10)>end-start:
            size-=.15
        parts=layout(size)
        space=10.
        while space<31 and extent(parts,space+.5)<=end-start:
            space+=.5
        length=extent(parts,space)
        print(self.lang,n,'font',round(size,1),'gap',space,'spare',round(end-start-length,1))
        if length>end-start+1:
            raise ValueError(f'Text too long on page {n}')
        y=start+max(0,(end-start-length)*.35)
        y0=y
        if side:
            section=max(picheight+10,parts[0][2]+parts[1][2]+space)
            py=y+(section-picheight)/2
            self.box(R-wid-5,py-5,wid+5,picheight+10,'#10213A')
            self.art(img,R-wid-2.5,py,wid)
        for j,(head,body,height) in enumerate(parts):
            if side and j==2:
                y=max(y,y0+picheight+10+space)
            if side=='command':
                self.text(['OS','1','2','3','4'][j],M,y+13,'Code',14,accent)
            elif n==self.last-1:
                self.text('?',M+3,y+14,'Heavy',16,accent)
            else:
                self.text(f'{j+1:02d}',M,y+13,'Code',14.2,accent)
            self.put(head,M+36,y)
            self.put(body,M+36,y+head.height+3.2)
            y+=height+space
    def chapter(self,n,ch):
        dark=n in (4,11,13,15,18,20)
        self.page(n,ch['title'],NAVY if dark else PAPER)
        pos=self.header(n,ch,dark)
        stop=self.notes(ch['note'],dark,n==14)
        img=ch['image']
        side=img if img in ('flip','command','wifi') else None
        if img=='special':pos=self.figure('keysbar',pos+15)
        if not side and img!='none':pos=self.figure(img,pos+(3 if img=='special' else 15))
        if img=='command':
            ch['steps']=[[re.sub('^[1234] +','',a),b] for a,b in ch['steps']]
        self.steps(n,ch['steps'],pos+20,stop-19,dark,side)
        self.c.showPage()
    def shortcuts(self):
        title=self.t('Tastenkürzel','Keyboard shortcuts')
        self.page(self.last,title,NAVY)
        go=self.t('Halte unter Windows und Linux **Strg** oder am Mac **Cmd** gedrückt und drücke die angegebene Taste dazu. Die Zahlen bleiben auch nach dem Verschieben der Bereiche gleich.',
                  'Hold **Ctrl** on Windows and Linux or **Cmd** on a Mac, then press the key shown. The numbers stay the same even if you rearrange the workspaces.')
        y=self.header(self.last,dict(title=title,tag=self.t('Zum Nachschlagen','Quick reference'),key=None,intro=go),True)+17
        y=self.figure('keyboard',y)+28
        labels=[('Startdeck','Launch deck',8),('Dateien','Files',9),('Disk Flip','Disk Flip',11),('SID-Musik','SID Music',19),('Gerät steuern','Device control',12),('Disk-Werkstatt','Disk workbench',4),('Transferzentrale','Transfers',10),('PCM/REU-Studio','PCM/REU studio',21),('Weltradio','World radio',20)]
        first=[(str(i),self.t(de,en),pg) for i,(de,en,pg) in enumerate(labels,1)]
        other=[(',',self.t('Einstellungen','Settings'),7),('K',self.t('Live-Tastatur','Live keyboard'),17),
               (self.shift+' + ←',self.t('Vorherige Disk','Previous disk'),11),
               (self.shift+' + →',self.t('Nächste Disk','Next disk'),11),
               (self.shift+' + D',self.t('Themeeditor','Theme editor'),22),
               (self.shift+' + F',self.t('Vollbild','Full screen'),None),
               ('+',self.t('Vergrößern','Zoom in'),None),('-',self.t('Verkleinern','Zoom out'),None),
               ('0',self.t('Originalgröße','Actual size'),None)]
        for col,group in enumerate([first,other]):
            x=M+(CW+28)/2*col
            x2=x+(CW-28)/2
            color=CYAN if col==0 else YELLOW
            self.text(self.t('BEREICHE','WORKSPACES') if col==0 else self.t('AKTIONEN','ACTIONS'),x,y,'Code',12,color)
            for k,(key,name,pg) in enumerate(group):
                at=y+27+k*25
                self.box(x,at-17,x2-x,.6,'#2A425D')
                self.text(key,x,at,'Code',12.15,color)
                self.text(name,x+(34 if col==0 else 109),at,'Strong',12.1,WHITE,limit=x2-x-(35 if col==0 else 110))
                if pg:self.link(pg,x,at-16,x2-x,24)
        y+=262
        info=self.t('**Esc** beendet die Live-Eingabe, überspringt den Startfilm oder holt die Transferzentrale aus dem Minifenster zurück. Im **Livebild** wechselt ein Doppelklick ins Vollbild und zurück (Seite 13).',
                    '**Esc** ends live input, skips the startup animation or returns from the mini window to Transfers. In **Live video**, double-click the picture to switch in and out of full screen (page 13).')
        q=self.para(info,CW,12,16,WHITE)
        self.put(q,M,y)
        y+=q.height+26
        self.box(M,y,CW,1,'#335371')
        ack=self.t('Dank und Kleingedrucktes','Thanks and small print')
        self.c.bookmarkPage('ack',fit='XYZ',left=0,top=H-y,zoom=0)
        self.c.addOutlineEntry(ack,'ack',level=1)
        self.text(ack,M,y+27,'Head',19,CYAN)
        body=self.t('Danke an das Ultimate-Team, die High Voltage SID Collection, Style für C64 Pro Mono und alle, die heute noch Spiele, Musik und Demos für den C64 machen. Cyberpunk C64 Command Modern ist ein unabhängiges Fanprojekt von Breadbin Runner. Die Abbildungen zeigen die App mit Beispieldaten und einem simulierten C64-Signal.',
                    'Thanks to the Ultimate team, the High Voltage SID Collection, Style for C64 Pro Mono and everyone still making games, music and demos for the C64. Cyberpunk C64 Command Modern is an independent fan project by Breadbin Runner. Screenshots use example data and a simulated C64 signal.')
        p=self.para(body,CW,11.3,15.2,'#CCDAEE')
        self.put(p,M,y+37)
        assert y+37+p.height<762
        self.text('READY.',M,774,'Code',15,YELLOW)
        self.box(M+57,763,9,13,YELLOW)
        self.c.showPage()
    def build(self):
        self.cover()
        self.toc()
        for i,ch in enumerate(self.chapters,3): self.chapter(i,ch)
        self.shortcuts()
        self.c.save()

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('folder',nargs='?',type=Path,default=HERE.parent/'pdf')
    args.add_argument('--language',choices=('de','en'))
    opts=args.parse_args()
    fonts()
    opts.folder.mkdir(parents=True,exist_ok=True)
    for lang in ([opts.language] if opts.language else files):
        Guide(lang,opts.folder).build()
