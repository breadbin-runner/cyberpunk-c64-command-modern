# Frühere Entwicklungsnotizen bis 3.12.1

## Neuer PCM/REU-Player in 3.12.0-beta.9

Der C64-Player zeigt Dateiname, abgestufte Wellenform, Fortschritt, Laufzeit,
Pegelimpuls und Wiedergabestatus. SPACE pausiert und setzt fort, S stoppt, R
startet neu, L schaltet Loop und Q beziehungsweise RUN/STOP beendet. Das Sample
wird direkt in die 16-MB-REU übertragen; anschließend startet das passende PRG.
Der Nutzer hat am 17. Oktober 2026 bestätigt, dass der neue Player auf dem C64
läuft. Ein gesonderter Hörtest und die Prüfung jeder Bedientaste auf Hardware
sind nicht dokumentiert. Details: `docs/PCM-REU-PLAYER.md`.

## Änderungen in 3.12.0-beta.6

- **PCM/REU Audio-Studio (F9)**: WAV importieren, Ausschnitt und Abtastrate wählen,
  normalisieren, vorhören und PCM, WAV oder REU-Abbilder exportieren. Info liegt auf F10.
- **Audio-Projekte** als `.pcmstudio` speichern und wieder öffnen: volle importierte
  Mono-Quelle, Ausschnitt, Einstellungen und Zielordner bleiben erhalten.
- **Ultimate-Player-Pakete** mit C64-PRG und signiertem PCM als ZIP oder über die
  Transferzentrale ausgeben. Geräteprüfung vor jedem Start; fehlerhafte oder
  unvollständige Uploads sperren den Start.
- Apple-Silicon-Build lokal geprüft. Der neue Player aus Beta 9 läuft laut
  Nutzer-Rückmeldung auf dem C64. Details: `docs/PCM-REU-STUDIO.md` und
  `docs/PCM-REU-PLAYER.md`.

## Änderungen in 3.12.0-beta.5

- Medienstart bietet bei fehlender automatischer Starterkennung einen expliziten
  Start über `LOAD"*",8,1` an. Die vom Laufwerk gemeldete Gerätenummer wird verwendet.
  Ein Hinweis erklärt den C64-Neustart; `RUN` nach dem Laden ist abwählbar.
  Anlass: SID Chip Club enthält echte Programmdaten hinter Einträgen mit 0 Blöcken.
- Neues Modul **Transferzentrale (F8)**: gemeinsame Warteschlange für Uploads
  und Downloads, Fortschritt pro Datei, laufend weitere Dateien hinzufügen,
  einzelne oder alle Aufträge abbrechen, fehlgeschlagene Aufträge erneut versuchen.
  Info rückt auf F9. Die Warteschlange gilt für die aktuelle App-Sitzung.
- Uploads behalten den beim Einreihen gewählten Ultimate-Ordner. Downloads wählen
  ihr lokales Ziel im Speicherdialog und ersetzen vorhandene Dateien erst nach
  vollständigem Empfang. Ein Gerätewechsel bricht die alte Warteschlange ab.
- Kompakte Animation mit Übertragungsrichtung in der Transferzentrale;
  „Animationen reduzieren“ und die Systemeinstellung werden berücksichtigt.
- Dateikonflikte werden auch bei geöffnetem anderem Modul sichtbar angezeigt.

## Änderungen in 3.12.0-beta.4

- Mehrfach-Uploads prüfen Dateinamen vor jeder Übertragung. Bei Konflikten gibt
  es Überspringen, einen freien neuen Namen oder ausdrückliches Ersetzen. Die
  FTP-Schicht prüft nochmals unmittelbar vor dem Schreiben; Ordner können
  nicht durch Dateien ersetzt werden.
- Die Übertragungsübersicht zeigt Status und übertragene Bytes je Datei.
  Abbruch stoppt den laufenden Auftrag und alle noch wartenden Dateien.
  Fehlgeschlagene und abgebrochene Dateien lassen sich einzeln erneut versuchen;
  erfolgreiche Dateien werden dabei nicht nochmals übertragen.
- Disk Flip sichert Name, Reihenfolge, lokale Image-Kopien, Auswahl und
  Ziellaufwerk automatisch im lokalen App-Profil. Beim Neustart wird das Set
  wiederhergestellt. Die Wiederherstellung sendet keinen Mount- oder Resetbefehl.
