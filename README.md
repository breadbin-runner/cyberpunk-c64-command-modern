<h1 align="center"><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset=".github/images/modern.png">
  <img src=".github/images/modern-animated.png" width="100%" alt="Cyberpunk C64 Command Modern">
</picture></h1>

<p align="center">
  <strong>Community Edition 4.0 Beta 2</strong><br>
  Windows x64 &nbsp;·&nbsp; macOS (Apple silicon) &nbsp;·&nbsp; Linux x64
</p>

<p align="center">
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-4.0.0-beta.2-Windows-x64-Setup.exe"><img src=".github/images/system-windows.png" width="256" alt="Download: Windows x64, Setup (.exe)"></a>
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-macOS-Apple-Silicon.dmg"><img src=".github/images/system-macos.png" width="256" alt="Download: macOS, Apple silicon (.dmg)"></a>
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-Linux-x64.deb"><img src=".github/images/system-linux.png" width="256" alt="Download: Linux x64, Ubuntu 24.04+ (.deb)"></a>
</p>

<p align="center">
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/tag/v4.0.0-beta.2"><strong>Download 4.0 Beta 2</strong></a> &nbsp; / &nbsp;
  <a href="#deutsch"><strong>Deutsch</strong></a> &nbsp; / &nbsp;
  <a href="#english"><strong>English</strong></a> &nbsp; / &nbsp;
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/issues">Feedback</a>
</p>

<p align="center">
  <a href="docs/pdf/Anleitung-Cyberpunk-C64-Command-DE.pdf"><strong>Deutsche Anleitung (PDF)</strong></a> &nbsp;·&nbsp;
  <a href="docs/pdf/Manual-Cyberpunk-C64-Command-EN.pdf"><strong>English user guide (PDF)</strong></a>
</p>

