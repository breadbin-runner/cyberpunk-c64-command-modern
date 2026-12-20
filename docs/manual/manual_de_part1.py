# -*- coding: utf-8 -*-
"""Deutscher Handbuchtext."""

FOOTER = {'title': 'Cyberpunk C64 Command — Bedienungsanleitung',
 'author': 'Cyberpunk C64 Command',
 'subject': 'Bedienungsanleitung für Cyberpunk C64 Command auf macOS und Windows',
 'running': 'Cyberpunk C64 Command — Bedienungsanleitung',
 'left': 'Cyberpunk C64 Command'}

BLOCKS = [('title', 'CYBERPUNK C64 COMMAND MODERN'),
 ('subtitle', 'Bedienungsanleitung für macOS · Version 3.22.1'),
 ('lead',
  'Ein Brotkasten mit Netzwerkanschluss ist eine wunderbar absurde Sache. Diese App macht das Beste daraus: '
  'Sie legt Disketten ein, startet Programme, durchstöbert dein SID-Archiv und dreht das Gehäuselicht auf – '
  'alles vom Schreibtisch aus, während der C64 auf dem Tisch daneben genau das tut, was er 1982 auch schon '
  'konnte.'),
 ('p',
  'Diese Anleitung erklärt alles, was die App kann, in der Reihenfolge, in der man es üblicherweise braucht. '
  'Du musst sie nicht von vorn bis hinten lesen. Wenn du schon weißt, was du suchst, spring ins '
  'entsprechende Kapitel.'),
 ('h2', 'Inhalt'),
 ('toc',
  [('1', 'Was du brauchst'),
   ('2', 'Der erste Start'),
   ('3', 'Die Oberfläche verstehen'),
   ('4', '⌘6 - Disk-Werkstatt'),
   ('5', 'Programme starten: die beiden Wege'),
   ('6', '⌘2 – Dateien'),
   ('7', '⌘5 – Gerät steuern'),
   ('8', '⌘1 – Startdeck'),
   ('9', 'Lichtstudio'),
   ('10', '⌘4 – SID-Musik'),
   ('11', '⌘7 — Transferzentrale'),
   ('12', '⌘8 — PCM/REU Audio-Studio'),
   ('13', 'Die Gestaltung ändern'),
   ('14', 'Einstellungen und Module'),
   ('15', 'Tastenkürzel'),
   ('16', 'Wenn etwas klemmt'),
   ('17', 'Dank und Kleingedrucktes')]),
 ('break', None),
 ('h1', '1 — Was du brauchst'),
 ('p',
  ('Auf dem Mac kannst du Disketten bearbeiten, SIDs hören, WAV-Dateien vorbereiten und Weltradio hören. '
   'Für Geräteaktionen brauchst du einen C64 Ultimate im selben Netzwerk.')),
 ('ul',
  ['Einen Mac mit Apple Silicon und macOS 13 oder neuer.',
   'Für Gerätefunktionen einen <b>C64 Ultimate</b> oder ein Ultimate-64-Board im selben Netzwerk. Die '
   'REST-Schnittstelle muss eingeschaltet sein; für den Dateimanager wird auch FTP benötigt.',
   'Die <b>IP-Adresse</b> oder den Hostnamen des Ultimate. Beides findest du in dessen '
   'Netzwerkeinstellungen.',
   'Optional: D64-, D71- oder D81-Images, PRG-, CRT-, SID- oder MOD-Dateien und eine entpackte High '
   'Voltage SID Collection.']),
 ('p',
  'Auch ohne Verbindung kannst du Disk-Images lokal öffnen und D64-Dateien bearbeiten. Eine eingelesene '
  'SID-Sammlung lässt sich durchsuchen; zum Abspielen auf dem Ultimate muss es erreichbar sein.'),
 ('h2', 'Installation auf dem Mac'),
 ('ol',
  ['Öffne das Apple-Silicon-Paket und kopiere die App nach <b>Programme</b>.',
   'Falls macOS beim ersten Start nachfragt, öffne das Kontextmenü der App und wähle <b>Öffnen</b>. '
   'Folge der angezeigten Freigabe.']),
 ('h2', 'Ein vorhandenes Profil verwenden'),
 ('p',
  ('Modern übernimmt das lokale Profil der Hauptanwendung. Beende die andere Ausgabe, bevor du Modern '
   'mit demselben Profil startest.')),
 ('tip',
  ('GUT ZU WISSEN',
   'Für lokale Disk-Arbeit darf die Ultimate-Adresse leer bleiben. Wenn du später dein Gerät verbindest, '
   'trägst du sie einfach in den Einstellungen ein.')),
 ('h1', '2 — Der erste Start'),
 ('p',
  ('Escape überspringt die Startanimation. Du kannst direkt lokal starten oder dich durch vier Entscheidungen führen lassen. Der Assistent zeigt '
   'deine Auswahl auf der fünften Seite.')),
 ('h2', 'Der Einrichtungsassistent'),
 ('ol',
  ['Wähle die Sprache.',
   'Wähle Animationen oder reduzierte Bewegung. <b>Startanimation ansehen</b> öffnet die Vorschau.',
   'Wähle den gefundenen Ultimate, gib eine Adresse ein oder klicke auf <b>Ohne Gerät fortfahren</b>.',
   'Wähle die Startansicht für die nächsten Programmstarts.']),
 ('p',
  ('Auf der Übersicht kannst du jede Entscheidung einzeln ändern. <b>App öffnen</b> übernimmt die '
   'Auswahl. Unter <b>Einstellungen → Hilfe</b> öffnest du später direkt die Übersicht deines Profils.')),
 ('tip',
  ('PASSWÖRTER SIND OPTIONAL',
   'Braucht dein Ultimate ein Netzwerk- oder FTP-Passwort, trägst du es später unter Einstellungen → '
   'Verbindung ein. Mit „Passwort sicher speichern“ bleiben die Zugangsdaten geschützt auf diesem '
   'Computer; ohne diese Option gelten sie nur für die laufende Sitzung.')),
 ('h2', 'Die Verbindung später ändern'),
 ('ol',
  ['Klicke oben rechts auf den Verbindungsstatus oder öffne <b>Einstellungen → Verbindung</b>.',
   'Schalte <b>Ultimate aktivieren</b> ein.',
   'Wähle das gefundene Gerät oder trage seine Adresse und bei Bedarf das Netzwerkpasswort ein.',
   'Klicke auf <b>Speichern &amp; verbinden</b>.']),
 ('p',
  'Klappt es, steht oben rechts <b>Verbunden</b> und daneben die erkannte Firmware. Mit <b>Automatisch '
  'verbinden</b> baut die App diese Verbindung beim nächsten Start selbst auf.'),
 ('h2', 'Den Dateimanager verbinden'),
 ('p',
  'Der Dateimanager (⌘2) spricht per FTP direkt mit dem Ultimate. Die Verbindung steckt bereits in der App – '
  'du brauchst weder ein Hilfsprogramm noch ein offenes Terminalfenster.'),
 ('ol',
  ['Unter <b>Dateimanager · FTP</b> den Benutzernamen eintragen. Meist ist das <font '
   'face="Courier">anonymous</font>.',
   'Hat der FTP-Zugang ein Passwort, kommt es ins Feld darunter.',
   'Auf <b>Speichern &amp; verbinden</b> klicken. Beim Öffnen von <b>⌘2</b> verbindet sich der Dateimanager '
   'von selbst.']),
 ('tip',
  ('KEIN ZWEITES PROGRAMM NÖTIG',
   'FTP ist in die App eingebaut und verwendet dieselbe Ultimate-Adresse. Ein Terminalfenster brauchst du '
   'nicht. Netzwerk- und FTP-Passwort lassen sich getrennt und nur auf Wunsch sicher speichern.')),
 ('h1', '3 — Die Oberfläche verstehen'),
 ('p',
  ('Im breiten Fenster stehen die Arbeitsbereiche links. Im schmalen Fenster öffnet <b>Bereich '
   'wählen</b> das Menü. Der aktuelle Bereich ist hervorgehoben. Mit Tab und Enter springst du direkt zum Arbeitsbereich.')),
 ('h2', 'Das Startdeck'),
 ('p',
  ('Im Startdeck (⌘1) eine Datei über <b>Vom Computer …</b> auswählen oder ablegen. Bei '
   'aktivierter Geräteanbindung steht auch <b>Vom Ultimate …</b> bereit. Nach Wahl einer Disk öffnet '
   '<b>Verzeichnis ansehen</b> ihre Dateiliste. Ohne Ultimate ist dies die hervorgehobene Aktion.')),
 ('h2', 'Werkzeuge und Schnellzugriff'),
 ('p',
  ('In der <b>Werkzeugübersicht</b> findest du Disk Flip, SID-Musik, Disk-Werkstatt, Transferzentrale, '
   'PCM/REU-Studio, Weltradio und Lichtstudio. Im Startdeck führt <b>Alle Werkzeuge ›</b> zur Übersicht.')),
 ('h2', 'Die Statuszeile'),
 ('p', 'Dateizugriff (FTP) wird bei Bedarf verbunden; ein fehlgeschlagener Verbindungsversuch wird gesondert angezeigt.'),
 ('p',
  'Eine Rückmeldung auf der aktiven Seite zeigt, was gerade geschieht oder zuletzt passiert ist. Bei '
  'längeren Vorgängen siehst du den Fortschritt. Die Verbindungsanzeige steht oben rechts im Kopfbereich.'),
 ('h2', 'Einstellungen'),
 ('p',
  ('<b>Einstellungen</b> öffnet Verbindung, Darstellung, Module und Hilfe. Angaben zum Netzwerk prüfst '
   'du unter <b>Verbindung</b>. Beim Schließen kehrst du in deinen Arbeitsbereich zurück.')),
 ('h2', 'Info, Hilfe und Ansicht'),
 ('p',
  ('<b>Über die App</b> zeigt Version und Feedback. Beide Handbücher findest du unter '
   '<b>Einstellungen → Hilfe</b>. Mit Cmd + Plus oder Minus änderst du den Zoom, Cmd + 0 setzt ihn '
   'zurück.')),
 ('h2', 'Ziehen und Ablegen'),
 ('p',
  ('Ziehst du Dateien aus Finder, Explorer oder einer Liste in die App, zeigt dir die aktive Seite '
   'passende Ziele. Achte auf deren Beschriftung: <b>Vorbereiten</b> legt Dateien nur in eine lokale '
   'Liste, <b>Auf Ultimate übertragen</b> schreibt auf dessen Speicher und <b>In D64 kopieren</b> ändert '
   'das offene Image. Im Startdeck kannst du das direkte Starten einer einzeln abgelegten Datei unter '
   'Darstellung einschalten.')),
 ('h2', 'Drag-and-drop: ein kurzer Rundgang'),
 ('table',
  (['Du ziehst ...', 'Das passiert'],
   [['Ein D64 in ⌘6', 'Die Werkstatt zeigt sein Verzeichnis. Ein zweites einzelnes D64 ersetzt die Ansicht.'],
    ['Mehrere Disks', 'Sie landen in Disk Flip, in der Reihenfolge des Hinzufügens. Noch kein Mount.'],
    ['PRG in lokale Liste',
     'Die Datei wird vorbereitet. Erst „In D64 kopieren“ schreibt in die offene Disk.'],
    ['Dateien in ⌘2',
     'Auf „Lokale Dateien bereitlegen“: lokale Liste. Auf „Auf Ultimate übertragen“: Upload in den aktuellen '
     'Ordner.'],
    ['SID in ⌘4', '„Eigene SIDs“ öffnet sich und zeigt die Details des importierten Titels.']])),
 ('p',
  'Bei einem Drag innerhalb der App darfst du mehrere markierte Dateien gemeinsam bewegen. Wenn du lieber '
  'klickst, findest du dieselben Schritte auch als Knöpfe. Entscheidend ist immer das beschriftete Ziel, auf '
  'dem du loslässt.'),
 ('break', None),
 ('h1', '4 — ⌘6: Die Disk-Werkstatt'),
 ('lead',
  'Hier öffnest du ein Disk-Image, siehst seine Dateien und entscheidest in Ruhe, was damit geschehen soll.'),
 ('h2', 'Ein Image öffnen und wieder schließen'),
 ('p',
  '<b>Disk-Image öffnen</b> lädt ein D64, D71 oder D81 vom Computer. Eine einzelne hineingezogene Disk '
  'öffnet die Werkstatt ebenfalls. Ziehst du mehrere Images zugleich hinein, landen sie als geordnetes Set '
  'in <b>Disk Flip</b>. Weitere einzelne Images kannst du jederzeit öffnen; das bisherige Verzeichnis wird '
  'dabei ersetzt.'),
 ('p',
  '<b>Verzeichnis leeren</b> schließt nur das gerade angezeigte Image. Die Dateien im Image werden dadurch '
  'nicht gelöscht und Disk Flip bleibt erhalten. Falls du ungespeicherte Änderungen hast, fragt die App vor '
  'dem Schließen oder Wechseln nach.'),
 ('h2', 'Verzeichnis und Vorschau'),
 ('p',
  ('Links wählst du einen Eintrag, rechts erscheinen passende Aktionen und eine Vorschau. Bilder wie '
   'Koala oder Hires werden angezeigt, SID-Dateien mit ihren Musikdaten, BASIC-Programme als Listing und '
   'andere Dateien als Hex-Ansicht. Doppelklick oder Enter startet ein geeignetes Programm. In schmalen '
   'Arbeitsbereichen rücken Liste und Vorschau zusammen. Bei sehr wenig Breite stehen sie untereinander.')),
 ('p',
  'Der Filter hilft bei vollen Disketten. Einträge ohne Daten bleiben sichtbar und lassen sich nicht starten. Unter '
  '<b>Disk-Werkstatt → Disk-Analyse → Verzeichnis</b> siehst du die Originalzeichen im 40-Spalten-Raster '
  'des C64. Bilden mehrere Dateinamen ein Bild, erscheint ihre Directory-Art mit Linien, Flächen und '
  'inversen Zeichen. <b>BAM</b> zeigt die belegten und freien Sektoren.'),
 ('h2', 'Dateien bewegen'),
 ('table',
  (['Weg', 'Ergebnis'],
   [['Computer → lokale Liste',
     'PRG-, SEQ- und USR-Dateien werden erst vorbereitet. Noch ändert sich kein Image.'],
    ['Lokale Liste → D64',
     'Kopiert ausgewählte Dateien in das offene D64. Danach Kopie speichern … wählen.'],
    ['Disk → lokale Liste', 'Holt eine Kopie aus dem Image. „Auf diesem Computer speichern“ legt sie dauerhaft ab.'],
    ['Eine Disk hineinziehen', 'Öffnet sie in der Werkstatt; mehrere Disks füllen Disk Flip.']])),
 ('p',
  'Du kannst Dateien auch mit den Knöpfen hinzufügen, extrahieren und in den Sammelkorb legen. Beim '
  'Schreiben in ein D64 nimmt die App bis zu 64 PRG-, SEQ- oder USR-Dateien pro Vorgang an, jeweils '
  'höchstens 1 MB. D71 und D81 lassen sich ansehen und extrahieren; die Bearbeitung des Verzeichnisses ist '
  'auf D64 begrenzt.'),
 ('h2', 'Speichern und Sammelkorb'),
 ('p',
  'Änderungen an einem D64 sind zunächst nur in der offenen Arbeitskopie. <b>Kopie speichern …</b> '
  'schreibt ein neues Image auf deinen Computer. Im <b>Sammelkorb</b> sammelst du Dateien aus mehreren '
  'Images oder von deinem Computer und stellst daraus eine neue Disk zusammen.'),
 ('tip',
  ('BEI UNGEWÖHNLICHEN DISKS',
   'Die BAM zeigt bei unterstützten 40-Spur-D64s auch die zusätzlichen Spuren. Wenn ein Format nicht sicher '
   'erkannt wird, bleiben riskante Schreibaktionen gesperrt. Speichere eine Kopie, bevor du ein wichtiges '
   'Image bearbeitest.')),
 ('h2', 'Disk Flip (⌘3)'),
 ('p',
  ('Öffne <b>Disk Flip</b> über die Navigation oder <b>Disk-Set öffnen</b> im Startdeck. Füge D64, D71 '
   'oder D81 hinzu. Wähle A oder B als Laufwerk und markiere die gewünschte Seite in der Liste. Die '
   'Einlegetaste nennt die ausgewählte Disk. Der Wechsel erfolgt schreibgeschützt und ohne Reset.')),
 ('p',
  ('Neben „Disks hinzufügen“ kannst du das Set laden oder exportieren. Unter der Liste kannst du es benennen oder lokal als Sitzung speichern. Aus der '
   'Disk-Werkstatt führt <b>Disk verwalten → Disk-Set öffnen</b> direkt zum Set.')),
 ('break', None),
 ('h1', '5 — Programme starten: die beiden Wege'),
 ('lead',
  'Für eine Disk gibt es einen schnellen Start und den Weg über echte LOAD-Befehle. Wenn ein Demo beim '
  'ersten Weg hängen bleibt, probiere den zweiten.'),
 ('h2', 'Einlegen &amp; starten'),
 ('p',
  'Die App legt das Image ein, holt das Programm heraus und schiebt es direkt in den Speicher des C64. Das '
  'geht schnell und funktioniert bei den allermeisten Programmen.'),
 ('h2', 'Über LOAD starten'),
 ('p',
  'Hier macht die App das, was du sonst selbst tippen würdest: Sie legt das Image ein, setzt den C64 zurück, '
  'wartet auf den BASIC-Start und tippt dann <font face="Courier">LOAD"*",8,1</font> gefolgt von <font '
  'face="Courier">RUN</font> – Zeichen für Zeichen in den Tastaturpuffer, so als säßest du davor.'),
 ('p',
  'Das ist langsamer, aber ehrlicher: Das Programm wird wirklich von der Diskette geladen, mit allem, was '
  'dazugehört. Demos mit eigenem Schnelllader brauchen genau das, weil ihr Lader selbst auf die Diskette '
  'zugreifen will.'),
 ('tip',
  ('DIE APP MERKT SICH, WAS FUNKTIONIERT HAT',
   'Welcher Weg bei einem Image geklappt hat, merkt sich die App. Beim nächsten Mal nimmt sie gleich den '
   'richtigen. Du kannst jederzeit trotzdem den anderen wählen.')),
 ('p',
  'Ein Hinweis zur Geduld: Nach dem Einlegen wartet die App ein paar Sekunden, bevor sie den C64 '
  'zurücksetzt. Das Einlegen bringt das Laufwerk kurz aus dem Tritt, und ein Reset mitten hinein hilft '
  'niemandem. Danach dauert das eigentliche Laden so lange, wie es bei einer echten Diskette eben dauert.'),
 ('h2', 'SID-Dateien'),
 ('p',
  ('Ein SID-Stück kannst du lokal auf dem Mac hören. Für die Wiedergabe auf dem Ultimate wählst du die '
   'Geräteausgabe.')),
 ('h2', 'Nur einlegen oder wirklich starten?'),
 ('p',
  '<b>Nur einlegen</b> wechselt die Disk im gewählten Laufwerk ohne Reset und ohne Programmstart. <b>Einlegen &amp; starten</b> startet den ersten geeigneten PRG-Eintrag. Falls keine startbare PRG vorhanden ist, '
  'kannst du die Disk trotzdem einlegen und am C64 selbst weiterarbeiten.'),
 ('break', None),
 ('h1', '6 — ⌘2: Dateien'),
 ('lead', 'Deine Ordner auf dem Ultimate, direkt aus der App erreichbar.'),
 ('p',
  'Oben siehst du den aktuellen Pfad. Klicke einen Ordner doppelt an, um hineinzugehen; die Pfadleiste '
  'bringt dich zurück. Suche und Sortierung helfen in großen Verzeichnissen. Nach der Auswahl zeigt die '
  'rechte Seite nur passende Aktionen.'),
 ('h2', 'Dateien vom Computer übertragen'),
 ('ol',
  ['Wähle <b>Dateien auswählen</b> oder ziehe Dateien in <b>Lokale Dateien bereitlegen</b>. Sie stehen danach '
   'in der lokalen Liste.',
   'Markiere eine oder mehrere Dateien und nutze <b>Auswahl übertragen</b>, oder ziehe sie auf <b>Auf '
   'Ultimate übertragen</b>. Ziel ist der aktuell geöffnete Ordner.',
   'Warte auf die Rückmeldung. Die lokale Liste ist nur eine Arbeitsliste; <b>Liste leeren</b> löscht keine '
   'Originaldatei.']),
 ('p',
  'Ziehst du eine Datei vom Ultimate in eine lokale Liste, entsteht dort eine Kopie. Mit <b>Auf diesem Computer '
  'speichern</b> legst du sie dauerhaft ab. Umbenennen und Löschen im Ultimate betreffen dagegen die '
  'Datei auf dessen Speicher und verlangen eine bewusste Aktion.'),
 ('h2', 'Disk-Images und Programme'),
 ('p',
  'Wähle ein D64, D71 oder D81 und nutze <b>In Werkstatt öffnen</b>, um sein Verzeichnis zu sehen. <b>Zu '
  'Disk Flip hinzufügen</b> merkt es für spätere Wechsel vor. <b>Mounten</b> legt es ohne Reset ein; '
  '<b>Mounten &amp; Reset</b> startet den C64 neu. Bei PRG, CRT und SID erscheint eine passende Start- oder '
  'Abspielaktion.'),
 ('tip',
  ('DIREKT VOM ULTIMATE',
   'Liegt ein Image bereits auf dem Ultimate, kann es von dort gemountet werden. Zum Bearbeiten öffnet die '
   'Werkstatt eine Arbeitskopie; erst ein ausdrücklicher Speicherschritt schreibt eine Datei auf deinen '
   'Computer.')),
 ('p',
  ('Für den Dateimanager zeigt die App bei bestehender Verbindung zuerst die Dateien auf dem Ultimate. Vorgemerkte Dateien findest du in der lokalen Ablage. Die FTP-Verbindung ist eingebaut. Falls die Liste leer bleibt, '
   'prüfe unter Einstellungen → Verbindung Adresse, FTP-Benutzer und gegebenenfalls das FTP-Passwort.')),
 ('h1', '7 — ⌘5: Gerät steuern'),
 ('lead', 'Alles, wofür du sonst aufstehen und Knöpfe drücken müsstest.'),
 ('table',
  (['Bereich', 'Was du findest'],
   [['Laufwerke A und B', 'Image einlegen, auswerfen, Laufwerk zurücksetzen, ein- und ausschalten.'],
    ['C64-Steuerung', 'Zurücksetzen, neu starten, anhalten und fortsetzen, Menütaste.'],
    ['System', 'Die harten Befehle des Ultimate – mit Bedacht zu benutzen.'],
    ['Konfiguration', 'Änderungen dauerhaft im Ultimate speichern.']])),
 ('p',
  '<b>Image einlegen</b> überträgt dabei das Image, das gerade in der Werkbank offen ist, als '
  'schreibgeschützte Probe. Zum echten Arbeiten mit einer Diskette nimmst du besser den Weg über den '
  'Dateimanager.'),
 ('tip',
  ('JIFFYDOS',
   'Vorhandene ROMs erkennt Modern automatisch. Fehlen sie, öffne <b>Einrichten …</b> und wähle dein '
   'gekauftes ZIP oder die Originaldateien für C64 und 1541-II. Bestätige beim Ein- oder Ausschalten den '
   'C64-Neustart. Die ROM-Auswahl gilt für die Gerätesitzung. Die Dateien bleiben auf dem Ultimate.')),
 ('h1', '8 — ⌘1: Startdeck'),
 ('lead',
  'Eine Datei auswählen, die Aktion prüfen, dann bewusst starten - so bleibt der Medienstart übersichtlich.'),
 ('ol',
  ['<b>Vom Computer …</b> anklicken oder eine Datei in die Karte ziehen. PRG, CRT, SID, MOD sowie D64, '
   'D71 und D81 werden angenommen.',
   'Bei einem Disk-Image das Ziellaufwerk A oder B wählen. <b>Nur einlegen</b> wechselt die Disk ohne '
   'Programmstart; <b>Einlegen &amp; starten</b> startet einen geeigneten PRG-Eintrag.',
   'Bei PRG oder CRT <b>Starten</b> wählen, bei SID oder MOD <b>Abspielen</b>. MOD-Wiedergabe hängt von '
   'der Firmware ab.']),
 ('p',
  'Eine weitere einzelne D64 ersetzt die Auswahl in der Karte. Mehrere gemeinsam abgelegte D64-, D71- oder '
  'D81-Dateien werden zu Disk Flip hinzugefügt; dabei wird noch keine Disk eingelegt. Eine gespeicherte '
  'Set-Datei kannst du hier ebenfalls laden.'),
 ('h2', 'Aus der Werkstatt und aus Disk Flip'),
 ('p',
  'Unter <b>Aus Disk-Werkstatt</b> kannst du den dort ausgewählten PRG-Eintrag starten oder eine SID '
  'abspielen. Der Bereich ist standardmäßig eingeklappt. Wählst du in Disk Flip <b>Im Startdeck</b>, wird '
  'genau diese Disk oben vorbereitet. Die Werkstatt wechselt dabei ebenfalls auf dieses Image; die '
  'Disk-Flip-Liste bleibt bestehen.'),
 ('tip',
  ('DISKWECHSEL WÄHREND EINES SPIELS',
   'Für mehrteilige Spiele und Demos nutzt du die nächste Disk in Disk Flip. Der Wechsel legt nur ein neues '
   'Image ein und setzt den C64 nicht zurück.')),
 ('break', None)]
