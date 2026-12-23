# PCM/REU-Player für den C64 Ultimate

Der grafische Player ab Command Modern 3.15.6 übernimmt beim Erzeugen des PRG die in Command gewählte Sprache. Ab 3.15.7 wechselt G direkt am C64 zwischen Deutsch und Englisch. Die Wiedergabe läuft dabei weiter. Er spielt Samples aus einer 16-MB-REU über Ultimate Audio ab.

## Einfacher Ablauf

1. WAV im Audio-Studio öffnen und den Ausschnitt bei Bedarf ändern.
2. **In Command OS abspielen** wählen. Falls Command OS erst auf dem C64 gestartet werden muss, den Programmwechsel bestätigen.
3. Der Player öffnet sich nach dem Laden. **Q** führt zurück zu **Ausschnitt aus Modern**.
4. In der App eine andere WAV wählen oder die Schnittgrenzen ändern. Einmal **Return** am C64 lädt diesen Ausschnitt. Bei **Bereit** startet die **Leertaste** den Player.

## Eigenständiger Player

Unter **Eigenständiger Player und Export (Q führt zu BASIC)** startet **Übertragen & abspielen** das separate Player-PRG. Die App prüft die Geräteeinstellungen und überträgt das Sample direkt in die REU.

Der C64-Player vergleicht vor der Wiedergabe eine 16-Byte-Kennung am Ende des
16-MB-REU-Speichers mit der in seinem PRG gespeicherten Kennung. Ist die REU
leer oder stammt sie von einem anderen Paket, zeigt er
`KEIN PASSENDES REU-SAMPLE.` an. Übertrage den Ausschnitt erneut oder lade die passende REU-Datei aus demselben Paket. Nach erfolgreicher
Prüfung zeigt der Maschinencode-Player einen 320×200-Pixel-Bitmap-Bildschirm
mit Dateinamen, Rate, Laufzeit, Wiedergabestatus und einer aus den PCM-Daten
vorberechneten Wellenform. Ihre 68 schmalen Balken unterscheiden ruhige und
laute Abschnitte. Gespielte Bereiche werden pink; die aktive Gruppe wandert
mit der Wiedergabe und reagiert farblich auf eine viermal pro Sekunde
vorberechnete Hüllkurve. Lange Namen laufen als Schriftband über den
Bildschirm. Die Anzeige nennt die gewählte Abtastrate in Hz und zeigt, wie weit der Ausschnitt gespielt wurde. Bei aktivierter Beleuchtung ist der SID-Lichtmodus gekennzeichnet. Die Grafik
wird vom PRG selbst auf dem C64 gezeichnet; sie
liest den Pegel nicht live vom Audioausgang.

Neben **LEERTASTE** steht die jeweils verfügbare Aktion. Während der Wiedergabe pausiert sie, in der Pause setzt sie fort. Nach Stopp oder Ende beginnt der Ausschnitt von vorn. **S** stoppt, **R** startet von vorn, **L** schaltet Endlosschleife
ein oder aus und **Q** beziehungsweise **RUN/STOP** beendet. Beim Fortsetzen
startet der Sampler an der aus der C64-Uhr geschätzten REU-Position neu;
die Position kann höchstens etwa einen Zeitschritt von 1/60 Sekunde
abweichen. Ein PRG-Start setzt den C64 zurück; die Ultimate-Firmware erhält
dabei den REU-Speicher.

Das **Command Interface** ist für diesen Ablauf nicht erforderlich. Auf dem
Ultimate müssen 16 MB REU, Ultimate Audio, eine hörbare Sampler-Ausgabe sowie
der *Ultimate DMA Service* unter den Netzwerkeinstellungen aktiv sein. Der
REST-Zugang dient zur Prüfung und zum PRG-Start. Bei aktivem Netzwerkpasswort
authentifiziert sich der DMA-Dienst damit. Ein fehlgeschlagener DMA-Transfer
verhindert den PRG-Start.

## Im Musikstudio von Command OS

Unter **F4 → Gerät steuern → Musikstudio auf dem C64 öffnen** startet Modern die mitgelieferte Version von Command OS. Im Studio öffnet **2** die Sample-Auswahl. **Return** lädt den vorbereiteten Ausschnitt und den dazugehörigen grafischen Player. Nach „Bereit“ startet die **Leertaste** den Player. Transport, Wellenform und Sprachwechsel verwenden denselben Player wie beim Direktstart. **F7** oder **Q** führt zur Sample-Auswahl zurück. **W** wechselt zum Weltradio. Während der Wiedergabe bestätigt **J** oder **Y** den Wechsel, **N** lässt die Musik weiterlaufen.

