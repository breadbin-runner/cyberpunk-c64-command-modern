# Änderungen

## 4.0 Beta 3 für Windows, macOS und Linux

- Updates per Klick unter Windows und macOS. Gibt es eine neue Version, erscheint in der Navigation der rote Knopf **Update**. Ein C64-Ladebildschirm lädt sie von GitHub, vergleicht die Prüfsumme und installiert sie. Einstellungen und eigene Dateien bleiben erhalten. Schlägt etwas fehl, läuft die alte Version weiter.
- Die App sieht unter Windows und macOS beim Start bei GitHub nach einer neuen Version. Das lässt sich unter **Einstellungen → Hilfe** ausschalten.
- Das Fenster „Nach Updates suchen“ bleibt klein und zeigt immer seine Knöpfe. Die Neuerungen öffnest du mit „Versionshinweise öffnen“.
- README, Bedienungsanleitung und Handbücher erklären, wie du das Windows-Setup startest, wenn Windows es anhält.

## 4.0 Beta 2 für Windows, macOS und Linux

- Das Design „Neonkern“ steht jetzt auch unter Windows und macOS im Themeeditor.
- Die Aufnahme bricht unter Windows nicht mehr ab, wenn FFmpeg beim ersten Mal langsam startet.
- Das Livebild startet unter Windows und macOS auch, wenn das WLAN des C64 seit dem Einschalten aus ist oder die App mit seiner WLAN-Adresse verbunden ist. Scheitert der Start, nennt das Fenster den genauen Grund.
- Command OS und das Musikstudio auf dem C64 sprechen auch unter Windows und macOS vom Computer statt vom Mac.
- Das Windows-Setup (Revision 13) installiert auch, wenn du es aus PowerShell 7 startest.
- Electron 44.13.3 bringt Korrekturen aus Chromium und Node.js 24.24.0 mit.
- Auf einem Mac mit Apple-Chip und einem Notebook mit Windows 11 sind Installation, Verbindung, Livebild und Aufnahme geprüft.
- GitHub baut Windows-Setup und Mac-App zu jeder veröffentlichten Version selbst, startet beide zur Probe und hängt sie mit Quell-ZIP, FFmpeg und Prüfsummen an. Das Setup wird vorher auf einem leeren Windows installiert, repariert, über die letzte Ausgabe gelegt und wieder entfernt.
- Setup und DMG lassen sich direkt unter Windows und mit aktuellem Xcode bauen. Die Umlaute im Setup bleiben dabei erhalten.

## 4.0 Beta 1 für Linux x64 und Neonkern

Was auch Windows und macOS betrifft, kam dort mit 4.0 Beta 2.

- Ein Debian-Paket bringt die App auf Neonkern und andere Systeme ab Ubuntu 24.04. Livebild, Aufnahme und Weltradio verwenden das FFmpeg der Distribution.
- Das neue Design „Neonkern“ steht im Themeeditor aller Systeme. Unter Neonkern ist es voreingestellt und folgt der Akzentfarbe des Systems.
- `npm start` öffnet mit Electron 44 wieder das Fenster der App.
- Die Aufnahme bricht unter Windows und Linux nicht mehr ab, wenn FFmpeg beim ersten Mal langsam startet.
- Das Livebild startet auch, wenn das WLAN des C64 seit dem Einschalten aus ist oder die App mit seiner WLAN-Adresse verbunden ist. Scheitert der Start, nennt das Fenster den genauen Grund.
- Unter Neonkern öffnet „Nach Updates suchen“ den Lader des Systems, der neue Versionen holt und installiert. Auf anderen Linux-Systemen öffnet sich die Seite mit den Paketen.
- GitHub baut das Linux-Paket zu jeder veröffentlichten Version selbst, installiert es zur Probe, hängt es an und ergänzt die Prüfsummen.
- Command OS und das Musikstudio auf dem C64 sprechen vom Computer statt vom Mac. Aus „Ausschnitt vom Mac“ wird „Ausschnitt aus Modern“.
- Die README, beide Handbücher und die Bedienungsanleitung beschreiben alle drei Systeme. Neu sind die Karten zum Herunterladen, der Vergleich der Systeme und Bilder von Neonkern.

