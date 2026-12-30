# Cyberpunk C64 Command Modern 4.0 Beta 3

Cyberpunk C64 Command Modern ist kostenlos und quelloffen. Den vollständigen Quelltext findest du im Repository und als ZIP beim jeweiligen Release.

Mit Cyberpunk C64 Command Modern verwaltest du Disketten, überträgst Dateien und steuerst deinen C64 Ultimate unter Windows, macOS oder Linux.

![Startdeck mit Beispieldiskette](../.github/images/de-start.png)

## Voraussetzungen

- Für die Gerätesteuerung brauchst du einen C64 Ultimate im selben lokalen Netzwerk wie dein Computer. Für Livebild, WLAN-Pause, SID-Licht, Studiolicht und JiffyDOS ist [Firmware 1.2.1 als getestet hinterlegt](../src/device/firmware-support.cjs). Eine allgemeine Mindestversion ist nicht belegt.
- Die Desktop-App ist für macOS auf Apple Silicon, Windows x64 und Linux x64 ab Ubuntu 24.04 vorgesehen. Die Disk-Werkstatt kannst du auch ohne angeschlossenen Ultimate nutzen.
- Tastenkürzel stehen hier mit **⌘**. Unter Windows und Linux drückst du dafür **Strg**, also zum Beispiel **Strg+5** für „Gerät steuern“.

## Status

**4.0 Beta 3** trägt die Paketversion `4.0.0-beta.3`. Der Windows-Installer ist unsigniert. Die Windows-Version ist auf einem Notebook mit Windows 11 geprüft. Die Mac-App ist lokal signiert und nicht von Apple notarisiert. Die Linux-Version ist auf einem Notebook mit Neonkern geprüft. Unter Ubuntu 24.04 sind bisher Installation und Programmstart geprüft. Vor dem Test mit eigenen Disketten bitte eine Kopie anlegen.

## Installation auf dem Mac

