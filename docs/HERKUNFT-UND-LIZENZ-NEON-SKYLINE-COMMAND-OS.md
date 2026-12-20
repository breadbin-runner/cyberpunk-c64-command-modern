# Herkunft von SID Check und Command OS

Die Community-Beta enthält den technischen Funktionstest „SID Check“.
Das Skript scripts/build-sid-check.cjs erzeugt die PSID-Datei aus dem
hier mitgelieferten Quelltext. Die zwei Einstellungen verwenden ein
gleichmäßiges Rauschen mit unterschiedlicher Lautstärke. Bitte vor
dem Start die Lautstärke niedrig einstellen.

Das Musikbeispiel „Neon Skyline“ aus älteren Fassungen und sein
Generator gehören nicht zu diesem Quellstand.

## Command OS

Nach Angabe des Projekteigentümers wurde Command OS von Codex für dieses
Projekt erstellt. Der Projekteigentümer hat entschieden, den eigenen
Command-OS-Code in der Community-Version unter GPL-2.0-or-later zu
veröffentlichen.

`scripts/build-command-os.cjs` baut das PRG aus den Quellen unter
`native/command-os/` und dem C64-Weltradio-Code unter `weltradio/c64/`. Das
Programm verwendet außerdem die C64-Laufzeit und die Disk-I/O-Bibliothek von
cc65 2.19; diese Bestandteile stehen unter ihrer eigenen zlib-Lizenz. Ihr
Lizenzhinweis muss bei der Veröffentlichung erhalten bleiben.