Command OS reserviert Speicher für den Player. Der C-Stack endet unter `$8000`, die Farbmatrix der Bitmap beginnt bei `$8000`, der Player bei `$8400` und die Bitmap bei `$A000`. Die zweite Übertragung ab `$C200` enthält die Bildschirmfarben und die Hüllkurve. Dadurch bleiben die Link-Mailbox bei `$C000` und der Notizblock im RAM erreichbar. [Commodore 64 Programmer’s Reference Guide, Kapitel 3](https://www.commodore.ca/wp-content/uploads/2018/11/c64-programmers_reference_guide-03-programming_graphics.pdf#page=4)

## Manuelles Paket

Unter **Gerät prüfen oder Dateien manuell übertragen** lässt sich ein ZIP
speichern. Es enthält genau zwei zusammengehörige Dateien:

- `audio-<id>.reu`: 16 MB, signiertes 8-Bit-PCM ab Offset 0,
  Rest mit Null aufgefüllt, Kennung in den letzten 16 Bytes.
- `audio-<id>-player.prg`: Player mit derselben Kennung, Samplelänge und Rate.

Das REU-Abbild muss auf dem Ultimate **in die REU geladen** werden, bevor das
PRG gestartet wird. Das bloße Kopieren der Datei auf eine SD-/USB-Karte füllt
den REU-Speicher nicht. Die PCM- und REU-Rohexporte an der Wellenform sind vorzeichenlos, enthalten keine
Player-Kennung und eignen sich nicht für dieses PRG.

## Musikreaktive Beleuchtung

Öffne **Eigenständiger Player und Export**, aktiviere **Musikreaktive Beleuchtung** und wähle **Übertragen & abspielen**.
Wenn Änderungen nötig sind, zeigt Modern die bisherigen und die vorgesehenen Gerätewerte.
Nach der Bestätigung schaltet Modern die unterstützten Leuchten auf **SID Music** und richtet
die SID-Lichtquelle ein. Während der Sampler den Ausschnitt spielt, steuert der
C64-Player die Beleuchtung mit den aus dem Ausschnitt berechneten Impulsen.

Die Leertaste pausiert Ton und Impulse. **S** stoppt, **Q** beendet den Player.
Bei Stopp, Sample-Ende oder Verlassen stellt die geöffnete App die vorherigen Werte wieder her.
Bei erneutem Start im selben Player kann sie das bestätigte Profil wieder anwenden.
**Lichtprofil beenden** in Modern stellt die Beleuchtung zurück, während das Sample weiterspielt.
Die globale Ultimate-Konfiguration wird dabei nicht im Flash gespeichert.

Ein offline exportiertes REU+PRG-Paket enthält bei aktivierter Option die Impulse für den C64.
Für diesen eigenständigen Betrieb wählst du **SID Music** und den auf $D400 liegenden
UltiSID am Ultimate. Modern verwaltet das temporäre Profil beim Direktstart aus der App.

Firmwarequellen für den Lichtmodus:
[LED Strip](https://github.com/GideonZ/1541ultimate/blob/7b628eb/software/u64/led_strip.cc),
[Keyboard Lighting](https://github.com/GideonZ/1541ultimate/blob/7b628eb/software/u64/bling_board.cc),
[UltiSID-Adressierung](https://1541u-documentation.readthedocs.io/en/latest/config/multi_sid.html).

## Behobene Fehler des vorherigen Stands

- Der alte ZIP-Upload kopierte vier Dateien, einschließlich rein beschreibender
  JSON-/TXT-Dateien. Nur die PCM-Datei und das PRG waren überhaupt ausführungsrelevant.
- Das allgemeine `.reu`-Abbild war vorzeichenlos (Stille = 128), während
  Ultimate Audio signierte Bytes braucht (Stille = 0). Das Player-Paket
  enthielt zuvor kein solches Abbild.
- Der alte PRG-Player erwartete eine PCM-Datei unter einem fest eingebauten
  Ultimate-Pfad und lud sie erst zur Laufzeit über das Command Interface.
  Ein falscher Pfad oder ein Fehler in diesem Ladeweg führte zu einer
  allgemeinen Fehlermeldung, ohne den tatsächlichen Gerätestatus zu zeigen.

## Technischer Vertrag und Prüfumfang

Der DMA-Dienst verwendet `FF07` mit einem 24-Bit-REU-Offset und schreibt
32-KiB-Blöcke. Der abschließende `FF0E`-Identify-Befehl dient als
Verarbeitungsbarriere; erst nach dessen Antwort wird das PRG gestartet.
Der Player liest die Kennung per 17xx-REU-DMA aus `$FFFFF0` nach `$0334`,
danach verwendet Ultimate Audio Kanal 0 mit SDRAM-Basis `$01000000`.
Die maximale Nutzlast ist 16 MB minus 16 Bytes. Der Sample-Ratenteiler ist
`round(6.250.000 / Rate) - 1`.

Lokale Tests prüfen Format und Kennung des manuellen Pakets, TCP-Framing,
Signumwandlung, Reihenfolge bis zur DMA-Barriere, Fehlerblockade vor
PRG-Start und den generierten 6502-Code inklusive leerer REU, Bitmap-Modus,
Laufschrift, Fortschritt, Pause/Fortsetzen, Stopp/Neustart, natürlichem Ende
und Loop. Der 6502-Test simuliert Hardware-Register. Die grafische Beta 10 lief
am C64, zeigte dort aber überlagerte Schrift. Beta 11 muss noch auf dem
physischen Ultimate kontrolliert werden.

Primärquellen: [Ultimate Audio Register API](https://github.com/GideonZ/1541ultimate/blob/master/doc/ultimate_audio_v0.2.pdf),
[Ultimate DMA Service im Firmware-Quelltext](https://github.com/GideonZ/1541ultimate/blob/master/software/network/socket_dma.cc),
[REST-Runner](https://1541u-documentation.readthedocs.io/en/latest/api/api_calls.html),
[17xx-REU-Register](https://codebase64.c64.org/doku.php?id=base:reu_programming).
