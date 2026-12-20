# Community-Version 3.22.0: Prüfstand

Der PCM-Direktstart wurde auf einem C64 Ultimate aus BASIC READY und aus einer laufenden Command-OS-Sitzung geprüft. Nach Q bestätigte der C64 die Rückkehr zur Auswahl. Ein einzelnes Return lud die zweite WAV mit neuer REU-Kennung. Die Leertaste startete diesen Ausschnitt, Q führte erneut zurück. Getestet wurden 33.075 und 55.125 Samples bei 11.025 Hz. Der zugehörige App-Stand bestand 429 automatisierte Einzeltests. Der Paketprüfbericht für die endgültige Ausgabe liegt bei den Release-Unterlagen.

## Bedienungs- und Sprachänderungen

| Alt | Neu DE | Neu EN |
| --- | --- | --- |
| Funktionstasten als Bereichskürzel | ⌘1 bis ⌘9; Lichtstudio ohne Zahl | ⌘1 through ⌘9; Light studio has no number |
| Ultimate deaktiviert (Status) | Nicht verbunden | Not connected |
| Dateizugriff: Nicht verbunden, ohne Fehler | Wird bei Bedarf verbunden | Connects when needed |
| Private fan project | Fanprojekt der Community | Community fan project |
| Keine Weitergabe vorgesehen | Freie Software unter GPL-2.0-or-later, ohne Gewähr | Free software under GPL-2.0-or-later, without warranty |
| Kein Issue-Knopf | Problem melden | Report an issue |
| Fünf Werkzeugkacheln | Alle sieben Werkzeuge einschließlich SID-Musik und Disk Flip | All seven tools including SID Music and Disk Flip |
| Kein eigener Zeichensatz | Zeichensatz laden, Vorschau und Zurücksetzen | Load font, preview and reset |
| Sender entdecken: Pakete und Import | Zusätzlich eigenen Sender hinzufügen, bearbeiten und löschen | Also add, edit and delete custom stations |
| Deutsches Weltradio-Menü in beiden Sprachen | Weltradio-Dienst starten / Status, stoppen, C64-Programm anzeigen | Start World Radio service / status, stop service, show C64 program |
| SID music im Theme-Editor | SID-Musik | SID Music |

Eine individuell gespeicherte Bereichsreihenfolge zeigte zuvor alle Bereiche gleichzeitig in der Kopfleiste; sie konnten Logo und Verbindungsstatus überdecken. Jetzt stehen dort höchstens die ersten fünf aktivierten Bereiche in der gespeicherten Reihenfolge. Die übrigen sind weiterhin über das Werkzeugmenü erreichbar. Die Kopfleiste wurde mit deutscher und englischer Sprache, proportionaler und breiter Monospace-Schrift und Fensterbreiten von 1001 bis 1920 Pixeln geprüft.

Feste zweisprachige Texte aus Komponenten und Build-Vorlagen wurden in den gemeinsamen Katalog überführt. Backend-Fehler werden vor der Anzeige in die gewählte Sprache übersetzt; technische Fehlercodes bleiben unverändert. Automatische Prüfungen kontrollieren die neuen Textpaare und Fehlerübersetzungen auf fehlende und nicht referenzierte Einträge. Die konkreten zusätzlichen Fehlermeldungen stehen in [Sprachänderungen](SPRACHAENDERUNGEN-3.22.0.md). Nutzerdaten und geräteinterne Werte werden nicht übersetzt.

## Bestehende Tests und Anpassungsgrund

Folgende Browsertests wurden auf die neuen Nummernkürzel beziehungsweise die sichtbaren Navigations-IDs umgestellt: `media-concepts.cjs`, `d64-40track.cjs`, `workspace-dialogs.cjs`, `drive-exchange.cjs`, `mount-by-path.cjs`, `pcm-packaged.cjs`, `ultimate-menu.cjs`, `pcm-studio.cjs`, `media-usability.cjs`, `world-radio.cjs`, `hvsc.cjs`, `setup-modern.cjs`, `large-dialogs.cjs`, `mac-packaged.cjs`, `media-layout.cjs`, `directory-inspector.cjs`, `workspace-controls.cjs`, `jiffy-control.cjs`, `compact-workspaces.cjs`, `live-keyboard.cjs`, `command-os.cjs`, `light-studio.cjs`, `c64-remote-redesign.cjs`, `drag-drop.cjs`, `beta4.cjs`, `beta5.cjs`, `quality-end-to-end.cjs`, `file-manager-selection.cjs` und `inspect-media-d64.cjs`. Hardware-F-Tasten in der Live-Tastatur bleiben erhalten. `app-smoke.cjs`, `modern-navigation.cjs`, `info-merge.cjs` und `compact-device-help.cjs` prüfen die neue Anordnung, die Kontaktaktionen beziehungsweise die beabsichtigte Öffnung nach einer fehlgeschlagenen Ersteinrichtung. `large-dialogs.cjs` berücksichtigt die längere, nach den Handbuchaktionen angeordnete Kürzelliste. `runtime.cjs` prüft die Nummernkürzel und das Lichtstudio im echten Electron-Fenster. `macos-updates.test.cjs` prüft zusätzlich den Namen des neu erzeugten ZIPs. `weltradio/test/config.test.cjs` nutzt eine neutrale Beispieladresse.

