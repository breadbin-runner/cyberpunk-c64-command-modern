# PCM/REU Audio Studio – Version 3.12.0

Stand: 17. Oktober 2026. Im Quellprojekt `work/sid-scenes-test` und in den
Paketen für Apple Silicon, Intel-Mac und Windows enthalten. Die
Abschlussprüfung ist unter `release/v3.12.0/PRUEFBERICHT.md` dokumentiert.

## Öffnen und verwenden

Im Hauptmenü **PCM/REU Audio-Studio** oder **F9 · Audio** auswählen.
In der fertigen Version ist kein separates Testprogramm erforderlich.
Das Modul funktioniert ohne Ultimate-Verbindung. Info liegt nun auf F10.
Das Studio lässt sich wie die übrigen Module in den Einstellungen ein-/ausschalten,
als Startseite wählen und im Design-Editor anordnen.

1. WAV öffnen oder eine Datei in das Studio ziehen.
2. Bei Bedarf Ausschnitt oder Abtastrate ändern und **PCM vorhören**.
3. **In Command OS abspielen** lädt den Ausschnitt in die REU und startet den Player.
4. **Q** führt zu **Ausschnitt aus Modern** zurück. Den nächsten Ausschnitt in der App
   vorbereiten, am C64 einmal **Return** drücken und bei **Bereit** mit der
   **Leertaste** starten.

Projektdateien und Rohdaten-Exporte stehen unter aufklappbaren Bereichen.

Die Quelldatei bleibt unverändert. Das Sample bleibt während Modulwechseln
im Arbeitsspeicher; die Vorschau wird dabei gestoppt. Beim Beenden der App
geht eine ungespeicherte Sitzung verloren. Mit **Audio-Projekt speichern** lässt
sich der Bearbeitungsstand als `.pcmstudio`-Datei sichern und später mit
**Audio-Projekt öffnen** oder per Drag-and-drop wiederherstellen.

## Audio-Projekte

Eine Projektdatei enthält die vollständige importierte Mono-Quelle vor Ausschnitt,
Abtastratenwandlung und 8-Bit-Quantisierung. Zusätzlich bleiben Start/Ende, Zielrate,
Normalisierung, REU-Kapazität und Ultimate-Zielordner erhalten. Dadurch lässt sich
der Ausschnitt nach dem Wiederöffnen auch wieder erweitern. Die Original-WAV
wird zum Weiterarbeiten nicht benötigt; ihre ursprünglichen Stereokanäle und
zusätzlichen WAV-Metadaten sind im Projekt jedoch nicht enthalten.

Zum Speichern muss ein gültiger Ausschnitt vorliegen.
Die Datei wird über den üblichen Speicherdialog ausgegeben; es gibt keine automatische
Speicherung. Die Projektdatei ist ein Arbeitsformat der App und wird nicht an den
C64 übertragen. Für die Wiedergabe den direkten Start oder das manuelle
REU+PRG-Paket verwenden.

Beim Öffnen prüft die App Format, Version, Größe, Prüfsumme, Einstellungen und
Samplewerte, bevor sie die offene Sitzung ersetzt. Ein fehlerhafter Import erhält
die aktuelle Quelle und Einstellungen. Ein erfolgreich geöffnetes Projekt oder eine
neue WAV setzt die Startfreigabe für das vorherige Player-Paket zurück. Bereits
eingereihte Transfers bleiben in der Transferzentrale erhalten. Geräteadressen,
Passwörter und Transferaufträge werden nicht in der Projektdatei gespeichert.

Formatdetails: [PCM-PROJECT-FORMAT.md](PCM-PROJECT-FORMAT.md).

## Unterstützte Daten

- RIFF/WAVE: PCM 8/16/24/32 Bit und IEEE Float 32 Bit, mono oder stereo.
- Bis 64 MiB Eingabedatei und 16 Millionen Quellframes; Quellrate 8–192 kHz.
- Stereo wird arithmetisch zu Mono gemischt. Gegenphasige Kanäle können sich auslöschen.
- Zielraten: 8000, 11025, 16000, 22050, 32000, 44100 und 48000 Hz.
- Abtastratenwandlung durch OfflineAudioContext; anschließend 8-Bit-Quantisierung.
- Optionale Spitzennormalisierung auf 98 %, keine Lautheitsnormalisierung.
- Maximal 16 MiB konvertierte Sampledaten.

## Exportvertrag

**PCM (.pcm):** vorzeichenlose 8-Bit-Mono-Samplebytes, ohne Header.
128 ist digitale Stille. Ein Sample entspricht einem Byte.

**Vorschau (.wav):** RIFF/WAVE PCM, mono, 8 Bit, mit gewählter Abtastrate.
Die Wiedergabevorschau verwendet dieselben quantisierten Bytes.

**REU-Abbild (.reu):** genau die ausgewählte Kapazität (128 KiB bis 16 MiB).
Sampledaten beginnen bei Offset 0. Verbleibender Speicher wird mit 128 aufgefüllt.
Zu große Samples sperren nur den REU-Export; WAV/PCM bleiben exportierbar.

**Sample-Info (.json):** enthält Format, Rate, Sampleanzahl, Dauer,
REU-Kapazität, Offset, Füllbyte, Quelle, Ausschnitt und Normalisierungsoption.
Zusammen mit PCM/REU exportieren: Die Rohdaten selbst speichern Rate und Länge nicht.

Diese allgemeinen Rohdaten enthalten keinen Player und haben ein anderes
Vorzeichenformat. Für Ultimate Audio Abschnitt 03 verwenden. Dort startet die
App nach direkter REU-Übertragung nur ein passendes PRG. Für die manuelle
Nutzung gibt es ein signiertes REU+PRG-Paket. Details, Voraussetzungen und
Testgrenzen stehen in [PCM-REU-PLAYER.md](PCM-REU-PLAYER.md).
Der Nutzer hat die integrierte Beta 10 auf dem C64 fotografiert. Ihre
überlagerten Beschriftungen wurden in Beta 11 auf ein sauberes 8×8-Raster
gesetzt; diese überarbeitete Fassung braucht noch einen Hardwaretest.

## Prüfung

- Beta-11-Build erfolgreich; 248 automatisierte Tests erfolgreich, einschließlich
  Audio-, Player-, DMA- und Geräteprüfungen. Der neue Bitmap-6502-Code wurde
  mit einem Befehlssimulator durchgespielt. Die zusätzliche TypeScript-basierte
  Strukturprüfung war in dieser Umgebung mangels TypeScript nicht verfügbar.
- Der App-Oberflächentest aus Beta 9 prüfte Navigation ohne Ultimate, Import, Wellenform,
  Ausschnitt, vier bytegeprüfte Exporte, Wiedergabe/Stop bei Modulwechsel,
  ungültiger Ausschnitt, ungültige Datei, REU-Überlauf, deutsche Oberfläche,
  breite und schmale Ansicht.
- Projektprüfung: vollständige Wiederherstellung nach Neuladen, bytegleicher PCM-Export,
  beschädigte Dateien ohne Datenverlust, Übernahme per Drag-and-drop und schnelle Dateiwechsel.
  Belege unter `test/results/pcm-project/`.
- Testbilder und Beispielexporte: `test/results/pcm-studio/`.
- UI-Test: `npm run build`, danach `npm run test:pcm` mit verfügbarem Chromium.
  Alternativ lokal auf macOS: `PCM_ELECTRON=1 npm run test:pcm`.
  `ELECTRON_PATH` überschreibt den Pfad zur App-Laufzeit.
