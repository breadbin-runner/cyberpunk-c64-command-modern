# Modern 4.0 Beta 3 bauen

## Schnellstart

Öffne den Ordner mit `package.json` im Terminal. Node.js 24 und npm 11 werden auf allen Systemen verwendet. Die Befehle laufen auf dem Mac und unter Linux im Terminal, unter Windows beispielsweise in der Eingabeaufforderung.

```sh
npm ci
npm start
```

Der erste Start benötigt Internet für npm und Electron. Du kannst die Disk-Werkstatt danach offline verwenden. Wenn du nur die Oberfläche bauen willst, verwende `npm run build`. Wo der Code dazu liegt, erklärt [der Rundgang durch das Projekt](docs/CODE.md).

### Ein eigenes Testprofil verwenden

Mit einem gesonderten Profil bleiben deine üblichen Einstellungen beim Ausprobieren unverändert. Schließe vorher eine schon laufende App. Das Beispiel legt das Profil unter dem von Git ignorierten Ordner `.local` an.

```sh
npm start -- --user-data-dir=.local/testprofil
```

## Was möchtest du erzeugen?

| Ziel | Befehl im Projektordner | Weitere Voraussetzungen |
| --- | --- | --- |
| Quell-ZIP für alle Systeme | `npm run package:source` | `npm ci` |
| Mac-App mit Tests | `./Mac-Build.command` | Apple Silicon, Xcode Command Line Tools und FFmpeg |
| Windows-Programm mit Tests | `Windows-Build.cmd` | Windows x64, Python, Visual Studio mit C++ und FFmpeg |
| Windows-Setup r13 | `npm run installer:windows` | Fertiger Windows-Programmordner und NSIS 3.13 |
| Mac-Installationsabbild | `npm run dmg` | Fertiges Apple-Silicon-ZIP |
| Linux-Paket (.deb) | `npm run package:linux` | `npm ci`, Linux x64 mit dpkg-deb |

Die Ausgaben liegen unter `release/v4.0.0-beta.3/`. Beide Build-Skripte führen `npm ci` erneut aus. Dabei ersetzt npm die lokal installierten Pakete. Die Revisionsnummer 13 bezeichnet das Windows-Setup. Die gemeinsame App-Version ist `4.0.0-beta.3`.

## Quelltext und Tests

```sh
npm ci
npm run check
npm test
npm run package:source
```

`npm run check` prüft die Oberfläche unter anderem auf fehlende und doppelte Namen. `npm test` baut sie vor den Tests neu auf. Für die optionalen Browserprüfungen zuerst `npx playwright install chromium` ausführen. `npm run test:release:browser` startet die Freigabeprüfungen, `npm run test:browser` die breitere Bedienprüfung. `npm run test:runtime` verwendet Electron mit einem eigenen Testprofil. Die zusätzlichen Tests mit `npm run test:radio` benötigen FFmpeg. Einzelne dieser Tests verwenden Unix-Skripte und laufen auf dem Mac und unter Linux.

Zum Bau des Quell-ZIPs liest [package-community-source.cjs](scripts/package-community-source.cjs) die Dateien aus dem aktuellen Projektordner, einschließlich lokaler Änderungen. Für eine Veröffentlichung deshalb aus einem frischen Checkout bauen. Die [Release-Checkliste](RELEASE-CHECKLIST.md) beschreibt die Prüfungen vor dem Hochladen.

`source/original.html` bleibt trotz seiner Größe im Repository. `scripts/build.cjs` extrahiert daraus den ursprünglichen Renderer und berechnet seinen SHA-256-Wert. Das Unterverzeichnis `vendor/libsidplayfp-wasm/dist/` enthält notwendige Lieferdateien einschließlich der zugehörigen Quellen und ist vom generierten Hauptordner `dist/` unabhängig.

## FFmpeg 7.1.6 für Pakete

### Mit dem Zusatzpaket

Entpacke das Quell-ZIP und `FFmpeg-7.1.6-Windows-macOS.zip` in denselben übergeordneten Ordner. Die Ordner sollen nebeneinander liegen.

```text
Projektordner/
├── Cyberpunk-C64-Command-Modern/
│   ├── package.json
│   ├── Mac-Build.command
│   └── Windows-Build.cmd
└── FFmpeg/
    ├── Apple-Silicon/ffmpeg
    ├── ffmpeg.exe
    ├── ffmpeg-7.1.6.tar.xz
    ├── FFMPEG-BUILD.txt
    └── FFMPEG-LICENSE.txt
```

