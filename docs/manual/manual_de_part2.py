# -*- coding: utf-8 -*-
"""Deutscher Handbuchtext."""

import json, subprocess
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
PROJECT_EMAIL = json.loads((ROOT / "src/contact.json").read_text(encoding="utf-8"))["email"]
NAVIGATION = json.loads(subprocess.check_output(['node', '-e', "console.log(JSON.stringify(require('./src/navigation.cjs').NAVIGATION))"], cwd=ROOT, text=True))

BLOCKS = [('h1', '9 — Das Lichtstudio'),
 ('lead', 'Wähle oben <b>Gehäuse</b> oder <b>Tastatur</b>, um das Licht für diesen Bereich einzustellen.'),
 ('p',
  'Wähle den <b>Modus</b> und stelle die <b>Helligkeit</b> ein. Je nach Modus kannst du auch Farbe, '
  'Farbton oder Muster wählen. Das Foto des C64 Ultimate zeigt eine Vorschau. Mit <b>Aktualisieren</b> '
  'liest du die Werte des gewählten Bereichs erneut vom Gerät.'),
 ('p',
  'Unter <b>Lichtszenen</b> findest du 30 Szenen in drei Bänken. Wähle eine Bank, um ihre zehn '
  'Szenen zu sehen. Ein Klick auf eine Szene überträgt sie sofort auf Gehäuse und Tastatur.'),
 ('tip',
  ('ÄNDERUNGEN AM GERÄT',
   'Sobald du eine Einstellung änderst oder den Helligkeitsregler loslässt, sendet die App den Wert '
   'an den Ultimate. Warte auf die Rückmeldung, bevor du die nächste Änderung machst.')),
 ('h1', '10 — ⌘4: Die SID-Sammlung'),
 ('lead',
  'Über 60.000 Stücke, und du suchst eines. Dieses Modul macht daraus eine Sache von Sekunden – und '
  'spielt den Fund auf echtem Silizium.'),
 ('h2', 'Einmal einrichten'),
 ('p',
  'Das Modul arbeitet mit der <b>High Voltage SID Collection</b>, die du dir von hvsc.c64.org '
  'herunterlädst. Entpacke sie auf deinen Computer – der Ordner heißt darin üblicherweise <font '
  'face="Courier">C64Music</font>.'),
 ('ol',
  ['⌘4 öffnen und auf <b>HVSC-Ordner wählen</b> klicken.',
   'Den entpackten Ordner auswählen.',
   'Kurz warten, während die App die Sammlung erfasst.']),
 ('p',
  'Danach steht oben, wie viele Stücke gefunden wurden und wann der Index entstanden ist. Er bleibt '
  'gespeichert – beim nächsten Start ist alles sofort da. Hast du die Sammlung aktualisiert, holt '
  '<b>Neu einlesen</b> die Änderungen.'),
 ('tip',
  ('WAS DIE APP SICH MERKT — UND WAS NICHT',
   'Gespeichert werden nur Pfade, Titel und Komponisten, nicht die Musikdateien selbst. Der Index ist '
   'eine Liste, kein zweites Archiv. Auf dem Ultimate wird nichts abgelegt: Zum Abspielen geht das eine '
   'Stück hinüber, ein paar Kilobyte, und das war es.')),
 ('h2', 'Suchen'),
 ('p',
  'Tipp einfach los. <b>Jedes Wort muss passen</b> – „hubbard commando" zeigt also nur, was beides '
  'trifft, statt die Treffermenge aufzublähen. Groß- und Kleinschreibung ist egal, Unterstriche aus den '
  'Dateinamen ebenso.'),
 ('p',
  'Der genaue Titel steht vor der Abwandlung: Bei „commando" kommt <i>Commando</i> vor <i>Commando '
  'Remix</i>. Die Knöpfe darunter grenzen auf Musiker, Spiele oder Demos ein.'),
 ('h2', 'Anhören'),
 ('p',
  ('Mit <b>Beispiel anhören</b> startest du „SID Check“ auf dem Mac. Beginne leise. In der Sammlung zeigt die '
   'Auswahl die Wiedergabeoptionen. Läuft lokale SID-Musik beim Wechsel in einen anderen Bereich weiter, '
   'kannst du sie in der Kopfzeile stoppen.')),
 ('p',
  'Was dir gefällt, legst du mit <b>In Sammelkorb</b> beiseite – und baust dir daraus später in der '
  'Werkbank eine Diskette.'),
 ('h2', 'Sterne vergeben'),
 ('p',
  'Unter dem Titel stehen fünf Sterne. Klick auf den dritten, und das Stück hat drei. Klick noch einmal '
  'auf denselben Stern, und die Wertung ist wieder weg – einen eigenen Löschknopf braucht es dafür '
  'nicht.'),
 ('p',
  'Bewertete Stücke rutschen in der Trefferliste nach oben und zeigen ihre Sterne gleich mit. Der Knopf '
  '<b>Bewertet</b> blendet alles andere aus – so wird aus dem Riesenarchiv deine eigene Bestenliste.'),
 ('tip',
  ('DEINE WERTUNGEN ÜBERLEBEN EINEN UMZUG',
   'Gespeichert wird der Pfad innerhalb der Sammlung, nicht der vollständige. Verschiebst du den '
   'HVSC-Ordner auf eine andere Platte oder liest ihn neu ein, bleiben deine Sterne, wo sie sind.')),
 ('h2', 'Eigene SID-Dateien'),
 ('p',
  'Im Bereich <b>Eigene SIDs</b> kannst du SID-Dateien per Knopf hinzufügen oder direkt in das Modul '
  'ziehen. Sie erscheinen getrennt von der HVSC und lassen sich dort auch wieder entfernen. Eine '
  'Auswahl in der Ergebnisliste zeigt rechts ihre Details.'),
 ('h2', 'Szenen für Stücke'),
 ('p',
  'Für jedes Stück kannst du <b>eine</b> Szene festlegen, etwa Arcade, Weltraum oder Cyberpunk. Klappe '
  'rechts <b>Meine Szene</b> auf und klicke ein Motiv an: Die Zuordnung wird sofort gespeichert. Ein '
  'anderer Klick ersetzt sie; ein zweiter Klick auf dasselbe Motiv entfernt sie. Du brauchst keinen '
  'Speichern-Knopf.'),
 ('p',
  'Über <b>Eigene Szene erstellen</b> kommt eine zusätzliche Szene mit frei wählbarem Namen hinzu. Der '
  'Name darf bis zu 24 Zeichen haben und muss sich von den fünf vorhandenen Szenen unterscheiden. Die '
  'Szenenwahl ist lokal auf diesem Computer; über <b>Szenen exportieren</b> und <b>Szenen '
  'importieren</b> kannst du Zuordnungen weitergeben oder sichern.'),
 ('h2', 'Szenenbilder gestalten'),
 ('p',
  '<b>Szenenbilder</b> öffnet eine breite Motivauswahl mit 15 Vorlagen. Wähle erst die Szene, dann ein '
  'Motiv und bestätige mit <b>Übernehmen</b>. Alternativ nimm ein eigenes PNG-, JPG- oder WEBP-Bild bis '
  '10 MB. Ein quadratisches Bild ab 512 × 512 Pixel ist empfehlenswert; die Vorschau zeigt den '
  'quadratischen Ausschnitt. <b>Original wiederherstellen</b> holt das Standardbild zurück.'),
 ('tip',
  ('SZENE UND BILD SIND ZWEI DINGE',
   'Die Szene ordnet ein Stück deiner Sammlung zu und speichert sofort. Das Szenenbild ist das '
   'gemeinsame Motiv dieser Szene; im Bilddialog bestätigst du die Auswahl mit „Übernehmen“.')),
 ('break', None),
 ('h1', '11 — ⌘7: Die Transferzentrale'),
 ('lead', 'Uploads und Downloads gemeinsam überblicken – mit Fortschritt und Zielordner.'),
 ('p',
  'Dateien aus dem Dateimanager landen in der Transferzentrale. Jeder Auftrag zeigt Status und '
  'übertragene Bytes. Während eine Übertragung läuft, kannst du weitere Dateien einreihen. Die '
  'Warteschlange gilt für die aktuelle App-Sitzung.'),
 ('h2', 'Hoch- und herunterladen'),
 ('p',
  ('Wähle den Zielordner direkt in der Transferzentrale. Ein Upload behält den beim Einreihen gewählten Ordner. Beim Download wählst du den '
   'Speicherort auf deinem Computer. Eine vorhandene lokale Datei wird erst nach vollständig '
   'abgeschlossenem Empfang ersetzt. Über „Downloads am Ultimate auswählen“ öffnest du die Dateiauswahl '
   'mit Herunterladen als Hauptaktion.')),
 ('p',
  'Gibt es den Namen auf dem Ultimate schon, kannst du überspringen, einen freien neuen Namen wählen '
  'oder ausdrücklich ersetzen. Die Konfliktfrage erscheint auch dann, wenn gerade ein anderes Modul '
  'geöffnet ist.'),
 ('h2', 'Abbrechen und erneut versuchen'),
 ('p',
  'Du kannst einzelne Aufträge oder die ausstehende Warteschlange abbrechen. Fehlerhafte und '
  'abgebrochene Aufträge lassen sich einzeln erneut starten; fertige Dateien werden nicht noch einmal '
  'übertragen. Ein Gerätewechsel bricht die alte Warteschlange ab. Ein abgebrochener FTP-Upload kann '
  'eine unvollständige Datei hinterlassen und beim erneuten Versuch nochmals eine Konfliktfrage '
  'auslösen.'),
 ('h1', '12 — ⌘8: Das PCM/REU Audio-Studio'),
 ('lead', 'Aus einer WAV-Datei C64-Samplewiedergabe machen oder ein Projekt für später sichern.'),
 ('h2', 'Den ersten Ausschnitt abspielen'),
 ('ol', ['Verbinde den Ultimate unter <b>⌘, → Verbindung</b>. Öffne mit <b>⌘8</b> das PCM/REU-Studio und wähle <b>WAV öffnen</b>.', 'Setze Anfang und Ende. Wähle die Abtastrate und höre den Schnitt mit <b>PCM vorhören</b> ab. Warte auf <b>Sample bereit</b>.', 'Klicke auf <b>In Command OS abspielen</b>. Beim Start aus BASIC oder beim Ersetzen eines laufenden Programms erscheint eine Bestätigung am Mac. Eine passende laufende Command-OS-Sitzung kann die App weiterverwenden.', 'Nach der Übertragung prüft der C64 die Sample-Kennung in der REU und startet den grafischen Player. Lass Modern für den nächsten Ausschnitt geöffnet.']),
 ('figure', ('de-03-pcm.png', 'Mac-Ansicht mit vorbereiteter Beispiel-WAV. Start und Ende bestimmen den Ausschnitt.')),
 ('h2', 'Den nächsten Ausschnitt laden'),
 ('p', 'Drücke im Player <b>Q</b>. Auf dem C64 erscheint <b>Ausschnitt vom Mac</b>. Öffne am Mac die nächste WAV oder ändere die Schnittgrenzen. Sobald der Ausschnitt vorbereitet ist, drücke <b>einmal Return</b> am C64. Während der Übertragung steigt die Prozentanzeige. Bei <b>100 %</b> und <b>Bereit</b> startet die <b>Leertaste</b> den neuen Ausschnitt.'),
 ('p', 'Im Player pausiert die Leertaste oder setzt die Wiedergabe fort. <b>S</b> stoppt, <b>R</b> startet von vorn und <b>L</b> schaltet die Wiederholung um. <b>⌘K</b> öffnet die Live-Tastatur am Mac. Warte dort auf „Eingabe aktiv“.'),
 ('figure', ('de-07-c64-player.png', 'Grafischer C64-Player mit einem Testsignal. Die Abbildung zeigt die Bitmap des laufenden Programms im Emulator.')),
 ('h2', 'Musikreaktive Beleuchtung'),
 ('p', 'Öffne <b>Eigenständiger Player und Export (Q führt zu BASIC)</b>. Aktiviere <b>Musikreaktive Beleuchtung</b> und wähle <b>Übertragen &amp; abspielen</b>. '
  'Bestätige die angezeigten Änderungen. Gehäuse und Tastatur folgen den erkannten Impulsen. '
  'Mit S, Q oder am Sample-Ende stellt Modern die vorherigen Gerätewerte wieder her. Die Leertaste pausiert Ton und Impulse. '
  'Mit <b>Lichtprofil beenden</b> in Modern läuft der Ton weiter. Für ein offline exportiertes Player-Paket richte SID Music am Ultimate ein.'),
 ('h2', 'Voraussetzungen am Ultimate'),
 ('p',
  'Stelle 16 MB REU ein, aktiviere Ultimate Audio und eine hörbare Sampler-Ausgabe sowie den Ultimate '
  'DMA Service in den Netzwerkeinstellungen. Das Command Interface ist nicht nötig. Bei '
  'fehlgeschlagener Geräteprüfung oder REU-Übertragung startet die App das PRG nicht.'),
 ('h2', 'Projekt und weitere Exporte'),
 ('p',
  'Ein Audio-Projekt (.pcmstudio) bewahrt die importierte Mono-Quelle, den Ausschnitt und die '
  'Einstellungen. Unter „Ausschnitt exportieren“ wählst du PCM, WAV, ein REU-Abbild oder die Dateiinformationen. Die allgemeinen PCM-, WAV-, '
  'REU- und Info-Exporte sind für eigene Programme; ihnen fehlt die passende Player-Kennung.'),
 ('p',
  'Für einen manuellen C64-Start speicherst du das separate Player-ZIP. Es enthält ein '
  'zusammengehöriges 16-MB-REU-Abbild und PRG. Lade das Abbild in die REU des Ultimate, bevor du das '
  'PRG startest. Ein bloßes Kopieren auf SD- oder USB-Speicher befüllt die REU nicht. Bei leerer oder '
  'anderer REU meldet das PRG, dass kein passendes Sample vorhanden ist.'),
 ('tip',
  ('BEIDE DATEIEN GEHÖREN ZUSAMMEN',
   'Der allgemeine REU-Rohdatenexport ist kein signiertes Player-Abbild. Für manuelle Wiedergabe nimm '
   'REU und PRG aus demselben Player-ZIP.')),
 ('h1', '13 — Die Gestaltung ändern'),
 ('lead', 'Mach die Oberfläche zu deiner eigenen, ohne alle Schalter zugleich vor dir zu haben.'),
 ('p',
  'Der <b>Design Editor</b> hat ein eigenes Symbol in den Einstellungen. Du öffnest ihn außerdem über '
  '<b>Darstellung → Design</b> oder mit <b>Cmd/Strg + Umschalt + D</b>. Das eigene Fenster zeigt '
  'Änderungen sofort in der App an.'),
 ('h2', 'Von einem Look ausgehen'),
 ('p',
  'Oben stehen vier fertige Looks: Original, C64-Blau, Grünmonitor und Bernstein. Darunter wählst du '
  'einen Bereich: <b>Farben</b>, <b>Schrift</b>, <b>Anordnung</b> oder <b>Details</b>. Häufig '
  'gebrauchte Einstellungen sind sofort zu sehen; weitere Farben und Größen klappst du nur bei Bedarf '
  'auf.'),
 ('p',
  'Unter Anordnung bestimmst du Dichte und Modulreihenfolge. Die Reihenfolge wirkt auf Startbildschirm '
  'und Navigationsleiste; die festen Tastenkürzel ⌘1 bis ⌘9 bleiben bestehen. Bei schwer lesbaren '
  'Farbkombinationen weist dich der Editor auf zu wenig Kontrast hin.'),
 ('h2', 'Speichern und verwerfen'),
 ('p',
  '<b>Speichern</b> behält deinen Entwurf. Mit <b>Verwerfen</b> kehrst du zur letzten gespeicherten '
  'Gestaltung zurück. Im Menü mit den drei Punkten kannst du den Originalzustand wiederherstellen und '
  'ein Design als Datei exportieren oder importieren.'),
 ('tip',
  ('ANSICHT ZU KLEIN ODER ZU GROSS?',
   'Mit Cmd + Plus/Minus am Mac oder Strg + Plus/Minus unter Windows vergrößerst oder verkleinerst du '
   'die Ansicht. Cmd/Strg + 0 setzt den Zoom zurück. Der Hinweis steht auch im Fuß des Design '
   'Editors.')),
 ('h1', '14 — Einstellungen und Module'),
 ('p',
  ('In der Navigation findest du <b>Einstellungen</b> und <b>Über die App</b>. Die Einstellungen öffnen '
   'zunächst die Verbindung.')),
 ('table',
  (['Bereich', 'Wofür'],
   [['Sprache', 'Deutsch oder Englisch für Modern und neue C64-Programme. Im PCM-Player und in der Senderwahl wechselt G die Sprache. Weltradio folgt beim Empfang der App-Sprache.'],
    ['Ultimate', 'Gerätefunktionen, Adresse, optionales Netzwerkpasswort und automatische Verbindung.'],
    ['Dateimanager · FTP', 'FTP-Benutzer und optionales FTP-Passwort für denselben Ultimate.'],
    ['Sicher speichern',
     'Netzwerk- und FTP-Passwort unabhängig voneinander geschützt auf diesem Computer behalten.'],
    ['Start &amp; Ansicht', 'Startmodul, weniger Animationen und Zugang zum Design Editor.'],
    ['Module', 'Nicht benötigte Bereiche aus Navigation und Startansicht ausblenden.'],
    ['Anleitung', 'Öffnet dieses PDF auf Deutsch oder Englisch.'],
    ['Verbindung zurücksetzen',
     'Entfernt gespeicherte Verbindungsangaben; Disk-Sets und Gestaltung bleiben erhalten.']])),
 ('p',
  'Wenn du <b>Sicher speichern</b> nicht aktivierst, bleiben Passwörter nur während der laufenden '
  'App-Sitzung verfügbar. Ist geschützter Speicher auf deinem Computer nicht verfügbar, lässt sich die '
  'Option nicht einschalten.'),
 ('h2', 'Über die App'),
 ('p',
  ('Über die Navigation oder das App-Menü deines Mac öffnest du <b>Über die App</b>. '
   'Neben dem Originalporträt von Breadbin Runner findest du die Version und die Kontaktmöglichkeiten des Projekts. '
   'Die Handbücher liegen unter <b>Einstellungen → Hilfe</b>.')),
 ('h1', '15 — Tastenkürzel'),
 ('table',
  (['Taste', 'Wirkung'],
   [[f'⌘{item["shortcut"]}', item['de']] for item in NAVIGATION if item['shortcut']] +
   [ [ '⌘,', 'Einstellungen'],
    [ '⌘K', 'Live-Tastatur'],
    ['Cmd/Strg+Umschalt+D', 'Design Editor öffnen'],
    ['Cmd/Strg + Plus', 'Ansicht vergrößern'],
    ['Cmd/Strg + Minus', 'Ansicht verkleinern'],
    ['Cmd/Strg + 0', 'Ansichtsgröße zurücksetzen'],
    ['Pfeiltasten', 'In Listen bewegen'],
    ['Enter', 'Geeignete Auswahl öffnen oder starten'],
    ['Doppelklick', 'Ordner öffnen oder geeignetes Programm starten'],
    ['Esc', 'Dialog schließen']])),
 ('p', '⌘1 öffnet das Startdeck, ⌘9 das Weltradio. Ohne eingerichteten Ultimate ist „Dieser Mac“ vorausgewählt. '
  'Der Länderfilter grenzt die 20 Sender ein. Der gewählte Sender bleibt im Ausgabebereich sichtbar.'),
 ('p', 'Am C64 blätterst du mit Links/Rechts durch die Länder. 1 bis 4 startet den Sender der jeweiligen Zeile. '
  'Während des Empfangs wechselt Links/Rechts den Sender. Die Leertaste stoppt und öffnet die Senderwahl.'),
 ('p', 'Für reaktives Gehäuselicht aktiviere die Lichtreaktion und bestätige die Änderungen beim Start in Modern. '
  'Das Profil bleibt beim Senderwechsel aktiv. Beim Stoppen stellt Modern deine vorherigen Werte wieder her.'),
 ('break', None),
 ('h1', '16 — Wenn etwas klemmt'),
 ('h2', 'Die App findet den Ultimate nicht'),
 ('ul',
  ['Stehen Computer und Ultimate im selben Netz? Ein Gäste-WLAN trennt Geräte oft voneinander.',
   'Stimmt die IP noch? Viele Router vergeben nach einem Neustart eine andere. Im Ultimate-Menü '
   'nachsehen.',
   'Ist die REST-Schnittstelle in der Firmware eingeschaltet?',
   'Hat dein Ultimate ein Passwort gesetzt, muss es auch in der App stehen.']),
 ('h2', 'Auf dem Mac: „Netzwerkzugriff reparieren"'),
 ('p',
  'macOS fragt genau einmal, ob ein Programm auf Geräte im lokalen Netzwerk zugreifen darf. Wurde das '
  'damals abgelehnt — oder erschien die Frage hinter einem anderen Fenster und blieb unbeantwortet —, '
  'findet die App den Ultimate nie, ganz gleich wie richtig die Adresse ist. Von außen sieht es aus, '
  'als würde das Gerät einfach nicht antworten.'),
 ('p',
  'Unter <b>Ablage → Netzwerkzugriff reparieren</b> erklärt dir die App das und öffnet auf Wunsch '
  'direkt die zuständige Stelle in den Systemeinstellungen. Dort muss unter <b>Datenschutz &amp; '
  'Sicherheit → Lokales Netzwerk</b> der Schalter für Cyberpunk C64 Command eingeschaltet sein. Danach '
  'die App einmal beenden und neu starten.'),
 ('tip',
  ('WARUM DAS KEIN PROGRAMM SELBST RICHTEN KANN',
   'Die Entscheidung liegt in einer Systemdatenbank, die nur du ändern darfst. Kein Programm kann die '
   'Abfrage erneut auslösen — es kann dich nur an die richtige Stelle führen.')),
 ('h2', 'Der Dateimanager verbindet nicht'),
 ('p',
  ('Prüfe Adresse und lokales Netz. Unter <b>Einstellungen → Verbindung → Erweiterte '
   'Verbindungseinstellungen</b> kontrollierst du FTP-Benutzer und Passwort. Wähle danach <b>Speichern '
   '&amp; verbinden</b>.')),
 ('h2', 'Ein Demo startet nicht'),
 ('p',
  'Probiere <b>Über LOAD starten</b>. Demos mit eigenem Schnelllader wollen wirklich von der Diskette '
  'laden, und der direkte Weg in den Speicher übergeht genau das. Dauert das Laden auffällig lange: Das '
  'ist normal, eine echte Diskette ist eben eine echte Diskette.'),
 ('h2', 'Eine Diskette sieht seltsam aus'),
 ('p',
  'Images mit ungewöhnlicher Spurzahl oder eigenem Dateisystem kann die App nicht immer deuten. Sie '
  'sagt es dann und lässt das Löschen bleiben, statt zu raten. Die Dateien ansehen und herausholen '
  'funktioniert meistens trotzdem.'),
 ('h2', 'Die SID-Sammlung findet kaum etwas'),
 ('p',
  'Dann zeigt der gewählte Ordner vermutlich nicht auf die vollständige Sammlung, sondern auf ein '
  'Update-Paket oder einen Unterordner. Achte darauf, den Ordner zu wählen, der <font '
  'face="Courier">C64Music</font> enthält – oben steht, wie viele Stücke gefunden wurden. Bei der '
  'vollständigen Sammlung sind es Zehntausende.'),
 ('h2', 'Etwas anderes'),
 ('p',
  'Lies zuerst die Rückmeldung in dem Modul, in dem du gearbeitet hast. Sie sagt meist, welcher Schritt '
  'fehlgeschlagen ist. Falls eine Verbindung hängt, prüfe die Einstellungen und versuche es nach einem '
  'Neustart der App erneut.'),
 ('h2', 'Ziehen und Ablegen klappt nicht'),
 ('p',
  'Warte, bis ein laufender Vorgang beendet ist, und ziehe die Datei auf eines der eingeblendeten '
  'Ziele. Eine einzelne Disk öffnet in der Werkstatt das Verzeichnis, mehrere Disks gehen nach Disk '
  'Flip. Zum Schreiben in ein D64 muss dieses zuerst offen sein. Prüfe auch die Dateiendung: Für die '
  'lokalen Listen sind PRG, SEQ und USR vorgesehen.'),
 ('h2', 'Disk Flip zeigt eine Disk, startet aber nichts'),
 ('p',
  ('Wähle im Disk-Set den gewünschten Eintrag und benutze die Einlegetaste mit seinem Dateinamen. Disk '
   'Flip wechselt das Image im laufenden Programm. Für einen Programmstart verwende das Startdeck.')),
 ('h1', '17 — Dank und Kleingedrucktes'),
 ('h2', 'Lizenz und verwendete Software'),
 ('p', 'Der App-Code steht unter GPL-2.0-or-later. FFmpeg steht unter LGPL-2.1-or-later, libsidplayfp unter GPL-2.0-or-later. C64 Pro Mono hat eine eigene Lizenz von Style. Die vollständigen Hinweise liegen im Paket.'),
 ('p', 'Feedback per E-Mail: ' + PROJECT_EMAIL + '. Mit <b>Problem melden</b> öffnest du die GitHub-Issues.'),
 ('h2', 'Zeichensatz nachträglich laden'),
 ('p', 'Unter Einstellungen → Darstellung kannst du eine TTF-, OTF-, WOFF- oder WOFF2-Datei bis 5 MB laden. Die App speichert eine Kopie im Profil. Zurücksetzen stellt C64 Pro Mono wieder her und löscht die Kopie. Für die Lizenz der selbst geladenen Datei bist du verantwortlich.'),
 ('h2', 'Eigene Sender'),
 ('p', 'Unter Weltradio → Sender entdecken kannst du einen eigenen Sender mit Name und HTTP- oder HTTPS-Streamadresse hinzufügen, bearbeiten oder löschen. Die App prüft den Stream vor dem Speichern. Öffne das Weltradio am C64 danach erneut.'),
 ('p', 'Mit „Senderpaket laden…“ importierst du eine JSON-Datei. Der gewählte Dateiname steht neben dem Knopf. „Eigene Lichtfarbe“ schaltet die Farbauswahl für diesen Sender ein.'),
 ('p', 'Diese App wäre ohne die Arbeit anderer nicht möglich. Der Dank geht an:'),
 ('ul',
  ['Das <b>Ultimate</b>-Team für die Hardware und die offene Schnittstelle, die all das erst erlaubt.',
   'Die Pflegerinnen und Pfleger der <b>High Voltage SID Collection</b>, die seit Jahrzehnten ein '
   'Musikarchiv zusammenhalten, das seinesgleichen sucht.',
   'Style, für die Schrift <b>C64 Pro Mono</b>, die dieser App ihr Gesicht gibt.',
   'Alle, die für einen Heimcomputer von 1982 noch heute Demos, Spiele und Musik schreiben.']),
 ('p',
  'Cyberpunk C64 Command ist ein Fanprojekt der Community ohne Verbindung zu Commodore, zum Ultimate-Team '
  'oder zur High Voltage SID Collection. Für Hinweise und Wünsche nutze <b>Feedback per E-Mail</b> '
  'unter „Über die App“ oder die Projektseite auf GitHub.'),
 ('p',
  ('„SID Check“ testet den Ton mit leisem Rauschen. Die High Voltage SID Collection erhältst du separat. '
   'Die Nutzungsbedingungen stehen auf hvsc.c64.org.')),
 ('p',
  'Und noch etwas, das keine Anleitung schreiben kann: Der schönste Teil an alldem ist nicht die '
  'Oberfläche. Es ist der Moment, in dem der Bildschirm nebenan blau aufleuchtet, das Laufwerk rattert '
  'und etwas losgeht, das jemand vor vierzig Jahren geschrieben hat.'),
 ('space', 14),
 ('p', '<font color="#6c5eb5" face="Courier">READY.</font>')]
