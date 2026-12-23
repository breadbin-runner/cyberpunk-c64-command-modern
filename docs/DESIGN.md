---
name: "Cyberpunk C64 Command Modern"
description: "Vier Bedienoberflächen für lokale Medien und einen verbundenen C64 Ultimate."
colors:
  highlight: "#ffda40"
  selected: "#51e5eb"
  night-highlight: "#ffdb46"
  night-selected: "#67e5e3"
  paper-highlight: "#1333c2"
  paper-selected: "#1634be"
  neonkern-highlight: "#00e5ff"
  neonkern-selected: "#00e5ff"
  bg: "#071221"
  panel: "#122338"
  panel-dark: "#0b192a"
  text: "#f3f6fb"
  text-secondary: "#b4c3d6"
  border: "#354c65"
  border-light: "#586f87"
  night-bg: "#101221"
  paper-bg: "#faf5e8"
  neonkern-bg: "#0b0714"
typography:
  page-title:
    fontFamily: "'Command German', 'Command Latin', 'C64 Pro Mono', monospace"
    fontSize: "clamp(17px, 2vw, 26px)"
    fontWeight: 400
    lineHeight: 1.4
  media-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "clamp(22px, 2.8vw, 42px)"
    fontWeight: 700
    lineHeight: 1.16
  section-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "14px"
  button-label:
    fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  media-button: "4px"
  status: "5px"
  nav: "6px"
  panel: "8px"
spacing:
  sp-4: "4px"
  sp-8: "8px"
  sp-12: "12px"
  sp-16: "16px"
  sp-24: "24px"
  sp-32: "32px"
  sp-48: "48px"
  sp-64: "64px"
components:
  media-button-primary:
    backgroundColor: "{colors.highlight}"
    textColor: "{colors.bg}"
    typography: "{typography.button-label}"
    rounded: "{rounded.media-button}"
    padding: "10px 14px"
  media-button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    typography: "{typography.button-label}"
    rounded: "{rounded.media-button}"
    padding: "10px 14px"
  nav-current:
    textColor: "{colors.selected}"
    rounded: "{rounded.nav}"
  device-status:
    textColor: "{colors.selected}"
    rounded: "{rounded.status}"
    padding: "6px 11px"
  editor-field:
    width: "44px"
    height: "24px"
    padding: "0"
  media-panel:
    backgroundColor: "{colors.panel-dark}"
    textColor: "{colors.text}"
    rounded: "{rounded.panel}"
    padding: "clamp(12px, 2vw, 32px)"
---

# Design System: Cyberpunk C64 Command Modern

## Overview

**Creative North Star: "Der C64-Arbeitsplatz"**

Das Startdeck verbindet die Auswahl eines Mediums mit dem Gerät, auf dem es laufen soll. Im Blauen Studio führt das Foto des transparenten C64 direkt zur Gerätesteuerung. Die Nachtkonsole rückt die Medienauswahl in den Mittelpunkt. Die Helle Diskettenwerkstatt greift die Beschriftung und die Form einer 5¼-Zoll-Diskette auf. Neonkern überträgt die Formensprache des gleichnamigen Linux-Systems auf die App.

**Key Characteristics:**

- Arbeitsbereiche sind mit Namen und je nach Fensterbreite mit Symbolen erreichbar.
- Aktion, Auswahl und Gerätestatus haben eigene Darstellungsformen.
- Gerätefotos, Datei-Inspektor und SID-Cover zeigen, womit man gerade arbeitet.

## Colors

| Oberfläche | Primäre Aktion | Auswahl und Fokus | Grundfläche |
| --- | --- | --- | --- |
| Blaues Studio | Gelb mit dunkelblauer Schrift | Cyan | Dunkelblau |
| Nachtkonsole | Leuchtgelb mit dunkelblauer Schrift | Helles Türkis | Dunkles Blauviolett |
| Helle Diskettenwerkstatt | Königsblau mit weißer Schrift | Blau | Warmes Papierweiß |
| Neonkern | Akzentfarbe mit dunkler Schrift | Akzentfarbe | Fast schwarzes Violett |

**The Accent Rule.** Neonkern arbeitet mit einer einzigen Akzentfarbe, in der Vorgabe Cyan. Unter dem Betriebssystem Neonkern kommt sie aus dessen Einstellungen. Zur Wahl stehen Cyan, Magenta, Gelb, Grün und Violett. Pink kennzeichnet Fehler und Löschen, bei Magenta übernimmt Gelb diese Aufgabe. Im Themeeditor geänderte Farben haben Vorrang.

**The Selection Rule.** Eine ausgewählte Datei erhält eine getönte Zeile mit einem Farbstreifen links. Die hervorgehobene Aktion sitzt auf einer gefüllten Schaltfläche.

## Typography

