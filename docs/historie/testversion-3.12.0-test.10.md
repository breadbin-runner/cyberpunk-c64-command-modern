# Cyberpunk C64 Command · Testversion 3.12.0-test.10

Lokale Testversion vom 4. Oktober 2026. Noch keine öffentliche Beta.

## Neue Bedienung

- **Medienstart:** Eine Datei auswählen oder ablegen, anschließend bewusst starten. PRG, CRT, SID und MOD benutzen ihre bisherigen Startwege. Bei D64, D71 und D81 sind „Nur einlegen“ und „Einlegen & starten“ getrennt. Mehrere Disk-Images werden Disk Flip hinzugefügt, ohne automatisch eingelegt zu werden.
- **Dateimanager:** Lokale Dateien und Ultimate-Dateien stehen nebeneinander. Wählen, Hochladen und Ziehen sind direkt erreichbar; seltener genutzte Befehle liegen unter „Weitere Aktionen“.
- **Disk-Werkstatt:** Öffnen und Speichern liegen oben. Verzeichnis und Vorschau sind nebeneinander. Lokale Dateien, Sammelkorb, klassisches PETSCII-Verzeichnis/BAM und Zusatzbefehle lassen sich bei Bedarf aufklappen.
- **Disk Flip:** Eine schmale Leiste steht am unteren Rand der drei Module. Sie zeigt die Disk-Anzahl und den zuletzt bestätigten Wechsel; „Nächste Disk“ bleibt direkt erreichbar. Set-Details lassen sich aufklappen.

Das Einlegen bleibt schreibgeschützt. Ein Start kann den C64 zurücksetzen; ein einfacher Disk-Wechsel tut das nicht. Ein vorhandenes Image im Arbeitsbereich vor dem Öffnen eines anderen speichern, wenn Änderungen erhalten bleiben sollen.

## Prüfumfang

- Offline-Build und Code-Prüfungen erfolgreich.
- Isolierter Browserlauf: Medienauswahl, explizites Einlegen und Starten, Aufrufreihenfolge zum simulierten Ultimate, mehrere D64 als Set, wiederholtes Öffnen eines D64, Dateimanager mit zwei Spalten, Disk-Vorschau und Erreichbarkeit der unteren Disk-Flip-Leiste.
- Isolierter Apple-Silicon-Electron-Lauf: 57 von 57 Prüfungen erfolgreich, einschließlich Disk-Wechsel ohne Reset und Darstellung bei mehreren Fenstergrößen.
- Apple Silicon, Intel-Mac und Windows x64 enthalten denselben App-Code. Intel-Mac und Windows wurden in diesem Lauf nicht nativ gestartet. Die Windows-Ausgabe ist portabel und enthält keinen Installer.

Die macOS-Apps sind lokal signiert und nicht notarisiert. Bestehende Einstellungen werden weiterverwendet.
