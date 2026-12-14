# Anhang D: Testkatalog der App

Gehört zu [Architektur_WebApp_Eingriffsprotokoll.md](../Architektur_WebApp_Eingriffsprotokoll.md), Version 0.35. Grundsätze: Abschnitt 8.14.

Tests laufen gegen ein eigenes Testschema `enams_interventions_test` (lokale MariaDB, nie das Betriebsschema), ohne Netz. Die Startdaten der Station 332 sind Testdaten; die App wird ohne sie ausgeliefert. Tests mit „Browser“ laufen in einem Browser mit der Zeitzone `Europe/Berlin`.

## D.0 Gemeinsame Testfälle für Pi- und Browser-Version

Der Katalog läuft gegen beide Umsetzungen (Architektur 8.14, ADR-64). Jeder Testfall wird als Datei abgelegt: Ausgangsstand (Gesamtexport), Operationen nach Anhang C, erwartete Antworten und Daten *(Entwurf)*. Umgesetzt in `webapp/tests/cases/*.json` (Kennungen `D.x-nn` nach Abschnitt und Zeile), Läufer der Browser-Version `webapp/tests/run.mjs`; das Format steht dort im Kopf. Zuordnung der Abschnitte:

| Abschnitt | gilt für |
| --- | --- |
| D.1 Eingriffsprotokoll | beide; Zeilen zu `DELETE`, Rechten, Triggern und direktem SQL nur Pi |
| D.2 Gleichzeitigkeit und Idempotenz | beide; Arbeits-Thread nur Pi |
| D.3 Gerätebuch | beide; Zeilen zu Triggern, direktem `INSERT` und MariaDB nur Pi |
| D.4 Zeit (Browser) | beide; Uhrprüfung gegen den Server nur Pi |
| D.5 Zugriff | nur Pi |
| D.6 Fehler und Warnungen | beide; Datenbank nicht erreichbar nur Pi |
| D.7 Gesamtexport, Übernahme, Sicherung | beide; tägliche Sicherung nur Pi |
| D.8 Oberfläche und Schnittstellen | beide; Abruf per HTTP nur Pi |
| D.9 Browser-Version | nur Browser |
| D.10 Zusammenführen | beide |

Die Browser-Version wird mit WebKit (wie Safari auf dem iPhone) und Chromium geprüft.

## D.1 Eingriffsprotokoll

| Test | Erwartung |
| --- | --- |
| Erfassen mit neuer Kategorie | Kategorie und Eingriff angelegt, `recorded_utc` gesetzt |
| Kategorie „wallbox“ bei bestehender „Wallbox“; zwei Anlagen desselben Namens kurz nacheinander | keine zweite Kategorie |
| Erfassen ohne Schaltung | `undefined` |
| Schaltung `an` (ungültig) | abgewiesen |
| Zeitunsicherheit 0 / 1441 min | abgewiesen |
| „Gegenstück erfassen“ bei `on` | Formular mit gleicher Kategorie und `off` |
| Zustandsverlauf: off, on, on, off | ausgeschaltet bis zum ersten `on`, dann eingeschaltet bis `off`; zwischen beiden `on` Hinweis „Gegenereignis nicht protokolliert“ |
| Import mit einem fehlerhaften Eintrag | nichts gespeichert, Fehler nennt den Eintrag |
| Import zweimal hintereinander | beim zweiten Mal keine neuen Eingriffe (R10) |
| Änderung an storniertem Eingriff; Änderung von `recorded_utc` | abgewiesen (Trigger) |
| `DELETE` durch App-Benutzer | abgewiesen (Rechte) |
| Prozedur `delete_deployment_interventions` als App-Benutzer aufrufen | erlaubt (`EXECUTE`), löscht nur nach R13 |
| Korrektur von drei Feldern | drei `change_log`-Zeilen mit derselben `change_set_uid` |
| Storno | `change_log`-Zeile für `cancelled_utc` |
| Zeitpunkt 10 min in der Zukunft | abgewiesen |
| Systemzeitzone `Europe/Berlin`, Server-`time_zone` abweichend | gespeicherte und exportierte Zeiten UTC |
| Schema | keine Tabelle `person`, keine Spalten `…_by`, kein Feld für einen Verantwortlichen; Exporte ohne Angaben zu Personen |
| Eingriff außerhalb jedes Einsatzes | gespeichert; Export `deployment_uid = null`, `central_transfer_allowed = false` |

## D.2 Gleichzeitigkeit und Idempotenz

