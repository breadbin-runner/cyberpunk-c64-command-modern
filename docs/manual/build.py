#!/usr/bin/env python3
"""Baut die Bedienungsanleitung als PDF, deutsch und englisch.

Der Text steht in manual_de.py und manual_en.py als Liste von Blöcken. Dieses
Skript kümmert sich nur um Satz und Aussehen, damit beide Fassungen garantiert
gleich aussehen und eine Textänderung nie das Layout anfasst.

    python3 docs/manual/build.py            # beide Sprachen nach docs/
"""
import os
import sys

from reportlab.lib import colors
from reportlab.lib.enums import TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (BaseDocTemplate, Frame, Image, KeepTogether, ListFlowable,
                               ListItem, NextPageTemplate, PageBreak, PageTemplate,
                               Paragraph, Spacer, Table, TableStyle)

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

# Commodore-Palette, aber auf Papier gedacht: der Grundton bleibt Weiß, damit
# die Anleitung auch ausgedruckt lesbar ist.
BLUE = colors.HexColor('#352879')
LIGHT = colors.HexColor('#6c5eb5')
AMBER = colors.HexColor('#8a6d00')
PAPER = colors.HexColor('#f4f2ea')
INK = colors.HexColor('#1b1b1f')
GREY = colors.HexColor('#5a5a63')

STYLES = {
    'title': ParagraphStyle('title', fontName='Courier-Bold', fontSize=27, leading=32,
                            textColor=BLUE, spaceAfter=4),
    'subtitle': ParagraphStyle('subtitle', fontName='Courier', fontSize=12.5, leading=17,
                               textColor=LIGHT, spaceAfter=22),
    'h1': ParagraphStyle('h1', fontName='Courier-Bold', fontSize=16, leading=21,
                         textColor=BLUE, spaceBefore=4, spaceAfter=9),
    'h2': ParagraphStyle('h2', fontName='Courier-Bold', fontSize=11.5, leading=16,
                         textColor=AMBER, spaceBefore=13, spaceAfter=5),
    'p': ParagraphStyle('p', fontName='Helvetica', fontSize=10, leading=15.2,
                        textColor=INK, spaceAfter=8, alignment=TA_JUSTIFY),
    'lead': ParagraphStyle('lead', fontName='Helvetica-Oblique', fontSize=10.8, leading=16.5,
                           textColor=colors.HexColor('#2e2e38'), spaceAfter=11),
    'li': ParagraphStyle('li', fontName='Helvetica', fontSize=10, leading=15,
                         textColor=INK, spaceAfter=4),
    'tip': ParagraphStyle('tip', fontName='Helvetica', fontSize=9.4, leading=14.2,
                          textColor=colors.HexColor('#2b2b33')),
    'tiphead': ParagraphStyle('tiphead', fontName='Courier-Bold', fontSize=9, leading=13,
                              textColor=AMBER, spaceAfter=2),
    'cell': ParagraphStyle('cell', fontName='Helvetica', fontSize=9.2, leading=13.2, textColor=INK),
    'cellkey': ParagraphStyle('cellkey', fontName='Courier-Bold', fontSize=9.2, leading=13.2, textColor=BLUE),
    'toc': ParagraphStyle('toc', fontName='Helvetica', fontSize=10.4, leading=18, textColor=INK),
}


