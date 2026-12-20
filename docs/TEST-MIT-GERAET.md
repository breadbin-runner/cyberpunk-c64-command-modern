# Prüfungen mit dem C64 Ultimate

Diese Liste gilt für die Community-Ausgabe 3.23.8 auf Apple Silicon. Die offenen Prüfpunkte erfordern einen echten Ultimate. Für jede Prüfung App-Version, Firmware, Core, macOS-Version und Ergebnis notieren. Keine Passwörter, Netzwerkadressen, Seriennummern oder Profilkopien veröffentlichen.

Vorab die aktuelle Arbeit an C64 und Mac sichern. Nur in einer freien Sitzung mit einer separaten App-Testkopie und einem leeren Testprofil arbeiten. Als Ausgangspunkt eignen sich BASIC READY, ein LAN-Kabel, eine bestätigte WLAN-Verbindung und eine bekannte Möglichkeit, WLAN direkt am Gerät wieder einzuschalten. Keine Änderungen ins Flash speichern. Für das Livebild genügt ein stummes Testbild. Andere Videoübertragungen vorher beenden.

## Live-Tastatur

- [ ] Den gekoppelten Ultimate über seinen Gerätenamen verbinden. In BASIC bei READY mit ⌘K die Live-Tastatur öffnen. Über mindestens 15 Sekunden einzelne Buchstaben und kurze Folgen ohne RETURN tippen. Nach einer Pause von sechs Sekunden weitertippen. Es darf keine wiederkehrende Sekundenpause geben. Eine gehaltene Cursortaste muss beim Loslassen und beim Schließen mit Esc stoppen.

## 1. WLAN-Pause und Rückstellung

- [ ] **Normaler Abschluss.** Ausgangsseite, Markierung und WLAN-Status notieren. Bei einem fehlgeschlagenen Direktstart im Livebild die WLAN-Pause bewusst wählen und erneut versuchen. Für einen Test ohne echten Verbindungsfehler in einer Testkopie nur den ersten Streamstart simuliert ablehnen. Beim ersten Menüschritt muss der Prüfvermerk vorliegen. Vor „Disable“ muss er den vorherigen aktiven WLAN-Zustand, Geräte-ID, Zeit, Menüstatus, Seite und Zeile enthalten. Beim Stoppen müssen WLAN, Menü und Markierung zurückkehren. Nach bestätigter Antwort über WLAN muss der Vermerk verschwinden.
- [ ] **WLAN vorher aus.** Einmal mit bereits ausgeschaltetem WLAN und bestätigtem Ethernet starten. Beim Stoppen bleibt WLAN aus. Es darf keine Aufforderung zum Einschalten entstehen.
- [ ] **App beenden.** Während einer bestätigten Pause die Mac-App regulär beenden. Der Worker muss die Rückstellung abschließen. Ein sofortiger Neustart darf keinen zweiten Schaltvorgang auslösen.
- [ ] **Unterbrochene Rückstellung.** In der isolierten Testkopie nach bestätigter Pause nur den Test-Worker abbrechen. Den Mac dafür nicht hart ausschalten. Beim Neuverbinden über LAN muss für dasselbe Gerät ein Hinweis erscheinen. „Später“ darf keine Menütaste senden. Mit einem anderen Gerät darf kein Hinweis erscheinen. Wieder mit dem ersten Gerät verbinden und „Ja“ wählen. Erwartet werden Identitätsprüfung, falls nötig genau der Weg zu „Enable“, bestätigte WLAN-Antwort und Löschung des Vermerks. Dabei darf kein Videostream starten.
- [ ] **Zwischenzeitlich manuell eingeschaltet.** Vor dem Bestätigen WLAN am Gerät selbst einschalten. Bei bereits bestätigter WLAN-Antwort muss „Ja“ den Vermerk ohne Menüeingriff entfernen. Bei veränderter DHCP-Adresse die Zuordnung zum selben Gerät kontrollieren.
- [ ] **Verlust des LAN-Rückwegs.** In einer freien Testsitzung die Rückverbindung während der Pause unterbrechen. Erwartet werden eine sichtbare Warnung und ein erhaltener Vermerk. LAN wieder anschließen, denselben Ultimate verbinden und die Wiederherstellung bestätigen. Falls erforderlich direkt am C64 einschalten.

