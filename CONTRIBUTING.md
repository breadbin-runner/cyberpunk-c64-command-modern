# Mitmachen

Beginne mit dem [Rundgang durch den Code](docs/CODE.md). Zum Entwickeln verwenden wir Node.js 24 und npm 11. Die Paketversionen sind in package-lock.json festgelegt. Die Plattformwerkzeuge und die separat gelieferten FFmpeg-Dateien beschreibt [BUILD.md](BUILD.md).

```sh
npm ci
npm test
npm run check
```

Die Tests bauen zuerst die Oberfläche. Für Änderungen an Bedienelementen bitte auch die deutsche und englische Ansicht prüfen. Die Browserprüfungen benötigen Playwright Chromium und starten mit `npm run test:release:browser`.

Beschreibe bei einem Fehler die Version, das Betriebssystem, die Schritte und das erwartete Ergebnis. Nutze Testdateien ohne persönliche Inhalte. Entferne Kennwörter, lokale Pfade und Geräteadressen aus Berichten. Für vertrauliche Meldungen gilt [SECURITY.md](SECURITY.md).
