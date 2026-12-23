# Handbücher für Cyberpunk C64 Command Modern 4.0 Beta 1

Die ausgelieferten Handbücher haben jeweils 24 A4-Seiten. Beide PDFs liegen in ../pdf. Die App öffnet sie unter Einstellungen → Hilfe.

- guide_de.txt und guide_en.txt enthalten die Kapitel in der Reihenfolge des Inhaltsverzeichnisses.
- assets/modern enthält die lokal aufgenommenen Ausschnitte der deutschen und englischen Oberfläche. Die Geräteadresse und die Übertragungen sind Beispiele. Für die Livebild-Seiten 13 bis 16 wurden die Gerätesimulation des Projekts, die Menüansicht aus assets/command-os/command-os.png und die Testdisketten Orion verwendet. Die Live-Tastatur folgt auf Seite 17.
- build_cyberpunk.py setzt die Texte, das Titelbild, die Links und die Tastenkürzel. Die Titelgrafik und das Modern-Logo kommen aus dem assets-Ordner des Projekts.

Im Projektordner erzeugt `npm run manual` die beiden PDFs mit Python und ReportLab. Für eine einzelne Sprache dient etwa `python3 docs/manual/build_cyberpunk.py docs/pdf --language de`. Mit `--language en` entsteht die englische Ausgabe. Auf dem Mac nimmt das Skript die Systemschriften Arial, Arial Black, DIN Alternate und Courier New. Unter Linux nimmt es Liberation Sans, Archivo Black, DINish SemiBold und FreeMono, sofern sie installiert sind. Zeilen und Seiten bleiben damit gleich. Nach einem Schriftwechsel bitte den Umbruch kontrollieren.

Das ältere alternative Layout in build.py und die Textmodule manual_de*.py und manual_en*.py gehören zur früheren Anleitung. Sie bleiben für den separaten Befehl `npm run manual:light` erhalten und fließen nicht in die Handbücher für die App ein.
