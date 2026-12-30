# So findest du dich im Quellcode zurecht

Der einfachste Einstieg ist [navigation.cjs](../src/navigation.cjs). Jede Zeile oder Gruppe steht für einen Arbeitsbereich. `id` verbindet den Eintrag mit der App, `de` und `en` sind die sichtbaren Namen. `shortcut` legt die Ziffer fest. Deshalb bleibt die Disk-Werkstatt auf Taste 6, auch wenn sie in der Leiste neben Disk Flip steht.

## Drei Teile der App

1. **Das Fenster** zeigt die Bedienoberfläche an. React beschreibt sie in JSX-Dateien. Die zugehörigen CSS-Dateien bestimmen die Darstellung.
2. **Die Brücke** in [preload.cjs](../src/preload.cjs) stellt dem Fenster genau benannte Funktionen unter `window.c64Desktop` zur Verfügung. Diese Funktionen schicken Nachrichten an Electron.
3. **Der Hauptprozess** in [main.cjs](../src/main.cjs) verwaltet die Fenster und verteilt die Nachrichten. Suche dort nach `installIPC()`. IPC bedeutet Kommunikation zwischen Prozessen. Die Liste der Funktionen mit `register` zeigt dir, welche Aufträge die App annimmt. Die Ausführung übernehmen die einzelnen Fachmodule.

Dateien mit `.cjs` sind JavaScript-Module im CommonJS-Format. Sie verwenden `require()` zum Laden und `module.exports` zur Weitergabe von Funktionen. Dateien mit `.mjs` verwenden die neuere Schreibweise mit `import` und `export`.

## Beispiel Dateisuche

Wenn du im Dateimanager nach einem Diskettennamen auf dem ganzen Gerät suchst, läuft die Anfrage durch vier Dateien.

| Schritt | Wo steht das? | Was passiert? |
| --- | --- | --- |
| 1. Suchtext eingeben | [file-manager-search-controller.jsx](../src/files/file-manager-search-controller.jsx) | Das Fenster ruft `fileIndex('search', …)` mit Text, Sortierung, Dateityp und Startposition auf. |
| 2. Nachricht senden | [preload.cjs](../src/preload.cjs) | `ipcRenderer.invoke` schickt die Anfrage über den Kanal `c64:file-index`. |
| 3. Anfrage zuordnen | [main.cjs](../src/main.cjs) | `registerFileTransferHandlers` prüft das Fenster und wählt seinen Dateiindex. |
| 4. Treffer ermitteln | [file-index.cjs](../src/files/file-index.cjs) | `search` prüft die Eingaben, filtert und sortiert die Einträge. Die Antwort gelangt über dieselbe Brücke ins Fenster zurück. |

Du kannst das Verhalten ohne Ultimate mit lokalen Testdaten prüfen.

```sh
node --test test/file-index.test.cjs
```

Wenn die **Treffer falsch** sind, beginne mit Schritt 4. Wenn die **Anzeige** falsch ist, beginne mit Schritt 1 und [file-manager-view.jsx](../src/files/file-manager-view.jsx).

## Wo liegt welche Funktion?