Die eingebettete C64-Pixelschrift kennzeichnet Seitentitel. Die ergänzenden Schriften Command German und Command Latin decken Umlaute und Sonderzeichen ab. Der Medientitel verwendet eine kräftige Systemschrift. Bedienfelder, Dateinamen und Hilfstexte folgen der eingestellten Hauptschrift. Im separaten Themeeditor stehen Werte und Beschriftungen in Monospace. Neonkern setzt Seitentitel, Navigation und Schaltflächen in JetBrains Mono oder, falls die Schrift fehlt, in der Festbreitenschrift des Systems. Fließtext bleibt bei der Hauptschrift, unter dem Betriebssystem Neonkern ist das Inter.

## Layout

Ab 1001 px Fensterbreite zeigt das Blaue Studio fünf Arbeitsbereiche und das Werkzeugmenü im Kopf. Links im Startdeck steht die Medienauswahl, rechts das C64-Foto. Die Nachtkonsole, die Helle Diskettenwerkstatt und Neonkern führen die Navigation links. Die Werkstatt zeigt rechts eine monochrome Diskette. Bis 1000 px öffnet „Bereich wählen“ die Navigation. Bis 700 px Breite oder in kompakten Fenstern bis 1000 × 620 px wechselt das Studio-Startdeck auf eine Spalte.

**The Density Rule.** Die Dichte skaliert Abstände. Schriftgrößen lassen sich separat einstellen.

Große Dialoge haben eine feste Titelzeile mit Schließknopf oben rechts und eine feste Aktionsleiste. Dazwischen scrollt der Inhalt. Die Live-Tastatur nutzt bis zu 610 px für die Sondertasten und bis zu 920 px für alle 66 Tasten. Die Einstellungen erhalten bis zu 850 px für Formularfelder, die Szenenbilder bis zu 1120 px für Vorschau und Motivraster. In kleineren Fenstern begrenzt der verfügbare Platz die Breite.

## Elevation & Depth

Dunklere Innenflächen und feine Rahmen gliedern die Bedienelemente. Das Blaue Studio legt unter Medienauswahl und Gerätebedienung ein feines Raster (24 px). Die Papieransicht lässt es verschwinden. Das geöffnete Werkzeugmenü hebt sich mit einem weichen Schatten über dem Inhalt ab.

## Shapes

Die Medienauswahl hat weichere Ecken als ihre Schaltflächen. Auswahlleisten behalten eine gerade linke Kante. Am Gerätefoto fasst ein schmaler Ausschnitt die abgerundeten Ecken ein.

Neonkern verzichtet auf Rundungen. Flächen und Schaltflächen sind oben rechts und unten links schräg abgeschnitten. Feine Scanlines liegen darüber und lassen sich unter Neonkern in den Einstellungen des Systems ausschalten.

## Components

| Bereich | Aufbau und Verhalten |
| --- | --- |
| Startdeck | Medienquelle wählen oder Datei ablegen. Die aktuelle Auswahl steht über den zugehörigen Aktionen. |
| Disk Flip | Disk-Set, Auswahl und Laufwerksbedienung links, klassische 1541 mit Drehhebel rechts. Im schmalen Fenster stehen die Bereiche untereinander. |
| Gerät steuern | Live-Tastatur und Ultimate-Menü stehen am Foto des Nutzergeräts. Command OS und Ultimate Control lassen sich aufklappen. CPU, Speicher und SID haben gelbe, türkise und violette Chips. Im Livebild bleibt eine kompakte Leiste mit denselben Einstellungen sichtbar. |
| Dateimanager | Bei einer Auswahl erscheinen Vorschau, Dateiname und passende Aktionen im Inspektor neben der Dateiliste. |
| SID-Musik | Die gewählte Aufnahme zeigt Titel, Subtune, Ausgabe und Wiedergabe. Im breiten Fenster steht das zugehörige Cover rechts. |
| Themeeditor | Ein separates Fenster zeigt Farbmuster, Schrift, Dichte und Modulreihenfolge. Seine eigene dunkle Palette hält die Bedienelemente während der Live-Vorschau lesbar. |

Die Profile speichern Tokens und Layout getrennt. Das Standardlayout verwendet intern `studio`. Die Varianten `night`, `paper` und `neonkern` stehen in `layout.theme`. Die Formen von Neonkern liegen in [neonkern.css](../src/design/neonkern.css). Die zusätzlichen Editorvorlagen C64-Blau, Grünmonitor und Bernsteinmonitor verwenden das Studiolayout. [Profildefinition](../src/design/design-tokens.cjs)

## Do's and Don'ts

- Do — Für die Live-Tastatur die Nutzeransicht des transparenten, blau beleuchteten C64 mit roten Funktionstasten verwenden.
- Do — Auswahl, Wiedergabe und Gerätestatus an die jeweiligen Daten binden.
- Don't — Die Commodore 1541 mit Drehhebel in Disk Flip durch eine Variante mit anderer Verschlussmechanik ersetzen.

Die mitgelieferten Gerätebilder liegen unter [assets/originals](../assets/originals).