Die Build-Skripte suchen dort automatisch, wenn der Decoder für die jeweilige Plattform fehlt. Für eine manuelle Vorbereitung im Ordner mit `package.json` genügt ein Befehl.

```sh
npm run prepare:ffmpeg -- "../FFmpeg"
```

Du kannst den Pfad in Anführungszeichen ändern. Das Skript prüft alle fünf Dateien, bevor es sie kopiert. Bei einer abweichenden lokalen Datei bricht es ab. Die App lädt FFmpeg nicht selbst herunter.

### Mit Einzeldateien oder eigenem Build

Für die manuelle Einrichtung kopiere die Dateien an die hier genannten Stellen. Das Windows-Quellarchiv wird in das Windows-Paket eingebettet. Für den Mac gehört es separat zu den Release-Dateien.

| System | Ziel im Arbeitsordner | SHA-256 der vorbereiteten Datei |
| --- | --- | --- |
| Apple Silicon | `weltradio/ffmpeg` | `d96b05d5e7354c1b9fc307ac22c95e9361ce7d77eac199fb59524e86c4c30258` |
| Windows x64 | `release/ffmpeg-windows/ffmpeg.exe` | `7f198e01109e4b11776fbf877aa66e21707e4ec9178a54c3dfc6bf0acafd94c8` |
| Quellarchiv | `release/ffmpeg-windows/ffmpeg-7.1.6.tar.xz` | `d1406dea139dba8b99409d78222272fe25fe30cc5dad7e11c70874f45e4ed17f` |

Auf dem Mac muss die geprüfte Datei ausführbar sein. Unter Windows gehören `FFMPEG-LICENSE.txt` und `FFMPEG-BUILD.txt` aus demselben Anhang neben die EXE. Die Mac-Lizenz und die Build-Angaben liegen im Ordner `weltradio/`. Bei jedem Release mit FFmpeg werden die passende Quelle, die Konfiguration, der Lizenztext und Prüfsummen beigelegt.