1. Wähle in den [Projekt-Releases](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases) die DMG für Apple Silicon. Vergleiche ihre SHA-256-Prüfsumme mit dem Eintrag in `SHA256SUMS.txt`. Öffne die DMG und ziehe die App in „Programme“.
2. Versuche die App zu starten. Wenn macOS die fehlende Bestätigung des Entwicklers meldet, prüfe zuerst Herkunft und Prüfsumme. Bei einer Warnung vor Schadsoftware oder einer beschädigten Datei brich ab.
3. Seit macOS 15 Sequoia führt der Weg über **Systemeinstellungen → Datenschutz & Sicherheit → Sicherheit**. Wähle beim Eintrag der App gegebenenfalls „Öffnen“, dann **„Dennoch öffnen“**. Bestätige die Rückfrage bei Bedarf mit deinem Passwort. Diese Möglichkeit besteht etwa eine Stunde ab dem Startversuch. [Apple erklärt den Ablauf](https://support.apple.com/de-de/guide/mac-help/mh40616/mac) und die [Änderung ab Sequoia](https://developer.apple.com/news/?id=saqachfa).

## Installation unter Windows

Wähle das x64-Setup aus demselben Release und lade die zugehörige Prüfsumme. Vergleiche in PowerShell im Downloadordner den vollständigen SHA-256-Wert mit der Angabe aus dem vertrauenswürdigen Release.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\Cyberpunk-C64-Command-4.0.0-beta.3-Windows-x64-Setup.exe'
```

Der Installer arbeitet im aktuellen Benutzerkonto. [Microsoft Defender SmartScreen](https://learn.microsoft.com/en-us/windows/security/operating-system-security/virus-and-threat-protection/microsoft-defender-smartscreen/) kann das Setup beim Start anhalten, weil es unsigniert ist. Dann steht im Fenster „Der Computer wurde durch Windows geschützt“. Stimmt die Prüfsumme, geht es so weiter:

1. Klicke im Fenster auf den Text **Weitere Informationen**.
2. Klicke unten auf **Trotzdem ausführen**.

Fehlt „Weitere Informationen“, kann die [Smart App Control](https://support.microsoft.com/de-DE/Windows/Security/threat-malware-protection/smart-app-control-frequently-asked-questions) von Windows 11 das Setup gesperrt haben. Sie erlaubt keine Ausnahme für einzelne Programme. Brich dann ab und melde den Hinweis an das Projekt. Das gilt auch bei abweichender Prüfsumme, unklarer Herkunft oder einer Warnung vor Schadsoftware. Für die Beta empfiehlt sich eine separate Testumgebung.

## Updates unter Windows und macOS

Das gilt ab 4.0 Beta 3. Beta 2 öffnet den Download noch im Browser. Den Wechsel auf Beta 3 machst du deshalb noch einmal von Hand.

Beim Start sieht die App bei GitHub nach einer neuen Version. Gibt es eine, erscheint in der Navigation der rote Knopf **Update**. Von Hand suchst du über **Hilfe → Nach Updates suchen** oder unter **Einstellungen → Hilfe**.

1. Klicke auf **Update** und dann auf **Jetzt laden**. Der Ladebildschirm holt die Version von GitHub und vergleicht die Prüfsumme. Du kannst solange weiterarbeiten.
2. Klicke auf **Installieren**. Die App schließt sich, tauscht ihre Programmdateien aus und startet neu. Deine Einstellungen und Dateien bleiben erhalten.

Läuft in der App noch etwas, etwa eine Übertragung, wartet der Ladebildschirm, bis du fertig bist. Klappt das Laden oder Installieren nicht, läuft die bisherige Version weiter. Liegt die App in einem Ordner, den dein Konto nicht ändern darf, öffnet sich der Download wie bisher im Browser.

## Installation unter Linux

Lade das Debian-Paket aus demselben Release. Es läuft auf 64-Bit-PCs ab Ubuntu 24.04. Vergleiche die SHA-256-Prüfsumme mit dem Eintrag in `SHA256SUMS.txt` und installiere das Paket im Terminal.

```sh
cd ~/Downloads
sha256sum Cyberpunk-C64-Command-Modern-*-Linux-x64.deb
sudo apt install ./Cyberpunk-C64-Command-Modern-*-Linux-x64.deb
```

`apt` holt FFmpeg und die übrigen Bibliotheken aus den Paketquellen. Wenn die Firewall `ufw` vorhanden ist, gibt das Paket die Ports für Gerätesuche, Livebild und Weltradio frei, und zwar nur für private Netze. Eine neue Version installierst du genauso über die alte. Mit `sudo apt remove cyberpunk-c64-command` entfernst du die App samt Freigaben. [BUILD.md](../BUILD.md#linux-x64-und-neonkern) nennt die Ports im Einzelnen.

### Updates unter Neonkern

![Der C64-Ladebildschirm von Neonkern lädt eine Version der App](../.github/images/de-neonkern-update.png)

Neonkern bringt die App mit. Gibt es eine neue Version, erscheint auf dem Schreibtisch der Knopf **Update**. Schließe die App und klicke darauf. Der Ladebildschirm zeigt die Versionen auf GitHub und die Pakete auf deinem USB-Stick oder im Download-Ordner. Wähle eine aus und klicke auf **Laden**. Bei einem Download von GitHub vergleicht Neonkern die Prüfsumme, bevor es das Paket installiert. Eine ältere Version kannst du auf demselben Weg zurückholen. In der App öffnet **Hilfe → Nach Updates suchen** denselben Ladebildschirm.

## Datenschutz und Netzwerk

- **Installationszähler** ist standardmäßig aus. Nur wenn du „Meine Installation mitzählen“ aktivierst, darf die App eine Installation melden und beim Öffnen von „Über die App“ den gemeinsamen Stand abrufen. Den Schalter findest du im Einrichtungsassistenten unter „Startansicht“ und später unter **Einstellungen → Verbindung**. Auch bestehende Profile starten ohne vorherige Einwilligung mit ausgeschaltetem Zähler.
- Die verpackte App sendet pro Profil eine leere HTTPS-Anfrage ohne Benutzer- oder Gerätekennung. Cloudflare sieht bei der Meldung und beim Abruf technisch die IP-Adresse. Nach einer fehlgeschlagenen Meldung kann die App beim nächsten Start mit Zustimmung erneut versuchen, sie zu senden. Die Entscheidung und die erfolgreiche Meldung speichert die App getrennt im lokalen Profil. Ausschalten verhindert weitere Zähleranfragen. Eine bereits gezählte Installation bleibt im Gesamtwert.
- **Weltradio** verbindet sich beim Abspielen oder Prüfen eines Senders mit dessen Streamanbieter. Die Update-Suche fragt bei GitHub nach passenden Releases. Unter Windows und macOS geschieht das bei jedem Start. Ausschalten kannst du es unter **Einstellungen → Hilfe**. Neonkern sieht ebenfalls von selbst nach neuen Versionen. Das kannst du in seinen Einstellungen unter „C64 Command“ ausschalten. Externe Links zu Projektseiten oder Bibliotheken öffnen sich auf deine Aktion hin.
- **C64 Ultimate** und App kommunizieren über dein lokales Netzwerk. Für die Gerätesuche verwendet die App lokale Netzwerkabfragen. HTTP und FTP übertragen Daten unverschlüsselt. Verwende ein vertrauenswürdiges LAN und gib keine Ultimate-Ports im Internet frei.

## English summary

Cyberpunk C64 Command Modern manages disk images and controls your C64 Ultimate over a local network.  
You can use the disk workbench offline on Apple Silicon Macs, Windows x64 and Linux x64 PCs.  
This beta has an unsigned Windows installer pending native testing and a Mac app without notarization. The Linux package has been tested on a laptop running Neonkern. On Ubuntu 24.04, only installation and startup have been tested so far.  
On Linux, run `sudo apt install ./Cyberpunk-*.deb` in your download folder. Neonkern downloads and installs updates in its C64-style loader.  
On Windows and macOS, the app checks GitHub for a new version when it starts. Click the red **Update** button to load and install it. You can turn the check off under Settings → Help.  
Check the SHA-256 value before opening a package. If it matches and you see “Windows protected your PC”, click **More info**, then **Run anyway**. [Apple explains how to open a verified download](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac).  
Installation reporting and count retrieval are off by default. Change your choice under Settings → Connection.  
Cloudflare receives your IP address when you opt in. Radio streams and update checks connect to external services.

## Mitmachen

Melde reproduzierbare Fehler über [GitHub Issues](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/issues). Die [Projektadresse](../src/contact.json) erreichst du auch über „Feedback per E-Mail“ im Infofenster. Für Codebeiträge gibt es [Hinweise zur Mitarbeit](../CONTRIBUTING.md). Bitte melde [Sicherheitsprobleme vertraulich](../SECURITY.md).

## Lizenz

Die GPL räumt keine Rechte am Namen „Cyberpunk C64 Command“, am Logo oder am Porträt ein, daher sollten Forks einen eigenen Namen führen.

Der Programmcode steht unter [GPL-2.0-or-later](../LICENSE). Für die C64-Schrift und das Porträt von Breadbin Runner gelten eigene Bedingungen. Das Porträt ist von der GPL ausgenommen und nicht zur Wiederverwendung freigegeben. Einzelheiten stehen in den [Lizenzhinweisen](../THIRD-PARTY-NOTICES.md) und im [Quellenverzeichnis](../assets/originals/SOURCES.txt).

## Livebild und Ultimate Control

Verbinde den C64 Ultimate per LAN mit dem Router. Öffne mit **⌘5** die Gerätesteuerung und klicke auf **Livebild**. Die Übertragung startet direkt. Über die Leiste erreichst du Standbild, PNG, Videoaufnahme, Live-Tastatur und Disk Flip. Der Tonpuffer beträgt 145 ms. Bei eingeschaltetem Ton gleicht die App das Bild an die Wiedergabe an.

Der Live-Ton behält seinen Wiedergabepuffer von 145 ms. Cyberpunk ordnet verspätete Audiopakete ein und überbrückt einzelne Lücken mit den benachbarten Audiodaten. Bei längeren Lücken blendet die App kurz aus und wieder ein. Verlorene Originaldaten lassen sich dadurch nicht zurückholen.

Bei Firmware 1.2.1 prüft die App den LAN-Anschluss. Die Prüfung läuft ohne Terminalfenster und endet automatisch. Der direkte Start lässt das C64-WLAN und das Ultimate-Menü unverändert. Scheitert er, kannst du vor **Erneut versuchen** die WLAN-Pause wählen. Das Menü hält ein laufendes Programm vorübergehend an. Die App schaltet nur zuvor aktives WLAN wieder ein und prüft die Verbindung.

Bei einer unterbrochenen Rückstellung verbinde den Computer über LAN erneut mit demselben Ultimate. **Ja** erlaubt der App, das WLAN zu prüfen und bei Bedarf einzuschalten. **Später** belässt den Vermerk im lokalen App-Profil. Der LAN-Start bleibt verfügbar. Ist die bisherige WLAN-Adresse unerreichbar, wähle den Ultimate über seine LAN-Verbindung. Ohne LAN kannst du am Gerät **WiFi Network Setup → Enable** wählen. Die [Gerätecheckliste](TEST-MIT-GERAET.md) erklärt die Prüfungen im Detail.

In **Ultimate Control** kannst du CPU-Takt, REU-Größe und SID-Einstellungen ändern. Sichere den REU-Inhalt vor einem Größenwechsel. **Ausgangswerte** stellt die Einstellungen wieder her. Verlorene REU-Daten lassen sich damit nicht zurückholen.

## Intelligent Disk Flip im Livebild

1. Stelle unter **Disk Flip** (⌘3) ein Set zusammen. Wähle das passende Laufwerk und kontrolliere, dass die eingelegte Diskette im Set erkannt wird.
2. Öffne **Gerät steuern → Livebild → Disk Flip**. **Manuell** ist bei jedem Start aktiv. **Assistent** zeigt den Vorschlag an. Vergleiche beide Seiten und wähle **Einlegen**, **Andere wählen** oder **Ignorieren**.
3. **Automatisch** gilt nach Bestätigung nur für dieses Set in der laufenden Sitzung. Lass das Fenster im Vordergrund. Die App prüft vier aufeinanderfolgende Treffer, Gerät, Menü, Laufwerk und Ziel. Sie legt Medien schreibgeschützt ein und prüft das Ergebnis. Automatische Tastendrücke für SPACE oder RETURN erfordern eine eigene Freigabe. **Manuell** beendet die Erkennung jederzeit.

**Concert** benötigt keine zusätzliche Taste. Für die erprobte PAL-Ausgabe verwende die drei Dateien `Concert - Side 1.d64` bis `Concert - Side 3.d64` aus demselben Ultimate-Ordner. Die App prüft die bewegten Hinweise „TURN DISK“ und „NEXT DISK“ zusammen mit der aktuellen Seite. Der Text „NEXT DISK“ allein oder die Reihenfolge im Set genügt nicht für die Automatik.

Bei unbekannten Schriften kannst du mit **Bildmuster lernen** einen markanten Bildbereich samt Nummer einer Diskette zuordnen. Das lokale Muster dient als Vorschlag. Bei fehlenden, widersprüchlichen oder unsicheren Angaben wechsle manuell. Speicherdisketten bleiben von der Automatik ausgenommen.

## Command OS auf dem C64

Verbinde den Ultimate in Modern, öffne mit **⌘5** „Gerät steuern“ und wähle **Command OS starten**. Nach der Bestätigung läuft die Oberfläche auf dem C64. Alternativ kannst du `command-os.prg` aus den Release-Dateien im Ultimate-Dateibrowser über **Run** starten. Über **Laufendes OS verbinden** koppelst du eine bereits laufende Sitzung an Modern.

| Taste auf dem C64 | Funktion |
| --- | --- |
| **1** | Disk-Katalog. **D** wechselt zwischen den IEC-Adressen 8 und 9. Die Ziffer vor einem PRG wählt es zum Start aus. **J** bestätigt den Wechsel. |
| **2** | Notizblock mit 12 Zeilen. **F3** speichert auf der gewählten Diskette unter einem neuen Namen, **F5** lädt eine Notiz. |
| **3** | Modern Link. **1–4** öffnen Dateimanager, Disk-Werkstatt, Weltradio oder Gerätesteuerung in der Hauptapp. |
| **4** | Musikstudio. **1** öffnet Weltradio, **2** öffnet PCM/REU. |
| **G** / **Q** | Im Hauptmenü die Sprache wechseln oder nach Bestätigung zu BASIC zurückkehren. |

Bei der Auswahl im Modern Link kannst du die physische C64-Tastatur oder die Live-Tastatur der App verwenden. Die Live-Tastatur schließt sich, damit du das gewählte Werkzeug bedienen kannst. Bei einem offenen Bestätigungsdialog oder einem ausgeschalteten Modul zeigt der C64 den nächsten Schritt an.

**F7** führt im Musikstudio eine Ebene zurück, aus den übrigen Werkzeugen ins OS-Hauptmenü. Der Katalog startet geschlossene PRG-Dateien mit BASIC-Einstieg bei `$0801`. Notizen liegen bis zum Speichern im RAM und erscheinen auf Diskette als SEQ-Dateien mit dem Präfix `N.`. Für den Link müssen Modern und der Netzwerkdienst *Web Remote Control* am Ultimate laufen. Die Kopplung verwendet den gespeicherten Gerätezugang. [Ultimate REST API](https://1541u-documentation.readthedocs.io/en/latest/api/api_calls.html)

### Weltradio aus Command OS

Mit aktivem Modern Link öffnet **4 → 1** die Senderwahl. Die App liest die Geräteeinstellungen beim Öffnen neu ein. Sind Änderungen nötig, erscheint **Radioprofil aktivieren** in der Live-Tastatur, unter Command OS und im Livebild. Prüfe vor dem Klick die aufgeführten Werte. Eine Änderung der REU-Größe kann Daten löschen.

Mit **RETURN** oder **1–4** startest du einen Sender. Während der Wiedergabe wechseln **←** und **→** jeweils einen Sender. Die **Leertaste** stoppt die Wiedergabe und hält das Profil für die nächste Auswahl aktiv. **F7** führt ins Musikstudio, **P** zum PCM/REU-Player. Beim Verlassen des Radios, beim Trennen des Modern Link und beim Beenden der App werden die vorübergehend geänderten Einstellungen zurückgestellt. Der frühere REU-Inhalt lässt sich dabei nicht wiederherstellen.

### Musikstudio direkt vom Computer starten

**PCM-Direktstart:** Öffne eine WAV unter **⌘8 → PCM/REU-Studio** und wähle **In Command OS abspielen**. Nach **Q** im Player erscheint **Ausschnitt aus Modern**. Bereite die nächste Auswahl am Computer vor, drücke am C64 einmal **Return** und starte sie bei **Bereit** mit der **Leertaste**.

Auf dem C64 tragen das OS-Hauptmenü und das Musikstudio eigene Sprite-Schriftzüge. Im Weltradio zeigt eine Weltkarte das gewählte Land. Der PCM/REU-Player zeigt die Wellenform des geladenen Ausschnitts unter einer gezeichneten Skyline. Am farbigen Zeitlineal lässt sich ablesen, wie weit die Wiedergabe fortgeschritten ist.

Unter **⌘5 → Gerät steuern → Command OS** öffnet **Musikstudio auf dem C64 öffnen** das gemeinsame C64-Programm direkt im Musikstudio. Bestätige den Start, wenn ein anderes Programm läuft. Bei einer gekoppelten Sitzung im OS-Hauptmenü öffnet dieselbe Schaltfläche das Studio direkt in dieser Sitzung. Deine Notiz bleibt im RAM. Öffne die **Live-Tastatur** am Gerätefoto. Beim Wechsel zwischen Senderwahl, Empfang, PCM/REU und Studiomenü bleibt sie geöffnet. **Esc** beendet die Live-Eingabe am Computer.

* **Weltradio (1)** – Mit den Cursortasten links/rechts das Land wechseln, mit **1–4** einen Sender starten. **S** öffnet die Einstellungen für Klangprofil, App-Adresse, Sprache und Licht. **RETURN** führt von dort zum gewählten Sender zurück. Während des Empfangs wechselt links/rechts den Sender. **P** und **J** beenden den Empfang und öffnen PCM/REU. Modern stellt den Radiodienst bereit und übermittelt seine Adresse. Am Ultimate müssen das Command Interface und die Einstellungen für Radiowiedergabe aktiv sein. Die Einstellungen lassen sich im Weltradio der App unter „Radioprofil“ prüfen.
* **PCM/REU (2)** – Du kannst PCM/REU am C64 auch mit leerer REU öffnen. Bei verbundenem Modern Link wartet der C64 auf deine Auswahl. In „Gerät steuern“ öffnet sich dafür der PCM-Editor am Computer. Bei geöffneter Live-Tastatur wählst du die WAV-Datei oder das Audioprojekt direkt dort. Den Editor erreichst du auch mit **⌘8**. Sobald der Ausschnitt vorbereitet ist, erscheinen Name, Abtastrate und Dauer am C64. **In die C64-REU laden** am Computer oder **Return** am C64 überträgt den Ausschnitt in die laufende Sitzung. Während des Ladens zeigt der C64 den Fortschritt in Prozent. Nach Prüfung der Sample-Kennung erscheinen „Upload 100%“ und „Bereit“. **Leertaste** öffnet den grafischen PCM/REU-Originalplayer und startet den Ausschnitt. Im Player pausiert die **Leertaste** oder setzt die Wiedergabe fort, **S** stoppt, **R** startet neu und **L** schaltet die Wiederholung um. **G** wechselt die Sprache. **F7** oder **Q** beendet den Player und führt zur Sample-Auswahl zurück. **W** öffnet das Radio. Bei laufender Wiedergabe mit **J** bestätigen. Für das Laden müssen das Ultimate DMA Service, die REU und der Ultimate-Sampler eingerichtet sein.

Unter **⌘5 → Gerät steuern → Command OS → Programmatic-Licht im Musikstudio** kannst du Gehäuse und Tastatur deines C64 Ultimate getrennt einschalten. Das Studiomenü leuchtet violett, Laden und Puffern gelb, die laufende PCM-Wiedergabe helltürkis und der Radioempfang grün. Modern stellt beim Verlassen den zuvor gewählten Modus wieder her. Für Musiklicht wähle am Ultimate für die gewünschten Zonen **SID Music**. Startest du in Modern einen passenden SID-Titel, liest der für das Licht gewählte UltiSID dessen Noten mit. Bei Stereo-Titeln wie „Stereotest“ von Lasse Öörni spielen die beiden ARMSIDs an getrennten Adressen (hier `$D400` und `$D500`). Das Gehäuse folgt über **UltiSID1-A** dem ersten ARMSID, die Tastatur über **UltiSID2-A** dem zweiten. Modern liest die zweite Adresse aus dem jeweiligen Titel und stellt beim nächsten Programmstart die vorherigen Adressen und Lichtquellen wieder her.

## Verbindung einrichten

Öffne **Einstellungen → Verbindung**. Aktiviere den Ultimate, wähle ein gefundenes Gerät oder gib seine Adresse ein. Falls der Ultimate ein Netzwerkpasswort verlangt, trage es ein und wähle **Speichern & verbinden**. Die beiden Statusanzeigen gehören zur gespeicherten Adresse. Unter **Passwörter und FTP-Zugang** kannst du ein eigenes FTP-Passwort setzen. Unter **Diagnose und Zurücksetzen** findest du den Verbindungsbericht und das Zurücksetzen der Zugangsdaten.

## Bedienung

Wähle unter **Dateien** (⌘2) auf dem Ultimate eine D64-, D71- oder D81-Datei aus. Über der Liste zeigen die **Diskoperationen** den Dateinamen. Dort kannst du das Verzeichnis ansehen, die Disk zu **Disk Flip** hinzufügen oder **Laufwerk A** bzw. **B** als Ziel wählen. **Einlegen** in der Dateizeile lässt den C64 weiterlaufen. **Einlegen & Reset** startet ihn nach deiner Bestätigung neu. Ungespeicherte Daten können dabei verloren gehen. **Laufwerk A auswerfen** betrifft immer A, auch wenn B als Ziel gewählt ist.

Unter **Dateien** (⌘2) den Zielordner auf dem Ultimate öffnen. **Ordner hochladen** öffnet die Ordnerauswahl. Alternativ einen oder mehrere Ordner aus Finder, Explorer oder Dateimanager auf **Auf Ultimate hochladen** ziehen. In der Vorschau Gerät, Zielpfad und Dateien prüfen und **Übertragung starten** wählen. Unterordner mit Dateien bleiben erhalten. Leere Ordner entfallen.

In der **Transferzentrale** (⌘7) kannst du das Upload-Ziel wählen und ebenfalls **Ordner hochladen** verwenden. Große Uploads laufen weiter, solange Daten übertragen werden. Nach einem Abbruch kann am Ziel eine unvollständige Datei liegen. Wähle **Datei ersetzen** nur, wenn du diese Datei vollständig neu übertragen möchtest.

Mit **Minifenster** verkleinerst du die Transferzentrale auf zwei Zeilen für Uploads und Downloads. Der Zähler zeigt erledigte und insgesamt eingereihte Aufträge. Der Balken gilt für die aktuelle Datei. Ist die Größe unbekannt, siehst du die bereits übertragenen Bytes.

Die kleine Uhr neben der Geschwindigkeit zeigt die geschätzte Restzeit der aktuellen Datei in Minuten und Sekunden, ab einer Stunde auch in Stunden. Die Uhr erscheint, sobald Dateigröße und Geschwindigkeit bekannt sind, und verschwindet nach der Übertragung. Die Zeit im Speicherdialog zählt weder für die Geschwindigkeit noch für die Restzeit.

In der aktiven Zeile pausierst du mit **Ⅱ** und setzt mit **▶** fort. Der Fortschritt bleibt während der Pause sichtbar. Bei kurzen Pausen bleibt der Datenstrom offen. Nach etwa 1,5 Sekunden schließt die App die FTP-Verbindung für diesen Auftrag und verbindet sich erst beim Fortsetzen wieder.

Während **Setze fort…** prüft die App den bereits übertragenen Teil. Der FTP-Server des Ultimate kann eine Datei nur vom Anfang an übertragen. Bei Uploads sendet die App den geprüften Anfang deshalb erneut. Bei Downloads vergleicht sie die bereits gespeicherten Bytes und schreibt nur den Rest. Der Balken läuft weiter, sobald neue Daten hinzukommen. Geschwindigkeit und Restzeit werden dann neu gemessen. Eine veränderte Teildatei stoppt den Auftrag. Du kannst beim Prüfen weiterhin abbrechen.

Das **rote ×** bricht nur den aktuellen Auftrag ab, auch wenn er pausiert ist. Die übrigen Aufträge bleiben in der Warteschlange und laufen der Reihe nach weiter. Nach einem abgebrochenen Upload kann auf dem Ultimate eine unvollständige Datei bleiben.

Ziehe das Fenster am Griff links an eine freie Stelle. Ein Klick auf den Dateinamen oder **Esc** holt die Transferzentrale zurück. Auch dort kannst du einen pausierten Auftrag fortsetzen. Bei einer erforderlichen Auswahl öffnet sich das Hauptfenster automatisch.

Mit **Downloads am Ultimate auswählen** öffnest du die Dateiliste im Downloadmodus. Über **Transferzentrale** kommst du direkt zur Warteschlange zurück. Der Filter ändert nur die angezeigten Einträge. Die Summen und **Alle Übertragungen abbrechen** gelten für die gesamte Warteschlange. Wenn kein Eintrag passt, setzt **Alle anzeigen** den Filter zurück. Bei unbekannter Gesamtgröße siehst du die bereits übertragenen Bytes.

Beim Öffnen baut sich das Foto des transparenten C64 in 16 Bildstreifen auf. Escape überspringt die Animation. Unter Einstellungen → Darstellung → Startanimation ansehen lässt sie sich erneut abspielen. „Bewegung reduzieren“ und die entsprechende Einstellung des Betriebssystems gelten auch beim Start.

Beim ersten Start kannst du das Startdeck sofort lokal öffnen. Die geführte Einrichtung bietet Sprache, Animationen, Gerät und Startansicht an. Auf der letzten Seite lassen sich alle vier Entscheidungen einzeln ändern. „Ohne Gerät fortfahren“ richtet die lokale Nutzung ein. Über Einstellungen → Hilfe → Einrichtungsassistent öffnen erreichst du direkt die Übersicht des bestehenden Profils.

Im Blauen Studio stehen fünf Arbeitsbereiche oben im Fenster. Unter „Werkzeuge“ öffnen sich die weiteren Module. Über Darstellung → Themeeditor kannst du zur Nachtkonsole, zur Hellen Diskettenwerkstatt oder zum Design Neonkern wechseln sowie Farben, Schrift, Dichte und Modulreihenfolge anpassen. Die „Werkzeugübersicht“ zeigt ihre Funktionen als Galerie. Im Datei-Inspektor stehen Vorschau und passende Aktionen zur Auswahl bereit. In „Gerät steuern“ sind Ultimate-Menü und Live-Tastatur direkt am Gerätefoto erreichbar. Die sechs Sondertasten und die vollständige C64-Tastatur verwenden dieselbe Live-Verbindung. Escape beendet die Eingabe.

Unter dem Betriebssystem Neonkern ist das gleichnamige Design voreingestellt. Es übernimmt Akzentfarbe und Scanlines aus den Einstellungen des Systems und folgt jeder Änderung sofort.

Öffne ein Disk-Image in der Disk-Werkstatt und wähle „Disk-Analyse“ → „Verzeichnis“. Die Vorschau liest die Originalzeichen aus dem Image und zeichnet sie im 40-Spalten-Raster des C64. So setzen sich auch die Grafikzeichen mehrerer Dateinamen zur Directory-Art zusammen.

Das PCM/REU-Studio erzeugt das C64-Programm passend zum gewählten Ausschnitt. Der Player zeigt Wellenform, Spielzeit und die aktuelle Funktion der Leertaste. Im Weltradio am C64 wählst du mit den Ziffern 1 bis 4 einen Sender aus dem angezeigten Land. Während des Empfangs wechseln Links und Rechts direkt zum Nachbarsender. Beim bestätigten Start am Ultimate richtet Modern das temporäre Profil für die Wiedergabe und die gewählte Lichtreaktion ein. Beim Stoppen stellt Modern die vorherigen Werte wieder her.

Neue PCM- und Weltradio-PRGs starten in der Sprache von Modern. Im PCM-Player und in der Senderwahl schaltet **G** zwischen Deutsch und Englisch um. Während des Radioempfangs folgt die Anzeige einem Sprachwechsel in Modern.

Mit ⌘5 öffnest du „Gerät steuern“. Die JiffyDOS-Zeile erkennt passende Original-ROMs auf dem Ultimate. Über „Einrichten …“ kannst du dein gekauftes Paket oder einzelne ROM-Dateien hinzufügen. Bestätige den Neustart, um für die Gerätesitzung umzuschalten.

Im PCM/REU-Studio kann „Musikreaktive Beleuchtung“ beim Direktstart ein temporäres Profil für Gehäuse und Tastatur anwenden. Beim Stopp oder am Sample-Ende stellt Modern die bisherigen Werte wieder her.

Die [Designbeschreibung](DESIGN.md) erläutert die vier Oberflächen und die gemeinsamen Bedienelemente.

## Disk-Werkstatt und Verzeichnis-Designer

Öffne im Verzeichnis-Designer eine Kopie von [NIGHT-SHIFT.d64](../NIGHT-SHIFT.d64). Wähle eine Vorlage oder übernimm das Layout einer anderen Diskette. Die Signatur **BREADBIN** kannst du ändern. Der Serienmodus beginnt mit 01 A, 01 B, 02 A und 02 B. Speichere das Ergebnis zunächst unter einem neuen Dateinamen.

Öffne unter **Werkzeuge → Disk-Werkstatt → Verzeichnis-Designer** ein vorhandenes Image oder wähle **Neue D64**. Bei einer neuen Diskette kannst du erst die Vorlage auswählen und später unter **Disk-Inhalt** die Dateien hinzufügen. Die Werkstatt aktualisiert die gewählte Standardvorlage beim Hinzufügen und verschiebt ihre Signatur ans Ende.

- **Vorlagen** enthält zehn Motive. Jedes ersetzt die bisherigen Dekozeilen der Arbeitskopie. Das Archiv trennt Dateitypen, die Spielesammlung nummeriert PRGs. Signatur und Seite sind frei wählbar. **Ohne Deko** entfernt erkannte Dekozeilen.
- **Design übernehmen …** öffnet die Quelle für das Design. Öffne zuerst die Zieldiskette und wähle dann eine D64, D71 oder D81 als Quelle. Die Werkstatt übernimmt die PETSCII-Zeichen der erkannten Dekozeilen und ihre Position zwischen den Dateien. Diskettenname, ID und Dateien stammen weiter von der Zieldiskette.
- **Als Vorlage speichern …** legt das aktuelle Design lokal unter **Meine Vorlagen** ab. Das funktioniert auch mit einer schreibgeschützten Quelle. Die Vorlage enthält keine Programmdateien.
- **Zeilen und Logo** bearbeitet vorhandene Motive. Ziehe Zeilen an ihrer Nummer oder verwende die Pfeiltasten mit Alt. Über **Logo (4 Zeilen)** legst du eine Zeichenfläche an. Wähle ein PETSCII-Zeichen zum Malen oder den Radierer zum Löschen. Mit **Zeile** kannst du das Logo erweitern. **Text ändern** setzt eine ganze Dekozeile. Zum Umbenennen wählst du eine Datei aus. Der Designer erhält die Reihenfolge des Startprogramms vor den weiteren PRGs.
- **Serie** erzeugt ein ZIP mit gestalteten D64-Kopien. Die Reihenfolge folgt den Dateinamen mit numerischer Sortierung. Die Standardfolge ist 01 A, 01 B, 02 A, 02 B. Alternativ zählt jedes Image einzeln. Die Nummer steht in der Fußzeile und im Dateinamen. Eine ungültige oder zu volle Diskette stoppt den Export vor dem Download.

Mit **Vorher** und **Nachher** vergleichst du das geöffnete Original mit der aktuellen Arbeitskopie. Für Änderungen im Designer stehen bis zu 50 Schritte zum Rückgängigmachen zur Verfügung. Änderungen unter **Disk-Inhalt** oder aus dem **Sammelkorb** beginnen einen neuen Verlauf. **Original sichern** speichert den Zustand beim Öffnen, **Kopie speichern …** die bearbeitete Diskette.

Der Designer schreibt ausschließlich D64. Er erkennt geschlossene DEL-Einträge mit null Blöcken, unbenutzten Zusatzfeldern und einem Verweis auf 0/0 oder den Diskettenkopf. Grafiken in echten Dateinamen, gesperrte Einträge und andere Sonderformate übernimmt er nicht als Deko. Einträge mit unklarer Belegung können die Bearbeitung sperren. Bei Spezialladern können Namen, ID und Positionen wichtig sein. Teste die Kopie vor dem Ersetzen deines Originals. Das Dateiformat orientiert sich an [Tabelle 5.3 im Commodore 1541 User’s Guide](https://www.commodore-128.org/Library/Commodore%208%20Bit%20%20Hardware%20Manuals/Disk%20Drives/1541_Users_Guide.pdf#page=32).

## Aus dem Quellstand bauen

Die [Build-Anleitung](../BUILD.md) beschreibt die separat benötigten FFmpeg-Dateien. Installiere die Entwicklungsabhängigkeiten mit `npm ci`. `npm start` öffnet die Entwicklungsfassung. Auf einem Mac erzeugt `npm run package:mac` das lokal ad-hoc signierte ZIP im Ordner `release/v4.0.0-beta.3`. Die Versionsnummer kommt aus `package.json`.

`npm test` prüft die Anwendungslogik. `npm run check` prüft den erzeugten Renderer. Für die Bedienprüfungen mit `npm run test:browser` muss Playwright Chromium installiert sein. Alternativ kann `CHROMIUM_PATH` auf die ausführbare Chromium-Datei zeigen.

Für den Neubau von Command OS mit cc65 V2.19 dient `node scripts/build-command-os.cjs`. Der Schalter `--check` vergleicht das Ergebnis mit dem ausgelieferten PRG. Mit installiertem py65 1.2 prüft `python3 test/music-studio-emulator.py` den Direktstart, den Wechsel im laufenden OS und die Samplersteuerung.

Das native Weltradio-PRG lässt sich mit cc65 V2.19 über `node scripts/build-radio-c64.cjs` aus dem C-Quelltext und der Senderliste bauen. `node scripts/build-radio-c64.cjs --check` vergleicht den Neubau mit der mitgelieferten Datei. Mit installiertem py65 1.2 prüft `python3 test/world-radio-emulator.py` den kompilierten C64-Client.

Die Hinweise zu Bildern, Software und Lizenzen stehen in [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

### Weltradio-Senderkatalog

Unter **Weltradio → Sender entdecken** lassen sich einzelne Sender vorhören und übernehmen, ganze Pakete hinzufügen oder direkte HTTP(S)-Audiostreams prüfen. Der Mac speichert die Auswahl im Anwendungsordner unter `Weltradio/senderkatalog.json`. Das Musikstudio übernimmt sie beim nächsten Öffnen des Weltradios. Am C64 blättern die Cursortasten horizontal durch die Seiten. Mit 1 bis 4 startet ein Sender. Favoriten stehen am Anfang.

Eigene Pakete werden als JSON importiert. Eine feste ID erhält den bisherigen Senderplatz, Favoriten und die Lichtfarbe bei einer neuen Streamadresse. Länder werden als zweistelliger Code oder als INT für internationale Angebote angegeben. Beispiel mit einem Sender aus dem Nord-Paket:

```json
{"stations":[{"id":"bremen-zwei","name":"Bremen Zwei","country":"DE","genre":"Album / Folk","url":"https://icecast.radiobremen.de/rb/bremenzwei/live/mp3/128/stream.mp3"}]}
```

### Sprache und Übersetzungen

Eigennamen und etablierte Szene-Fachbegriffe wie Startdeck, Disk Flip, SID, REU, PCM, D64 und Ultimate bleiben erhalten. Bedienelemente, Hinweise, Fehler, Status und Bereichsnamen folgen der gewählten Sprache. Benutzerdaten wie selbst vergebene Szenennamen werden nicht übersetzt. Neue Texte gehören in `src/i18n/de.txt` (englischer Schlüssel, deutsche Übersetzung) oder als zweisprachiger Eintrag nach `src/i18n/pairs.json`; der Build erzeugt daraus den Katalog. `node scripts/add-i18n-pair.cjs "Deutsch" "English"` legt ein Paar an und gibt den Aufruf für die Oberfläche aus. Ein Test meldet fehlende und nicht verwendete Paare.
