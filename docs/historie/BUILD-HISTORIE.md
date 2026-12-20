## Bisherige Entwicklungsnotizen

# Entwicklung — Version 3.3.0

## Standard-Build auf dem Mac

Node.js 24/npm. Für den App-Start und die native Prüfung ist macOS erforderlich.

```sh
npm ci
npm run build
npm test
npm run test:runtime
npm run package:mac
```

`package:mac` erstellt standardmäßig ein Apple-Silicon-Paket. Eine abweichende Architektur kann mit `COMMAND_MAC_ARCH` angegeben werden; dafür liegt kein Testergebnis vor. Bestehende Paketziele werden nicht überschrieben.

## Aufbau

- `source/original.html`: unveränderte Ausgangsbasis, SHA-256 `e0b721fd576bd21e86b9accfff69e85f299fa736f88d2e9647d1e6e28b9a0982`.
- `scripts/workspace-adaptation.cjs`: vorhandene Disk-Flip-/Dateimanager-Anpassung.
- `scripts/experience-adaptation.cjs`: neue Einstellungsintegration, gemeinsame Bedienung, Verbindungsmigration, aktualisierte Info-Hilfe.
- `src/desktop/settings-panel.jsx`, `src/info-content.jsx`, `src/desktop/experience.css`: neue Oberfläche.
- `src/i18n/de.txt`: zentraler, überprüfbarer Katalog `Englischer Text=Deutscher Text`. Englische Texte dienen als stabile Quelle. Daraus entstehen deterministische Textschlüssel und gleich große `en`-/`de`-Kataloge in `catalog.json`.
- `src/i18n/runtime.cjs`: gemeinsame Übersetzungslogik für Renderer und Electron-Hauptprozess; Nachrichtenvorlagen erhalten Platzhalter.
- `scripts/localize.cjs`: JSX-Verarbeitung zur Buildzeit. Nur die Präsentation wird lokalisiert; Vergleiche, Protokollwerte und Optionswerte bleiben unverändert. Keine DOM-Beobachtung zur nachträglichen Übersetzung. Quelldaten in Dateiansichten, BASIC, Hex und Disk-Verzeichnis werden nicht umgeschrieben.
- `src/main.cjs`, `src/preload.cjs`: schmaler, validierter Sprachkanal für native Menüs und Dialoge. Bestehende Prozessisolation, Sandbox und Netzwerkvalidierung bleiben aktiv.
- `assets/Command-German.woff2`: eigenständig entworfene Pixelglyphen für deutsche Buchstaben (MIT), reproduzierbar mit `scripts/build-german-font.py` und FontTools/Brotli. Keine Originalglyphen wurden kopiert.
- `assets/Command-Latin.woff2`: lokale Schrift-Ergänzung auf DejaVu-Sans-Mono-Basis, inklusive Lizenz. Die C64-Schrift und ihre Datei sind unverändert.
- `dist/`: vollständig lokal nutzbarer Renderer, eingebettete Ressourcen, Katalog und Build-Prüfsummen. `canonical-source.jsx` und `adapted-source.jsx` dienen der Nachvollziehbarkeit und werden nicht in das Laufzeitpaket übernommen.

## Tests

`npm test` prüft Disk-Sets, Netzwerk-/FTP-Dienste, Dateiübertragungen, Katalog-Parität, Platzhalter, unveränderte Gerätewerte und native Menütexte mit einer simulierten Electron-Menüschnittstelle.

`npm run test:runtime` startet den vorhandenen nativen Electron-Testlauf mit isoliertem Profil und simulierten Diensten. Dieser wurde für 3.3.0 in der Linux-Arbeitsumgebung nicht ausgeführt. Bei Bedarf kann auf dem Mac weiterhin `node scripts/package-qa.cjs` verwendet und die erzeugte QA-App im Finder geöffnet werden.

Die neue portable Sichtprüfung benötigt Chromium und Playwright:

```sh
npx playwright install chromium
COMMAND_CHROMIUM="/absoluter/pfad/zum/chromium" node test/ui-review.cjs
```

Das Skript stellt ausschließlich den lokalen Renderer bereit und ersetzt den Desktop-Gerätetransport durch simulierte Antworten. Es ruft keine echte Hardware auf. Berichte stehen unter `test/results/ui-3.3.0/`; große Screenshots sind nicht im Quellcode-ZIP enthalten. Fenstergrößen und Zoom werden durch entsprechende CSS-Viewport-Größen geprüft. Dies ersetzt keinen nativen Mac-Zoomtest.

## Paket dieses Lieferstands

Da der vorhandene Mac-Unterbau bereits bereitgestellt wurde, wird für diesen Lieferstand dessen Electron-Binärinhalt wiederverwendet. Nur App-Archiv, äußere Versionsmetadaten, Archiv-Integrität und Dokumentation werden aktualisiert. `scripts/repack-supplied-mac.py` und `scripts/prepare-runtime.cjs` dokumentieren diesen Vorgang; das Original-Mac-ZIP wird separat als Eingabe benötigt.

Das Paket hat keine Developer-ID-Signierung oder Notarisierung. Automatische Updates und öffentliche Verteilung sind nicht Bestandteil dieses Lieferstands. Die bestehenden Rechtehinweise für Originalgrafik, Branding und C64-Schrift bleiben bestehen.


## Branding-Ausgabe 3.3.1

Grundlage sind die gelieferten 3.3.0-Quell- und Mac-ZIPs. Für den regulären Mac-Build `npm run build`, `npm test` und `npm run package:mac` verwenden. Das Ergebnis liegt unter `release/v3.3.1/Cyberpunk C64 Command-darwin-arm64`. Die Bundle-ID bleibt unverändert; das Icon wird über die bestehende Electron-Packager-Konfiguration eingebunden.

Die Originalgrafiken und fertig erzeugten PNG-/ICO-/ICNS-Assets liegen in `assets/`. Ein normaler Build benötigt keine Bildwerkzeuge; `python3 scripts/prepare-branding.py` regeneriert die Assets mit Pillow deterministisch.

Für die aktuelle 3.3-Oberfläche ist `test/ui-review.cjs` maßgeblich. Der frühere `test/runtime.cjs` bleibt als historische 3.2-Testhilfe erhalten. Unter macOS erzeugt `node scripts/package-qa.cjs` einen nativen QA-Starter für `test/launch-ui-review.cjs`. Dieser startet ein sichtbares isoliertes Electron-Testfenster mit lokalem Debug-Port, führt die UI-Prüfungen mit simulierten Gerätediensten aus und beendet sich anschließend. Keine persönlichen Profile und keine Hardwareverbindungen. Ergebnis: `test/results/ui-3.3.1/report.json`. Alternativ ist die vorhandene portable Chromium-Prüfung möglich.

Die neue Build-Ausgabe wurde mit den vorhandenen fixierten Produktionsabhängigkeiten erzeugt. Für die lokale UI-Teststeuerung wurde das gebündelte Playwright 1.62.1 verwendet; das Projekt-Lockfile (Playwright 1.61.1 als Entwicklungsabhängigkeit) wurde nicht geändert.
