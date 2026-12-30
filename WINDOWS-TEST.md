# Abnahme von Modern 4.0 Beta 3 auf Windows x64

Revision 13. Die automatischen Setup-Tests laufen bei jedem Paketbau auf einem leeren Windows bei GitHub, siehe [BUILD.md](BUILD.md#windows-setup-und-mac-app-auf-github). Auf echter Hardware gilt der folgende Stand.

## Geprüft am 24. Dezember 2026

Notebook mit Windows 11, C64 Ultimate am LAN-Kabel. Zuerst ein Testpaket mit der Versionsnummer von Beta 1.

- Setup per Doppelklick über Beta 1 gelegt („Reparieren“), deutsche Texte mit Umlauten
- Start über Startmenü und Desktop-Verknüpfung, Einstellungen erhalten
- Verbindung und Live-Tastatur
- Livebild mit Stereoton, zweimal gestartet
- Aufnahme als MP4 mit Ton
- Deinstallation abgebrochen und danach ausgeführt, eigenes Video erhalten

| Livebild | Zeit | Empfang FPS | Anzeige FPS | Unvollständig | Bemerkung |
|---|---|---|---|---|---|
| Lauf 1 | 5:04 | 50 | 49 | 68 | gehäuft zwischen Minute 2 und 3 |
| Lauf 2 | 5:02 | 50 | 50 | 50 | bis Minute 4 nur 1, dann ein kurzer Aussetzer, vermutlich das WLAN |

Danach das Testpaket von 4.0 Beta 2 mit Electron 44.13.3.

- Setup, Start über das Startmenü, Version im Infofenster
- Livebild mit Stereoton und Live-Tastatur
- Aufnahme über 2:50 Minuten mit 8506 Bildern bei 50 FPS, ohne Lücke und ohne Aussetzer im Ton

## Updates per Klick, geprüft am 30. Dezember 2026

Testpakete, die sich für eine ältere Version hielten. Ziel war das veröffentlichte Setup von 4.0 Beta 2, auf dem Mac die DMG.

- Notebook mit Windows 11: roter Knopf, Laden abgebrochen, Update geladen und installiert, App von selbst neu gestartet. Der Ladebildschirm passt auch bei verkleinerter App.
- Mac mit Apple-Chip: derselbe Ablauf, Einstellungen erhalten, keine Rückfrage von macOS

Offen ist der Wechsel zwischen zwei Ausgaben, die den roten Knopf beide schon haben. Das geht erst mit der Ausgabe nach Beta 3.

## Noch offen

1. In einer frischen Windows-Testumgebung die SHA-256-Prüfsumme der Setup-Datei mit der beigelegten Datei vergleichen. Die Beta besitzt keine Herausgebersignatur. Sicherheitswarnungen respektieren. Bei einer Sperre die Ursache und den genauen Hinweis dokumentieren.
2. Setup ohne erhöhte Rechte mit und ohne Desktop-Verknüpfung testen. Die Anmeldung und Deinstallation sollen zum aktuellen Benutzer gehören. Das Programm mit einem leeren Testprofil starten. Für wiederholte Prüfungen mit isoliertem Profil verhindert der Startparameter `--user-data-dir` mit einem eigenen Testordner eine Meldung an den Zähler.
3. Im Infofenster Version und Metallring prüfen. Ohne Zustimmung bleibt die Installationszahl ausgeblendet. In einem isolierten Testprofil Zustimmung, Widerruf und Neustart mit simuliertem Zähler prüfen. Den Designer mit einer Kopie von [NIGHT-SHIFT.d64](NIGHT-SHIFT.d64) öffnen. Ein vorhandenes Layout übernehmen, die Signatur BREADBIN und die Serienfolge prüfen, als neue D64 speichern und erneut laden. Die neue Begrüßung „HALLO BREADBIN!“ hat die SHA-256-Prüfsumme der Beispieldiskette bewusst geändert. Nach dem Export muss das Original weiterhin die Prüfsumme `0a0ff579a337ac7c2aec341dd22f9ea537a6daf7dc5d884f6e0bb1ed00dbb2fd` haben.
4. Eine Testdiskette aus einem Explorer-ZIP ziehen und die Vorschau kontrollieren. Für die Firmware-Formate ausschließlich den Importdialog testen. Firmware-Schreibvorgänge sind für diese Prüfung unnötig.
5. Testpasswörter speichern, nach einem Neustart überprüfen und entfernen. Die Windows-Verschlüsselung und eine verweigerte Speicherung prüfen. Das Diagnoseprotokoll darf keine Passwörter, Zielpfade oder Dateinamen enthalten.
6. In einem eigenen Testnetz Verbindung und Trennung mit einem Ultimate, Weltradio, Standbild, PAL- und NTSC-Aufnahme mit und ohne Ton prüfen. Nach einem Abbruch den vorherigen WLAN- und Gerätezustand kontrollieren.
7. Reparatur, Aktualisierung, Abbruch, Rücknahme und Deinstallation mit persönlichen Testdateien im Installationsordner prüfen. Die PowerShell-Tests in test/windows-installer-native.ps1 und test/windows-update-native.ps1 sind für eine entbehrliche Windows-Testumgebung vorgesehen. Sie verändern die dortige Installation und Registrierung.
8. Vor einer öffentlichen Freigabe die Windows-Testergebnisse dokumentieren, die Signatur klären und nach jeder Änderung die Prüfsummen neu erstellen.

## Navigation der Disk-Werkstatt

- Im Standardlayout „Disk Flip“ und gleich rechts davon „Disk-Werkstatt“ anklicken. Auch ohne verbundenes Gerät muss der Verzeichnis-Designer die beiliegende NIGHT-SHIFT.d64 öffnen. Bei einem schmalen Fenster stehen beide unter „Bereich wählen“ direkt hintereinander.
- Strg+3 für Disk Flip, Strg+4 für SID-Musik, Strg+5 für die Gerätesteuerung und Strg+6 für die Disk-Werkstatt testen. Gespeicherte eigene Anordnungen und ausgeblendete Bereiche bleiben erhalten.

## Modern-Setup r13

- Unter Windows 10 und 11 auf Deutsch und Englisch mit 100, 125, 150 und 200 Prozent Skalierung prüfen. Logo, Diskette und vollständige Überschriften kontrollieren. Bei einem langen Profilpfad muss der Ordnername erkennbar bleiben. Auch ein Windows-Kontrastdesign testen.
- Auf der ersten Seite mit Tab, Leertaste, Eingabe und Escape navigieren. Bei Abbruch darf sich an der Installation nichts ändern. Installation für das eigene Konto mit und ohne Desktop-Verknüpfung prüfen.
- Bei gleicher Version muss „Reparieren“ erscheinen. Eine ältere installierte Version muss „Aktualisieren“ anbieten. Der Versuch eines Downgrades muss ohne Datenverlust scheitern.
- Fortschrittsanzeige und Dateiliste mit der tatsächlichen Installation vergleichen. Ein fehlgeschlagener Vorgang darf keine Erfolgsmeldung anzeigen. Nach erfolgreicher Installation die Startmenüeinträge für App und Handbücher testen. Auch unter Einstellungen → Hilfe beide PDFs offline öffnen. Jede Ausgabe muss 24 Seiten haben und ab Seite 13 das Livebild erklären.
- Bei der Deinstallation zuerst abbrechen, danach bestätigen. Eigene Testdateien müssen erhalten bleiben. Auch die unbeaufsichtigten Aufrufe mit /S und /DESKTOP=0 oder /DESKTOP=1 im isolierten Windows-Testprofil prüfen.

## Testplan für Revision 13

Automatische Setup-Tests nur in zwei getrennten, leeren Windows-Testsystemen mit verwerfbaren Daten ausführen. Die Skripte installieren und deinstallieren die App. Öffne PowerShell im Quellordner mit `package.json`. Verwende das Setup und den zugehörigen Prüfbericht aus demselben lokalen Build.

```powershell
$release = '.\release\v4.0.0-beta.3'
$setup = (Resolve-Path "$release\Cyberpunk-C64-Command-4.0.0-beta.3-Windows-x64-Setup.exe").Path
$audit = (Resolve-Path "$release\installer-r13-audit.json").Path
(Get-FileHash $setup -Algorithm SHA256).Hash
```

Auf dem ersten Testsystem die Neuinstallation prüfen.

```powershell
.\test\windows-installer-native.ps1 -InstallerPath $setup -AuditPath $audit -DisposableEnvironment
```

Auf dem zweiten Testsystem das veröffentlichte Setup von Beta 2 in einem Nachbarordner `alt` bereitstellen und seine Version mit `-Baseline` angeben. Für das Setup von Beta 1 Windows PowerShell verwenden, denn es bricht unter PowerShell 7 ab.

```powershell
$alt = (Resolve-Path ..\alt\Cyberpunk-C64-Command-4.0.0-beta.2-Windows-x64-Setup.exe).Path
.\test\windows-update-native.ps1 -PreviousInstallerPath $alt -Baseline 4.0.0-beta.2 -InstallerPath $setup -AuditPath $audit -DisposableEnvironment
```

### Noch offene Praxisabnahme

Nach den automatischen Tests wieder mit sauberen Testsystemen beginnen. Zum Vergleich einmal Beta 3 frisch installieren und einmal in Beta 2 ein Testgerät koppeln, Sprache und Anordnung ändern, Profile anlegen und Beta 3 darüber installieren. Vorher und nachher die Versionsangabe und die Prüfsummen aus `Pruefungen\installer-r13-audit.json` vergleichen. Nach Windows-Neustart die App über das Startmenü öffnen. Einstellungen, Gerätezuordnung und Profile kontrollieren. Keine externe Starthilfe verwenden. Keine Netzwerkkennwörter, Sitzungsschlüssel oder vollständigen Protokolle veröffentlichen.

**Livebild** – Mindestens zwei Starts am gekoppelten Ultimate, möglichst mit Firmware 1.2.1, einmal mit leerem und einmal mit vorhandenem Nachbarcache. PC über WLAN zulässig. Direktmodus ohne Menüaktion, Start ohne Audio, dann optional Audio prüfen. Abbruch, erneuter Start, fehlendes Kabel und DHCP-Wechsel prüfen. Bei ausdrücklich gewählter WLAN-Pause anschließend WLAN und Menüposition kontrollieren. Je Lauf nach 60 und 300 Sekunden Empfang, Anzeige und unvollständige Bilder protokollieren. Den Bereich um Sekunde 62 zusätzlich beobachten. Bei vollständig verdecktem oder minimiertem Fenster fehlende Messwerte als nicht beobachtbar markieren und den ersten stabilen Wert nach Rückkehr vermerken.

| Start | Fensterzustand | Zeit | Empfang FPS | Anzeige FPS | Unvollständig | Bemerkung |
|---|---|---|---|---|---|---|
| 1 | Vordergrund | 60 s / 62 s / 300 s | | | | |
| 2 | verdeckt, minimiert, wiederhergestellt | 60 s / 62 s / 300 s | | | | |

**Weltradio** – Eine vom Nutzer gestartete Sitzung mindestens zehn Minuten beobachten. Mehrfach zu ChatGPT wechseln, tippen, minimieren und wiederherstellen. Danach Senderwechsel und Stopp testen. Zeitpunkte von hörbaren Aussetzern, Abbrüchen und Erholungen getrennt protokollieren. Die Ereignisse `dma-reconnect`, `dma-restored` und `dma-failed` in `%APPDATA%\CYBERPUNK 2077 COMMAND\Weltradio\start-diagnose.log` vergleichen. Nach Stopp temporäre Profile kontrollieren. Für den Bericht nur Ereignis, Zeit, Versuch, Puffer, Fehlercode und bestätigte Bytezahl verwenden.