- Disk Flip liest den tatsächlichen Zustand des gewählten Laufwerks alle vier
  Sekunden, solange die App sichtbar ist. Externe Diskwechsel, leere und
  deaktivierte Laufwerke werden angezeigt. Bei Verbindungsfehlern wird die
  Anzeige unbekannt; gleiche Dateinamen in anderen Ordnern werden nicht als
  dieselbe Disk markiert.

Ein abgebrochener FTP-Upload kann eine unvollständige Zieldatei hinterlassen.
Beim erneuten Versuch wird dafür wieder die Konfliktauswahl angeboten.
Die automatische Sicherung liegt auf diesem Computer; „Save set“ bleibt der
Weg für eine zusätzliche, übertragbare .c64set-Datei.

## Windows-Installer: Rückmeldungen zu Beta 3, Revision r3

Die folgenden Nutzer-Rückmeldungen betreffen **3.12.0-beta.3**. Die neue Beta 5
wurde hier nicht nativ unter Windows getestet.

Die frühere rekursive Deinstallation wurde korrigiert. Der aktuelle lokale
Installer trägt `Setup-r3.exe` und korrigiert zusätzlich den leeren Zielpfad
bei einer Neuinstallation nach Deinstallation. Installation und Funktionstest
unter Windows wurden vom Nutzer als erfolgreich bestätigt. Bei der anschließenden
Deinstallation blieb laut Nutzer die eigene Datei `test-behalten.txt` erhalten.
Auch die anschließende Wiederinstallation nach Herausnehmen der Testdatei
wurde vom Nutzer als erfolgreich bestätigt.
Prüfbericht und Windows-Testskript: `release/v3.12.0-beta.3/INSTALLER-R3-REVIEW.md`.
Ältere Installer nicht erneut verteilen oder in Ordnern mit eigenen Dateien
zur Deinstallation verwenden. Neu bauen: `npm run installer:windows`
(NSIS `makensis` im Suchpfad oder über `MAKENSIS` angeben).


## Änderungen in 3.12.0-beta.3

- Dateien aus Finder oder Windows-Explorer werden beim Ablegen auf der FILES-
  Fläche sofort in den aktuell geöffneten Ultimate-Ordner hochgeladen. Das gilt
  auch für mehrere Dateien und für einen Drop auf die sichtbare Mac-Dateiliste.
- Wer Dateien zunächst lokal bereitlegen möchte, nutzt „Choose files“ oder das
  ausdrücklich beschriftete Drag-and-drop-Ziel „Prepare Mac files“.
- Der direkte Mehrfach-Upload wurde im Browser mit simuliertem Ultimate und
  im isolierten Electron-Lauf geprüft. Ein echter Finder-/Explorer-Drop und
  Übertragungen mit dieser Beta auf Gerät und Windows-Hardware sind offen.

## Änderungen in 3.12.0-beta.2

- SID Collection: Komponisten A–Z, gezielte Komponistenauswahl und Nachladen in
  Schritten von 120 Titeln. Bewertungen werden vor dem Nachladen sortiert.
- Der HVSC-Ordnerscan läuft in einem Worker. Die App zeigt Fortschritt und bietet
  Abbruch; beim Erreichen der Grenze von 200.000 Dateien erscheint ein Hinweis.
- Disk Flip ist eine schmale, einklappbare Leiste. Beim Modulwechsel schließt
  sich der geöffnete Bereich, das Disk-Set bleibt erhalten. Dateiaktionen sind
  im Dateimanager direkt über den Listen erreichbar.

Dieser Stand wurde lokal auf Apple Silicon mit simuliertem C64 Ultimate geprüft.
Ein Hardwaretest sowie ein Start der neuen Beta auf Intel-Mac und Windows stehen
noch aus.

## Änderungen in 3.11.2

**Die Anleitungen sind auf dem Stand der Veröffentlichung.** Beide Sprachen,
jetzt 15 statt 14 Seiten:

- Kapitel 2 beschreibt den neuen Einrichtungsassistenten statt des alten Wegs
  über das Zahnrad — inklusive des Hinweises, dass Passwörter bewusst nicht
  abgefragt werden und wo sie stattdessen stehen.
- Die Installation spricht von einer einzelnen Datei, Disk-Image oder ZIP.
- Kapitel 12 führt „Anleitung" und „Über diese App" in der Einstellungstabelle.
- Kapitel 14 erklärt „Netzwerkzugriff reparieren" und warum kein Programm die
  macOS-Abfrage selbst erneut auslösen kann.
- Titel und Danksagung nennen die Community Edition und das Fan-Projekt, mit
  Verweis auf die Projektseite statt auf eine private Adresse.

