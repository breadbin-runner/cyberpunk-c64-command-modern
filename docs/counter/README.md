# Freiwilliger Installationszähler

In diesem Community-Stand bleibt der Schalter „Meine Installation mitzählen“ beim ersten Start und bei älteren Profilen ohne gespeicherte Entscheidung aus. Er steht auf der Seite „Startansicht“ der Einrichtung und unter Einstellungen → Verbindung.

Sowohl die Meldung über `POST /increment` als auch der Abruf über `GET /count` sind nur mit Einwilligung erlaubt, weil Cloudflare bei beiden Anfragen die IP-Adresse sieht. Die App sendet eine leere Meldung ohne Benutzer- oder Gerätekennung. Der Worker speichert in KV den gemeinsamen Zahlenwert. Die App übermittelt keine Versionsnummer. Das Verhalten der Infrastruktur von Cloudflare ist von der KV-Speicherung getrennt.

Die Entscheidung liegt in install-counter-consent.json im lokalen Benutzerprofil. Nur der boolesche Wert true im Feld allowed erlaubt Anfragen. Ohne Datei oder bei einer unlesbaren Datei bleibt der Zähler aus. Der vom Einrichtungsassistenten getrennte Schalter in den Einstellungen speichert sofort. Der Assistent übernimmt die Änderung erst beim Abschluss.

Die Datei install-counter.json hält eine bereits erfolgreiche Meldung fest. Sie bleibt auch nach einem Widerruf erhalten und verhindert eine erneute Meldung beim Wiedereinschalten. Eine rückwirkende Zuordnung einzelner Meldungen ist nicht vorgesehen. Bei einem Netzwerkfehler kann die App mit Zustimmung beim nächsten Start erneut melden. Entwicklungsstarts und explizite Testprofile lösen keine Erststartmeldung aus.

**Grenze der Statistik.** Der offene Endpunkt `/increment` kann von Dritten aufgerufen werden, und gleichzeitige KV-Aktualisierungen können sich überschreiben. Der Wert ist daher eine Schätzung, die weder eindeutige Nutzer noch einzelne Versionen abbildet.

## Einmalig einrichten (ungefähr fünf Minuten)

1. Auf [dash.cloudflare.com](https://dash.cloudflare.com) ein kostenloses
   Konto anlegen oder anmelden.
2. Im Menü links auf **Workers & Pages** → **Create** → **Create Worker**.
3. Einen Namen vergeben, zum Beispiel `cyberpunk-c64-counter`. Der Name wird
   Teil der Adresse, unter der der Zähler später erreichbar ist.
4. Nach dem Anlegen auf **Edit code** und den kompletten Inhalt von
   `worker.js` (im selben Ordner wie diese Datei) einfügen — den
   vorhandenen Beispielcode vollständig ersetzen.
5. Rechts oben auf **Deploy**.
6. Einen KV-Namensraum anlegen: **Workers & Pages** → **KV** → **Create a
   namespace**. Name frei wählbar, zum Beispiel `install-counter`.
7. Zurück zum Worker → **Settings** → **Variables** → unter
   **KV Namespace Bindings** auf **Add binding**:
   - **Variable name:** genau `INSTALL_COUNT` (so heißt die Variable im
     Skript — muss exakt passen)
   - **KV namespace:** den gerade angelegten Namensraum auswählen
   - Speichern, der Worker startet sich automatisch neu.

## Adresse und Tests

Die Basisadresse steht in `src/main.cjs` als INSTALL_COUNTER_URL. Eine leere Zeichenkette schaltet beide Anfragen ab. In einer eigenen Installation die HTTPS-Adresse des eigenen Workers ohne abschließenden Schrägstrich verwenden. Für die automatisierten Tests werden künstliche Antworten eingesetzt. Bitte keine Testmeldungen an den produktiven Zähler senden.

```sh
node --test test/install-counter.test.cjs test/community-privacy.test.cjs test/profile-safety.test.cjs
```