## 4.0 Beta 1 für macOS und Windows x64

- Auf der Beispieldiskette begrüßt START dich mit „HALLO BREADBIN!“. Die SID-Hörprobe „SID Check“ nutzt ein gleichmäßiges Testgeräusch in zwei Lautstärken.
- Die Signatur im Verzeichnis-Designer und in der Beispieldiskette lautet BREADBIN.
- Der Zähler sendet und liest erst nach persönlicher Zustimmung. Die Einstellung unter Verbindung gilt auch für vorhandene Profile.
- Die Veröffentlichungskontrollen lesen private Suchbegriffe nur aus lokaler Konfiguration.

- Die Oberfläche zeigt 4.0 Beta 1 an. Das Paket trägt die Version 4.0.0-beta.1.
- Der aktuelle Verzeichnis-Designer, die Nachbearbeitung, die Designübernahme und der Serienmodus gehören zum Windows-Teststand.
- Das Setup enthält das neu gebaute Explorer-Modul, FFmpeg, dessen Quellen, Lizenzen und beide Handbücher. Die Windows-Aufnahme schreibt MP4 und übernimmt bei vorhandenem Ton Stereo-Audio.
- Eine lokale Adresstabelle unterstützt die Zuordnung des verbundenen Ultimate unter Windows. Zugangsdaten bleiben außerhalb der Prozessargumente.
- Der Paketbau begrenzt die mitgelieferten Dateien und aktiviert die Integritätsprüfung. Das ZIP-Diagnoseprotokoll lässt Dateinamen, Ziele und Dateihashes weg.
- Entwicklung und explizite Testprofile lösen keine Erststartmeldung aus. Der gemeinsame Zähler bleibt bei Updates profilgebunden.

## 3.24.2 — Infosymbol

- Das „i“ für „Über die App“ hat in der Kopfzeile und der Seitenleiste einen Metallring passend zum Zahnrad.

## 3.24.1 — Einstellungen

- Das Zahnrad in der Navigation und im Einstellungsfenster hat acht ausgeformte Zähne, eine offene Mitte und einen Metallrand in den Farben des gewählten Designs.

## 3.24.0 — Verzeichnis-Designer

- Die Disk-Werkstatt gestaltet neue und bestehende D64-Verzeichnisse mit zehn Vorlagen, eigenen PETSCII-Logos, verschiebbaren Zeilen und C64-Vorschau. Vorher und Nachher, Rückgängig und eine Sicherung des Originals erleichtern den Vergleich.
- **Design übernehmen …** liest Dekozeilen aus D64, D71 und D81. Eigene Vorlagen lassen sich lokal speichern. Serien exportieren nummerierte D64-Kopien als ZIP.
- Neue D64-Images zeigen die DOS-Kennung 2A an der richtigen Position. Im hellen Theme sind Diskettenkopf und Reiter der Werkstatt besser lesbar.

## 3.23.9 — Uploads auf den Ultimate

- Uploads dürfen länger als zwei Minuten dauern. Fortschritt verlängert die Wartezeit. Abbrechen bleibt jederzeit möglich.
- **Ordner hochladen** ist direkt unter **Dateien** und in der **Transferzentrale** erreichbar. Ordner aus dem Finder öffnen vor der Übertragung dieselbe Vorschau mit Ziel und Dateiliste.
- Die Transferzentrale zeigt den aktuellen Zielordner auch dann an, wenn der FTP-Server den Pfad mit einem Schrägstrich abschließt.

## 3.23.8 — Live-Tastatur

- Bei Verbindung über einen gekoppelten Gerätenamen prüft die Live-Tastatur die bekannte Adresse auch nach fünf Sekunden direkt. Dadurch entfällt die regelmäßige Pause beim Tippen und Loslassen.
- Während einer Gerätesuche im Hintergrund bleibt die Tastatur bedienbar. Antwortet der Ultimate nicht mehr an seiner bisherigen Adresse, sucht die App erneut und prüft die Gerätekennung vor dem Senden.

## 3.23.7 — Intelligent Disk Flip

