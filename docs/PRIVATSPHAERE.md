# Lokale Identitätsprüfung

Setze `C64_PRIVATE_NEEDLES` lokal auf kommagetrennte Suchbegriffe für Namen und E-Mail-Adresse sowie einen separaten Eintrag `provider:beispiel` für den Anbieter oder verwende die ignorierte Datei `.private-needles` im Projektstamm. Vor jedem Release müssen die Prüfungen lokal mit den echten Begriffen laufen, denn eine übersprungene Prüfung belegt keine Freigabe.

Die Umgebungsvariable hat Vorrang. Die lokale Datei erlaubt auch einen Eintrag je Zeile. Verwende keine Platzhalter für die endgültige Abnahme. Ohne Suchbegriffe protokolliert der Identitätstest einen begründeten Skip. Ohne Anbieter fällt die gesonderte Prüfung des Electron-Frameworks mit Warnung aus. Die Suchbegriffe selbst werden nie in der Ausgabe benötigt.

- `npm test` prüft unter anderem die Quellen, die erzeugte Oberfläche und die Zählerzustimmung.
- `node scripts/package-community-source.cjs` prüft beim Packen die für die Quellübergabe ausgewählten Dateien.
- `node scripts/provider-audit.cjs "/Pfad/zum/Electron Framework"` vergleicht den vorgesehenen Mac-Build mit der bekannten Referenz. Die 103 Fundstellen sind ausschließlich für diese Bibliothek zulässig.
- Prüfe auch entpackte Archive, PDFs und Metadaten. Suche in der Git-Historie separat nach früheren Veröffentlichungen. Neue Dateien entfernen keine älteren Commits.