| Ordner oder Datei | Aufgabe und guter Einstieg |
| --- | --- |
| [src/desktop](../src/desktop/) | Startansicht, Einrichtung, Einstellungen, Navigation und Infofenster |
| [src/design](../src/design/) | Farben und Schriften. Die gemeinsamen Vorgaben stehen in [design-tokens.cjs](../src/design/design-tokens.cjs). |
| [src/files](../src/files/) | Dateien, Übertragungen und Minifenster. [file-transfers.cjs](../src/files/file-transfers.cjs) bearbeitet Uploads und Downloads. |
| [src/disks](../src/disks/) | Disk Flip, Disk-Werkstatt und Verzeichnis-Designer. [disk-session.js](../src/disks/disk-session.js) beschreibt den Zustand der geöffneten Diskette. |
| [src/idf](../src/idf/) | Intelligent Disk Flip. [vision.js](../src/idf/vision.js) liest Bildmuster, [decision.js](../src/idf/decision.js) bewertet Vorschläge. |
| [src/device](../src/device/) | Gerätesuche, Tastatur, Licht und Command OS. Die [Firmware-Tabelle](../src/device/firmware-support.cjs) nennt die geprüften Versionen. |
| [src/live](../src/live/) | Livebild, Audio und WLAN-Rückstellung. [worker.cjs](../src/live/worker.cjs) koordiniert die Sitzung im eigenen Prozess. |
| [src/sid](../src/sid/), [src/pcm](../src/pcm/), [src/radio](../src/radio/) | SID-Bibliothek, Sample-Bearbeitung und Weltradio. [weltradio](../weltradio/) enthält den C64-Client, Senderlisten und weitere Tests. |
| [src/services.cjs](../src/services.cjs) | Verbindung zum Ultimate über HTTP und FTP |
| [src/i18n](../src/i18n/) | Übersetzungen. Ändere `de.txt`, `pairs.json` oder `backend-errors.json`. Der Build erzeugt `catalog.json` daraus. |
| [src/ui](../src/ui/) | Gemeinsame Tastaturbelegung und Kürzel für Disk Flip |
| [src/update](../src/update/) | Updates per Klick unter Windows und macOS. [loader.cjs](../src/update/loader.cjs) lädt, prüft und tauscht die App aus, [install.ps1](../src/update/install.ps1) ruft unter Windows das Setup auf. |
| [src/macos](../src/macos/), [src/windows](../src/windows/) | Mac-Update-Dialog und Dateiübernahme aus dem Explorer |
| [src/linux](../src/linux/) | Aussehen von Neonkern und Zustand des Schlüsselbunds |
| [native](../native/) | Swift für die Mac-Aufnahme, C++ für Windows und der C64-Quelltext von Command OS |
| [test](../test/) | Unit-Tests, automatische Bedienabläufe, Simulatoren und Testdateien |

## Wie entsteht die Oberfläche?

Der Ausgangspunkt ist [source/original.html](../source/original.html). Diese ältere HTML-Fassung enthält den ursprünglichen React-Code, den Einstellungsspeicher und eingebettete Daten. Einige JSX-Dateien enthalten Abschnitte einer größeren Funktion. Sie werden an einer bestimmten Stelle in den Ausgangstext eingefügt.

[build.cjs](../scripts/build.cjs) ruft die Schritte der Reihe nach auf.

1. [original.cjs](../scripts/renderer/original.cjs) liest den Ausgangstext.
2. [adapt.cjs](../scripts/renderer/adapt.cjs) verbindet ihn mit den Desktop-Funktionen. Die Dateien mit der Endung `-adaptation.cjs` legen die Einfügestellen fest. Ihre Reihenfolge ist wichtig.
3. [localize.cjs](../scripts/localize.cjs) erzeugt den Sprachkatalog und ergänzt die Übersetzungsaufrufe.
4. [assets.cjs](../scripts/renderer/assets.cjs) kopiert Bilder, Schriften und Bibliotheken. [pages.cjs](../scripts/renderer/pages.cjs) schreibt die Seiten für den Start und den Design-Editor sowie die Hilfsskripte.
5. Babel übersetzt JSX in JavaScript. Tailwind erzeugt das CSS. Electron öffnet die fertige Oberfläche aus `dist/`.

**Wenn eine Änderung verschwindet**, prüfe zuerst, ob du eine Datei in `dist/` bearbeitet hast. Der nächste Build schreibt sie neu. Bei einem Fehler an einer Einfügestelle helfen dir `dist/canonical-source.jsx` und `dist/adapted-source.jsx` aus dem letzten erfolgreichen Build. Sie zeigen den Stand vor und nach der Übersetzung. Eine automatische Formatierung der HTML-Vorlage oder der JSX-Abschnitte kann die gesuchten Textstellen verändern.

## Wie entstehen die Pakete?

[Die gemeinsame Dateiauswahl](../scripts/packaging/runtime.cjs) legt fest, was die Apps enthalten. [package-mac.cjs](../scripts/package-mac.cjs) ergänzt die Aufnahmehilfe und signiert die App lokal. [package-windows.cjs](../scripts/package-windows.cjs) übernimmt die Windows-Helfer. [build-windows-installer.cjs](../scripts/build-windows-installer.cjs) erzeugt das Setup. [package-linux.cjs](../scripts/package-linux.cjs) baut das Debian-Paket. Die einzelnen Befehle und Voraussetzungen stehen in [BUILD.md](../BUILD.md).
