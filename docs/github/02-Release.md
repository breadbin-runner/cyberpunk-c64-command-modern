**Deutsch** · 4.0 Beta 2 bringt das Design Neonkern auf Windows und macOS. Das Livebild startet zuverlässiger, und die Aufnahme bricht unter Windows nicht mehr ab. Deine Einstellungen und Dateien bleiben beim Update erhalten.

**English** · 4.0 Beta 2 brings the Neonkern theme to Windows and macOS. Live video starts more reliably, and recording no longer stops on Windows. Updating keeps your settings and files.

<p align="center">
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-4.0.0-beta.2-Windows-x64-Setup.exe"><img src="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/raw/main/.github/images/system-windows.png" width="256" alt="Download: Windows x64, Setup (.exe)"></a>
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-macOS-Apple-Silicon.dmg"><img src="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/raw/main/.github/images/system-macos.png" width="256" alt="Download: macOS, Apple silicon (.dmg)"></a>
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-Linux-x64.deb"><img src="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/raw/main/.github/images/system-linux.png" width="256" alt="Download: Linux x64, Ubuntu 24.04+ (.deb)"></a>
</p>

GitHub baut die Pakete erst nach dem Veröffentlichen. Fehlt noch eines, schau etwas später wieder vorbei. / GitHub builds the packages after publishing. If one is still missing, check back a little later.

## Deutsch

**Das ist neu**

- Das Design **Neonkern** steht unter Windows und macOS im Themeeditor.
- Das Livebild startet auch, wenn das WLAN des C64 aus ist oder die App mit seiner WLAN-Adresse verbunden ist. Klappt es nicht, nennt das Fenster den genauen Grund.
- Die Aufnahme bricht unter Windows nicht mehr ab, wenn FFmpeg beim ersten Mal langsam startet.
- Das Windows-Setup installiert auch, wenn du es aus PowerShell 7 startest.
- Alle Änderungen stehen im [CHANGELOG](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/blob/v4.0.0-beta.2/CHANGELOG.md).

**So installierst du**

- **[Windows x64](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-4.0.0-beta.2-Windows-x64-Setup.exe)** – Schließe die App und starte das Setup. Eine vorhandene Beta 1 wird aktualisiert. Das Setup ist unsigniert, deshalb warnt Windows beim ersten Start.
- **[macOS · Apple Silicon](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-macOS-Apple-Silicon.dmg)** – Schließe die App, öffne die DMG und ziehe die App in **Programme**. Die App ist lokal signiert und von Apple nicht notarisiert. Beim ersten Start hilft die [Anleitung](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/blob/v4.0.0-beta.2/docs/BEDIENUNG.md#installation-auf-dem-mac).
- **[Linux x64 · ab Ubuntu 24.04](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-Linux-x64.deb)** – Öffne ein Terminal im Download-Ordner und gib `sudo apt install ./Cyberpunk-*.deb` ein. Unter [Neonkern](https://github.com/breadbin-runner/neonkern) genügt der Knopf **Update** auf dem Schreibtisch.

Geprüft auf einem Mac mit Apple-Chip, einem Notebook mit Windows 11 und einem Notebook mit Neonkern. Unter Ubuntu 24.04 sind bisher Installation und Programmstart geprüft.

[SHA256SUMS.txt](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/SHA256SUMS.txt) enthält die Prüfsummen aller Pakete. Für eigene Pakete entpacke das [Quell-ZIP](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-Source.zip) und [FFmpeg 7.1.6](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/FFmpeg-7.1.6-Windows-macOS.zip) nebeneinander und folge der [Bauanleitung](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/blob/v4.0.0-beta.2/BUILD.md).

## English

**What’s new**

- The **Neonkern** theme is in the Theme editor on Windows and macOS.
- Live video starts even if Wi-Fi on the C64 is off or the app is connected to its Wi-Fi address. If it cannot start, the window tells you exactly why.
- Recording no longer stops on Windows when FFmpeg takes a while to start for the first time.
- The Windows installer now also works when launched from PowerShell 7.
- The [changelog](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/blob/v4.0.0-beta.2/CHANGELOG.md) lists every change (in German).

**How to install**

- **[Windows x64](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-4.0.0-beta.2-Windows-x64-Setup.exe)** – Close the app and run the installer. It updates an existing Beta 1. The installer is unsigned, so Windows shows a warning the first time.
- **[macOS · Apple silicon](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-macOS-Apple-Silicon.dmg)** – Close the app, open the disk image and drag the app into **Applications**. The app is locally signed and has not been notarized by Apple. If macOS blocks the first launch, follow [Apple’s steps](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac).
- **[Linux x64 · Ubuntu 24.04 or later](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-Linux-x64.deb)** – Open a terminal in your download folder and run `sudo apt install ./Cyberpunk-*.deb`. On [Neonkern](https://github.com/breadbin-runner/neonkern), just click **Update** on the desktop.

Tested on an Apple silicon Mac, a Windows 11 laptop and a laptop running Neonkern. On Ubuntu 24.04, only installation and startup have been tested so far.

[SHA256SUMS.txt](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/SHA256SUMS.txt) lists the checksums of all packages. To build your own, extract the [source ZIP](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/Cyberpunk-C64-Command-Modern-4.0.0-beta.2-Source.zip) and [FFmpeg 7.1.6](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.2/FFmpeg-7.1.6-Windows-macOS.zip) side by side and follow [BUILD.md](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/blob/v4.0.0-beta.2/BUILD.md).