| Test | Erwartung |
| --- | --- |
| `POST /api/interventions` zweimal mit derselben `uid` und gleichem Inhalt | genau ein Eingriff; beide Antworten gleich |
| dieselbe `uid` mit anderer Beschreibung | 409 `uid_conflict`, nichts geändert |
| Formular laden, Seite zweimal absenden | genau ein Eingriff |
| Zwei Korrekturen mit demselben `row_version` | erste gespeichert, zweite 409 `version_conflict` |
| `UPDATE` setzt `row_version` direkt | Trigger überschreibt mit `OLD.row_version + 1` |
| Zwei Anfragen „neuer Einsatz“ gleichzeitig (Lasttest mit 2 Clients) | höchstens einer angelegt, der andere 409 |

## D.3 Gerätebuch

| Test | Erwartung |
| --- | --- |
| Neuer Einsatz ab später, während einer läuft | Rückfrage; mit Zustimmung: laufender endet am neuen Beginn, `change_log`-Zeile `end_utc`, neuer Einsatz angelegt; ohne Zustimmung nichts gespeichert |
| Neuer Einsatz mit Beginn vor oder gleich dem Beginn des laufenden | abgewiesen mit Grund |
| Umfeldangabe korrigieren (Wallbox unbekannt → ja) | gespeichert, `row_version` + 1; `change_log`-Zeile `wallbox` (alt leer, neu `yes`); Gerätebuch-Export zeigt `yes` für den ganzen Einsatz |
| Überschneidung mit abgeschlossenem Einsatz | abgewiesen |
| Direktes `INSERT` eines überlappenden Einsatzes | abgewiesen (Trigger `deployment_bi`) |
| API `POST /api/deployments` bei laufendem Einsatz ohne `end_running` | 409 `deployment_running`, nichts gespeichert |
| Einsatz anlegen ohne Angabe `solar_plant` | abgewiesen, Meldung nennt „Solaranlage“; mit `null` (unbekannt) zulässig |
| Von als reines Datum `2026-11-16` (Browser `Europe/Berlin` und `America/New_York`) | gespeichert als `2026-11-16T00:00:00Z`; daneben „= 00:00:00 UTC“ |
| Bis als reines Datum `2026-11-30` | gespeichert als `2026-11-30T23:59:59Z` |
| Einsatz bis `2026-11-30` (Datum), neuer Einsatz von `2026-12-01` (Datum) | zulässig, keine Überschneidung |
| Gerätebuch zeigt Bis `2026-11-30T23:59:59Z` im Browser mit Zeitzone `Europe/Berlin` | „30.11.2026 (UTC)“, nicht „01.12. 00:59:59“ |
| API `?from=2026-11-23&to=2026-11-29` | Zeitraum 2026-11-23T00:00:00Z bis 2026-11-29T23:59:59Z |
| Land `de` / `DEU` | `de` → `DE`; `DEU` abgewiesen |
| Einordnung `urban` | abgewiesen (nicht in Auswahl) |
| Breitengrad `50,123`, Längengrad `8,456` | gespeichert und angezeigt als 50.1 / 8.5 |
| Längengrad `11,55` / `-11,55` | 11.6 / -11.6 (kaufmännisch) |
| Antwort, Änderungsprotokoll und Log nach Eingabe `50,123` | enthalten nirgends `50.123` |
| Direktes `INSERT` mit `50.12345` | Datenbank speichert 50.1 *(prüfen: MariaDB rundet mit Hinweis statt Fehler)* |
| Einsatz anlegen ohne Wahl der Übertragung | abgewiesen |
| Übertragung von ja auf nein ändern | `change_log`-Zeile; Export zeigt `false`, auch bei den Eingriffen im Zeitraum |
| Korrektur des Standorts eines Einsatzes | `change_log`-Zeile vorhanden |
| Eingriffe eines beendeten Einsatzes löschen (3 Eingriffe, davon 1 storniert und 1 korrigiert) | 3 gelöscht samt ihren `change_log`-Zeilen; danach 3 Zeilen `deleted` mit ihren `uid`s und eine Zeile `interventions_deleted` mit `3`; keine Inhalte; Einsatz mit seinen Angaben und Kategorien bleiben |
| Eingriffe direkt vor Beginn und genau am Ende des Einsatzes | bleiben erhalten (Zeitraum: Beginn ≤ t < Ende) |
| Löschen bei laufendem Einsatz | alle Eingriffe ab Beginn gelöscht; danach erfasster Eingriff bleibt und gehört zum Einsatz |
| Löschen bei storniertem Einsatz | 409 `cancelled`, nichts gelöscht |
| Löschen mit `expected_count` 3, inzwischen 4 Eingriffe | 409 `count_mismatch`, nichts gelöscht |
| Löschen zweimal hintereinander | zweite Antwort `{"deleted": 0}`, keine weitere Protokollzeile |
| Gesamtexport nach dem Löschen in leeres Gerät übernehmen | gelingt; gelöschte Eingriffe fehlen, Zeile `interventions_deleted` vorhanden |
| Beginn eines Einsatzes um einen Tag später korrigieren | gespeichert; Umfeld unverändert; eine `change_log`-Zeile `start_utc`; Eingriffe unverändert |
| Beginn eines Einsatzes um einen Tag früher korrigieren | ebenso |
| Korrektur nur des Standorts; danach Solaranlage auf „unbekannt“ | Umfeld bleibt beim ersten Mal unverändert; danach `solar_plant` = `null` mit `change_log`-Zeile (alt `yes`) |
| Ende so korrigieren, dass Eingriffe außerhalb liegen | gespeichert; Eingriffe unverändert, im Export ohne Einsatz |
| Einsatz stornieren | storniert, Umfeldangaben bleiben am Einsatz; danach Korrektur abgewiesen (409 `cancelled`) |
| Umfeldangabe außerhalb der Auswahl per `UPDATE` (`solar_plant = 'vielleicht'`) | abgewiesen (`ENUM`, strikter `sql_mode`) |
| Geräteangaben ändern | `change_log`-Zeile je Feld; zweiter Datensatz in `device` abgewiesen |
| Export `station` | entspricht `device.enams_id` |
| Umfeldangabe mit ungültigem Wert (`vielleicht`, `true`) | abgewiesen (400), nichts geändert |
| Gerätebuch-Export | je Einsatz die sechs Angaben zum Umfeld; keine `values`, kein `site_fields` |

