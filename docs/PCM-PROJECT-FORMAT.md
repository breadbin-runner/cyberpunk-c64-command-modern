# PCM-Studio-Projekt, Version 1 und 2

Dateiendung: `.pcmstudio`. Implementierung: `src/pcm/pcm-project.js`.
Das Format speichert die bearbeitbare Audioquelle vor der Konvertierung. Version 1 enthält eine Monospur, Version 2 die beiden Originalkanäle einer Stereoquelle.

## Binärformat

Alle numerischen Binärfelder sind Little Endian. Die Datei hat genau folgende Länge:
`24 + manifestBytes + sampleCount * 4 * Spuren`. Zusätzliche oder fehlende Bytes sind ungültig.

| Offset | Größe | Inhalt |
| --- | --- | --- |
| 0 | 8 Bytes | ASCII `PCMSTUD1` |
| 8 | 4 Bytes | Manifestlänge, unsigned 32 Bit |
| 12 | 4 Bytes | Sampleanzahl, unsigned 32 Bit |
| 16 | 4 Bytes | Standard-CRC-32 über Manifest und Audiodaten |
| 20 | 4 Bytes | Reserviert, muss null sein |
| 24 | Manifestlänge | Strikt validiertes UTF-8-JSON |
| danach | Sampleanzahl × 4 × Spuren | IEEE-754 Float32, Little Endian, eine Spur pro Block |

CRC-32 erkennt Beschädigungen; es ist keine Signatur und kein Authentizitätsnachweis.
Maximal 16 KiB Manifest und 16.000.000 Samples, zusammen höchstens 128.016.408 Bytes bei Stereo.
Jeder Samplewert muss endlich sein und zwischen -1 und +1 liegen.

## Manifest

```json
{
  "format": "c64-command-pcm-studio",
  "version": 1,
  "source": {
    "name": "sample.wav",
    "rate": 48000,
    "channels": 2,
    "bits": 16
  },
  "settings": {
    "rate": 11025,
    "capacity": 524288,
    "normalize": true,
    "start": 0,
    "end": 1.5,
    "directory": "/Usb0"
  }
}
```

`source.channels` und `source.bits` beschreiben das ursprüngliche Eingabeformat.
In Version 1 sind die Samples bereits zu Mono gemischt. Version 2 erfordert zwei Quellkanäle und speichert zuerst alle linken, dann alle rechten Samples.
`source.rate` ist die ursprüngliche ganzzahlige Abtastrate (8–192 kHz).
Die Dauer wird aus Sampleanzahl und Quellrate berechnet.
`settings.start` und `settings.end` sind Sekunden innerhalb dieser Dauer.
Die Zielrate und REU-Kapazität müssen zu den unterstützten Studio-Werten gehören.
Für `directory` gelten dieselben Pfadregeln wie für das Ultimate-Player-Paket.

Beim Schreiben und Lesen werden ausschließlich die genannten Felder übernommen.
Waveform-Caches, Gerätezugänge und Freigaben zum Start eines übertragenen Pakets
gehören nicht zum Projekt. Die Wiedergabedaten werden nach dem Laden erneut mit
der App-Laufzeit berechnet. Die Quelldaten bleiben dabei auf Float32-Ebene exakt;
bytegleiche Resampling-Ergebnisse sind in derselben getesteten Laufzeit bestätigt.
Unterschiedliche Web-Audio-Implementierungen können anders runden.

## Prüfungen

`test/pcm-project.test.cjs` prüft die verlustfreie Float32-Wiederherstellung,
Einstellungen, Grenzen, Prüfsumme, ungültiges UTF-8/JSON, unbekannte Versionen,
unzulässige Pfade und nichtendliche Samplewerte.
`test/browser/pcm-project.cjs` prüft den vollständigen Bedienablauf einschließlich
Neuladen, identischem PCM-Export, erhaltenem vollständigem Quellaudio, fehlerhaftem
Import, Drag-and-drop sowie überholten und abgebrochenen Datei-Ladevorgängen.
