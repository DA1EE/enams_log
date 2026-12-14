# Anhang C: Schnittstellen

Gehört zu [Architektur_WebApp_Eingriffsprotokoll.md](../Architektur_WebApp_Eingriffsprotokoll.md), Version 0.34. Grundsätze: Abschnitt 8.13. Wie die Auswertung die Exporte liest und versteht: Anhang G.

## C.1 Allgemeines

- Basis: `http://<pi>/eingriffe/` (Variante A) bzw. `http://<pi>:8080/` (Variante B). Zugriff nur aus dem lokalen Netz (Abschnitt 8.7).
- Pfade, Parameter und JSON-Felder englisch; Fehlermeldungen (`error`) deutsch.
- Alle Zeiten UTC im Format `YYYY-MM-DDTHH:MM:SSZ`; die API rechnet nie in Ortszeit um.
- `from`/`to` dürfen ein reines Datum `YYYY-MM-DD` sein: `from` = 00:00:00 UTC, `to` = 23:59:59 UTC dieses Tages (G6).
- Datensätze werden über ihre `uid` angesprochen.
- Schreibende Anfragen sind JSON und tragen den Kopf `X-ENAMS-Request: 1`; die App beantwortet keine CORS-Vorabanfragen und prüft den `Host`-Header (Architektur 8.7).

**Fehlerformat**

```json
{"error": "Der Einsatz „Bayreuth“ läuft noch.", "code": "deployment_running"}
```

| Status | `code` | Bedeutung |
| --- | --- | --- |
| 400 | `validation_failed` | Eingabe verletzt eine Regel; `error` nennt sie |
| 403 | `access_denied` | Adresse nicht im lokalen Netz, Kopf `X-ENAMS-Request` fehlt oder `Host` ungültig |
| 404 | `not_found` | `uid` unbekannt |
| 409 | `deployment_running` | neuer Einsatz bei laufendem, ohne `end_running` (G2a) |
| 409 | `deployment_overlap` | Überschneidung mit einem anderen Einsatz (G2) |
| 409 | `uid_conflict` | `uid` existiert mit anderem Inhalt (R10) |
| 409 | `version_conflict` | Datensatz inzwischen geändert (R11) |
| 409 | `not_empty` | Übernahme in eine Datenbank, die schon Daten enthält |
| 409 | `cancelled` | Datensatz ist storniert und unveränderlich |
| 409 | `station_mismatch` | Zusammenführen: Datei stammt von einer anderen Station (C.8) |
| 409 | `count_mismatch` | Anzahl der Eingriffe im Einsatz weicht von `expected_count` ab; nichts gelöscht (R13) |
| 409 | `export_required` | nur Browser: Datenbestand entfernen ohne aktuellen Gesamtexport (C.9) |
| 507 | `storage_full` | nur Browser: Speicher des Browsers voll |
| 503 | `database_unavailable` | Datenbank nicht erreichbar (Browser: Speicher nicht verfügbar) |

**Zusatzfelder** in Fehlerantworten: `deployment_running` nennt den laufenden Einsatz (`"running": {"uid", "location_name", "start_utc"}`); `count_mismatch` die aktuelle Anzahl (`"current_count"`); `station_mismatch` beide Stationen (`"station_file"`, `"station_here"`); `validation_failed` bei Dateien die Schemafehler (`"details"`).

**Idempotenz (R10):** Alle Endpunkte, die Datensätze anlegen, nehmen eine `uid` an. Gleiche `uid` mit gleichem Inhalt: Status wie beim ersten Mal (201 bzw. 200), keine neue Zeile. Gleiche `uid` mit anderem Inhalt: 409 `uid_conflict`. Ohne `uid` erzeugt die App eine.

**Versionszähler (R11):** Korrekturen (`PATCH`, `PUT /api/device`) enthalten `row_version` des geladenen Stands; Antworten auf Lesezugriffe enthalten ihn.

## C.2 Endpunkte