## D.4 Zeit (Browser)

| Test | Erwartung |
| --- | --- |
| Eingabe 15:30 am 10.01.2026 | Anzeige „= 14:30 UTC“, gespeichert `2026-01-10T14:30:00Z` |
| Eingabe 15:30 am 10.07.2026 | Anzeige „= 13:30 UTC“, gespeichert `2026-07-10T13:30:00Z` |
| Eingabe 02:30 am 29.03.2026 (gibt es nicht) | UTC-Anzeige zeigt die Zeit, die gespeichert wird; gespeicherte Zeit = angezeigte Zeit |
| Eingabe 02:30 am 25.10.2026 (gibt es zweimal) | ebenso |
| Liste im Browser mit Zeitzone `Europe/Berlin` | Zeiten in Ortszeit, UTC darunter |
| Liste im Browser mit Zeitzone `America/New_York` | dieselben Einträge in New Yorker Ortszeit, UTC gleich |
| Umschalter auf UTC, Eingabe 08:00 am 10.07.2026 (`Europe/Berlin`) | Anzeige „= 10.07.2026, 10:00 Ortszeit“, gespeichert `2026-07-10T08:00:00Z` |
| Umschalter auf UTC mit angefangener Eingabe 15:30 Ortszeit am 10.01.2026 | Formular zeigt 14:30, Beschreibung und Kategorie bleiben |
| Liste in UTC | Zeiten in UTC, darunter Ortszeit; Fußnote „Zeiten in UTC, darunter Ortszeit“ |
| Umschalter auf UTC, App neu laden | weiter UTC; gilt für alle Datenbestände |
| Umschalter auf UTC, Gerätebuch mit Bis `2026-11-30T23:59:59Z` | weiter „30.11.2026 (UTC)“ |
| Umschalter auf UTC, Exporte | unverändert |
| Browseruhr 90 s vor | Warnung zur Uhrabweichung |
| NTP nicht synchronisiert, Uhren gleich | keine Warnung; Status zeigt „NTP nicht synchronisiert“ |

## D.5 Zugriff

| Test | Erwartung |
| --- | --- |
| Client `192.168.178.20` in Netz `192.168.178.0/24` der Schnittstelle | erlaubt |
| Client mit globaler IPv6-Adresse im Präfix der Schnittstelle | erlaubt |
| Client mit ULA- oder Link-Local-Adresse im Netz der Schnittstelle | erlaubt |
| Client `127.0.0.1` / `::1` | erlaubt |
| Client `8.8.8.8` bzw. globale IPv6 außerhalb der Präfixe | 403 `access_denied` |
| Präfix der Schnittstelle ändert sich | nach spätestens 60 s gilt das neue Präfix |
| Variante A: Client sendet `X-Forwarded-For: 192.168.178.20`, kommt aber von außen | 403 (nur der letzte, von Apache angehängte Eintrag zählt) |
| `X-Forwarded-For` von einer anderen Adresse als `127.0.0.1` | ignoriert |

