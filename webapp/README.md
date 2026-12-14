# ENAMS Eingriffe und Gerätebuch – Web-App

Gemeinsame Oberfläche für alle Varianten (ADR-69) und Browser-Version (Variante C, Architektur 7.5 und 8.15).
Architektur: `../architecture/Architektur_WebApp_Eingriffsprotokoll.md` (Version 0.35).

Reines JavaScript (ES-Module), ohne Framework, ohne Build-Schritt, ohne Abhängigkeiten zur Laufzeit.
Die App startet leer (8.10); die Startdaten der Station 332 sind nur Testdaten.

## Aufbau

| Datei | Aufgabe |
| --- | --- |
| `index.html`, `css/app.css` | Seitengerüst und Aussehen (aus dem abgestimmten Klick-Prototyp) |
| `js/app.js` | Oberfläche: Erfassen, Eingriffe, Kategorien über Tage, Gerätebuch, Mehr |
| `js/boot.js` | Startüberwachung: zeigt nach 8 s ohne Start, wo die App steht und welche Fehler auftraten |
| `js/api.js` | wählt die Anbindung nach `variant.json`: `{"backend":"local"}` (Browser) oder `{"backend":"http"}` (Pi) |
| `js/api-local.js` | lokale API mit denselben Pfaden, Datenformaten und Fehlercodes wie Anhang C, dazu `/local/datasets` |
| `js/api-http.js` | Anbindung an die Pi-Version per `fetch`, Kopf `X-ENAMS-Request: 1` |
| `js/domain.js` | Regeln R1–R13, G1–G14 |
| `js/export.js` | Exporte (C.3–C.5, C.7), Übernahme, Zusammenführen (C.8) |
| `js/store.js` | IndexedDB: eine Datenbank je Datenbestand; Schnappschuss, Änderung, eine Transaktion mit Versionsprüfung |
| `js/datasets.js` | Verzeichnis der Datenbestände; der aktive steht in `localStorage` |
| `js/persist.js` | dauerhafte Speicherung, Bedingungen für das Hinweisband |
| `js/views.js` | Zustandsverlauf und SVG „Kategorie über Tage“ |
| `js/time.js`, `js/uuid.js`, `js/jsonschema.js` | Zeit (UTC, Ortszeit mit `Intl`), UUID v4, Prüfung gegen die JSON-Schemata |
| `sw.js`, `manifest.webmanifest`, `icons/` | installierbare Web-App, Betrieb ohne Netz |
| `schemas/` | verbindliche JSON-Schemata (Kopie aus `architecture/anhang/schemas`); die Angaben zum Umfeld (Anhang B) stehen in `js/domain.js` |
| `tests/` | gemeinsame Testfälle als Daten (Anhang D.0) und Läufer für die Browser-Version |

## Lokal starten und testen

```sh
python3 -m http.server 8765 --bind 127.0.0.1     # im Ordner webapp/
# Browser: http://127.0.0.1:8765/
node tests/run.mjs          # gemeinsame Testfälle (tests/cases/*.json) gegen die lokale API
node tests/banner.mjs       # Bedingungen des Hinweisbands
```

`localhost` gilt als sicherer Ursprung; Service Worker und dauerhafte Speicherung funktionieren dort auch ohne HTTPS.

Testfälle: je Datei eine Liste; jeder Fall hat `applies` (`both`, `browser`, `pi`), Schritte mit Anfrage nach Anhang C
und erwartetem Status, `code` und Teilmuster der Antwort. Der Läufer für die Pi-Version (`pytest`) liest später dieselben Dateien.

## Ausliefern unter https://enams-log.da1ee.de (ADR-74)

1. **HTTPS ist Pflicht** (Service Worker, dauerhafte Speicherung, Installation auf dem Home-Bildschirm).
2. Diese Dateien in das Wurzelverzeichnis der Subdomain kopieren, **ohne** `tests/`, `README.md`, `package.json`:
   `index.html manifest.webmanifest sw.js variant.json css/ js/ schemas/ icons/`
   ```sh
   rsync -av --delete --exclude tests --exclude README.md --exclude package.json ./ user@server:/pfad/zu/enams-log/
   ```
3. Einstellungen des Webservers:
   - MIME-Typ `application/manifest+json` für `.webmanifest`, `text/javascript` für `.js`.
   - `Cache-Control: no-cache` für `sw.js`, `index.html` und `variant.json`, damit neue Versionen ankommen.
   - Empfohlen: dieselbe Content-Security-Policy wie im `<meta>` von `index.html` auch als HTTP-Kopf,
     dazu `X-Content-Type-Options: nosniff` und `Referrer-Policy: no-referrer`.
   - Kein Zugriffsprotokoll mit mehr als nötig: Der Server sieht nur das Laden der App-Dateien (8.15, Datenschutz).

   Beispiel Apache (`.htaccess`):
   ```apache
   AddType application/manifest+json .webmanifest
   <FilesMatch "^(sw\.js|index\.html|variant\.json)$">
     Header set Cache-Control "no-cache"
   </FilesMatch>
   Header set X-Content-Type-Options "nosniff"
   Header set Referrer-Policy "no-referrer"
   ```
   Beispiel nginx:
   ```nginx
   types { application/manifest+json webmanifest; }
   location ~ ^/(sw\.js|index\.html|variant\.json)$ { add_header Cache-Control "no-cache"; }
   add_header X-Content-Type-Options nosniff;
   add_header Referrer-Policy no-referrer;
   ```
4. **Neue Version:** `APP_VERSION` in `js/domain.js` und `version` in `package.json` erhöhen und
   `VERSION` in `sw.js` ändern. Sonst liefert der Service Worker weiter die alten Dateien aus.
   Neue Dateien in die Liste `FILES` in `sw.js` aufnehmen.
5. **Update auf 0.3.0** (Umfeld fest je Einsatz, ADR-77): Beim ersten Start baut die App die vorhandenen
   Daten im Browser um (IndexedDB-Version 2). Je Einsatz bleibt der Stand des Umfelds zu Beginn; später
   gültige Werte entfallen. Vorher mit 0.2.1 einen Gesamtexport ziehen. Der Umbau wartet, bis kein
   anderes Fenster der App mehr offen ist (ab 0.3.1 mit Anzeige „wartet: …“).

## Pi-Version

Dieselben Dateien, mit `variant.json` = `{"backend": "http"}` (bei Variante A zusätzlich `"base": "/eingriffe"`).
Der Python-Teil ist noch nicht umgesetzt.