Für einen eigenen Neubau dient auf Apple Silicon `scripts/build-ffmpeg-audio.sh`. Das Ergebnis aus `release/ffmpeg-source/` mit Lizenz und Build-Angaben nach `weltradio/` übernehmen. Für Windows erzeugt `scripts/build-ffmpeg-windows.sh` den Ordner `release/ffmpeg-windows/`. Beide Skripte prüfen das [Quellarchiv](https://ffmpeg.org/releases/ffmpeg-7.1.6.tar.xz). Eigene Builds können andere Binärprüfsummen ergeben.

## Windows x64

Der Quellstand und die Tests sind auf Node.js 24 mit npm 11 ausgelegt. Windows benötigt die x64-Ausgabe, Python, Visual Studio mit C++-Buildtools und für das Setup NSIS 3.13. Das Setup erwartet die oben beschriebenen Dateien unter `release/ffmpeg-windows`.

`Windows-Build.cmd` führt im Projektordner eine saubere Installation der Pakete, den nativen Build mit der in package.json festgelegten Electron-Version, Tests und den Bau des Anwendungsordners aus. Wenn makensis im Suchpfad oder über die Variable MAKENSIS verfügbar ist, folgen Installer und Paketprüfung. Für eine manuelle Wiederholung dienen `npm run installer:windows` und `npm run verify:windows`. Die Tests der Browseroberfläche benötigen zusätzlich Chromium für Playwright und laufen über `npm run test:release:browser`.

Für die Entwicklung genügt nach `npm ci` der Aufruf `npm run native:windows`, um den Explorer-Import und die LAN-Prüfung mit Electron zu verwenden. Den fertigen App-Ordner baust du mit `npm run package:windows`.

GitHub baut das Setup unter Windows und prüft dabei Start, Installation, Reparatur, Update und Deinstallation. Was auf echter Hardware geprüft ist, steht in [WINDOWS-TEST.md](WINDOWS-TEST.md). Der Quelltext-Export enthält keinen Windows-Installer. Ergebnisse liegen unter `release/v4.0.0-beta.3`. Der Installer prüft seine Dateien und speichert das Manifest für spätere Aktualisierungen. Ein Windows-Signaturzertifikat wurde nicht verwendet.

## Windows-Setup und Mac-App auf GitHub

Der Ablauf `.github/workflows/windows-mac.yml` baut Setup und DMG, sobald eine Version veröffentlicht wird, und startet beide Apps zur Probe. Das Setup läuft dabei durch `test/windows-installer-native.ps1` und `test/windows-update-native.ps1`. Danach hängt der Ablauf Setup, DMG, Quell-ZIP und FFmpeg an die Version und ergänzt `SHA256SUMS.txt`. FFmpeg stammt aus dem Anhang von v4.0.0-beta.1 und wird mit den Prüfsummen oben verglichen.

Unter „Actions“ lässt sich der Ablauf auch von Hand starten. Die Pakete liegen dann 14 Tage als Artefakte am Lauf und werden nirgends angehängt. Dasselbe passiert, wenn sich etwas am Paketbau ändert. Hat GitHub gerade keinen Mac frei, bricht dieser Teil nach 15 Minuten ab. Das Setup hängt dann trotzdem schon an der Version. Mit „Re-run failed jobs“ kommen DMG, Quell-ZIP und FFmpeg nach.

Der Ablauf prüft auch das Update per Klick mit `test/update-native.cjs`. Dabei tauscht der Ladebildschirm eine installierte App gegen das neue Paket aus. Trägst du beim Start von Hand unter `aelter` eine ältere Version wie `4.0.0-beta.1` ein, bietet das Testpaket die letzte Ausgabe als Update an. So lässt sich der ganze Weg auf echten Geräten ausprobieren.

Private Suchbegriffe kennt GitHub nicht. Die [Identitätsprüfung](docs/PRIVATSPHAERE.md) läuft deshalb weiterhin nur lokal.

## Windows-Build auf macOS

Verwendet wurden LLVM-MinGW 20261215 UCRT, x86_64-w64-mingw32-Clang 23.1.8, FFmpeg 7.1.6 und Electron x64 in der Version aus package.json. Mit dem bin-Verzeichnis der Werkzeugkette im PATH zuerst `npm ci` ausführen. Die Datei electron.exe aus dem geprüften Windows-x64-ZIP von Electron in einen separaten Ordner entpacken. Dessen ursprüngliches ZIP muss im Ordner COMMAND_ELECTRON_ZIP_DIR liegen.

```sh
npm run check
scripts/build-ffmpeg-windows.sh
scripts/build-windows-drop.sh "$COMMAND_ELECTRON_ZIP_DIR/electron.exe"
npm run package:windows
npm run installer:windows
npm run verify:windows
```

Der über NODE_INCLUDE anpassbare Standardpfad für Node-API-Header ist /usr/local/include/node. Das plattformübergreifend erstellte Modul importiert die Node-API aus der verpackten Cyberpunk C64 Command.exe. Für einen Start über electron.exe unter Windows das Modul über `npm run native:windows` neu bauen. Mit `FFMPEG_SOURCE` kann ein bereits vorhandenes FFmpeg-Quellarchiv angegeben werden.

Für die isolierten Aufnahmetests die Variablen C64_TEST_FFMPEG und C64_TEST_FFPROBE auf lokal ausführbare Programme mit den Codecs des Windows-Builds setzen. Ohne C64_TEST_FFMPEG überspringt der Test diese zwei Fälle.

## Linux x64 und Neonkern

`npm run package:linux` erzeugt ein Debian-Paket für Neonkern und andere Systeme ab Ubuntu 24.04. FFmpeg liefert die Distribution. Das Paket verlangt es als Abhängigkeit und enthält kein eigenes.

```sh
sudo apt install ./release/v4.0.0-beta.3/Cyberpunk-C64-Command-Modern-4.0.0-beta.3-Linux-x64.deb
```

Wenn ufw vorhanden ist, legt das Paket beim Installieren Regeln mit dem Vermerk „C64 Command“ an und entfernt sie beim Deinstallieren. Sie gelten nur für private Netze (192.168.0.0/16, 10.0.0.0/8 und 172.16.0.0/12).

| Anschluss | Wofür |
| --- | --- |
| UDP von Port 64 an 32768–60999 | Antworten der Geräte auf die Suche |
| UDP 11000 und 11001 | Bild und Ton im Livebild |
| TCP 6467 | Weltradio auf dem C64 |

Der Ablauf `.github/workflows/linux.yml` baut das Paket auf GitHub, sobald eine Version veröffentlicht wird, hängt es an diese Version und ergänzt `SHA256SUMS.txt`. Neonkern findet es dort und bietet das Update an. Unter „Actions“ lässt sich der Ablauf auch von Hand starten. Mit einem Tag im Feld „Version“ hängt er das Paket an diese vorhandene Version an. Ohne Angabe liegt es für 14 Tage als Artefakt am Lauf. GitHub installiert das Paket jedes Mal zuerst auf Ubuntu 24.04 und prüft, ob die App startet. Diese Probe läuft auch, wenn sich etwas am Linux-Teil oder am Paketbau ändert.

Beim Start des Livebilds fragt die App mit `arping` am Kabel nach der LAN-Adresse des C64. Firmware 1.2.1 sendet das Bild nur an Rechner, von denen sie in den letzten fünf Minuten so eine Anfrage erhalten hat.

Außerdem erlaubt das Paket Programmen bis zu 4 MB Empfangspuffer (`net.core.rmem_max`). Mit der Vorgabe von Ubuntu verliert ein langsamer Rechner Teile des Livebilds.

Unter Neonkern startet die App mit dem Design „Neonkern“ und übernimmt Akzentfarbe und Scanlines aus den Einstellungen des Systems. Kennwörter speichert sie nur, wenn der Schlüsselbund beim Start der App schon entsperrt ist.

## Mac mit Apple Silicon

Für den üblichen Paketbau genügt `./Mac-Build.command`. Falls die Ausführungsrechte beim Entpacken verloren gegangen sind, verwende `sh Mac-Build.command`. Für die ausführlichere Prüfung mit Chromium und die einzelnen Build-Schritte nach der FFmpeg-Vorbereitung kannst du die Befehle separat ausführen.

```sh
npm ci
npm run check
npm test
npx playwright install chromium
npm run test:idf
npm run test:runtime
npm run test:browser
npm run package:mac
```

Der Paketbau erfolgt unter macOS mit Electron 44.13.3. Die App wird mit
arm64, Bundle-ID `local.c64.cyberpunk-command` und der Version aus package.json erzeugt.
`COMMAND_ELECTRON_ZIP_DIR` kann einen lokalen Electron-Downloadordner angeben.
Die gesperrten Entwicklungsabhängigkeiten enthalten Babel, Playwright und TypeScript. `npm test` baut die Oberfläche vor den Unit-Tests auch aus einem frisch entpackten Entwicklerpaket. Für die Browsertests installierst du Chromium bei Bedarf mit `npx playwright install chromium`.

Nur im Entwicklungsmodus enthält das Dateimenü „App neu laden“ (⌥⇧⌘R auf dem Mac). Mit `npm run test:workbench-save` prüfst du den Schutz ungespeicherter Disk-Änderungen beim Neuladen und Schließen.

Der Mac-Paketbau signiert eine Kopie außerhalb des Arbeitsordners lokal ad-hoc,
prüft die Signaturen und erzeugt ein ZIP mit App, integrierten Handbüchern und Lizenztexten. Beide PDFs liegen zusätzlich neben der App. Beim Erstellen der DMG aus diesem ZIP bleiben sie dort erhalten.
Eine Apple-Developer-ID oder Notarisierung wird dadurch nicht erzeugt.

Die ausgelieferten PDF-Handbücher baust du mit ReportLab und `npm run manual`.
Das Entwicklerarchiv erzeugt `npm run package:source` auf allen Systemen.
Die FFmpeg-Quellen und die Build-Konfiguration stehen separat bei den Release-Dateien.

Der Paketbau kompiliert `native/VicCapture.swift` mit dem Swift-Compiler der Xcode Command Line Tools. Die signierte App enthält das Aufnahmeprogramm. Die Livebild-Sitzung läuft in einem eigenen Prozess der App, der beim Schließen die WLAN-Rückstellung abschließt. Ein einmaliger macOS-Dienst fragt die lokalen Netzwerkadressen mit dem Systemwerkzeug `arp` ab. Der Livebild-Prozess liest sie über eine private Pipe und verwendet nur Einträge für die beiden Schnittstellen des bestätigten Ultimate. Der Dienst erhält kein Passwort, öffnet kein Terminal und braucht keine separate Node.js-Installation.

## LAN-Prüfung in der gepackten App

Auf macOS 27.0.1 (26A434) mit Electron 44.3.0 und erneut mit 44.12.2 für arm64 ergab der direkte Aufruf von /usr/sbin/arp -an im Worker einer lokal signierten, über LaunchServices gestarteten Paketkopie je Version bei drei Versuchen jeweils Exit-Code 0 und leere Standardausgabe. Der Vergleich über launchctl submit und die private FIFO identifizierte in allen Durchgängen die beiden Adressen des gekoppelten Ultimate. Das ist ein beobachteter Unterschied zwischen den Startwegen. Die genaue Ursache in macOS ist offen. Die Adresstabelle wurde nicht gespeichert.

Firmware 1.2.1 nennt in GET /v1/info die Ethernet- und WLAN-MAC. Bei eingeschaltetem DHCP liefert GET /v1/configs/Ethernet%20Settings nur die DHCP-Auswahl und statische Vorgaben. Die statische IP belegt keine aktuelle Zuordnung. Bevor der einmalige Dienst entfällt, den Vergleich nach [Gerätecheckliste](docs/TEST-MIT-GERAET.md) aus einer gepackten App wiederholen.

## Firmware und Wiederherstellung

Die getesteten Versionen stehen in src/device/firmware-support.cjs. Der Build übernimmt dieselbe Tabelle in den Renderer. Eine neue Firmware pro Funktion erst nach Gerätetest eintragen. Im Profil liegt während einer manuellen WLAN-Pause pro Geräte-ID eine private Datei mit dem Muster live-wifi-*.json. Ein Prüfvermerk ohne bestätigten aktiven WLAN-Zustand berechtigt nie zu einer Wiederherstellung. Ein Vermerk für eine begonnene Pause bleibt bis zur Bestätigung des WLAN-Rückwegs erhalten. Die Dateinamen und Inhalte gehören weder ins Entwicklerpaket noch in öffentliche Fehlerberichte.

Neue Vermerke (Format 2) speichern zusätzlich die Startzeit des Systems in Unix-Sekunden. Bei bis zu drei Sekunden Abweichung und einer aktiven Prozessnummer bleibt die Sitzung gesperrt. Bei älteren Vermerken (Format 1) gilt weiterhin die Prozessprüfung, damit eine noch laufende Rückstellung nicht gestört wird. Eine Übernahme nach Bestätigung schreibt das aktuelle Format.

## Entpackte Pakete prüfen

Für die Mac-Prüfung das ZIP in einen neuen lokalen Ordner außerhalb synchronisierter Verzeichnisse entpacken. Beim Entpacken können zusätzliche Finder-Attribute entstehen, die die strenge Signaturprüfung beanstandet. Prüfe bei diesem Fehler eine frisch entpackte Kopie in einem lokalen temporären Verzeichnis.

Führe im frisch entpackten Entwicklerpaket zuerst `npm ci` aus. Die Integritätsprüfung benötigt das unveränderte Electron-Framework als Referenz. Bei Electron 44 kann es nach `npm ci` noch fehlen. Der erste Befehl stellt es aus dem Cache oder per Download bereit. Der zweite vergleicht es gemäß [Release-Checkliste](RELEASE-CHECKLIST.md) mit der entpackten App. Setze `MAC_PACKAGE_APP` dafür auf den absoluten Pfad der entpackten .app.

~~~sh
node node_modules/electron/install.js
node scripts/verify-community-package.cjs "$MAC_PACKAGE_APP" --allow-verified-framework
~~~

Für den Starttest weist du `MAC_PACKAGE_EXECUTABLE` den absoluten Pfad zum Programm unter Contents/MacOS zu. `MAC_PACKAGE_QA_PROFILE` muss für den ersten Test auf einen neuen, leeren Testordner zeigen. Führe im Projektordner nacheinander die drei Befehle aus.

~~~sh
node test/browser/mac-packaged.cjs
node test/browser/mac-recovery.cjs
node test/idf/packaged.cjs
~~~

Der zweite Test verwendet zwei getrennte App-Starts mit demselben temporären Testprofil. Er simuliert die native Ordnerauswahl und beantwortet die Rückstellungsfrage mit „Später“. Für die Bildprüfung nutzt er eine echte lokale PNG-Datei. Der dritte Test prüft die Identität der Haupt-App und den Erkennungsprozess für Disk Flip mit einem synthetischen Testbild. Ein Ultimate ist dafür nicht nötig.

### Windows-Setup im Modern-Stil (Revision 13)

Revision 13 gehört zu 4.0.0-beta.2 und 4.0.0-beta.3. Sie installiert auch, wenn sie aus PowerShell 7 startet, und bringt die beiden 24-seitigen Anleitungen aus `docs/pdf` mit. Die Prüfung vergleicht die separaten PDFs und die in die App eingebetteten Dateien mit den Originalen. Die Revision steht in den Dateieigenschaften und im Setup-Protokoll. Für Installation, Reparatur und Aktualisierung gelten unverändert die Eigentumsprüfung, das Manifest und die Wiederherstellung über PowerShell.

Beim Aufruf von `npm run installer:windows` erzeugt `scripts/windows-modern/dialogs.cjs` mit resedit zwei native Windows-Dialogressourcen. NSIS übernimmt sie über ChangeUI. Die Bedienlogik und Übersetzungen liegen in `scripts/windows-installer.nsi` und `scripts/windows-modern/pages.nsh`. Die Seitenleiste `scripts/windows-modern/modern.bmp` ist im Quellpaket enthalten. Das Setup braucht weder einen Browser noch eine zusätzliche DLL zur Darstellung.

Optional lässt sich die Grafik aus den vorhandenen Projektbildern mit `node scripts/windows-modern/artwork.cjs` neu erzeugen. Mit `node scripts/windows-modern/preview.cjs` entstehen simulierte Ansichten unter `release/preview`. Beide Hilfsskripte brauchen ein lokal verfügbares Playwright Chromium. Eine Simulation prüft keine Win32-Interaktion.

`npm run verify:windows` vergleicht auch die Dialoge im fertigen Setup mit der Vorlage. Nach dem Entpacken des Installers mit 7-Zip in einen leeren Ordner prüft `npm run verify:windows -- PFAD_ZUM_ORDNER` zusätzlich die Grafik, die Programmdateien und den Installationshelfer. Die native Abnahme ist in WINDOWS-TEST.md beschrieben.

### Livebild und Weltradio ab Windows-Setup r10

Beide nativen Ziele frisch bauen. Unter Windows erledigt das `npm run native:windows` über `native/binding.gyp`. Auf dem Mac baut `scripts/build-windows-drop.sh` mit dem oben beschriebenen Electron-Abbild sowohl `native_ole_drop.node` als auch `c64-windows-lan.exe`. Die zweite Datei verwendet Windows IP Helper und Winsock. Sie landet neben der ASAR-Datei in `resources` und wird für eine einzelne IPv4-Adresse aus dem Livebild-Prozess aufgerufen. Die App startet dafür weder eine Shell noch ein separates PowerShell-Skript.

Die LAN-Prüfung wählt die Schnittstelle mit [GetBestInterfaceEx](https://learn.microsoft.com/en-us/windows/win32/api/iphlpapi/nf-iphlpapi-getbestinterfaceex), prüft die lokale Route mit [GetBestRoute2](https://learn.microsoft.com/en-us/windows/win32/api/netioapi/nf-netioapi-getbestroute2) und ermittelt die Ethernet-Adresse mit [ResolveIpNetEntry2](https://learn.microsoft.com/en-us/windows/win32/api/netioapi/nf-netioapi-resolveipnetentry2). Die Antwort muss zur authentifizierten Geräteinfo passen.

Nach `npm ci` und dem nativen Build folgen `npm run check`, `npm test` sowie die zusätzlichen Weltradio-Tests. Für die Dateien unter `release/ffmpeg-windows` die vorhandene Anleitung beachten. Anschließend den normalen Paketbau durchführen.

```powershell
node --test weltradio/test/dma.test.cjs weltradio/test/recovery.test.cjs weltradio/test/recovery-limits.test.cjs test/world-radio-profile.test.cjs test/pcm-radio-coordination.test.cjs
npm run package:windows
npm run installer:windows
npm run verify:windows
```

Nach dem Entpacken mit 7-Zip in einen leeren Ordner `r13-entpackt` die ausführbaren Dateien mit dem Quellstand und den Manifesten abgleichen. Der letzte Schritt benötigt zusätzlich ein separat entpacktes älteres Setup und verwendet ausschließlich temporäre Testordner.

```powershell
npm run verify:windows -- ./r13-entpackt
node test/windows-packed.cjs ./r13-entpackt
pwsh -NoProfile -File test/windows-payload.ps1 -Previous ./alt-entpackt -Current ./r13-entpackt
```

`test/windows-packed.cjs` liest die Laufzeitmodule aus dem geprüften ASAR und verwendet lokale Testdaten. Die ausführbaren Dateien aus dem Installer werden bei diesen Prüfungen nicht gestartet. Für die Windows-Abnahme siehe `WINDOWS-TEST.md`.