## D.6 Fehler und Warnungen

| Test | Erwartung |
| --- | --- |
| Datenbank gestoppt, Eingriff speichern | 503 `database_unavailable`, Warnung, Eingaben bleiben im Formular |
| Verbindung beim Absenden unterbrochen, danach erneut senden | Warnung; nach erneutem Senden genau ein Eingriff |
| App-Start bei gestoppter Datenbank | App beendet sich mit Fehler; systemd startet neu, sobald die Datenbank läuft |

## D.7 Gesamtexport, Übernahme, Sicherung

| Test | Erwartung |
| --- | --- |
| Gesamtexport mit stornierten Einsätzen und Eingriffen in leere Datenbank übernehmen | alles übernommen; erneuter Gesamtexport gleicht dem ersten bis auf `created_utc` |
| Übernahme in nicht leere Datenbank | 409 `not_empty`, nichts geändert |
| Übernahme mit einem ungültigen Datensatz | nichts übernommen, Fehler nennt den Datensatz |
| Übernahme eines älteren Gesamtexports (`schema_version` 1) mit späterem Wert, storniertem Wert und `change_log`-Zeile zu einem Wert | übernommen; je Einsatz der früheste aktive Wert, sonst `null`; `legacy_values_dropped` = 1; keine `change_log`-Zeilen zu Werten; erneuter Export erfüllt das Schema mit `schema_version` 2. Zusammenführen derselben Datei meldet ebenso `legacy_values_dropped` |
| Tägliche Sicherung | Datei unter `backup/`, erfüllt `enams-full/1`; Dateien älter als 30 Tage gelöscht |

## D.8 Oberfläche und Schnittstellen

| Test | Erwartung |
| --- | --- |
| Neu installiert bzw. erster Aufruf der Browser-Version | keine Geräteangaben, Einsätze, Kategorien oder Eingriffe; Hinweis auf das Gerätebuch |
| Erster Aufruf | direkt „Erfassen“, ohne Personenauswahl und ohne Datenschutzhinweis |
| Hinweis „Keine personenbezogenen Daten eingeben, z. B. keine Namen, Rufzeichen oder Adressen.“ | steht unter Kategorie und Beschreibung (Erfassen, Korrigieren), sonst nirgends |
| Alle Seiten | keine englischen Bezeichner des Datenmodells sichtbar |
| Exporte `enams-interventions/1`, `enams-logbook/1`, `enams-full/1` | erfüllen ihr JSON-Schema |
| CSV-Export | UTF-8 mit BOM, Semikolon, Kopfzeile wie in Anhang C.7 |
| Exporte → Auswertung | Helfer `eingriffe` und Gerätebuch-Leser lesen sie; Prüfsummen im Protokoll |
| Export der Eingriffe mit `deployment_uid` eines beendeten Einsatzes | genau die Eingriffe im Zeitraum des Einsatzes; `period` = Zeitraum; `deployment_uid` oben gesetzt; erfüllt das Schema |
| Export mit `deployment_uid` eines laufenden Einsatzes | `period.to` = `created_utc` |
| Export mit `deployment_uid` und `from` | 400 `validation_failed` |
| Export mit `deployment_uid` eines stornierten Einsatzes | 409 `cancelled` |
| Gerätebuch-Export mit `deployment_uid` | nur dieser Einsatz mit seinen Angaben zum Umfeld |
| Export je Einsatz als CSV | gleiche Eingriffe wie JSON |

## D.9 Browser-Version