- Im Livebild kann der Assistent Diskettenwechsel erkennen und eine passende Seite vorschlagen. Die Automatik lässt sich pro Set für eine Sitzung freigeben. Manuell bleibt die Voreinstellung.
- Der Assistent erkennt die bewegten Wechselhinweise der PAL-Demo „Concert“. Die Automatik prüft Bildfolge, aktuelle Seite und Zielmedium. Eine Reihenfolge allein löst keinen Wechsel aus.
- Eigene Bildmuster bleiben lokal. Der Auswahlrahmen sitzt auch beim schnellen Wechsel in den Lernmodus an der richtigen Stelle.

## 3.23.6 — Livebild und Bedienung

- In der installierten App lädt ⌘R die Oberfläche nicht mehr neu. Der Knopf zum erneuten Laden bei Startproblemen bleibt verfügbar.
- Im Livebild bleibt der erste Schrägstrich des Aufnahmeordners an der richtigen Stelle. Lange Pfade werden weiterhin links gekürzt.
- Neue WLAN-Vermerke berücksichtigen den Startzeitpunkt des Mac. Eine nach dem Neustart erneut vergebene Prozessnummer blockiert die Rückstellungsfrage nicht mehr.

## 3.23.5 — Live-Ton bei Paketverlust

- Die App wartet bei einer Lücke länger auf verspätete Pakete. Bei vollständigem Empfang bleibt die Verzögerung unverändert.
- Eine einzelne Lücke von rund 4 ms wird aus den benachbarten Stereodaten überblendet. Bei längeren Lücken dämpfen kurze Blenden die Pegelsprünge.
- Auch bei dicht aufeinanderfolgenden Lücken bleiben die dazwischen empfangenen Pakete erhalten. Die Übergabe an die Wiedergabe nimmt größere Datenblöcke auf. Der Tonpuffer bleibt bei 145 ms.
- Die LAN-Prüfung aus 3.23.4 bleibt erhalten. Bei einem Wechsel der WLAN-Adresse wird die aktuelle Antwort des gekoppelten Ultimate geprüft. Das LAN-Ziel muss eindeutig sein.

## 3.23.4 — Livebild, Firmware und Dateizugriff

- Sicherheitsupdates für die ausgelieferte Electron-Laufzeit (44.12.2), basic-ftp (6.2.6) und die Build-Werkzeuge.
- Nach einem DHCP-Wechsel kann die App die frisch bestätigte WLAN-Antwort auch dann zuordnen, wenn macOS noch die alte IP-Adresse führt. Der LAN-Anschluss muss weiterhin eindeutig sein.
- Der LAN-Start lässt auch ein bereits geöffnetes Ultimate-Menü unverändert. Nur die ausdrücklich gewählte WLAN-Pause bedient das Menü.
- Die App merkt sich eine ausstehende WLAN-Rückstellung im Mac-Profil. Nach einem Abbruch bietet sie die Wiederherstellung beim erneuten Verbinden mit demselben Ultimate an. Erst „Ja“ erlaubt die Rückstellung.
- Eine gemeinsame Freigabeliste steuert Livebild, WLAN-Menü, SID-Licht, Studiolicht und JiffyDOS. Bei unbekannter Firmware nennt die App die geprüfte und die gemeldete Version auf Deutsch oder Englisch.
- HVSC akzeptiert nur den gewählten oder aus dem eigenen Index wiederhergestellten Musikordner. Der Index ist auf 50 MiB begrenzt. Ein fehlgeschlagener Speichervorgang lässt den bisherigen Index intakt.
- Die beiden Anfragen des Installationszählers enden nach spätestens fünf Sekunden Wartezeit. Ordnerauswahl und weitere Systemdialoge verwenden den gemeinsamen Sprachkatalog.

## 3.23.3 — Seitenwechsel und Weltradio in Command OS