**Aufgeräumt:** Der Übersetzungseintrag für den längst entfernten
E-Mail-Knopf ist raus.

## Änderungen in 3.11.1

**Behoben: schwarzer Bildschirm nach dem Startfenster.** Der neue
Erststart-Assistent lief, bevor die Haupt-App startet — und genau dort werden
die Stylesheets als `<style>`-Element gerendert. Ohne sie stand dunkler Text
auf dunklem Grund: technisch vorhanden, faktisch unsichtbar. Der Assistent
bringt seine Stile jetzt selbst mit.

Die Browsertests hatten das nicht bemerkt, weil sie Elemente gezählt haben,
nicht deren Sichtbarkeit. Neu dazugekommen sind deshalb vier Prüfungen, die
Hintergrundfarbe, Textkontrast und Kastenbreite tatsächlich messen. Zur
Gegenprobe habe ich die Korrektur testweise zurückgenommen — die Prüfung
schlug mit „Kontrast 0.00" fehl, also genau dem beobachteten Bild.

## Änderungen in 3.11.0

Diese Version bereitet die Veröffentlichung vor.

**Stand 3.11.0:** Die Feedback-Adresse wurde damals durch GitHub-Issues ersetzt;
die Heimnetz-IP wurde in Tests und Anleitung neutralisiert. Für 3.12.0-test.8
hat der Projektinhaber Email-Feedback ausdrücklich wieder gewünscht. Der Knopf
im Info-Menü öffnet die früher verwendete Adresse im Mailprogramm.

**Das fremde Test-Image ist raus.** An seine Stelle tritt
`test/fixtures/make-test-disk.py`, das eine 40-Spur-Diskette von Grund auf
erzeugt — mit Zierzeile, Dateien auf den Zusatzspuren und allem, was die
Prüfungen brauchen. Damit bleibt die vollständige Testabdeckung erhalten,
ohne fremdes Material im Repository.

**Das Startfenster bleibt beim Erststart drei Sekunden stehen**, statt vorbei
zu huschen. Jeder weitere Start ist so schnell wie zuvor.

**Neuer Erststart-Assistent.** Vier Schritte: Sprache, Animationen (mit
Testknopf), Ultimate-Adresse und Startansicht. Kein Überspringen, aber alles
sinnvoll vorbelegt. Die Animations-Einstellung wirkt auf das ganze Fenster und
übersteht Neustarts.

**Neuer Menüpunkt „Netzwerkzugriff reparieren".** macOS fragt nur einmal nach
der Freigabe fürs lokale Netzwerk; wurde sie abgelehnt, findet die App den
Ultimate nie. Der Eintrag erklärt das und öffnet direkt die richtige Stelle in
den Systemeinstellungen. Auslösen kann die Abfrage kein Programm erneut — die
Entscheidung liegt in einer Systemdatenbank, die nur der Nutzer ändern kann.

**Einfachere Verteilung.** `npm run dmg` baut auf dem Mac ein Disk-Image zum
Hineinziehen; für die Community gibt es ein ZIP, das nur die App enthält.

## Installationszähler in 3.10.5 und 3.10.6

Version 3.10.5 führte einen konfigurierbaren Zähler ein. Ab 3.10.6 war der Dienst eingerichtet und meldete neue Profile automatisch. Diese Beschreibung betrifft die damaligen Versionen.

**Ab dem Community-Quellstand 4.0 Beta 1** gilt eine neue Regel. Erst eine ausdrückliche Zustimmung erlaubt die Erststartmeldung und den Abruf im Infofenster. Die Vorgabe ist aus. Unter Einstellungen → Verbindung lässt sich die Entscheidung ändern. [Technische Einzelheiten zum Zähler](../counter/README.md)

## Änderungen in 3.10.4

**PayPal als scanbarer QR-Code**, direkt neben dem PayPal-Satz im
„Über diese App"-Abschnitt. Erzeugt aus dem echten Spenden-Link, geprüft durch
Zurückdecodieren auf genau diese URL, bevor er eingebaut wurde. Weißer
Hintergrund mit eigener Ruhezone, damit er trotz des dunklen App-Designs
zuverlässig scanbar bleibt. Als Inline-SVG eingebettet, nicht als Bilddatei —
bleibt dadurch beim Vergrößern gestochen scharf.

Beim Einbauen ist mir ein eigener Flüchtigkeitsfehler unterlaufen — ein
übriggebliebener, falsch geschriebener zweiter Aufruf der Komponente stand
noch im Code. Ein neuer Test zählt jetzt ausdrücklich nach, dass genau ein
QR-Code im Fenster steht, und ein zweiter vergleicht die tatsächlich
gerenderten Module gegen die geprüfte, korrekte Matrix.

