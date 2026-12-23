# Cyberpunk C64 Command Modern 4.0 Beta 1 · Community Edition

<p align="center">
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-4.0.0-beta.1-Windows-x64-Setup.exe"><img src="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/raw/main/.github/images/system-windows.png" width="256" alt="Download: Windows x64, Setup (.exe)"></a>
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-Modern-4.0.0-beta.1-macOS-Apple-Silicon.dmg"><img src="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/raw/main/.github/images/system-macos.png" width="256" alt="Download: macOS, Apple silicon (.dmg)"></a>
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-Modern-4.0.0-beta.1-Linux-x64.deb"><img src="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/raw/main/.github/images/system-linux.png" width="256" alt="Download: Linux x64, Ubuntu 24.04+ (.deb)"></a>
</p>

## Deutsch

**Cyberpunk C64 Command Modern 4.0 Beta 1** für Windows x64, Macs mit Apple Silicon und jetzt auch **Linux x64**. Die Disk-Werkstatt funktioniert offline. Zum Ausprobieren liegt [NIGHT-SHIFT.d64](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/blob/v4.0.0-beta.1/NIGHT-SHIFT.d64) bei.

- **[Windows-Setup · Revision 12](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-4.0.0-beta.1-Windows-x64-Setup.exe)** – Schließe die App und starte die EXE. Bei einer vorhandenen Beta 1 wähle **Reparieren**. Das Setup ist unsigniert. Ein Test auf Windows-Hardware steht noch aus.
- **[macOS · Apple Silicon](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-Modern-4.0.0-beta.1-macOS-Apple-Silicon.dmg)** – Schließe die App, öffne die DMG und ziehe die App in **Programme**. Die App ist lokal signiert und von Apple nicht notarisiert.
- **[Linux x64 · ab Ubuntu 24.04](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-Modern-4.0.0-beta.1-Linux-x64.deb)** – Öffne ein Terminal im Download-Ordner und gib `sudo apt install ./Cyberpunk-*.deb` ein. FFmpeg kommt aus den Paketquellen mit. Geprüft ist die App auf einem Notebook mit Neonkern. Unter Ubuntu 24.04 sind bisher Installation und Programmstart geprüft.

**Neu unter Linux.** Im Betriebssystem **Neonkern** ist die App schon eingebaut. Sie übernimmt dessen Akzentfarbe und folgt jeder Änderung sofort. Neue Versionen lädt, prüft und installiert ein C64-Ladebildschirm. Das Design **Neonkern** gibt es ab der nächsten Ausgabe auch im Themeeditor unter Windows und macOS. [Mehr Bilder und Vergleich der drei Systeme](https://github.com/breadbin-runner/cyberpunk-c64-command-modern#linux-und-neonkern)

<p align="center">
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern#linux-und-neonkern"><img src="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/raw/main/.github/images/de-neonkern-colors.png" width="780" alt="Neonkern mit C64 Command auf dem Schreibtisch, nacheinander in Cyan, Magenta, Gelb, Grün und Violett"></a>
</p>

**Bereits eine frühere Beta 1 installiert?** Lade diese Ausgabe einmal von Hand herunter. Die Updateprüfung verwendet ab dieser Ausgabe die neue Projektadresse und erkennt auf dem Mac die DMG. Beide Handbücher findest du offline unter **Einstellungen → Hilfe** und in der neuesten Fassung im [Projekt](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/tree/main/docs/pdf).

[SHA256SUMS.txt](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/SHA256SUMS.txt) enthält die Prüfsummen für die EXE, die DMG, das DEB und beide angehängten ZIPs. Für eigene Pakete entpacke das [Quell-ZIP](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-Modern-4.0.0-beta.1-Source.zip) und [FFmpeg 7.1.6](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/FFmpeg-7.1.6-Windows-macOS.zip) nebeneinander und folge der [Bauanleitung](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/blob/v4.0.0-beta.1/BUILD.md). Das Linux-Paket entstand aus dem Stand [cb35035](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/tree/cb3503583da4a33de63b8e186d18a8a411d8ce23). Dort liegt auch sein Quelltext.

## English

**Cyberpunk C64 Command Modern 4.0 Beta 1** runs on Windows x64, Apple silicon Macs and now **Linux x64**. Try the Disk Workshop offline with the included NIGHT-SHIFT.d64.

- **[Windows x64 (.exe) · revision 12](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-4.0.0-beta.1-Windows-x64-Setup.exe)** – Close the app and run the installer. If Beta 1 is already installed, choose **Repair**. The installer is unsigned and has yet to be tested on Windows hardware.
- **[Apple silicon (.dmg)](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-Modern-4.0.0-beta.1-macOS-Apple-Silicon.dmg)** – Close the app, open the disk image and drag the app into **Applications**. The app is locally signed and has not been notarized by Apple.
- **[Linux x64 (.deb) · Ubuntu 24.04 or later](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/releases/download/v4.0.0-beta.1/Cyberpunk-C64-Command-Modern-4.0.0-beta.1-Linux-x64.deb)** – Open a terminal in your download folder and run `sudo apt install ./Cyberpunk-*.deb`. FFmpeg is installed from your distribution. The app has been tested on a laptop running Neonkern. On Ubuntu 24.04, only installation and startup have been tested so far.

**New on Linux.** The **Neonkern** operating system comes with the app built in. The app picks up the system’s accent color and follows every change. A C64-style loader downloads, verifies and installs new versions. The **Neonkern** theme will also be in the Theme editor on Windows and macOS with the next build. [More pictures and a comparison of all three systems](https://github.com/breadbin-runner/cyberpunk-c64-command-modern#linux-and-neonkern)

<p align="center">
  <a href="https://github.com/breadbin-runner/cyberpunk-c64-command-modern#linux-and-neonkern"><img src="https://github.com/breadbin-runner/cyberpunk-c64-command-modern/raw/main/.github/images/en-neonkern-colors.png" width="780" alt="Neonkern desktop with C64 Command, shown in cyan, magenta, yellow, green and violet"></a>
</p>

**Upgrading from an earlier Beta 1 build?** Install this build manually once. Update checks now use the new repository address and recognize the Mac DMG. Both manuals are available offline under **Settings → Help**. The latest editions are in the [repository](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/tree/main/docs/pdf).

Check the EXE, DMG, DEB and the two attached ZIPs against **SHA256SUMS.txt**. To build your own packages, extract the source ZIP and FFmpeg 7.1.6 side by side and follow [BUILD.md](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/blob/v4.0.0-beta.1/BUILD.md). The Windows and Mac installers include FFmpeg. The Linux package was built from [cb35035](https://github.com/breadbin-runner/cyberpunk-c64-command-modern/tree/cb3503583da4a33de63b8e186d18a8a411d8ce23), where you’ll also find its source code.