Die Browser-Version (Variante C) bietet dieselben Operationen als lokale API mit denselben Datenformaten und Fehlercodes an, ohne HTTP (Architektur 5.4). Nicht dort: `/api/time`, die Zugriffsprüfung und alles zu Diensten und Sicherung.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/api/time` | Serverzeit UTC und NTP-Status: `{"server_utc": "...", "ntp_synchronized": true}` |
| GET | `/api/status` | App- und Schemaversion, Datenbank erreichbar, letzte Sicherung, NTP-Status |
| GET | `/api/categories` | Liste mit `uid`, `name`, Anzahl Eingriffe |
| GET | `/api/interventions?from=&to=&category_uid=&switching=&include_cancelled=0` | Abfrage |
| POST | `/api/interventions` | erfassen; `uid` optional; Kategorie als `category_uid` oder `category_name` |
| POST | `/api/interventions/import` | Liste von Eingriffen in einem Schritt erfassen, alles oder nichts; für Nachträge wie die Startdaten. Fehlende Kategorien werden angelegt; bekannte `uid`s nach R10 |
| GET | `/api/interventions/{uid}` | ein Eingriff mit Änderungsprotokoll |
| PATCH | `/api/interventions/{uid}` | korrigieren; mit `row_version` |
| POST | `/api/interventions/{uid}/cancel` | stornieren, optional `reason` |
| GET | `/api/export/interventions?from=&to=&format=json\|csv&include_cancelled=0&include_history=0` | Export für die Auswertung (C.3); statt `from`/`to` auch `deployment_uid=` für einen einzelnen Einsatz |
| GET, PUT | `/api/device` | Geräteangaben lesen; anlegen (erstes `PUT`) oder ändern (mit `row_version`) |
| GET, POST | `/api/deployments` | Liste (je Einsatz mit `intervention_count`: Anzahl der Eingriffe im Zeitraum, auch stornierte), anlegen. Beim Anlegen sind alle Angaben zum Umfeld Pflicht, `null` = unbekannt (G3, Anhang B). Läuft ein Einsatz, antwortet POST ohne `"end_running": true` mit 409 `deployment_running` und nennt den laufenden Einsatz; mit dem Feld wird er zum neuen Beginn beendet (G2a) |
| GET | `/api/deployments/{uid}` | ein Einsatz mit seinen Angaben, `intervention_count` und Änderungsprotokoll (`changes`) |
| PATCH | `/api/deployments/{uid}` | korrigieren (auch das Umfeld), beenden; mit `row_version`; nur die genannten Felder ändern sich (G8, G14) |
| POST | `/api/deployments/{uid}/cancel` | stornieren, optional `reason`; die Angaben bleiben am stornierten Einsatz (`with_values` bis 0.33, wird ignoriert) |
| POST | `/api/deployments/{uid}/delete-interventions` | Eingriffe des Einsatzes endgültig löschen, auch bei laufendem Einsatz; Inhalt `{"expected_count": N}`; Antwort `{"deleted": N}`, beim zweiten Aufruf `{"deleted": 0}` (R13, 6.13) |
| GET | `/api/export/logbook?from=&to=` | Gerätebuch-Export für die Auswertung (C.4); statt `from`/`to` auch `deployment_uid=` für einen einzelnen Einsatz |
| GET | `/api/export/full` | Gesamtexport (C.5) |
| POST | `/api/import/full` | Gesamtexport in eine leere Datenbank übernehmen; alles oder nichts |
| POST | `/api/import/merge` | Gesamtexport mit vorhandenen Daten zusammenführen (C.8) |

## C.3 Export Eingriffe (`enams-interventions/1`)

Verbindlich ist das JSON-Schema [schemas/enams-interventions-1.schema.json](schemas/enams-interventions-1.schema.json). Beispiel:

```json
{
  "format": "enams-interventions/1",
  "station": 332,
  "app_version": "0.3.0",
  "schema_version": 2,
  "created_utc": "2026-12-08T19:10:00Z",
  "period": {"from": "2026-11-23T00:00:00Z", "to": "2026-11-30T00:00:00Z"},
  "interventions": [
    {
      "uid": "3f6c2a7e-8d41-4b9a-9e0f-1c2d3e4f5a6b",
      "occurred_utc": "2026-11-26T15:00:00Z",
      "uncertainty_min": null,
      "switching": "on",
      "description": "Ladevorgang Auto gestartet",
      "category": "Ladevorgang Auto",
      "category_uid": "0b9e1d2c-3a4f-4e5d-8c7b-6a5f4e3d2c1b",
      "recorded_utc": "2026-11-26T15:02:11Z",
      "cancelled_utc": null,
      "deployment_uid": "7d1e5c3a-2b4f-4a6e-9c8d-0f1e2d3c4b5a",
      "central_transfer_allowed": false
    }
  ]
}
```

- `station` ist `device.enams_id`; `null`, solange keine Geräteangaben erfasst sind.
- `deployment_uid` und `central_transfer_allowed` sind abgeleitet: der aktive Einsatz, in dessen Zeitraum `occurred_utc` liegt, und dessen Freigabe. Außerhalb eines Einsatzes `null` und `false` (R12).
- Mit `include_history=1` hat jeder Eingriff zusätzlich `changes`: Liste mit `change_set_uid`, `field_name`, `old_value`, `new_value`, `changed_utc`.
- Mit `include_cancelled=1` enthält der Export auch stornierte Eingriffe (`cancelled_utc` gesetzt).
- Den Zeitraum um die größte Toleranz der Auswertung erweitert abfragen, damit Eingriffe kurz vor Beginn nicht fehlen.
- **Export je Einsatz** (`deployment_uid=`, beide Exporte): `from`/`to` und `deployment_uid` zusammen → 400 `validation_failed`; unbekannter Einsatz → 404; stornierter Einsatz → 409 `cancelled`. `period` ist der Zeitraum des Einsatzes, bei laufendem Einsatz bis `created_utc`. Der Eingriffs-Export enthält genau die Eingriffe mit diesem `deployment_uid`; der Gerätebuch-Export nur diesen Einsatz mit seinen Angaben. Beide tragen oben zusätzlich `"deployment_uid"`; ohne Einschränkung fehlt das Feld oder ist `null`. Das ist ein neues optionales Feld; die Formatkennung bleibt `/1` (C.6).

## C.4 Export Gerätebuch (`enams-logbook/1`)

Verbindlich ist das JSON-Schema [schemas/enams-logbook-1.schema.json](schemas/enams-logbook-1.schema.json). Beispiel:

```json
{
  "format": "enams-logbook/1",
  "station": 332,
  "app_version": "0.3.0",
  "schema_version": 2,
  "created_utc": "2026-12-08T19:10:00Z",
  "period": {"from": "2026-11-23T00:00:00Z", "to": "2026-11-30T00:00:00Z"},
  "device": {"enams_id": 332, "device_name": "Franken 2", "serial_number": "35"},
  "deployments": [
    {
      "uid": "7d1e5c3a-2b4f-4a6e-9c8d-0f1e2d3c4b5a",
      "start_utc": "2026-11-16T00:00:00Z",
      "end_utc": null,
      "location_name": "Bayreuth",
      "latitude_deg": 49.9,
      "longitude_deg": 11.6,
      "country": "DE",
      "central_transfer_allowed": false,
      "classification": "residential",
      "solar_plant": "yes",
      "wallbox": null,
      "heat_pump": null,
      "battery_storage": null,
      "powerline": "no"
    }
  ]
}
```

- Die Angaben zum Umfeld (`classification` bis `powerline`, Anhang B) gelten für den ganzen Einsatz; `null` bedeutet „unbekannt“, sonst `yes`/`no` bzw. `rural`/`residential`/`city`.
- Enthalten sind alle aktiven Einsätze, deren Zeitraum den abgefragten Zeitraum berührt.
- Bis 0.33 (App 0.2.1) stand das Umfeld als `values` mit `valid_from_utc`/`valid_to_utc` am Einsatz, dazu oben `site_fields`; beides entfällt (ADR-77, C.6).
- Koordinaten sind bereits bei der Eingabe auf 0,1° gerundet; genauere Werte gibt es weder in der Datenbank noch im Export.
- `central_transfer_allowed` gibt die Freigabe je Einsatz weiter. Die lokale Auswertung darf alle Einsätze verwenden; jede Komponente, die Daten an den zentralen Server sendet, muss Einsätze mit `false` und die Eingriffe mit `central_transfer_allowed = false` auslassen (Abschnitt 8.9).
- `country` steuert in der Auswertung die Wahl der Wetterquelle (Bright Sky nur für DE).

## C.5 Gesamtexport (`enams-full/1`)

Verbindlich ist das JSON-Schema [schemas/enams-full-1.schema.json](schemas/enams-full-1.schema.json).

- Enthält jede Tabelle vollständig, mit stornierten Datensätzen, Änderungsprotokoll und `row_version`: `device` (Objekt oder `null`), `categories`, `deployments` (mit den Angaben zum Umfeld), `interventions`, `change_log`. Feldnamen wie die Spalten in Anhang A.
- Übernahme (`POST /api/import/full`) nur in eine leere Datenbank, alles oder nichts, in der Reihenfolge `device`, `categories`, `deployments`, `interventions`, `change_log`. Die Trigger bleiben aktiv; stornierte Einsätze sind von ihren Prüfungen ausgenommen (Anhang A.4). Antwort `{"imported": {"device", "categories", "deployments", "interventions", "change_log"}}`.
- Abweichende `schema_version`: Übernahme nur, wenn die App diese Version lesen kann; sonst 400 mit Grund.
- **Ältere Datei** (`schema_version` 1, mit `site_fields` und `site_values`): wird vor der Prüfung gegen das Schema umgewandelt (Architektur 8.12): je Einsatz und Angabe der früheste aktive Wert, sonst `null`; Zeilen in `change_log` mit `table_name` `site_value` entfallen. Die Antworten auf Übernahme und Zusammenführen (beide Schritte) tragen dann `"legacy_values_dropped": n`, die Zahl der späteren Werte, die weggefallen sind.

## C.6 Vertrag und Kompatibilität

- Die JSON-Schemata in [schemas/](schemas/) (Draft 2020-12) sind verbindlich; die Beispiele hier sind es nicht.
- Formatkennung `name/N`: `N` steigt nur bei inkompatiblen Änderungen (Feld entfernt oder umbenannt, Typ oder Bedeutung geändert, neues Pflichtfeld).
- Neue optionale Felder ändern `N` nicht. Empfänger müssen unbekannte Felder ignorieren; die Schemata erlauben deshalb zusätzliche Felder.
- **Ausnahme 14.12.2026 (ADR-77):** `enams-logbook/1` und `enams-full/1` wurden mit dem Wegfall des Verlaufs inkompatibel geändert, ohne `N` zu erhöhen; die Formate waren erst seit App 0.2.1 festgelegt und noch von keiner Auswertung gelesen. Unterscheidbar sind die Fassungen über `schema_version` (1 alt, 2 neu).
- Die App liefert je Format genau eine Version. Die Auswertung prüft `format` und weist unbekannte Versionen mit klarer Meldung ab.
- Zahlen: Koordinaten als JSON-Zahl mit höchstens einer Nachkommastelle, Punkt als Dezimaltrenner; ganze Grad ohne Nachkommastelle (`50` für 50,0°). Wahrheitswerte als JSON `true`/`false`. Fehlende Werte als `null`, nie als leerer Text.
- Zeichensatz UTF-8.

## C.7 CSV-Format (nur Export Eingriffe)

CSV dient der Ansicht in Tabellenprogrammen; maßgeblich für die Auswertung ist JSON.

| Punkt | Festlegung |
| --- | --- |
| Zeichensatz | UTF-8 mit BOM (damit Tabellenprogramme Umlaute richtig erkennen) |
| Trennzeichen | Semikolon `;` |
| Anführungszeichen | `"` nach RFC 4180, nur wenn nötig; `"` im Text verdoppelt |
| Zeilenende | CRLF |
| Kopfzeile | ja, mit den JSON-Feldnamen in der Reihenfolge von C.3: `uid;occurred_utc;uncertainty_min;switching;description;category;category_uid;recorded_utc;cancelled_utc;deployment_uid;central_transfer_allowed` |
| Werte | Zeiten wie in JSON; Wahrheitswerte `true`/`false`; `null` als leeres Feld |
| Historie | nicht im CSV; `include_history` nur für JSON |
| Metadaten | Station, Versionen und Zeitraum nur im Dateinamen: `enams-interventions_<station>_<from>_<to>.csv` |

## C.8 Zusammenführen

Grundsätze: Architektur 8.12.1. Zwei Schritte mit derselben Datei.

**Prüfen:** `POST /api/import/merge` mit

```json
{"mode": "check", "file": { …Gesamtexport enams-full/1… }}
```

Antwort (nichts gespeichert):

```json
{
  "station_file": 332, "station_here": 332,
  "counts": {"new": 14, "same": 120, "different": 2, "deleted_here": 3},
  "different": [
    {"table": "intervention", "uid": "…", "fields": ["description", "occurred_utc"]},
    {"table": "deployment",   "uid": "…", "fields": ["end_utc"]}
  ]
}
```

**Zusammenführen:** `POST /api/import/merge` mit

```json
{"mode": "apply", "file": { … }, "recreate": ["<uid>", …]}
```

- `recreate`: `uid`s abweichender Datensätze, die unter neuer `uid` angelegt werden; `"all"` für alle; leer für keine.
- Antwort: `{"inserted": n, "skipped_same": n, "discarded_different": n, "recreated": [{"old_uid": "…", "new_uid": "…"}], "rejected": [{"table": "…", "uid": "…", "code": "deployment_overlap"}]}`.
- Formatkennung oder Schema verletzt: 400 `validation_failed`, nichts gespeichert. Andere Station (`enams_id` der Datei ≠ hier, beide gesetzt): 409 `station_mismatch`, nichts gespeichert, schon beim Prüfen. Die Browser-Version bietet dann an, die Datei als eigenen Datenbestand anzulegen (Architektur 8.15).
- `deleted_here`: Eingriffe der Datei, die hier gelöscht wurden (Zeile `deleted`); sie werden übersprungen.
- Zweiter Aufruf mit derselben Datei und denselben Angaben: nur `skipped_same`.
- `different` nennt je Datensatz `table`, `uid` und die abweichenden `fields`; abweichende Geräteangaben tragen `"recreatable": false` (G1, nicht neu anlegbar).
- `rejected[].code`: `deployment_overlap`, `validation_failed` oder `parent_rejected` (gehört zu einem Datensatz, der nicht übernommen wurde).
- Die Antwort auf `apply` enthält zusätzlich `counts` (wie beim Prüfen) und `changes_inserted` (übernommene Zeilen aus `change_log`).

## C.9 Lokale Endpunkte der Browser-Version

Nur in der lokalen API (Architektur 5.4, 8.15); die Pi-Version hat genau einen Datenbestand und kennt sie nicht.

| Methode | Pfad | Zweck |
| --- | --- | --- |
| GET | `/local/datasets` | `{"active": "<id>", "datasets": [{"id", "enams_id", "device_name", "has_data", "last_export_utc", "changes_since_export", "active"}]}` |
| POST | `/local/datasets` | neuen, leeren Datenbestand anlegen und aktivieren (`"activate": false` verhindert das Aktivieren) |
| POST | `/local/datasets/{id}/activate` | Datenbestand aktivieren; bleibt beim nächsten Öffnen aktiv |
| DELETE | `/local/datasets/{id}` | entfernen; nur leer oder mit aktuellem Gesamtexport (sonst 409 `export_required`) und mit `{"confirm": true}` |
| POST | `/local/datasets/import-new` | Gesamtexport `{"file": …}` als neuen Datenbestand übernehmen und aktivieren (Angebot bei `station_mismatch`, C.8) |

`GET /api/status` liefert in der Browser-Version `backend: "local"`, `app_version`, `schema_version`, `has_data`, `last_export_utc` und `changes_since_export` des aktiven Datenbestands. `GET /api/export/full` merkt sich dort den Zeitpunkt als letzten Export (8.15).