## Änderungen in 3.10.3

**Die zwei Info-Fenster sind jetzt eins.** F8 und der INFO-Knopf unten öffneten
bisher ein altes, eigenständiges Fenster mit Foto, echtem Namen und einer
handgeschriebenen Credit-Zeile — unabhängig vom Zahnrad, das ein neueres
Einstellungsfenster mit den Anleitungs-Knöpfen öffnete. Beide Wege führen jetzt
zum selben Fenster; das alte ist vollständig entfernt, Foto eingeschlossen,
nicht nur ausgeblendet.

Das Einstellungsfenster hat dafür einen neuen Abschnitt „Über diese App" mit
einer kurzen Beschreibung und einer Copyright-Zeile mit einem
Szene-Pseudonym statt eines echten Namens — samt Hinweis auf ein privates
Fan-Projekt ohne Verbindung zu Commodore, Ultimate oder der High Voltage SID
Collection, einer dezenten Erwähnung von PayPal als Satz im Fließtext, und
einem Verweis auf das Dank-Kapitel der Bedienungsanleitung.

**Markieren und Bilder-Herausziehen sind gesperrt**, mit Ausnahme von
Eingabefeldern — die App fühlt sich dadurch weniger wie eine Webseite an.

## Änderungen in 3.10.2

**Das native Über-Fenster (macOS-Menü → Cyberpunk C64 Command → Über Cyberpunk
C64 Command) ist jetzt gefüllt.** Bisher zeigte es nur den nackten
macOS-Standard — Name, Symbol, „Version 3.10.0 (3.10.0)", sonst nichts.

Jetzt steht dort:
- **„Cyberpunk C64 Command — Community Edition"** als Name.
- Eine Copyright-Zeile mit einem Szene-Pseudonym statt eines echten Namens,
  und dem ausdrücklichen Hinweis, dass es sich um ein privates Fan-Projekt
  ohne Verbindung zu Commodore, Ultimate oder der High Voltage SID Collection
  handelt — mit Verweis auf das Dank-Kapitel der Bedienungsanleitung für die
  ausführliche Fassung.
- Eine Danksagungszeile mit denselben drei Gruppen wie in der Anleitung.

Deutsch und Englisch, passend zur gerade eingestellten Sprache; ein
Sprachwechsel in den Einstellungen aktualisiert auch dieses Fenster.

## Änderungen in 3.10.1

**Die Anleitung stimmt jetzt mit der App überein.** Der Dateimanager verbindet
sich seit einigen Versionen direkt per FTP im Hauptprozess — ein separates
Hilfsprogramm mit offenem Terminalfenster gibt es nicht mehr. Die alte
Anleitung beschrieb aber noch genau das. Text korrigiert an allen drei
betroffenen Stellen: Einrichtung, Einstellungstabelle, Fehlersuche.

**Neues Layout: dunkles Cyberpunk-Design mit App-Banner**, passend zum
Erscheinungsbild der App selbst. Es ersetzt das bisherige helle Layout als
ausgeliefertes PDF; das helle Layout bleibt als Alternative unter
`docs/pdf-light/` erreichbar (`npm run manual:light`).

Gebaut wird jetzt mit `npm run manual` (ruft `build_cyberpunk.py` auf).

## Änderungen in 3.10.0

**Bedienungsanleitung als PDF, deutsch und englisch.** Vierzehn Seiten je
Sprache: Einrichtung, jedes Modul einzeln, alle Tastenkürzel und ein Kapitel
für den Fall, dass etwas klemmt. Beide PDFs liegen im Programmpaket, sind also
immer da und passen immer zur Version.

In den Einstellungen sind die Funktionsliste und die Kurzanleitung dafür
verschwunden; an ihrer Stelle stehen zwei Knöpfe, die das jeweilige PDF im
gewohnten Programm öffnen. Der Hauptprozess legt die Datei dafür in den
Zwischenordner, weil macOS nichts direkt aus dem Archiv heraus öffnen kann.

Gebaut wird die Anleitung mit `npm run manual`. Text und Satz liegen getrennt
unter `docs/manual/`, damit eine Textänderung nie das Layout anfasst.

## Änderungen in 3.9.1