- Command OS, Musikstudio, Weltradio und PCM/REU bereiten die nächste Ansicht im Hintergrund vor. Die obere Grafik bleibt beim Wechsel vollständig sichtbar. Die Grafik benötigt keinen REU-Speicher.
- Die Senderwahl in Command OS prüft das Radioprofil. Fehlende Einstellungen lassen sich direkt in der Live-Tastatur, im Livebild oder unter Command OS bestätigen. Die App stellt die Werte beim Verlassen des Radios zurück.
- Beim Senderwechsel in der Live-Tastatur sendet jede Pfeiltaste einen einzelnen Tastentipp. Nach dem Aktivieren des Profils bleiben RETURN und Esc bedienbar.

## 3.23.2 — Weltradio und SID-Licht

- Bei einem Start mit „Gerätebeleuchtung beibehalten“ bleibt SID-Licht auch nach einem Druck auf B aus. Der C64 zeigt, wo sich das Licht freigeben lässt. Die Senderwahl bleibt bedienbar.
- Mit freigegebenem SID-Licht funktioniert B weiterhin als Lichtschalter. Im Musikstudio mit aktiver Programmatic-Beleuchtung wechselt B weiterhin die Anzeige.

## 3.23.1 — Livebild ohne Terminalfenster auf dem Mac

- Die LAN-Prüfung läuft bei Bedarf im Hintergrund und endet nach jeder Abfrage. Dafür sind keine zusätzliche Installation und kein Anmeldeobjekt nötig.
- Der Geräteabgleich und die automatische Rückstellung des vorübergehend pausierten C64-WLANs bleiben aktiv.

## 3.23.0 — Livebild und Ultimate Control für den Mac

- Livebild startet beim Öffnen. Standbild, PNG und MP4 mit Stereoton stehen in derselben Ansicht bereit. Die Wiedergabe puffert 145 ms Ton und richtet das Bild nach der Tonuhr aus.
- Bei Firmware 1.2.1 prüft die App die LAN-Verbindung. Eine von der App ausgelöste WLAN-Pause wird beim Beenden zurückgenommen und überprüft.
- Disk Flip und Live-Tastatur bleiben während der Übertragung verfügbar. Medienstart und Disk Flip verwenden den bestätigten Laufwerkszustand.
- Ultimate Control bietet CPU-Takt, REU-Größe und SID-Profile mit Rückstellung der Ausgangswerte.
- Command OS, Musikstudio, PCM/REU und Weltradio erhalten die neuen Ansichten auf Mac und C64.

## 3.22.1 — Nachbesserungen aus dem Live-Test

- Escape schließt den Einrichtungsassistenten auch beim ersten Start. Im Werkzeugmenü kehrt der Fokus zum Auslöser zurück.
- Diskettenstarts und Rückmeldungen zum Einlegen erscheinen in der gewählten Sprache. Disk Flip zeigt bekannte Image- oder Set-Namen und erkennt beide temporären Pfade des Ultimate.
- Das Senderformular im Weltradio verwendet den Lichtschalter der App und zeigt die gewählte JSON-Datei neben „Senderpaket laden…“.
- Die Werkzeugübersicht zeigt die aktivierten Werkzeuge in gleich breiten Kacheln.

## 3.22.0 — Community-Version für Apple Silicon

- Projektkontakt und Installationszähler verwenden die neutralen Projektadressen.
- App-Code, Neon Skyline und Command OS stehen unter GPL-2.0-or-later; die Hinweise dokumentieren separat lizenzierte Bestandteile und das Porträt.
- FFmpeg wurde durch einen schlanken LGPL-Audiobuild mit nachvollziehbarem Quellarchiv ersetzt.
- Neun stabile Bereichskürzel, vollständige Werkzeugübersicht, Escape für Dialoge und korrigierter Offline-Start.
- Die Kopfleiste begrenzt individuell angeordnete Bereiche auf den verfügbaren Platz; weitere Bereiche bleiben im Werkzeugmenü erreichbar.
- Eigene Weltradio-Sender und nachträglich ladbare Zeichensätze; aktualisierte deutsche und englische PDF-Handbücher.
- Der PCM-Direktstart öffnet den grafischen Player in Command OS. Q führt zur Sample-Auswahl, Return lädt den nächsten Mac-Ausschnitt und die Leertaste startet ihn. Die C64-Prozentanzeige erreicht nach geprüfter REU-Kennung 100 %.
