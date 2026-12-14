# Anhang B: Umfeld des Standorts

Gehört zu [Architektur_WebApp_Eingriffsprotokoll.md](../Architektur_WebApp_Eingriffsprotokoll.md), Version 0.35. Erläuterungen: Abschnitt 8.3.3; Entscheidung: ADR-77.

Die Angaben zum Umfeld sind feste Angaben des Einsatzes wie Standort und Land: je eine Spalte von `deployment` (Anhang A.3), gültig für den ganzen Einsatz. Ändert sich das Umfeld, beginnt ein neuer Einsatz (6.6). Spalten und Werte sind englisch, die Anzeige deutsch. Alle Angaben sind Pflicht; `NULL` heißt ausdrücklich „unbekannt“ (G3).

| Spalte | Anzeige | gespeicherte Werte (Anzeige) |
| --- | --- | --- |
| `classification` | Einordnung | `rural` (ländlich (rural)), `residential` (Wohngebiet (residential)), `city` (Stadt (city)), `NULL` (unbekannt) |
| `solar_plant` | Solaranlage | `yes` (ja), `no` (nein), `NULL` (unbekannt) |
| `wallbox` | Wallbox | `yes` (ja), `no` (nein), `NULL` (unbekannt) |
| `heat_pump` | Wärmepumpe | `yes` (ja), `no` (nein), `NULL` (unbekannt) |
| `battery_storage` | Batteriespeicher | `yes` (ja), `no` (nein), `NULL` (unbekannt) |
| `powerline` | Powerline-Adapter (dLAN) | `yes` (ja), `no` (nein), `NULL` (unbekannt) |

In den Exporten stehen die Spalten mit denselben Namen und Werten am Einsatz, `NULL` als `null` (Anhang G.6). In der Browser-Version stehen Anzeigetexte und Auswahl in `SITE_FIELDS` (`webapp/js/domain.js`).

Die deutschen Beschriftungen der Einordnung sind *(Entwurf)*; die englischen Werte entsprechen den Rauschkategorien nach ITU-R P.372 (Rural, Residential, City), wie in der bisherigen Vorlage.

**Bis 0.33** waren diese Angaben „Einsatzfelder“ mit Verlauf: ein Feldkatalog `site_fields.json` (Tabelle `site_field`, Typen `yes_no`, `choice`, `number`, `text`) und Werte mit „gültig ab“ in `site_value`. Ältere Gesamtexporte und Daten der Browser-Version werden beim Einlesen bzw. Update umgewandelt (8.12, 7.5).