**Nach einem Neustart ließ sich kein Stück mehr lesen.** Der Hauptprozess hielt
den gewählten HVSC-Ordner nur im Arbeitsspeicher. Beim Start lud die App den
Index von der Platte — die Liste war also da —, aber die Zugriffsprüfung
verglich gegen einen leeren Pfad und lehnte jede Datei ab. Erst „Neu einlesen"
setzte den Ordner wieder.

Jetzt nimmt der Hauptprozess beim Laden des Index den darin gespeicherten
Ordner wieder als freigegebenen Wurzelpfad. Die Prüfung selbst bleibt
unverändert streng; sie ist der Schutz davor, dass ein manipulierter Index die
App beliebige Dateien lesen lässt.

Die Prüfung ist dafür aus `main.cjs` nach `src/sid/hvsc.js` gewandert und arbeitet
ohne Node-Bausteine, damit sie in Tests und im Fenster dieselbe ist.

**Fehlermeldungen ohne technische Innerei.** Statt „Error invoking remote
method 'c64:hvsc': Error: …" steht jetzt nur der verständliche Teil da.

## Änderungen in 3.9.0

**Knöpfe laufen nicht mehr aus dem Rahmen.** Ein nackter Textknoten in einem
Flex-Knopf ist ein anonymes Flex-Element mit `min-width:auto` und konnte
deshalb über beide Ränder hinauswachsen — sichtbar bei langen deutschen
Beschriftungen wie „IN SAMMELKORB". Jetzt bricht der Text im Knopf um.

**Die Info-Taste rechnet sich selbst ans Ende.** `COMMAND_INFO_KEY` ergibt sich
aus der Länge der Modulliste, und die Tastenbelegung entsteht aus derselben
Liste. Das SID-Modul liegt damit auf F7, Info auf F8; jedes weitere Modul
schiebt Info eine Nummer weiter, statt ihm die Nummer wegzunehmen.

**Sterne im SID-Modul.** Bis zu fünf, vergeben im Detailbereich, noch einmal
auf denselben Stern geklickt wieder entfernt. Bewertete Stücke stehen in der
Trefferliste oben und zeigen ihre Sterne mit; der Filter „★ BEWERTET" blendet
alles andere aus. Gespeichert wird der Pfad **innerhalb** der Sammlung, damit
ein Verschieben des Ordners oder ein Neu-Einlesen die Wertungen nicht verliert.

Die Sterne sind als Form gezeichnet, nicht als Schriftzeichen: Die C64-Schrift
hat kein Sternzeichen, das Zeichen wäre auf eine Ersatzschrift zurückgefallen.

## Änderungen in 3.8.0

**Neues Modul: SID-Sammlung (F8).** Durchsucht die High Voltage SID Collection
im Ordner auf dem Mac, spielt Stücke auf dem C64 und legt sie in den
Sammelkorb. Auf den Ultimate wird nichts kopiert — abgespielt wird, indem das
einzelne Stück übergeben wird.

Der Index entsteht einmal aus den Dateipfaden, nicht aus den Dateiinhalten:
Bei über 50.000 Stücken wäre das Lesen jedes Kopfes viel zu langsam, und die
HVSC-Ordnerstruktur trägt den Komponisten ohnehin im Namen. Gespeichert wird
er im Profilordner, gesucht wird rein lokal. Jedes Suchwort muss treffen, und
der exakte Titel steht vor der Variante. Die Kopfdaten liest die App erst für
das ausgewählte Stück.

Der Hauptprozess liest ausschließlich `.sid`-Dateien unterhalb des gewählten
Ordners, folgt keinen Verknüpfungen und schreibt dort nie.

**Neue Prüfung: `patches/duplicate-check.cjs`.** Findet Namen, die im Bundle
zweimal deklariert sind. Das neue Modul brachte einen eigenen
`parseSidHeader` mit, während die App bereits einen hatte — in einem
gemeinsamen Geltungsbereich gewinnt die spätere Deklaration stillschweigend.
Läuft jetzt in `npm run check` mit.

## Änderungen in 3.7.0

**Der LOAD-Weg tippt jetzt in den Tastaturpuffer.** Bisher ging der Befehl über
den Bildschirmspeicher, was zwei Fehlerquellen mitbrachte: alles, was in der
Zeile stehen blieb, wurde mitgelesen, und das Ende des Ladevorgangs musste am
Bildschirm erraten werden.

Jetzt wandern die Zeichen in Häppchen zu zehn in den Puffer bei `$0277` — so
groß ist er. Dabei zahlt sich eine Eigenheit des KERNAL aus: Während `LOAD`
läuft, liest er den Puffer nicht. `RUN` kann also darin warten und wird von
BASIC ausgeführt, sobald das Laden fertig ist. Damit entfällt das Erraten des
Ladeendes vollständig.