`media-usability.cjs` stellt lokale Testdateien über einen simulierten gleichursprünglichen HTTP-Ursprung bereit, weil Chromium Fetch von `file://` verweigert; SID-Daten und -Engine werden weiterhin tatsächlich geladen. Der Drag-and-drop-Test meldete zeitweise eine Verschiebung der Dateiliste. Ein Diagnoselauf zeigte bei vollständig geladener Liste keine Verschiebung. Der Test wartet nun vor der Messung auf die sichtbare SD-Zeile und zwei gerenderte Frames. Der anschließende vollständige Browsertestlauf bestand, darunter alle 32 Drag-and-drop-Fälle.

Neue Prüfungen: `community-navigation.cjs`, `community-offline-start.cjs`, `custom-font.cjs`, `community-shortcuts.test.mjs`, `community-privacy.test.cjs`, `community-ipc.test.cjs`, `community-localization.test.cjs`, `navigation-community.test.cjs` und `custom-font.test.cjs`.

Die statisch genannten IPC-Aufrufe und Handler stimmen überein. Weitere Prüfungen finden im erzeugten Renderer keine unreferenzierten Variablen oder Funktionen und in den Hauptprozess-Modulen keine unreferenzierten globalen Bindungen; nachweislich ungenutzte Altdefinitionen wurden entfernt. Für dynamisch erzeugte Texte und ältere Katalogeinträge lässt sich aus dieser statischen Prüfung allein nicht beweisen, dass sämtliche Einträge erreichbar sind.

Ein früherer 3.22.0-Prüfstand bestand 427 Unit-Tests, den vollständigen Browsertestlauf, die PCM-Tests und 54 Prüfungen mit isoliertem Electron-Profil. Der entpackte Mac-Prüfbuild wurde separat auf Version, Über-Fenster, ASAR-Integrität, Signatur und Start geprüft. Auch das Laden der Gerätefotos, Dateioperationen über lokales Test-FTP und der PCM-Projektrundlauf bestanden. Echte Hardware war bei diesen Tests nicht angeschlossen. Die Live-Stream-Beobachtungen stehen in `docs/FFMPEG-TESTS.md`.

## Datenschutz und Electron-Bestandteile

Die Quell- und Kandidatenpakete werden auf die privaten Namens- und Kontaktbestandteile geprüft; temporäre Testausgaben und Python-Bytecode-Caches sind davon ausgeschlossen und werden nicht ins Entwicklerpaket kopiert. In historischen Testausgaben stehen lokale absolute Pfade. Der Nutzer hat für den Namen des früheren E-Mail-Anbieters eine eng begrenzte Ausnahme für den offiziellen Electron-Build freigegeben: 3 Treffer im Brotli-Standardwörterbuch und 100 Einträge in der Suchmaschinenliste. Die Paketprüfung vergleicht den Originalbuild anhand einer festgelegten SHA-256-Prüfsumme, alle Trefferpositionen und ihre Umgebung sowie das vollständige Standardwörterbuch. Jeder zusätzliche Treffer oder Treffer außerhalb dieses Frameworks und jeder Treffer zur privaten Identität führt weiterhin zum Fehler. Ohne den ausdrücklich gesetzten Ausnahmeparameter verlangt die Prüfung weiterhin null Anbietertreffer. Das Electron-Binärprogramm wurde nicht für die Suche verändert.

## Senderkatalog: Meldungen auf Deutsch und Englisch

Die folgenden deutschen Meldungen wurden zuvor auch im englischen Modus ausgegeben. Der englische Modus zeigt nun die rechte Spalte; die deutsche Fassung steht links. Bei ungültigen oder leeren URLs wird auch eine bisher vom System erzeugte technische Fehlermeldung durch die verständliche URL-Meldung ersetzt.

| Deutsch | English |
| --- | --- |
| Name, Musikstil und Ländercode (z. B. DE oder INT) angeben. | Enter a name, genre and country code (such as DE or INT). |
| Eine direkte HTTP- oder HTTPS-Streamadresse angeben. | Enter a direct HTTP or HTTPS stream URL. |
| Ungültige Sender-ID. | Invalid station ID. |
| FFmpeg fehlt. | FFmpeg is missing. |
| Kein abspielbares Audiosignal empfangen. Bitte die direkte Streamadresse prüfen. | No playable audio was received. Check the direct stream URL. |
| Ungültiger Senderkatalog. | Invalid station catalog. |
| Das Paket benötigt 1 bis 64 Sender. | The pack must contain 1 to 64 stations. |
| Diese Streamadresse gehört bereits zu einem anderen Sender. | This stream URL already belongs to another station. |
| Der C64-Katalog ist auf 64 Sender begrenzt. | The C64 catalog is limited to 64 stations. |
| Ungültige Favoriten. | Invalid favorites. |
| Unbekannter Sender. | Unknown station. |
| Nur eigene Sender können gelöscht werden. | Only custom stations can be deleted. |
| Sender nicht gefunden. | Station not found. |
| Unbekannte Katalogaktion. | Unknown catalog action. |
| Senderkatalog nicht verfügbar. | Station catalog unavailable. |
| Beende das Weltradio am C64, bevor du einen Sender löschst. | Stop World Radio on the C64 before deleting a station. |