[Quellcode starten](#vom-quellcode-zur-laufenden-app) · [Code verstehen](docs/CODE.md) · [Pakete bauen](BUILD.md) · [English quick start](#english-quick-start)

## Deutsch

Mit **Cyberpunk C64 Command Modern** steuerst du deinen C64 Ultimate unter Windows, macOS oder Linux. Stelle eine Diskette zusammen, wechsle beim Spielen die Seite oder höre Weltradio direkt am C64. Mit **Command OS** kannst du sogar vom C64 aus die App bedienen. Auch ohne angeschlossenes Gerät kannst du Verzeichnisse gestalten, SIDs hören und Samples schneiden.

[**Anleitung herunterladen**](docs/pdf/Anleitung-Cyberpunk-C64-Command-DE.pdf?raw=true) · PDF, 24 Seiten · Livebild und Aufnahme ab Seite 13, Live-Tastatur auf Seite 17.

**Zehn Arbeitsbereiche im Überblick** · Bilder zum Vergrößern anklicken<br>
[Startdeck](#startdeck-und-werkzeuge) · [Dateien und Transfers](#dateien-und-transferzentrale) · [Disketten](#disk-werkstatt-und-disk-flip) · [Gerät steuern](#gerät-steuern)<br>
[Livebild und Command OS](#livebild-und-command-os) · [SID und Licht](#sid-musik-und-lichtstudio) · [PCM und Weltradio](#pcmreu-studio-und-weltradio) · [Tastenkürzel](#einstellungen-und-tastenkürzel)

**Windows, macOS und Linux** · [Installieren](#installieren) · [Linux und Neonkern](#linux-und-neonkern) · [Drei Systeme im Vergleich](#drei-systeme-im-vergleich)

### Installieren

| System | Download | So geht es |
| --- | --- | --- |
| **Windows** x64 | [Setup&nbsp;(.exe)](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-4.0.0-beta.2-Windows-x64-Setup.exe) | Schließe die App und starte das Setup. Eine vorhandene Beta 1 wird dabei aktualisiert. Meldet Windows „Der Computer wurde durch Windows geschützt“, klicke auf **Weitere Informationen** und dann auf **Trotzdem ausführen**. |
| **macOS** Apple silicon | [Abbild&nbsp;(.dmg)](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-macOS-Apple-Silicon.dmg) | Schließe die App, öffne die DMG und ziehe die App in **Programme**. |
| **Linux** x64 ab Ubuntu 24.04 | [Paket&nbsp;(.deb)](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-Linux-x64.deb) | Öffne ein Terminal im Download-Ordner und gib `sudo apt install ./Cyberpunk-*.deb` ein. |
| **[Neonkern](https://github.com/breadbin-runner/neonkern)** | eingebaut | Klicke auf dem Schreibtisch auf **C64 Command**. |

Vergleiche die Datei vor dem Öffnen mit [SHA256SUMS.txt](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/SHA256SUMS.txt). Alle Schritte und Sicherheitshinweise findest du in der Bedienungsanleitung für [Windows](docs/BEDIENUNG.md#installation-unter-windows), [macOS](docs/BEDIENUNG.md#installation-auf-dem-mac) und [Linux](docs/BEDIENUNG.md#installation-unter-linux).

### Startdeck und Werkzeuge

Zieh eine Datei aufs **Startdeck** oder wähle sie direkt auf dem Ultimate. Bei einer Diskette kannst du zuerst das Verzeichnis ansehen, ein Laufwerk auswählen und dann **Einlegen & starten** drücken. Das Startdeck erkennt unter anderem D64, D71, D81, PRG, CRT, SID und MOD.

<p align="center">
  <a href=".github/images/de-start.png"><img src=".github/images/de-start.png" width="341" alt="Startdeck mit NIGHT-SHIFT.d64 und der Laufwerkswahl"></a>
  <a href=".github/images/de-tools.png"><img src=".github/images/de-tools.png" width="435" alt="Sieben Werkzeuge mit den zugehörigen Tastenkürzeln"></a>
</p>

**Erster Start mit dem C64 Ultimate.** Verbinde Computer und Ultimate mit demselben lokalen Netzwerk. Öffne **Einstellungen → Verbindung**, wähle den Ultimate und klicke auf **Speichern & verbinden**. Im Beispiel lädt der C64 das Programm `START` von `NIGHT-SHIFT.d64` und begrüßt dich mit <code>HALLO&nbsp;BREADBIN!</code>

### Dateien und Transferzentrale

Unter **Dateien** durchsuchst du Dateinamen und Pfade auf dem Ultimate. Filtere die Treffer nach Dateityp und speichere oft genutzte Ordner als Favoriten. Bei einem Disk-Image kannst du das Verzeichnis lesen, die Diskette in Laufwerk A oder B einlegen oder sie direkt zu **Disk Flip** hinzufügen. Unter Windows kannst du D64-, D71-, D81- und UE2-Dateien auch aus einem geöffneten ZIP-Ordner im Explorer in die Dateiliste ziehen.

<p align="center">
  <a href=".github/images/de-files.png"><img src=".github/images/de-files.png" width="388" alt="Dateimanager mit den Aktionen für die ausgewählte Diskette"></a>
  <a href=".github/images/de-transfers.png"><img src=".github/images/de-transfers.png" width="388" alt="Vier Disketten der Serie Cyber City in der Transferzentrale"></a>
</p>

In der **Transferzentrale** siehst du auch bei einem ganzen Ordner, welche Dateien schon angekommen sind. Du kannst einzelne Übertragungen anhalten, fortsetzen oder abbrechen. Im **Minifenster** siehst du beide Übertragungsrichtungen, die Geschwindigkeit und die geschätzte Restzeit. Ein Klick auf den Dateinamen holt die große Ansicht zurück.

<p align="center">
  <a href=".github/images/de-mini.png"><img src=".github/images/de-mini.png" width="448" alt="Minifenster mit Fortschritt und Restzeit für die zweite Diskette"></a>
</p>

### Disk-Werkstatt und Disk Flip

**Eine eigene Diskette zusammenstellen.** Sammle Programme im **Sammelkorb**, wähle **Neue D64** und füge die Dateien ein. Unter **Disk-Inhalt** kannst du Einträge umbenennen, löschen und nach PRG, SEQ, USR, REL oder DEL filtern.

**Das Verzeichnis gestalten.** Im Verzeichnis-Designer stehen zehn Vorlagen zur Auswahl. Zeichne dein Logo mit PETSCII-Zeichen, ändere die Signatur oder übernimm das Layout einer anderen Diskette. Vergleiche **Vorher** und **Nachher** in der C64-Vorschau und wähle **Kopie speichern …**. Für eine ganze Sammlung nummeriert der Serienmodus die Seiten mit `01 A`, `01 B`, `02 A`, `02 B` und so weiter.

<p align="center">
  <a href=".github/images/de-disk.png"><img src=".github/images/de-disk.png" width="388" alt="Der Verzeichnis-Designer zeigt das PETSCII-Motiv Cyber City"></a>
  <a href=".github/images/de-flip.png"><img src=".github/images/de-flip.png" width="388" alt="Disk Flip mit eingelegter Seite A und ausgewählter Seite B an der Commodore 1541"></a>
</p>

**„INSERT DISK 2“** erscheint mitten im Spiel? In **Disk Flip** kannst du vor dem Spiel bis zu 32 Disketten im Format D64, D71 oder D81 zu einem Set zusammenstellen. Wähle die nächste Seite und drücke **Auswahl einlegen**. Das Spiel läuft ohne Reset weiter. Du kannst dein Set lokal sichern oder als `.c64set` exportieren.

**Intelligent Disk Flip** startet im Livebild immer im manuellen Modus. Der Assistent kann erkannte Wechselhinweise einer Seite zuordnen. Bei ungewöhnlichen Schriften kannst du ein Bildmuster anlernen. Die Automatik gibst du für das aktuelle Set und die laufende Sitzung frei. Sie legt Medien schreibgeschützt ein und lässt Speicherdisketten aus.

### Gerät steuern

Öffne das **Ultimate-Menü**, prüfe die Laufwerke oder halte den C64 kurz an. Mit **Strg + K** unter Windows und Linux oder **⌘ + K** auf dem Mac öffnest du die **Live-Tastatur**. Tippe auf deiner Computertastatur oder klicke auf C64-Tasten wie RUN/STOP und RESTORE. **Esc** beendet die Eingabe.

<p align="center">
  <a href=".github/images/de-control.png"><img src=".github/images/de-control.png" width="388" alt="Gerätesteuerung mit Command OS, Systemfunktionen und Laufwerken"></a>
  <a href=".github/images/de-keyboard.png"><img src=".github/images/de-keyboard.png" width="388" alt="Live-Tastatur des transparenten C64 mit blauer Beleuchtung und roten Funktionstasten"></a>
</p>

In **Ultimate Control** stellst du CPU-Takt, Speichererweiterung (REU) und SID-Mixer ein. Probiere ein Profil wie **Demo** oder **GEOS** oder speichere deine eigene Kombination. Für **JiffyDOS** kannst du deine eigenen Original-ROMs einrichten.

<p align="center">
  <a href=".github/images/de-cpu.png"><img src=".github/images/de-cpu.png" width="692" alt="Ultimate Control mit CPU-Takt, REU und SID-Konfiguration"></a>
</p>

**Vor einem Wechsel der REU-Größe** solltest du den Inhalt sichern. Das Zurückstellen der Größe bringt verlorene Daten nicht zurück.

### Livebild und Command OS

Verbinde den Ultimate per LAN mit dem Router und öffne **Gerät steuern → Livebild**. Du kannst das Bild mit Ton verfolgen, ein Standbild als PNG sichern oder ein Video aufnehmen. Mit Firmware 1.2.1 prüft die App den LAN-Anschluss. Das WLAN des C64 bleibt standardmäßig eingeschaltet.

<p align="center">
  <a href=".github/images/de-live.png"><img src=".github/images/de-live.png" width="388" alt="Das Hauptmenü von Command OS im Livebild"></a>
  <a href=".github/images/de-studio.png"><img src=".github/images/de-studio.png" width="388" alt="Das C64-Musikstudio mit Weltradio und PCM/REU-Player"></a>
</p>

Wähle **Command OS starten**. Jetzt bedienst du die Werkzeuge direkt am C64. Über **Modern Link** öffnest du vom C64 aus die passenden Fenster auf dem Computer.

| C64-Taste | Was du damit öffnest |
| --- | --- |
| **1** | Im Disk-Katalog wechselt **D** zwischen Laufwerk 8 und 9. Gib die Nummer eines PRG ein, um es zu starten. |
| **2** | Der Notizblock hat zwölf Zeilen. **F3** speichert eine Notiz auf Diskette, **F5** lädt sie wieder. |
| **3** | Mit den Tasten **1–4** öffnest du in Modern Link den Dateimanager, die Disk-Werkstatt, das Weltradio oder die Gerätesteuerung. |
| **4** | Im Musikstudio öffnest du mit **1** das Weltradio und mit **2** den PCM/REU-Player. |

Mit **F7** gehst du zurück. Im Hauptmenü wechselt **G** die Sprache und **Q** führt nach Bestätigung zu BASIC.

### SID-Musik und Lichtstudio

Zieh eigene `.sid`-Dateien in **SID-Musik** oder wähle den entpackten Ordner deiner **High Voltage SID Collection**. Suche nach Titel oder Komponist, wechsle zwischen den Subtunes und höre sie am Computer oder auf dem Ultimate. Weise einem Titel eine Szene wie **Cyberpunk** zu oder verwende ein eigenes Bild.

<p align="center">
  <a href=".github/images/de-sid.png"><img src=".github/images/de-sid.png" width="359" alt="Eigene SID-Datei mit der Szene Cyberpunk und Wahl des Wiedergabegeräts"></a>
  <a href=".github/images/de-lights.png"><img src=".github/images/de-lights.png" width="417" alt="Lichtvorschau mit grünem Gehäuse und blauer Tastatur"></a>
</p>

Im **Lichtstudio** stellst du Farbe und Helligkeit für Gehäuse und Tastatur getrennt ein. Drei Bänke mit je zehn Lichtszenen kombinieren beide Zonen. Damit das Licht auf die Musik reagiert, wähle **SID-Musik** und ordne der Beleuchtung den passenden SID zu.

Im **C64-Musikstudio** wechselst du mit **B** zwischen den Lichtmodi **Stereo** und **Bass/Höhen**. Beim Verlassen des Studios kehrt die vorherige Beleuchtung zurück.

### PCM/REU-Studio und Weltradio

Im **PCM/REU-Studio** grenzt du den gewünschten Ausschnitt einer WAV-Datei mit den beiden Markern ein. Hör dir die Vorschau an, wähle die Abtastrate und speichere das Projekt als `.pcmstudio`. Du kannst den Ausschnitt als PCM, WAV oder REU-Abbild exportieren oder mit **In Command OS abspielen** an den C64 übergeben. Die Vorschau und der 8-Bit-PCM-Export sind mono. Im C64-Musikstudio nutzen Stereo-WAVs zwei Samplerkanäle.

<p align="center">
  <a href=".github/images/de-pcm.png"><img src=".github/images/de-pcm.png" width="388" alt="Markierter Ausschnitt der Wellenform von Harbour.wav im PCM/REU-Studio"></a>
  <a href=".github/images/de-radio.png"><img src=".github/images/de-radio.png" width="388" alt="Weltradio mit Radio Hamburg als Favorit und Farbauswahl für das C64-Musikstudio"></a>
</p>

**Weltradio** startet mit 20 Sendern aus fünf Ländern. Filtere nach Land, markiere Favoriten mit dem Stern oder ergänze eigene Stream-Adressen. Wähle den Computer oder den Ultimate als Ausgabe. Für das C64-Musikstudio kannst du jedem Sender eine Lichtfarbe geben.

Am C64 öffnest du mit **4 → 1** die Senderwahl. Mit den Tasten **1–4** startest du einen Sender des gewählten Landes. Während des Empfangs wechseln **←** und **→** den Sender, die **Leertaste** stoppt die Wiedergabe. Die Desktop-App bleibt dafür geöffnet.

### Einstellungen und Tastenkürzel

Unter **Einstellungen → Darstellung** wählst du die Sprache, die Startansicht und die Animationen. Im **Themeeditor** kannst du fertige Vorlagen ausprobieren und Farben, Schrift, Abstände und Modulreihenfolge anpassen. Die Bilder zeigen die Nachtkonsole und die helle Diskettenwerkstatt, das Design [Neonkern](#linux-und-neonkern) folgt im nächsten Abschnitt. Unter **Zeichensatz** kannst du auch eine eigene Schrift laden.

<p align="center">
  <a href=".github/images/de-night.png"><img src=".github/images/de-night.png" width="388" alt="Startdeck in der Nachtkonsole mit seitlicher Navigation"></a>
  <a href=".github/images/de-paper.png"><img src=".github/images/de-paper.png" width="388" alt="Disk-Werkstatt im hellen Design mit der Vorlage Mixtape"></a>
</p>

Halte unter Windows und Linux **Strg** oder auf dem Mac **⌘** gedrückt und drücke die passende Taste. Wenn du unter **Module** einen Bereich ausschaltest, bleiben alle anderen Kürzel gleich.

| Taste | Bereich |
| --- | --- |
| **1** | [Startdeck](#startdeck-und-werkzeuge) |
| **2** | [Dateien](#dateien-und-transferzentrale) |
| **3** | [Disk Flip](#disk-werkstatt-und-disk-flip) |
| **4** | [SID-Musik](#sid-musik-und-lichtstudio) |
| **5** | [Gerät steuern](#gerät-steuern) |
| **6** | [Disk-Werkstatt](#disk-werkstatt-und-disk-flip) |
| **7** | [Transferzentrale](#dateien-und-transferzentrale) |
| **8** | [PCM/REU-Studio](#pcmreu-studio-und-weltradio) |
| **9** | [Weltradio](#pcmreu-studio-und-weltradio) |
| **K** | [Live-Tastatur](#gerät-steuern) |

Das **Lichtstudio** erreichst du über **Werkzeuge**. Unter **Einstellungen → Hilfe** findest du die Handbücher auf Deutsch und Englisch und weitere Tastenkürzel.

### Linux und Neonkern

Unter Linux sind alle zehn Arbeitsbereiche dabei. Das Paket läuft auf 64-Bit-PCs ab Ubuntu 24.04. Es bringt FFmpeg aus den Paketquellen mit und gibt in der Firewall `ufw` die Ports für Gerätesuche, Livebild und Weltradio frei, und zwar nur für dein Heimnetz.

**[Neonkern](https://github.com/breadbin-runner/neonkern)** ist ein kompaktes Linux, in dem die App schon eingebaut ist und genauso aussieht wie das System. Du kannst es vom USB-Stick starten und ausprobieren, ohne etwas zu installieren. Wählst du dort eine andere Akzentfarbe, färbt sich die laufende App sofort mit um. Zur Wahl stehen Cyan, Magenta, Gelb, Grün und Violett.

<p align="center">
  <a href=".github/images/de-neonkern.png"><picture>
    <source media="(prefers-reduced-motion: reduce)" srcset=".github/images/de-neonkern.png">
    <img src=".github/images/de-neonkern-colors.png" width="780" alt="Neonkern mit C64 Command auf dem Schreibtisch, nacheinander in Cyan, Magenta, Gelb, Grün und Violett">
  </picture></a>
</p>

**Updates wie am C64.** Gibt es eine neue Version, erscheint auf dem Schreibtisch der Knopf **Update**. Der Ladebildschirm zeigt die Versionen wie ein Diskettenverzeichnis. Er lädt die gewählte von GitHub, vergleicht die Prüfsumme und installiert sie. Du kannst auch ein Paket vom USB-Stick laden oder zu einer älteren Version zurückkehren.

<p align="center">
  <a href=".github/images/de-neonkern-live.png"><img src=".github/images/de-neonkern-live.png" width="388" alt="Livebild mit Command OS im Design Neonkern"></a>
  <a href=".github/images/de-neonkern-update.png"><img src=".github/images/de-neonkern-update.png" width="388" alt="Der C64-Ladebildschirm von Neonkern lädt eine Version der App"></a>
</p>

**C64-Modus.** Auf Wunsch startet Neonkern die App nach dem Anmelden im Vollbild. Den Schalter findest du in den Einstellungen von Neonkern unter **C64 Command**.

Unter Windows, macOS und anderen Linux-Systemen wählst du das Design **Neonkern** im Themeeditor.

### Drei Systeme im Vergleich

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| **Arbeitsbereiche** | alle zehn | alle zehn | alle zehn |
| **Updates** | Ab der Ausgabe nach Beta 2 meldet der rote Knopf **Update** eine neue Version. Ein C64-Ladebildschirm lädt, prüft und installiert sie. | Ab der Ausgabe nach Beta 2 meldet der rote Knopf **Update** eine neue Version. Ein C64-Ladebildschirm lädt, prüft und installiert sie. | **Neonkern** meldet eine neue Version von selbst, lädt, prüft und installiert sie. Auch eine ältere holst du so zurück. Auf anderen Linux-Systemen öffnet die App die Download-Seite. |
| **Design Neonkern** | im Themeeditor | im Themeeditor | In **Neonkern** voreingestellt, mit den fünf Farben des Systems. Auf anderen Linux-Systemen im Themeeditor. |
| **Start im Vollbild nach dem Anmelden** | – | – | in **Neonkern** mit dem C64-Modus |
| **Disketten aus einem offenen ZIP ziehen** | ja, aus dem Explorer | – | – |
| **Stand der Beta** | unsigniert, auf einem Notebook mit Windows 11 geprüft | lokal signiert, nicht notarisiert, auf einem Mac mit Apple-Chip geprüft | auf einem Notebook mit Neonkern geprüft |

<details>
<summary><strong>Beta, Datenschutz und Hinweise zu den Bildern</strong></summary>

Die Community Edition ist kostenlos. Für den Programmcode gilt GPL-2.0-or-later. Das Windows-Setup ist unsigniert. Installation, Verbindung, Livebild, Aufnahme und Deinstallation sind auf einem Notebook mit Windows 11 geprüft. Die Mac-App ist nicht von Apple notarisiert. Die Linux-Version ist auf einem Notebook mit Neonkern geprüft. Unter Ubuntu 24.04 sind bisher Installation und Programmstart geprüft.

Der Installationszähler ist standardmäßig ausgeschaltet. Unter **Einstellungen → Verbindung** kannst du ihn aktivieren oder wieder ausschalten. Cloudflare sieht deine IP-Adresse, wenn die App eine Installation meldet oder den Zählerstand abruft. Das Weltradio verbindet sich mit den jeweiligen Streamanbietern.

Die Bilder stammen aus der App mit einer simulierten Geräteverbindung und Beispieldaten. Die Bilder von Neonkern zeigen das System in einer Vorschau. Command OS und das Musikstudio laufen in der Vorschau im C64-Emulator. Die angezeigten Übertragungsraten und Bildfrequenzen sind keine Messwerte echter Hardware.

</details>

[Fehler melden](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/issues/new/choose) · [Hilfe](SUPPORT.md) · [Zum Anfang](#deutsch) · [English ↓](#english)

---

## English

**Cyberpunk C64 Command Modern** lets you control your C64 Ultimate from Windows, macOS or Linux. Build a disk, switch sides mid-game or listen to internet radio on your C64. With **Command OS** you can even control the desktop app from the C64 keyboard. You can design disk directories, listen to SIDs and edit samples even when your C64 is offline.

[**Download the user guide**](docs/pdf/Manual-Cyberpunk-C64-Command-EN.pdf?raw=true) · PDF, 24 pages · Live video and recording start on page 13. The live keyboard is on page 17.

**Explore all ten workspaces** · Select any screenshot to enlarge it<br>
[Launch deck](#launch-deck-and-tools) · [Files and transfers](#files-and-transfers) · [Disks](#disk-workbench-and-disk-flip) · [Device control](#device-control)<br>
[Live video and Command OS](#live-video-and-command-os) · [SID and lighting](#sid-music-and-light-studio) · [PCM and radio](#pcmreu-studio-and-world-radio) · [Shortcuts](#settings-and-keyboard-shortcuts)

**Windows, macOS and Linux** · [Install](#install) · [Linux and Neonkern](#linux-and-neonkern) · [Three systems compared](#three-systems-compared)

### Install

| System | Download | What to do |
| --- | --- | --- |
| **Windows** x64 | [Installer&nbsp;(.exe)](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-4.0.0-beta.2-Windows-x64-Setup.exe) | Close the app and run the installer. It updates an existing Beta 1. If you see “Windows protected your PC”, click **More info**, then **Run anyway**. |
| **macOS** Apple silicon | [Disk&nbsp;image&nbsp;(.dmg)](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-macOS-Apple-Silicon.dmg) | Close the app, open the disk image and drag the app into **Applications**. |
| **Linux** x64, Ubuntu 24.04 or later | [Package&nbsp;(.deb)](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-Linux-x64.deb) | Open a terminal in your download folder and run `sudo apt install ./Cyberpunk-*.deb`. |
| **[Neonkern](https://github.com/breadbin-runner/neonkern)** | built in | Click **C64 Command** on the desktop. |

Check the file against [SHA256SUMS.txt](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/SHA256SUMS.txt) before you open it. The [user guide](docs/pdf/Manual-Cyberpunk-C64-Command-EN.pdf) covers installation on each system.

### Launch deck and tools

Drop a file onto the **Launch deck** or pick one from the Ultimate. For disk images, you can check the directory and select a drive before choosing **Mount and start**. Supported formats include D64, D71, D81, PRG, CRT, SID and MOD.

<p align="center">
  <a href=".github/images/en-start.png"><img src=".github/images/en-start.png" width="341" alt="Launch deck with NIGHT-SHIFT.d64 and drive selection"></a>
  <a href=".github/images/en-tools.png"><img src=".github/images/en-tools.png" width="435" alt="Tools menu with seven workspaces and their shortcuts"></a>
</p>

**First run with a C64 Ultimate.** Connect your computer and the Ultimate to the same local network. Open **Settings → Connection**, select your device and choose **Save & connect**. In this example, the C64 loads `START` from `NIGHT-SHIFT.d64` and greets you with <code>HALLO&nbsp;BREADBIN!</code>

### Files and transfers

**Files** searches file names and paths on your Ultimate. Filter results by file type and save frequently used folders as favorites. Select a disk image to inspect its directory, mount it in drive A or B, or add it directly to **Disk Flip**. On Windows, drag D64, D71, D81 and UE2 files straight from an open ZIP folder in File Explorer into the file list.

<p align="center">
  <a href=".github/images/en-files.png"><img src=".github/images/en-files.png" width="388" alt="File manager with available actions for the selected disk"></a>
  <a href=".github/images/en-transfers.png"><img src=".github/images/en-transfers.png" width="388" alt="Four Cyber City disks in the transfer queue"></a>
</p>

**Transfers** shows which files have arrived and which are still waiting, even when you move a whole folder. Pause, resume or cancel individual jobs. The **Mini window** keeps both transfer directions, speed and time remaining in view. Click a file name to return to the queue.

<p align="center">
  <a href=".github/images/en-mini.png"><img src=".github/images/en-mini.png" width="448" alt="Mini window with progress and time remaining for the second disk"></a>
</p>

### Disk workbench and Disk Flip

**Build a disk.** Gather programs in the **Collection basket**, choose **New D64** and insert the files. You can rename or delete entries and filter by PRG, SEQ, USR, REL or DEL.

**Design a directory.** Pick one of ten templates in the Directory designer. Draw a PETSCII logo, change the signature or copy a design from another disk. Compare **Before** and **After** in the preview and choose **Save a copy…**. For a collection, **Disk series** can label the sides `01 A`, `01 B`, `02 A`, `02 B` and so on.

<p align="center">
  <a href=".github/images/en-disk.png"><img src=".github/images/en-disk.png" width="388" alt="Directory designer showing the Cyber City PETSCII artwork"></a>
  <a href=".github/images/en-flip.png"><img src=".github/images/en-flip.png" width="388" alt="Disk Flip with side A mounted and side B selected on a Commodore 1541"></a>
</p>

**“INSERT DISK 2”** in the middle of a game? Before you play, arrange up to 32 D64, D71 or D81 images in a **Disk Flip** set. When prompted, select the next side and choose **Insert selected**. The C64 keeps running. Save your set locally or export it as a `.c64set` file.

**Intelligent Disk Flip** starts in manual mode every time you open Live video. The assistant can suggest a disk when it recognizes a prompt. You can teach it a screen pattern for unusual lettering. Automatic switching needs your approval for the current set and session. It mounts disks read-only and skips save disks.

### Device control

Open the **Ultimate menu**, check the drives or pause the C64. Press **Ctrl + K** on Windows and Linux or **⌘ + K** on a Mac to bring up the **Live keyboard**. Type on your computer keyboard or click C64 keys such as RUN/STOP and RESTORE. Press **Esc** to end input.

<p align="center">
  <a href=".github/images/en-control.png"><img src=".github/images/en-control.png" width="388" alt="Device control with Command OS, system controls and drives"></a>
  <a href=".github/images/en-keyboard.png"><img src=".github/images/en-keyboard.png" width="388" alt="Live keyboard with a transparent C64, blue lighting and red function keys"></a>
</p>

In **Ultimate Control**, adjust CPU speed, RAM expansion (REU) size and the SID mixer. Try a profile such as **Demo** or **GEOS**, or save your own settings. You can also set up **JiffyDOS** using your own original ROMs.

<p align="center">
  <a href=".github/images/en-cpu.png"><img src=".github/images/en-cpu.png" width="692" alt="Ultimate Control showing CPU speed, REU size and SID configuration"></a>
</p>

**Back up the REU contents before resizing it.** Restoring the previous size cannot recover lost data.

### Live video and Command OS

Connect the Ultimate to your router with an Ethernet cable and choose **Device control → Live video**. Watch the C64 screen with sound, save a still as a PNG or record a video. With firmware 1.2.1, the app checks the LAN connection. Wi-Fi stays on by default.

<p align="center">
  <a href=".github/images/en-live.png"><img src=".github/images/en-live.png" width="388" alt="Command OS main menu in Live video"></a>
  <a href=".github/images/en-studio.png"><img src=".github/images/en-studio.png" width="388" alt="C64 Music Studio with World radio and the PCM/REU player"></a>
</p>

Choose **Start Command OS** to use the tools on the C64 itself. **Modern Link** also lets you control the desktop app from the C64 keyboard.

| C64 key | What it opens |
| --- | --- |
| **1** | In the disk directory, **D** switches between drives 8 and 9. Select a PRG by number to run it. |
| **2** | The notepad holds twelve lines. **F3** saves a note to disk and **F5** loads it again. |
| **3** | In Modern Link, keys **1–4** open Files, Disk workbench, World radio or Device control on your computer. |
| **4** | In Music Studio, press **1** for World radio or **2** for the PCM/REU player. |

Press **F7** to go back. In the main menu, **G** changes the language and **Q** returns to BASIC after confirmation.

### SID Music and Light studio

Drop your own `.sid` files into **SID Music** or select your unpacked **High Voltage SID Collection** folder. Search by title or composer, switch between subtunes and listen on your computer or the Ultimate. Assign a scene such as **Cyberpunk** to a track or use your own image.

<p align="center">
  <a href=".github/images/en-sid.png"><img src=".github/images/en-sid.png" width="359" alt="A local SID file with the Cyberpunk scene and playback device options"></a>
  <a href=".github/images/en-lights.png"><img src=".github/images/en-lights.png" width="417" alt="Lighting preview with a green case and blue keyboard"></a>
</p>

In the **Light studio**, set color and brightness separately for the case and keyboard. Three banks of ten lighting scenes combine both zones. For lighting that follows the music, choose **SID Music** on the Ultimate and select the SID that should drive the lights.

In **C64 Music Studio**, press **B** to switch between **Stereo** and **Bass/Treble** lighting. Your previous lighting returns when you leave the studio.

### PCM/REU studio and World radio

Use the two markers in the **PCM/REU studio** to select part of a WAV file. Preview the clip, choose a sample rate and save the project as a `.pcmstudio` file. Export PCM, WAV or a REU image, or choose **Play in Command OS** to send the selection to your C64. Preview and 8-bit PCM export are mono. C64 Music Studio plays stereo WAV files through two sampler channels.

<p align="center">
  <a href=".github/images/en-pcm.png"><img src=".github/images/en-pcm.png" width="388" alt="A selection in the Harbour.wav waveform in the PCM/REU studio"></a>
  <a href=".github/images/en-radio.png"><img src=".github/images/en-radio.png" width="388" alt="World radio with Radio Hamburg marked as a favorite and C64 Music Studio lighting options"></a>
</p>

**World radio** starts with 20 stations from five countries. Filter by country, star your favorites or add your own stream URLs. Listen on your computer or the Ultimate. You can save a lighting color for each station in the C64 Music Studio.

On the C64, press **4 → 1** to choose a station. Press **1–4** to play a station from the selected country. During playback, **←** and **→** change stations and **Space** stops playback. Keep the desktop app open while listening.

### Settings and keyboard shortcuts

Choose the language, startup view and animation preferences under **Settings → Appearance**. Try the ready-made presets in the **Theme editor** and customize colors, fonts, spacing and module order. The screenshots show the Night console and Light disk workshop themes. The [Neonkern](#linux-and-neonkern) theme follows in the next section. You can also load your own font.

<p align="center">
  <a href=".github/images/en-night.png"><img src=".github/images/en-night.png" width="388" alt="Launch deck in the Night console theme with sidebar navigation"></a>
  <a href=".github/images/en-paper.png"><img src=".github/images/en-paper.png" width="388" alt="Disk workbench in a light theme with the Mixtape template"></a>
</p>

Hold **Ctrl** on Windows and Linux or **⌘** on a Mac and press the corresponding key. Turning off a workspace under **Modules** leaves the other shortcuts in place.

| Key | Workspace |
| --- | --- |
| **1** | [Launch deck](#launch-deck-and-tools) |
| **2** | [Files](#files-and-transfers) |
| **3** | [Disk Flip](#disk-workbench-and-disk-flip) |
| **4** | [SID Music](#sid-music-and-light-studio) |
| **5** | [Device control](#device-control) |
| **6** | [Disk workbench](#disk-workbench-and-disk-flip) |
| **7** | [Transfers](#files-and-transfers) |
| **8** | [PCM/REU studio](#pcmreu-studio-and-world-radio) |
| **9** | [World radio](#pcmreu-studio-and-world-radio) |
| **K** | [Live keyboard](#device-control) |

Open **Light studio** from **Tools**. Under **Settings → Help** you’ll find English and German manuals and more keyboard shortcuts.

### Linux and Neonkern

All ten workspaces are available on Linux. The package runs on 64-bit PCs with Ubuntu 24.04 or later. It installs FFmpeg from your distribution and opens the ports for device discovery, live video and World radio in the `ufw` firewall, limited to private networks.

**[Neonkern](https://github.com/breadbin-runner/neonkern)** is a compact Linux system with the app built in and styled to match. You can start it from a USB stick and try it out without installing anything. Pick another accent color in Neonkern and the running app changes with it. Choose from cyan, magenta, yellow, green and violet.

<p align="center">
  <a href=".github/images/en-neonkern.png"><picture>
    <source media="(prefers-reduced-motion: reduce)" srcset=".github/images/en-neonkern.png">
    <img src=".github/images/en-neonkern-colors.png" width="780" alt="Neonkern desktop with C64 Command, shown in cyan, magenta, yellow, green and violet">
  </picture></a>
</p>

**Updates, C64 style.** When a new version is out, an **Update** button appears on the desktop. The loader lists the available versions like a disk directory. It downloads your choice from GitHub, verifies the checksum and installs it. You can also load a package from a USB drive or go back to an older version.

<p align="center">
  <a href=".github/images/en-neonkern-live.png"><img src=".github/images/en-neonkern-live.png" width="388" alt="Live video with Command OS in the Neonkern theme"></a>
  <a href=".github/images/en-neonkern-update.png"><img src=".github/images/en-neonkern-update.png" width="388" alt="The C64-style loader in Neonkern downloading a version of the app"></a>
</p>

**C64 mode.** Neonkern can start the app full screen as soon as you log in. Turn it on under **C64 Command** in the Neonkern settings.

On Windows, macOS and other Linux systems, choose the **Neonkern** theme in the Theme editor.

### Three systems compared

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| **Workspaces** | all ten | all ten | all ten |
| **Updates** | Starting with the release after Beta 2, a red **Update** button tells you about a new version. A C64-style loader downloads, verifies and installs it. | Starting with the release after Beta 2, a red **Update** button tells you about a new version. A C64-style loader downloads, verifies and installs it. | **Neonkern** tells you about a new version, then downloads, verifies and installs it. You can go back to an older one the same way. On other Linux systems, the app opens the download page. |
| **Neonkern theme** | in the Theme editor | in the Theme editor | Default in **Neonkern**, with all five system colors. On other Linux systems, choose it in the Theme editor. |
| **Full screen after login** | – | – | with C64 mode in **Neonkern** |
| **Drag disks out of an open ZIP** | yes, from File Explorer | – | – |
| **Beta status** | unsigned, tested on a Windows 11 laptop | locally signed, not notarized, tested on an Apple silicon Mac | tested on a laptop running Neonkern |

<details>
<summary><strong>Beta notes, privacy and screenshots</strong></summary>

The Community Edition is free. The application code is licensed under GPL-2.0-or-later. The Windows installer is unsigned. Installation, connection, Live video, recording and uninstalling have been tested on a Windows 11 laptop. Apple has not notarized the Mac app. The Linux version has been tested on a laptop running Neonkern. On Ubuntu 24.04, only installation and startup have been tested so far.

The installation counter is off by default. Change your preference under **Settings → Connection**. Cloudflare sees your IP address when the app reports an installation or retrieves the count. World radio connects to the selected stream providers.

The screenshots use a simulated device connection and sample data. The Neonkern pictures show the system in a preview. Command OS and Music Studio run in a C64 emulator for this preview. Transfer speeds and frame rates shown here are illustrative.

</details>

[Report a bug](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/issues/new/choose) · [Support](SUPPORT.md) · [Back to English](#english) · [Deutsch ↑](#deutsch)

---

<p align="center"><strong>Breadbin Runner</strong> &nbsp;·&nbsp; Cyberpunk C64 Command Modern &nbsp;·&nbsp; Community Edition</p>

---

## Vom Quellcode zur laufenden App

Installiere Node.js 24 mit npm 11. Entpacke das Projekt, öffne ein Terminal im Ordner mit `package.json` und führe diese zwei Befehle aus. Unter Windows kannst du die Eingabeaufforderung verwenden.

```sh
npm ci
npm start
```

Der erste Befehl installiert die festgelegten Paketversionen. Der zweite baut die Oberfläche und öffnet die App. Beim ersten Start lädt Electron bei Bedarf seine Laufzeit herunter. Die Entwicklungsfassung verwendet standardmäßig dein vorhandenes App-Profil. Wie du ein getrenntes Testprofil startest, steht in [BUILD.md](BUILD.md).

**Erster Versuch ohne Hardware** · Öffne die Disk-Werkstatt mit **Strg+6** unter Windows und Linux oder **⌘6** auf dem Mac. Ziehe eine Kopie von [NIGHT-SHIFT.d64](NIGHT-SHIFT.d64) hinein und öffne das Verzeichnis. Dafür brauchst du weder einen Ultimate noch FFmpeg.

## Wo fange ich im Code an?

| Was möchtest du tun? | Hier geht es los |
| --- | --- |
| Ein Menü oder ein Tastenkürzel verstehen | [Navigation und Kürzel](src/navigation.cjs) |
| Die Dateisuche nachvollziehen | [Vom Suchfeld bis zur Trefferliste](docs/CODE.md#beispiel-dateisuche) |
| Disketten bearbeiten | [Disk-Werkstatt und Verzeichnis-Designer](src/disks/) |
| Die Fenster und den Programmstart verstehen | [Electron-Hauptprozess](src/main.cjs) und [Schnittstelle zum Fenster](src/preload.cjs) |
| Eine Meldung übersetzen | [Sprachdateien](src/i18n/) |
| Fehler melden oder Änderungen vorschlagen | [Mitmachen](CONTRIBUTING.md) und [Sicherheitsmeldungen](SECURITY.md) |

Die App nutzt auf allen Systemen denselben Quellcode. Die [Übersicht der Ordner](docs/CODE.md) erklärt, wie eine Änderung bis zur laufenden App gelangt.

## Testen und Pakete bauen

```sh
npm test
npm run check
npm run package:source
```

Der letzte Befehl erzeugt ein Quell-ZIP unter `release/v4.0.0-beta.2/`. Für die fertige App benötigst du zusätzlich [FFmpeg und die Werkzeuge deines Systems](BUILD.md). Unter Windows benötigen der Explorer-Import und die LAN-Prüfung beim Livebild die beiden [nativen Helfer](native/binding.gyp).

| Ziel | Vollständiger Build auf dem Zielgerät | Ergebnis |
| --- | --- | --- |
| Windows x64 | [Windows-Build.cmd](Windows-Build.cmd) | App-Ordner, mit NSIS auch Setup r13 |
| Apple Silicon | [Mac-Build.command](Mac-Build.command) | ZIP mit App und beiden Handbüchern |
| Linux x64 | [`npm run package:linux`](BUILD.md#linux-x64-und-neonkern) | Debian-Paket für Neonkern und Systeme ab Ubuntu 24.04 |

Der Windows-Installer ist unsigniert. Was auf einem Windows-PC geprüft ist und was noch fehlt, steht in [WINDOWS-TEST.md](WINDOWS-TEST.md). Die Mac-App wird lokal signiert und ist nicht von Apple notarisiert. Vor dem Bearbeiten eigener Disketten empfiehlt sich eine Kopie.

## Datenschutz und Lizenz

Die Installationszählung ist zunächst ausgeschaltet. Details zu Netzwerkzugriffen und Einwilligung stehen unter [Datenschutz](docs/BEDIENUNG.md#datenschutz-und-netzwerk). Verwende für HTTP und FTP ein vertrauenswürdiges lokales Netz.

Der Programmcode steht unter [GPL-2.0-or-later](LICENSE). Für Schriften, Porträt, Name, Logo und Komponenten Dritter gelten gesonderte [Lizenz- und Quellenhinweise](THIRD-PARTY-NOTICES.md). Dies ist ein Fanprojekt.

## English quick start

Use Node.js 24 and npm 11 on Windows x64, an Apple silicon Mac or Linux x64. Run `npm ci` and `npm start` in the project folder. Open a copy of `NIGHT-SHIFT.d64` in the Disk Workbench with Ctrl+6 or ⌘6. This offline example works without a C64 Ultimate. See the [English manual](docs/pdf/Manual-Cyberpunk-C64-Command-EN.pdf) for device setup.