Zwischen den Häppchen wartet die App, bis der Bildschirmeditor den Puffer
geleert hat, sichtbar an der Zählstelle `$C6`. Kann die Firmware den Speicher
nicht lesen, greift ein fester Abstand.

Nebenbei: Der Puffer erwartet PETSCII, der Bildschirmspeicher Bildschirmcodes.
Ein „A" ist dort `$41` statt `$01`.

## Änderungen in 3.6.2

**Fünf Sekunden Pause nach dem Mounten.** Das Einlegen eines Images setzt die
Maschine selbst zurück, und das Laufwerk braucht einen Moment, bis es die
Diskette übernommen hat. Der eigene Reset kam bisher direkt danach und traf
mitten hinein. Die Pause ist als `LOAD_MOUNT_SETTLE_MS` oben im Modul
einstellbar.

## Änderungen in 3.6.1

Zwei Fehler im LOAD-Weg, gefunden auf einer Videoaufnahme des C64-Bildschirms.

**?SYNTAX ERROR.** Der Befehl wurde in Zeile 0 geschrieben, ohne den Rest der
Zeile zu löschen. Dort stand nach dem Reset noch die JiffyDOS-Startmeldung, und
der Bildschirmeditor liest die ganze logische Zeile — ausgeführt wurde also
`LOAD"*",8,1   JIFFYDOS V6.01 (C)1989 CMD`.

**RUN kam zu früh.** Die Bereitschaftserkennung sucht „READY." auf dem
Bildschirm. Das „READY." der Startmeldung stand aber noch da, also galt der
Ladevorgang sofort als beendet.

Beides hat dieselbe Ursache und dieselbe Lösung: Vor dem Tippen wird der
Bildschirm geleert und der Befehl auf volle 40 Zeichen mit Leerzeichen
aufgefüllt. Damit steht nichts mehr hinter dem Befehl, und ein „READY." kann
nur noch ein neues sein.

## Änderungen in 3.6.0

**Zweiter Startweg: über LOAD.** `runners:run_prg` resettet die Maschine und
schiebt das Programm per DMA am KERNAL vorbei hinein. Titel mit eigenem Lader
überleben das nicht — ein getestetes Demo blieb schwarz mit dauerndem
Laufwerksgeräusch, von Hand getipptes `LOAD"*",8,1` und `RUN` dagegen lief.

„Über LOAD starten" macht jetzt genau das: mounten, Reset, auf den
BASIC-Prompt warten, die Zeile in den Bildschirmspeicher ab `$0400` schreiben,
den Cursor daraufsetzen und ein einzelnes RETURN in den Tastaturpuffer legen.
Der Bildschirmeditor liest die ganze Zeile — damit fällt die Grenze von zehn
Zeichen im Tastaturpuffer weg. Danach `RUN`, bei Maschinencode `SYS` auf die
Ladeadresse.

Wo die Firmware `machine:readmem` beherrscht, wartet die App nicht blind: Sie
liest den Bildschirm und erkennt am „READY.", wann der C64 bereit ist. Kann
sie das nicht, greifen geschätzte Wartezeiten und die Meldung sagt es.

**Die App merkt sich, was funktioniert hat.** Welcher Weg eine Diskette
erfolgreich gestartet hat, wird pro Image gespeichert und beim nächsten Mal
zuerst genommen. Das ist verlässlicher als jede Heuristik: Ob eine Diskette
einen eigenen Lader mitbringt, steht meist erst im entpackten Code.

## Änderungen in 3.5.0

**Ein Bedienmuster für alle Dateilisten.** Im Verzeichnis der Werkbank wählt
eine Zeile nur noch aus; die Aktionen für die Auswahl stehen einmal im
Vorschaufeld daneben — genau wie im Dateimanager. Vorher trug jede Zeile ihre
eigenen Knöpfe, die je nach Dateityp ihren Platz wechselten.

Doppelklick oder Enter startet ein Programm, die Pfeiltasten wandern durch die
Liste. Im Vorschaufeld steht die Hauptaktion zuerst, dann Sammelkorb und
Extrahieren, nach einer Trennlinie Umbenennen und Löschen.

Leere Verzeichniseinträge — die Zierzeilen vieler Demo-Disketten — werden
gedimmt und bieten weder Vorschau noch Start. Sie zeigen oft auf Spur 18,
Sektor 0, also auf die BAM selbst; die Vorschau hätte sonst die BAM als Datei
gelesen.