def blocks_to_story(blocks):
    story = []
    for kind, value in blocks:
        if kind == 'title':
            story.append(Paragraph(value, STYLES['title']))
        elif kind == 'subtitle':
            story.append(Paragraph(value, STYLES['subtitle']))
        elif kind == 'h1':
            story.append(Spacer(1, 6))
            story.append(Paragraph(value, STYLES['h1']))
        elif kind == 'h2':
            story.append(Paragraph(value, STYLES['h2']))
        elif kind == 'p':
            story.append(Paragraph(value, STYLES['p']))
        elif kind == 'lead':
            story.append(Paragraph(value, STYLES['lead']))
        elif kind in ('ul', 'ol'):
            items = [ListItem(Paragraph(text, STYLES['li']), leftIndent=14) for text in value]
            story.append(ListFlowable(items, bulletType='bullet' if kind == 'ul' else '1',
                                      bulletFontName='Courier-Bold', bulletFontSize=9,
                                      bulletColor=LIGHT, leftIndent=16, spaceAfter=9))
        elif kind == 'figure':
            filename, caption = value
            figure = Image(os.path.join(HERE, 'assets', filename))
            figure._restrictSize(150 * mm, 82 * mm)
            story.append(KeepTogether([figure, Spacer(1, 4), Paragraph(caption, STYLES['p'])]))
        elif kind == 'tip':
            head, text = value
            inner = Table([[Paragraph(head, STYLES['tiphead'])], [Paragraph(text, STYLES['tip'])]],
                          colWidths=[152 * mm])
            inner.setStyle(TableStyle([
                ('BACKGROUND', (0, 0), (-1, -1), PAPER),
                ('LINEBEFORE', (0, 0), (0, -1), 2.2, AMBER),
                ('LEFTPADDING', (0, 0), (-1, -1), 9), ('RIGHTPADDING', (0, 0), (-1, -1), 9),
                ('TOPPADDING', (0, 0), (-1, 0), 7), ('BOTTOMPADDING', (0, -1), (-1, -1), 8),
                ('TOPPADDING', (0, 1), (-1, 1), 0), ('BOTTOMPADDING', (0, 0), (-1, 0), 0),
            ]))
            story.append(Spacer(1, 3))
            story.append(KeepTogether(inner))
            story.append(Spacer(1, 11))
        elif kind == 'table':
            head, rows = value
            data = [[Paragraph(f'<b>{cell}</b>', STYLES['cell']) for cell in head]]
            for row in rows:
                data.append([Paragraph(row[0], STYLES['cellkey'])]
                            + [Paragraph(cell, STYLES['cell']) for cell in row[1:]])
            widths = [30 * mm, 122 * mm] if len(head) == 2 else [30 * mm, 46 * mm, 76 * mm]
            table = Table(data, colWidths=widths, repeatRows=1)
            table.setStyle(TableStyle([
                ('BACKGROUND', (0, 0), (-1, 0), PAPER),
                ('LINEBELOW', (0, 0), (-1, 0), 1, LIGHT),
                ('LINEBELOW', (0, 1), (-1, -2), 0.4, colors.HexColor('#d9d6cc')),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LEFTPADDING', (0, 0), (-1, -1), 7), ('RIGHTPADDING', (0, 0), (-1, -1), 7),
                ('TOPPADDING', (0, 0), (-1, -1), 5), ('BOTTOMPADDING', (0, 0), (-1, -1), 5),
            ]))
            story.append(table)
            story.append(Spacer(1, 12))
        elif kind == 'toc':
            rows = [[Paragraph(f'<font face="Courier-Bold" color="#6c5eb5">{num}</font>', STYLES['toc']),
                     Paragraph(text, STYLES['toc'])] for num, text in value]
            table = Table(rows, colWidths=[14 * mm, 138 * mm])
            table.setStyle(TableStyle([
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LEFTPADDING', (0, 0), (-1, -1), 0), ('TOPPADDING', (0, 0), (-1, -1), 1),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 1),
            ]))
            story.append(table)
            story.append(Spacer(1, 10))
        elif kind == 'break':
            story.append(PageBreak())
        elif kind == 'space':
            story.append(Spacer(1, value))
    return story


def build(blocks, path, footer):
    doc = BaseDocTemplate(path, pagesize=A4,
                          leftMargin=29 * mm, rightMargin=29 * mm,
                          topMargin=24 * mm, bottomMargin=22 * mm,
                          title=footer['title'], author=footer['author'], subject=footer['subject'])
    frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id='body')

    def decorate(canvas, document):
        canvas.saveState()
        page = canvas.getPageNumber()
        if page > 1:
            canvas.setFont('Courier', 7.5)
            canvas.setFillColor(GREY)
            canvas.drawString(doc.leftMargin, A4[1] - 15 * mm, footer['running'].upper())
            canvas.setStrokeColor(colors.HexColor('#ded9cc'))
            canvas.setLineWidth(0.6)
            canvas.line(doc.leftMargin, A4[1] - 17 * mm, A4[0] - doc.rightMargin, A4[1] - 17 * mm)
        canvas.setFont('Courier', 7.5)
        canvas.setFillColor(GREY)
        canvas.drawString(doc.leftMargin, 13 * mm, footer['left'])
        canvas.drawRightString(A4[0] - doc.rightMargin, 13 * mm, str(page))
        canvas.restoreState()

    doc.addPageTemplates([PageTemplate(id='all', frames=[frame], onPage=decorate)])
    doc.build(blocks_to_story(blocks))
    return path


if __name__ == '__main__':
    # This is the plain light layout, kept as an alternative alongside the dark
    # Cyberpunk design build_cyberpunk.py produces. It writes into its own
    # subfolder so it can never overwrite the shipped PDFs by accident.
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'pdf-light')
    os.makedirs(out, exist_ok=True)
    import manual_de, manual_en
    for module, name in ((manual_de, 'Anleitung-Cyberpunk-C64-Command-DE-Light.pdf'),
                         (manual_en, 'Manual-Cyberpunk-C64-Command-EN-Light.pdf')):
        path = build(module.BLOCKS, os.path.join(out, name), module.FOOTER)
        print(f'{name}  ({os.path.getsize(path) // 1024} KB)')
