# Bedienungs- und Drag-and-drop-Audit · 3.12.0-test.9

Stand: 3. Oktober 2026. Lokale Testversion, keine öffentliche Beta.

## Gefundene Ursachen und Korrekturen

- **Zweites D64 in der Disk Workbench:** Nach dem ersten Öffnen fing die Verzeichnisfläche den Drop ab und behandelte das nächste Disk-Image als einzufügende C64-Datei. Disk-Images werden jetzt vor dem Zielbereich erkannt: ein Image öffnet die Disk, mehrere werden zu Disk Flip hinzugefügt. Das gilt auch über Verzeichnis und lokaler Liste. Gemischte Drops aus Images und Einzeldateien werden mit einer Erklärung abgewiesen.
- **Ablagehilfe verschwand zu früh:** Ein globaler Drop-Listener entfernte die Ziele bereits vor deren React-Ereignisverarbeitung. Die Hilfe wird erst danach geschlossen. Die Regression wird über echte Mausbewegungen zu den sichtbaren Zielen geprüft.
- **Lokale Liste erst nach Öffnen einer Disk:** Die Dateiliste ist jetzt auch bei leerer Workbench verfügbar.
- **Unterschiedliche interne Drag-Formate:** Lokale Dateien, extrahierte Disk-Dateien und heruntergeladene Ultimate-Dateien verwenden eine gemeinsame Übergabe. Der Drag-Datenträger enthält einen kurzlebigen Token; Dateiinhalte und Zugangsdaten bleiben intern.
- **Modulwechsel während eines Drags:** Nach kurzem Halten über der unteren Modultaste wechselt die Ansicht. Während des Drags werden erreichbare Ziele eingeblendet; die Ansicht springt ohne laufende Scrollanimation an ihren Anfang.
- **Uploadfehler verschwand beim Aktualisieren:** Die Fehlermeldung bleibt nach dem Neuladen der Liste sichtbar. Ein weiterer Versuch ist möglich.
- **Überlappende D64-Imports:** Eine Sperre verhindert gleichzeitige Schreibvorgänge; die Daten werden auf einer Kopie geändert und erst nach erfolgreichem Abschluss übernommen.
- **SID ohne nativen Dateipfad:** Die Desktop-Brücke akzeptiert auch innerhalb der App erzeugte SID-Dateien und validiert diese im Hauptprozess. Bild-Drops im Szenendialog werden nicht als SID-Import behandelt.

## Bedienung

| Start / Ziel | Verhalten |
|---|---|
| Ein D64/D71/D81 in die Workbench | Disk öffnen, auch beim zweiten oder dritten Drop |
| Mehrere Disk-Images in die Workbench | Alle zu Disk Flip hinzufügen, bestehendes Set erweitern |
| Disk-Images auf Disk Flip | Zum Set hinzufügen; kein automatisches Mounten |
| PRG/SEQ/USR auf die lokale Liste | Lokal bereitlegen |
| PRG/SEQ/USR auf ein geöffnetes D64-Verzeichnis | In das Image kopieren; Image anschließend speichern |
| Disk-Eintrag auf lokale Liste | Datei extrahieren und lokal bereitlegen |
| Dateien auf lokale Filemanager-Fläche | Bereitlegen, noch kein Upload |
| Dateien auf Ultimate-Liste / „Zum Ultimate hochladen“ | In den angezeigten Ultimate-Ordner hochladen |
| Ultimate-Datei auf lokale Fläche / anderes Modul | Herunterladen und an das Ziel übergeben |
| PRG/CRT/SID/MOD auf Media Launcher | Vorbereiten; ausdrücklich mit „Start“ ausführen |
| SID auf SID-Sammlung | In eigene SIDs importieren |

Lokale Listen sind Arbeitslisten im Speicher. „Auf Mac speichern“ beziehungsweise „Disk speichern unter“ legt eine dauerhafte Datei an. Ein Wechsel der geöffneten Disk ersetzt wie bisher die aktuelle Arbeitsansicht; Änderungen vorher speichern. D71 und D81 bleiben schreibgeschützt im Editor.

## Testumfang

- 192 automatisierte Unit-Tests.
- Browserprüfung der Bedienung, des Editors, Mount-by-Path, D64 mit 40 Spuren, Verzeichnisvorschau, SID, About/Einstellungen und Ersteinrichtung.
- 24 spezielle Drag-and-drop-Fälle, einschließlich wiederholtem D64-Öffnen, mehrfachen Mehrfach-Drops, Modulwechseln, Ordnerablehnung und Fehlerwiederholung.
- Electron-Lauf mit isoliertem Profil und echten Preload-/IPC-Schnittstellen: 57 Prüfungen, einschließlich binärem SID-Import und unverändertem Rücklesen. Geräteservices sind in diesem Lauf simuliert.

Interne Drag-Wege werden mit echten Playwright-Mausbewegungen geprüft. Externe Datei-Drops werden durch File/DataTransfer-Ereignisse nachgebildet. Ein vollständiger Finder-/Explorer-Drag vom Betriebssystem in die neue App ist damit nicht nachgewiesen.

## Tatsächlich am C64 Ultimate geprüft

Mit ausdrücklicher Freigabe des Projektinhabers und ausschließlich neu erzeugten QA-Dateien:

1. Zustand von Laufwerk A gelesen: aktiviert, leer.
2. Eigenen temporären Unterordner angelegt.
3. PRG, SEQ und D64 über den Filemanager-Service hochgeladen und heruntergeladen; Bytes exakt verglichen.
4. Dateiliste geprüft.
5. D64 über seinen Ultimate-Pfad schreibgeschützt gemountet.
6. D64 über die lokalen Bytes schreibgeschützt gemountet – derselbe POST-Weg wie Workbench/Disk Flip.
7. QA-Disk ausgeworfen; ursprünglichen leeren Zustand und Laufwerkstyp geprüft.
8. Nur erzeugte QA-Dateien und den eigenen leeren Ordner entfernt.

Kein Reset, kein Laufwerkstypwechsel, kein Aktivieren von Laufwerk B. Das Ausführen eines PRG und die Audioausgabe eines SID wurden in diesem Audit nicht auf der Hardware ausgelöst.

## Grenzen der Freigabe

Apple Silicon: Electron-Lauf geprüft. Intel-Mac und Windows: Pakete aus demselben App-Inhalt erstellt, auf diesen Betriebssystemen noch nicht nativ getestet. Windows ist weiterhin eine portable Ausgabe ohne Installer. Mac-Pakete sind ad hoc signiert, nicht notarisiert. Dieser Stand ist keine öffentliche Beta-Freigabe.

## Nachweise im Arbeitsprojekt

- `test/results/drag-drop/report.json`
- `test/results/runtime-latest.json`
- `test/results/hardware-drag-audit.json`
- `test/browser/drag-drop.cjs`
- `test/runtime.cjs`
- `test/hardware-drag-audit.cjs` (bewusst nicht Bestandteil von npm test)