Die Pfeile in der Disk-Flip-Liste bleiben bewusst in der Zeile: Sie ordnen die
Liste selbst, statt eine Datei zu bearbeiten.

## Änderungen in 3.4.1

**Datenschutz-Korrektur für 40-Spur-Images.** Das Löschen einer Datei, die auf
Spur 36 bis 40 liegt, schrieb deren BAM-Einträge in den Diskettennamen — die
Freigabe rechnete jede Spur mit der Formel der 35-Spur-Tabelle, und für Spur 36
landet die auf `$90`. Im Test wurde so aus dem Diskettennamen Zeichensalat.
Jetzt wird das Format der Erweiterung erkannt (SPEED DOS ab `$C0`, DOLPHIN DOS
ab `$AC`) und nur dort geschrieben. Lässt es sich nicht eindeutig erkennen,
wird das Löschen verweigert, bevor irgendetwas verändert ist.

**40 Spuren in der Anzeige.** Die BAM-Karte zeigt Spur 36 bis 40, die
Freiblockzahl enthält sie, und die Kopfzeile nennt das Format. Unerkannte
Spuren erscheinen gestrichelt als unbekannt, statt geraten zu werden.

## Änderungen in 3.4.0

**Autostart.** „Mounten und starten" im Disk Workbench mountet das Image und
startet das erste Programm. SID-Stücke werden am Inhalt erkannt und über den
SID-Player abgespielt. Ein Image, das aus dem Dateimanager vom Ultimate
geöffnet wurde, wird **per Pfad** gemountet statt hochgeladen — die frühere
Temp-Kopie ließ 40-Spur-Titel hängen. Bearbeitete Images werden
weiterhin hochgeladen, damit nicht die alte Fassung startet.

**Gestaltung** (Darstellung → Gestaltung …, Cmd+Shift+D) in einem eigenen
Fenster: Vorlagen, Farben mit Kontrastwarnung, Schrift mit Vorschau,
Reihenfolge der Module und Dichte. Gespeichert wird als Profil im
Profilordner, validiert im Hauptprozess.

**Modulschalter** in den Einstellungen, **Ordner-Gedächtnis** im
Dateimanager, überarbeitete **Verzeichniszeile**, neues **Einstellungssymbol**.

**Lichtstudio.** Anzeige und Gerät laufen nicht mehr auseinander: gemeinsame
Sperre für beide Karten, Neulesen nach Fehlern, Epochenprüfung beim Schreiben.

**Prüfungen.** `npm test` erfasst alle Testdateien, ein Versionstest hält die
drei Versionsangaben im Gleichschritt. Neu: `npm run check` (undefinierte
Namen, Zugriffe vor Deklaration) und `npm run test:browser` (Hauptfenster,
Gestaltungsfenster und Mounten per Pfad in einem echten Chromium).


Branding-Update auf Basis der vom Benutzer gelieferten Version 3.3.0: neues Titelbanner, Produktname und Programmsymbol. Deutsch/Englisch, Einstellungen, Startoptionen und alle Module der 3.3.0 bleiben erhalten.

Private Desktop-App für Macs mit Apple Silicon. Version 3.3.0 baut auf dem gelieferten Stand 3.2.0 auf.

## Was sich geändert hat

- Einheitliche Buttons, Icons, Panel-Abstände und Zustandsanzeigen für Disk Workbench, File Manager, C64 Remote Control, Media Launcher und Light Studio.
- Zahnrad oben rechts öffnet Einstellungen. Info bleibt unten rechts bzw. mit F7 erreichbar. Foto, Name, Copyright-Zeile und Mail-Ziel sind erhalten; Funktionsliste und Anleitung sind aktualisiert.
- Einstellungen enthalten den Ultimate-Hauptschalter, gemeinsame Adresse, Netzwerkpasswort, separate FTP-Zugangsdaten und Statusanzeigen. „Speichern & verbinden“ übernimmt die Formulare. Abbrechen/Schließen verwirft nicht übernommene Verbindungsfelder.
- Deutsch/Englisch für die Oberfläche, Dialoge, Hilfe, Statusmeldungen und app-eigene native Menüs/Dialogtexte. Die Sprache wird sofort umgeschaltet und für den nächsten Start gespeichert. Betriebssystemeigene Dateiauswahl-Elemente folgen macOS.
- Zusätzlich: automatisches Verbinden beim Start, Startmodul, reduzierte Animationen und bestätigtes Zurücksetzen der Verbindungsdaten.
- Gehäuse- und Tastaturlicht stehen im Lichtstudio vor den 30 Vorlagen. Gesperrte Felder haben eine Erklärung; „Werte neu einlesen“ aktualisiert jeden Bereich.
- Die Original-C64-Schrift bleibt unverändert. Eine eigene Ergänzungsschrift mit passenden Pixelglyphen deckt ä, ö, ü, ß, Ä, Ö und Ü ab; weitere Sonderzeichen nutzen eine lokale Latin-Ergänzung.