| Test | Erwartung |
| --- | --- |
| Erster Aufruf mit Netz, dann ohne Netz neu laden | App startet offline (Service Worker) |
| Aufruf, Speicher noch nicht dauerhaft | `navigator.storage.persist()` wird aufgerufen; bei jedem weiteren Aufruf erneut, bis gewährt |
| Speicher dauerhaft | keine weitere Anfrage; Status zeigt „dauerhaft: ja“ |
| Eingriff erfasst, noch nie exportiert | Hinweisband auf jeder Seite mit „Jetzt exportieren“ |
| „Jetzt exportieren“ | Datei `enams-full/1` erfüllt das Schema; Zeitpunkt gemerkt; Band verschwindet, falls sonst keine Bedingung gilt |
| Letzter Export vor 8 Tagen, seitdem 3 Änderungen | Band „Letzter Export vor 8 Tagen. Seitdem 3 Änderungen.“ |
| Letzter Export vor 8 Tagen, seitdem keine Änderung | kein Band aus diesem Grund |
| iPhone-Kennung, nicht im Modus „standalone“ | Band „Bitte zum Home-Bildschirm hinzufügen …“ |
| Zwei Fenster korrigieren denselben Eingriff | zweites erhält `version_conflict` |
| Neue Version der App mit geänderter IndexedDB-Version | Daten nach dem Umbau vollständig; Export vorher angeboten *(noch nicht umgesetzt)*. Update 0.2.1 → 0.3.0: je Einsatz das Umfeld zu Beginn am Einsatz, spätere Werte und Protokollzeilen zu Werten entfernt, Datenbank in Version 2 (geprüft 14.12.2026 in Chromium) |
| Umbau, während eine ältere Version in einem anderen Fenster offen ist | Die neue Version wartet und zeigt nach 8 s „wartet: Die Datenbank ist in einem anderen Fenster … geöffnet“; nach dem Schließen des anderen Fensters startet sie mit den umgebauten Daten (geprüft 14.12.2026 in Chromium, 0.3.1) |
| Start bleibt hängen oder eine App-Datei fehlt | Nach 8 s „Die App startet nicht“ mit Schritt, Fehlern und „Neu laden“ statt dauerhaft „Wird geladen …“ (geprüft 14.12.2026 in Chromium, 0.3.1) |
| Netzwerkverkehr während der Nutzung | nur Abruf der App-Dateien, keine Daten |
| Gesamtexport der Browser-Version in leere Pi-Version übernehmen | gelingt; alle `uid`s und Zeitpunkte gleich |
| Zweiter Datenbestand angelegt | Kopf zeigt den aktiven Datenbestand mit ENAMS-ID und Gerätename |
| Einsätze in Datenbestand 332 und 400 überschneiden sich zeitlich | beide zulässig |
| Umschalten auf 400, Export | Export enthält nur Daten von 400 |
| App schließen und öffnen | zuletzt aktiver Datenbestand ist aktiv |
| Datenbestand entfernen | nur nach Gesamtexport und Rückfrage |

## D.10 Zusammenführen

| Test | Erwartung |
| --- | --- |
| Datei mit nur unbekannten `uid`s | alle *neu*, übernommen |
| Dieselbe Datei ein zweites Mal | alle *gleich*, nichts geändert |
| Eingriff mit gleicher `uid`, andere Beschreibung, `recreate` leer | vorhandener bleibt; Antwort nennt ihn unter `discarded_different` |
| Wie vor, mit `recreate` = diese `uid` | vorhandener bleibt; neuer Eingriff mit neuer `uid` und Inhalt aus der Datei; Zeile `recreated_from_uid` |
| Wie vor, Datei noch einmal mit `recreate` = diese `uid` | kein weiterer Eingriff (gilt als *gleich*) |
| Nur `row_version` verschieden | *gleich* |
| Ältere Datei enthält einen hier gelöschten Eingriff | übersprungen (`deleted_here`), bleibt gelöscht |
| Datei enthält Zeile `deleted` zu einem Eingriff, der hier noch vorhanden ist | Eingriff bleibt, Zeile übersprungen |
| Datei enthält Zeile `deleted` zu einem hier unbekannten Eingriff | Zeile übernommen; späteres Zusammenführen einer Datei mit diesem Eingriff überspringt ihn |
| Kategorie „Wallbox“ mit anderer `uid` als hier | Eingriffe der Datei hängen an der vorhandenen Kategorie |
| Abweichender Einsatz, neu anlegen, überschneidet sich mit vorhandenem | nicht angelegt (`deployment_overlap`); Rest übernommen |
| Datei von Station 400, hier 332 | 409 `station_mismatch`, nichts gespeichert; Browser-Version bietet „als eigenen Datenbestand anlegen“ an |
| Browser: Angebot angenommen | neuer Datenbestand 400 mit den Daten der Datei; Datenbestand 332 unverändert |
| Datei ohne Geräteangaben | wird zusammengeführt |
| Hier keine Geräteangaben | Geräteangaben aus der Datei übernommen |
| Datei verletzt das Schema | 400 `validation_failed`, nichts gespeichert |
| Oberfläche bei 2 abweichenden Datensätzen | Hinweis auf Datenverlust und Frage „Sollen sie unter einer neuen Kennung neu angelegt werden?“ |
