# Browsertests

Zwei Prüfungen, die die Oberfläche in einem echten Chromium starten statt nur
Code zu parsen. Beide entstanden, nachdem zweimal ein Patch die App mit
schwarzem Fenster zurückließ — Fehler, die weder `node --check` noch die
Unit-Tests sehen konnten.

```sh
npm install --no-save playwright
npx playwright install chromium
npm run build
node test/browser/app-smoke.cjs dist
node test/browser/editor.cjs dist
```

**app-smoke.cjs** startet das Hauptfenster mit einer nachgebildeten
Preload-Brücke und prüft: Die Oberfläche rendert, es gibt keine Laufzeitfehler,
ein gespeichertes Designprofil greift auf `.c64-root`, und eine Live-Vorschau
aus dem Editor kommt an. Gegen beide früheren Schwarzbild-Fehler gehalten,
meldet er jeweils die exakte Ursache.

**editor.cjs** bedient das Gestaltungsfenster: Vorlagen, Kontrastwarnung,
Schriftvorschau, Speichern, Menü, Import — und beweist am echten Cascade, dass
der alte Weg über `<html>` die Schrift nicht erreicht und der neue schon.

Mit `CHROMIUM_PATH` lässt sich ein eigenes Chromium angeben.

## Drag-and-drop-Audit

`node test/browser/drag-drop.cjs dist` prüft wiederholte D64-Drops, Mehrfach-Drops
nach Disk Flip, lokale Dateien, bytegenaue Uploads, Rückdownloads, Modulwechsel
mit festgehaltener Maus, SID-Import, ungültige Dateien und Ordner. Interne
Transfers verwenden echte Playwright-Mausbewegungen. Externe Datei-Drops
werden mit DataTransfer/File-Ereignissen nachgebildet; dies ersetzt keinen
Finder-/Explorer-End-to-End-Test.

`test/runtime.cjs` prüft zusätzlich die echte Electron-Preload-/IPC-Brücke,
auch für im Renderer erzeugte SID-Dateien. Geräteservices sind dabei simuliert.

`node test/hardware-drag-audit.cjs HOST` ist ein **separater, ausdrücklich zu
beauftragender Hardwaretest**. Er schreibt ausschließlich eigene Testdateien in
einen neuen Unterordner von /Temp, prüft FTP-Upload/Rückdownload sowie beide
Mount-Wege (Remote-Pfad und lokale Bytes) und räumt anschließend auf. Laufwerk A
muss anfangs aktiviert und leer sein. Dieser Test ist nicht Teil von npm test.