## Starten

1. Das Mac-ZIP entpacken. Das gesamte App-Paket **Cyberpunk C64 Command.app** zusammenhalten; bei Bedarf in Programme ablegen.
2. App öffnen. Oben rechts im Zahnrad die Sprache wählen.
3. Für Hardwarefunktionen müssen Mac und Ultimate im selben erreichbaren lokalen Netzwerk sein. Ultimate aktivieren, Adresse und gegebenenfalls Netzwerk- und FTP-Zugangsdaten eintragen, dann „Speichern & verbinden“.
4. Ohne Ultimate funktionieren die lokalen Disk-Werkzeuge weiter. Ein separates Bridge-Terminal, Python oder ein Browser sind nicht nötig.

Die bisherige Standard-Sprache ist Englisch. Sprache, Startansicht, automatisches Verbinden und reduzierte Animationen bleiben gespeichert. Passwörter werden ausschließlich für die laufende App-Sitzung gehalten. Ein gesetztes macOS-„Bewegung reduzieren“ wird zusätzlich beachtet.

„Verbindungsdaten zurücksetzen“ entfernt Adresse, FTP-Benutzer und Sitzungspasswörter nach Bestätigung. Disks, Disk-Sets und andere Einstellungen werden dadurch nicht gelöscht. Bei deaktiviertem Ultimate fällt ein nicht verfügbares Startmodul auf die Startseite zurück.

## Disk Flip und Dateimanager

Disk Flip nutzt in Werkstatt und Dateimanager dasselbe Set mit maximal 32 D64/D71/D81-Images. Lokale Images, unabhängige Werkstatt-Kopien und Ultimate-Dateien können hinzugefügt und sortiert werden. Laufwerk A/B muss aktiviert sein und das Format unterstützen.

Erste, ausgewählte, vorige oder nächste Disk wird schreibgeschützt eingelegt — ohne Reset, automatische Aktivierung, Laufwerkstypwechsel oder Umlauf am Set-Ende. Die App erkennt keine Disk-Wechselaufforderung eines Spiels. Wechsle erst, wenn das Programm dazu auffordert.

`.c64set` speichert lokale Image-Kopien und bei Ultimate-Dateien Adresse/Pfad. Laden verlangt Bestätigung und legt nichts automatisch ein. Das aktuelle Set wird zusätzlich automatisch lokal gesichert und beim Neustart wiederhergestellt, ohne eine Disk einzulegen. Referenzierte Ultimate-Dateien müssen am ursprünglichen Ort bleiben.

Im Dateimanager wählt ein Klick einen Eintrag, ein Doppelklick öffnet Ordner. Suche und Sortierung beziehen sich auf den aktuellen Ordner. „In Werkstatt öffnen“ erstellt eine lokale Bearbeitungskopie. „Einlegen · ohne Reset“ lässt den C64 laufen. „Einlegen & Reset“ startet ihn nach Bestätigung neu. D64 kann bearbeitet werden; D71/D81 bleiben schreibgeschützt.

## Prüfung dieses Lieferstands

Die portable Oberfläche wurde in Chromium auf Linux mit simuliertem Desktop-Transport geprüft; Dienst- und Dateiübertragungsprüfungen liefen in Node. Der tatsächliche native Start des aktualisierten Pakets auf macOS sowie die echte Ultimate-Hardware wurden hier nicht ausgeführt.

Das Mac-Paket enthält den unveränderten Electron-44.3.0-Unterbau aus deinem hochgeladenen 3.2.0-Paket und das neu gebaute App-Archiv. Archiv-Integrität, Paketversion, Ressourcen und Prüfsummen wurden kontrolliert. Das Paket ist weiterhin privat, ohne Apple-Developer-ID-Signierung oder Notarisierung.

Das separate Quellcode-ZIP enthält die unveränderte HTML-Basis, alle Anpassungen, Übersetzungen, Build-Skripte und Tests. Entwicklerhinweise: **BUILD.md**.