## 2. Menü, Flash und Neustart

- [ ] **Direkter LAN-Weg.** Mit geschlossenem Menü und bewegter, stummer Testgrafik starten und stoppen. Anschließend mit bereits offenem Menü und mit sichtbarem Dialog wiederholen. Die App darf keine Menütasten senden, das Menü nicht umschalten und das WLAN nicht verändern. Auch nach fehlenden Videopaketen bleibt es beim direkten Weg, bis die Pause ausdrücklich gewählt wird.
- [ ] **Unbekannte Ansicht.** Bei offenem, unbekanntem Dialog den ausdrücklich gewählten Menüweg testen. Erwartet wird ein Abbruch ohne Return, Bestätigung oder Auswahl einer Datei.
- [ ] **Flash-Rückfrage.** Beim Zurückgehen aus dem WLAN-Menü prüfen, ob „Save changes to Flash?“ erscheint. Nur bei nach zweimaligem Lesen bestätigter eigener Rückfrage darf die App mit N ablehnen. Bei einer anderen oder wechselnden Meldung muss sie anhalten. Die App darf nie „Yes“ wählen.
- [ ] **Persistenz von Disable klären.** Nur an einem freien Gerät ohne ungesicherte RAM- oder REU-Inhalte und nach bestätigter Ausgangslage testen. Bei aktivem WLAN im Testlauf „Disable“ ohne Flash-Speicherung ausführen und den Test-Worker wie oben unterbrechen. Das gesamte Ultimate neu starten und danach in einem getrennten Versuch vollständig aus- und wieder einschalten. Ein bloßer C64-Reset reicht als Nachweis nicht. Jeweils vor einer App-Rückstellung WLAN-Status und Erreichbarkeit prüfen. Offen ist, ob „Disabled“ erhalten bleibt. Beide Beobachtungen getrennt protokollieren. Danach den Ausgangszustand wiederherstellen und prüfen.

## 3. Firmware und LAN-Zuordnung

- [ ] **Firmware 1.2.1.** Am bestätigten Gerät Livebild und die bewusst gewählte WLAN-Pause prüfen. Mit freigegebenem Testmaterial SID-Licht und Studiolicht in den ausgewählten Zonen prüfen. Nach dem Verlassen müssen die ursprünglichen Einstellungen wieder gelten. Bei JiffyDOS die Erkennung mit Core 1.50 und bekannter ROM-Konfiguration prüfen. Dafür ist kein ROM-Wechsel erforderlich.
- [ ] **Andere Firmware.** Nur an einem bereits entsprechend ausgestatteten Gerät prüfen. Kein Firmware-Update für diesen Test. Es müssen geprüfte und erkannte Version erscheinen. Für gesperrte Funktionen dürfen keine Streamstarts, Menütasten oder Schreibzugriffe erfolgen. Eine neue Version erst nach separater Abnahme je Funktion freigeben.
- [ ] **Gepackte App und DHCP.** Über Finder oder LaunchServices starten. Den Vergleich von direktem arp und einmaligem Dienst im gepackten Worker bei einem macOS- oder Electron-Wechsel wiederholen. Nur Exit-Code, leere oder vollständige Ausgabe und Trefferzahl der gepaarten Anschlüsse erfassen. Bei mehrdeutiger Zuordnung darf kein Stream starten. Kein Terminalfenster oder dauerhaftes Anmeldeobjekt darf erscheinen.

Nach Abschluss WLAN, Licht, Menü, laufendes Programm und Laufwerke mit der Ausgangslage vergleichen. Eine verbleibende Rückstellungsdatei erst nach Klärung bearbeiten.
