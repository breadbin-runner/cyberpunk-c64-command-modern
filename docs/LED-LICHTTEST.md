# LED-Lichttest für Apple Silicon (historischer Teststand)

Für die aktuelle App gilt der Abschnitt [Musikreaktive Beleuchtung](PCM-REU-PLAYER.md#musikreaktive-beleuchtung). Diese Seite dokumentiert eine frühere separate Test-App.

Diese Testversion ergänzt das PCM/REU Audio-Studio um einen separaten
Licht-Player. Der normale Player bleibt verfügbar.

**Wichtig bei der ersten Verbindung:** macOS fragt für diese eigene Test-App
erneut nach Zugriff auf das **Lokale Netzwerk**. Bitte erlauben. Falls die
Abfrage früher abgelehnt wurde: **Systemeinstellungen → Datenschutz &
Sicherheit → Lokales Netzwerk** öffnen und den Schalter für die LED-Test-App
einschalten. macOS kann sie dort wegen des internen Electron-Namens noch als
**Cyberpunk C64 Command LED Test 2** anzeigen; im Finder heißt sie
**Cyberpunk C64 Command LED Test 4**. Danach die Test-App neu starten und in
den App-Einstellungen **Speichern & verbinden** wählen.

Der LED-Test benötigt REST und den Ultimate DMA Service; eine FTP-Verbindung
ist dafür nicht erforderlich. Für den Dateimanager muss das FTP-Passwort dem
**Ultimate-Netzwerkpasswort** entsprechen, falls eines eingestellt ist.

1. Im Ultimate-Menü **UltiSID1-A** auf **$D400** legen.
2. Unter **LED Strip Settings** und gegebenenfalls **Keyboard Lighting**
   jeweils **SID Music** und **LedStrip SID Select: UltiSID1-A** wählen.
3. Im Audiomixer **Vol UltiSid 1** stummschalten. Der PCM-Sampler muss hörbar
   bleiben. Falls ein echter SID ebenfalls auf $D400 liegt, dessen Ausgabe
   ebenfalls prüfen.
4. In der App das **WAV · PCM · REU**-Modul öffnen und einen Ausschnitt wählen,
   der in die 16-MB-REU passt. Unter **Experimentell (Beta): Gehäuse- und
   Tastaturlicht im Takt** auf **Übertragen & Licht testen** klicken.

Die App berechnet vor dem Start rhythmische Impulse aus dem WAV. Das C64-PRG
spielt weiterhin das PCM-Sample aus der REU und steuert parallel zwei
UltiSID-Hüllkurven an. Rot und Blau sollten als pinke Lichtimpulse auf die
Beats reagieren. Pause, Stopp und Ende schalten die SID-Gates ab.

Dies ist ein Hardwareversuch. Der generierte Maschinencode und der
REU-Transfer sind lokal geprüft; die tatsächliche Lichtwirkung auf dem
Ultimate ist noch nicht bestätigt. Die App ändert keine Geräteeinstellungen.
