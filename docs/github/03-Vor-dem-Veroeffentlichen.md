# Vor dem Veröffentlichen

1. [ ] Ein neues leeres Repository ohne vorgegebene README oder Lizenz anlegen. Den vorgesehenen Namen und die Links in README, BUILD, SECURITY und Release-Text abgleichen.
2. [ ] Kontaktlinks und QR-Codes auf persönliche Daten prüfen.
3. [ ] Das Startdeck-Bild in `.github/images/de-start.png` auf persönliche Daten kontrollieren und die gesonderten Rechte an Logo, Porträt und Schrift prüfen.
4. [ ] Lokale Prüfung mit den echten Suchbegriffen, Metadaten, Archivinhalten, Git-Historie und beiden Git-Identitäten wiederholen. Keine Suchliste oder privaten Unterlagen hochladen.
5. [ ] Issues und „Private vulnerability reporting“ einschalten. Die Links für Fehler und vertrauliche Meldungen prüfen.
6. [ ] Aus dem endgültigen Stand Tests und Builds wiederholen. Windows und C64-Hardware prüfen, Einschränkungen dokumentieren und den endgültigen Commit für v4.0.0-beta.2 festlegen.
7. [ ] Nach jeder Änderung Quell-ZIP aus genau diesem Commit neu erstellen. Änderungen am Quelltext erfordern dazu passende App-Pakete und einen neuen Abgleich der Build-Dateien.
8. [ ] Einen Release-Entwurf ohne Anhänge anlegen. Setup, DMG, Quell-ZIP und FFmpeg hängt der Ablauf `windows-mac.yml` nach dem Veröffentlichen selbst an, das Linux-Paket der Ablauf `linux.yml`.
9. [ ] Nach dem Veröffentlichen warten, bis beide Abläufe fertig sind. Anhänge herunterladen und mit SHA256SUMS.txt vergleichen. Keine Prüfprotokolle oder Backups anhängen.
10. [ ] Kopfbereich der README prüfen. Die drei Karten für Windows, macOS und Linux müssen auf die Dateien dieser Version zeigen.
11. [ ] Als Titel „Cyberpunk C64 Command Modern 4.0 Beta 2 · Community Edition“ eintragen und den Text aus [02-Release.md](02-Release.md) vollständig übernehmen. Auf GitHub kopiert ihn der Knopf „Copy raw file“. Den Text kurz halten und ohne Bilder oder HTML schreiben. Beta 1 und Beta 2 zeigen ihn ungekürzt im Update-Fenster, und bei langem Text liegen die Knöpfe außerhalb des Bildschirms. Beide Sprachfassungen und den Tag-Link prüfen. Als Vorabversion kennzeichnen und erst zum selbst gewählten Zeitpunkt freigeben.
