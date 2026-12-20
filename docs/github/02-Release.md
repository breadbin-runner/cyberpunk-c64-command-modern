# Cyberpunk C64 Command Modern 4.0 Beta 1 · v4.0.0-beta.1

## Deutsch

Die Community-Version von Breadbin Runner ist kostenlos und quelloffen.

- Öffne eine Kopie von NIGHT-SHIFT.d64 in der Disk-Werkstatt. Wähle eine von zehn Vorlagen, bearbeite ein vorhandenes Verzeichnis oder übernimm das Layout einer anderen Diskette. Der Serienmodus nummeriert die Seiten mit 01 A, 01 B, 02 A und 02 B.
- START begrüßt dich mit „HALLO BREADBIN!“. Die Disk-Werkstatt funktioniert auch ohne angeschlossenen Ultimate.
- Die lokale SID-Wiedergabe bleibt erhalten. Mit „SID Check“ kannst du die Ausgabe in zwei Stufen testen. Beginne mit geringer Lautstärke.
- Der Installationszähler ist standardmäßig aus. Nur mit deiner Zustimmung werden eine Installation gemeldet und der Gesamtstand abgerufen. Du kannst die Zustimmung unter Einstellungen → Verbindung widerrufen. Bereits gezählte Installationen bleiben in der Summe.

**Vor dem Start** prüfe die Herkunft und vergleiche die vollständige SHA-256-Prüfsumme deines Downloads mit dem Eintrag in `SHA256SUMS.txt`. Bei Abweichungen, beschädigten Dateien oder einer Schadsoftwarewarnung brich ab. Die separaten FFmpeg-Dateien dienen dem Paketbau.

Der **Installer für Windows x64** ist unsigniert. Die Prüfung auf echter Windows-Hardware steht aus.

Die **Mac-App für Apple Silicon** ist nicht von Apple notarisiert. Wenn macOS ab Version 15 nur das Entwicklungsteam nicht bestätigen kann, versuche zuerst, die geprüfte App zu öffnen. Gehe anschließend zu Systemeinstellungen → Datenschutz & Sicherheit → Sicherheit → „Dennoch öffnen“. Die Taste ist nach dem Startversuch etwa eine Stunde verfügbar. [Anleitung von Apple](https://support.apple.com/de-de/guide/mac-help/mh40616/mac)

**Quelltext** zum Release-Tag [v4.0.0-beta.1](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/tree/v4.0.0-beta.1) ist vollständig in `Cyberpunk-C64-Command-Modern-4.0.0-beta.1-Source.zip` enthalten. Der Programmcode steht unter GPL-2.0-or-later. BUILD.md erklärt den Bau und die Zuordnung der FFmpeg-Dateien. Die Quellen des SID-Players liegen im Quellpaket. Für Drittsoftware, Schrift und Porträt gelten die jeweiligen Hinweise in THIRD-PARTY-NOTICES.md.

## English

The community edition by Breadbin Runner is free and open source.

- Open a copy of NIGHT-SHIFT.d64 in the Disk Workshop. Choose from ten templates, edit an existing directory or reuse a layout from another disk. Batch mode labels disk sides 01 A, 01 B, 02 A and 02 B.
- START greets you with “HALLO BREADBIN!”. You can use the Disk Workshop offline without an Ultimate.
- Local SID playback is included. Use SID Check to try two output levels. Start at low volume.
- The installation counter is off by default. Reporting an installation and retrieving the total both require your consent. You can withdraw it under Settings → Connection. Previously counted installations remain in the total.

**Before opening a download**, verify its origin and compare its full SHA-256 digest with `SHA256SUMS.txt`. Stop if the values differ, the file is damaged or your system reports malware. The separate FFmpeg files are intended for packaging.

**Windows x64** is an unsigned beta. Testing on physical Windows hardware is pending.

**The Apple Silicon macOS app** is not notarized by Apple. On macOS 15 or later, if the only warning is that the developer cannot be verified, try to open the verified app first. Then go to System Settings → Privacy & Security → Security → Open Anyway. The button is available for about an hour after the first attempt. [Apple instructions](https://support.apple.com/guide/mac-help/mh40616/mac)

**Complete source code** for [v4.0.0-beta.1](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/tree/v4.0.0-beta.1) is included in `Cyberpunk-C64-Command-Modern-4.0.0-beta.1-Source.zip`. The application code is licensed under GPL-2.0-or-later. BUILD.md covers the build and separate FFmpeg downloads. The source archive includes the SID player's corresponding source. See THIRD-PARTY-NOTICES.md for the terms covering third-party components, the font and the portrait.
