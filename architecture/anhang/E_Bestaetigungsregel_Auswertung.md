# Anhang E: Bestätigung von Störbildern in der Auswertung (ersetzt AUFTRAG 5.1 Schritt 6)

Gehört zu [Architektur_WebApp_Eingriffsprotokoll.md](../Architektur_WebApp_Eingriffsprotokoll.md), Version 0.34.

Diese Regel gehört zur Auswertung, nicht zur App. Sie steht hier, weil sie die Anforderungen an die erfassten Daten begründet; wohin sie gehört, ist offen (OP-26). Namen von Kennzahlen und Konfiguration sind die der Auswertung; Felder der Eingriffe sind die englischen Namen des Exports (Anhang C.3).

**Grundgedanke:** Die Schaltung sagt, *was* getan wurde; welche Flankenrichtung das im Störbild auslöst, lernt die Auswertung je Kategorie. Bestätigt ist ein Störbild, wenn Eingriffe einer Kategorie **wiederholt** und **in sich widerspruchsfrei** auf seine Flanken treffen. Ein vollständiges Paar ist nicht nötig.

**Grundsätze** (Festlegung 13.12.2026):

- Die Auswertung prüft je zwei Eingriffe derselben Kategorie auf Zusammenhänge. Ein Zusammenhang wird umso wahrscheinlicher, je **mehr** Ereignisse (Ein- und Ausschalten) und je **besser** sie zusammenpassen; die Schwellen in E.2 sind die Startwerte dafür.
- `undefined` gibt die **Richtung nicht an**.
- **Fehlende Gegenereignisse sind der übliche Fall** und werden nicht als Gegenbeweis gewertet. In die Trefferquote gehen nur protokollierte Eingriffe ein.

## E.1 Begriffe

- **Messraster:** Abstand zwischen zwei Messungen, von der Auswertung aus den Messdaten bestimmt; bei den bisherigen Messdaten **10 Minuten**. Bis 0.20 hieß er hier „Rasterschritt“.
- **Treffer:** Ein Eingriff der Kategorie K liegt an einer Flanke des Störbilds S. Abstand ≤ `eingriffe.toleranz_schritte` Messraster (Default 1, bei 10-min-Raster also 10 min). Eingriffe mit `uncertainty_min` größer als ein Messraster erzeugen keine Treffer, nur Hinweise.
- **Klasse:** die Schaltung des Eingriffs (`on`, `off`, `undefined`).
- **Zuordnung:** je Klasse die Flankenrichtung, die ihre Treffer haben (z. B. `on → Ein-Flanke`).
- **Widerspruchsfrei:** `on` trifft nur **eine** Flankenrichtung, `off` ebenso; kommen beide vor, treffen sie **entgegengesetzte** Richtungen. `undefined` ist ausgenommen, weil es keine Richtung angibt.
- **Prüfbare Eingriffe:** Eingriffe von K im Zeitraum, deren Zeitpunkt nicht in einer Datenlücke liegt. Datenlücken kennzeichnet die Auswertung mit eigenen Merkmalen (KEINE_MESSDATEN, SYSTEMATISCHE_LUECKE, GERAETEFEHLER_PEGELEINBRUCH).
- **Mehrdeutiger Treffer:** An derselben Flanke liegt innerhalb der Toleranz auch ein Eingriff einer **anderen** Kategorie (Beispiel Startdaten: 07.12. 16:34 UTC „Ladevorgang Ecoflow Delta 3 beendet“, Kategorie „Ecoflow Delta 3“, und 16:36 UTC „Haus vom Stromnetz getrennt“, Kategorie „Hausstrom“). Mehrdeutige Treffer zählen für keine der beteiligten Kategorien, weder als Treffer noch als prüfbarer Eingriff; sie erscheinen in `eingriff_hinweise` mit allen beteiligten Kategorien.

## E.2 Ergebnis je Paar (Kategorie K, Störbild S)

| Befund | Ergebnis |
| --- | --- |
| Mindestens `eingriffe.min_treffer` (3) Treffer an mindestens `eingriffe.min_tage` (2) Tagen (UTC), widerspruchsfrei, und Trefferquote ≥ `eingriffe.min_trefferquote` (0,5) | Beweisstufe `eingriff_bestaetigt`; Störquelle = Kategoriename |
| `on` und `off` derselben Kategorie am **selben Tag** treffen entgegengesetzte Flanken von S, widerspruchsfrei | ebenfalls `eingriff_bestaetigt` (gegenläufige Wirkung: dasselbe Gerät beginnt und beendet das Störbild; ARCH 7j) |
| Treffer vorhanden, Schwellen nicht erreicht | nur Kennzahl `eingriff_hinweise`; Beweisstufe unverändert |
| Treffer vorhanden, aber nicht widerspruchsfrei | keine Bestätigung; Kennzahl `richtung_konsistent = false`, Bericht nennt den Widerspruch |

Treffer der Klasse `undefined` zählen für Anzahl, Tage und Quote, an Flanken **beider** Richtungen; sie gehen nicht in `zuordnung` und nicht in die Widerspruchsprüfung ein. Für den Fall „gleicher Tag, entgegengesetzte Flanken“ zählen nur `on`/`off`. Ein fehlendes Gegenereignis senkt die Quote nicht.

Die Regel setzt voraus, dass eine Kategorie genau eine Vermutung beschreibt. Die Oberfläche weist darauf hin (Abschnitt 8.10.3). Fasst eine Kategorie verschiedene Rollen eines Geräts zusammen (Startdaten: „Ecoflow Delta 3“ als Stromversorgung des ENAMS und beim Laden), kann `on` unterschiedliche Flankenrichtungen treffen; das gilt dann als Widerspruch, und die Kategorie wird nicht bestätigt.

Stornierte Eingriffe gehen nicht ein. Die Freigabe `central_transfer_allowed` spielt für die lokale Auswertung keine Rolle.

## E.3 Kennzahlen je Störbild und Kategorie

- `treffer`, `treffer_tage`, `pruefbare_eingriffe`, `trefferquote`
- `zuordnung`, z. B. `{"on": "ein_flanke", "off": "aus_flanke"}` oder `{"on": "aus_flanke"}`
- `richtung_konsistent`
- `mehrdeutige_treffer`: Anzahl und beteiligte Kategorien
- `eingriff_hinweise`: Treffer unter den Schwellen und Eingriffe mit großer Zeitunsicherheit, je mit Abstand zur nächsten Flanke

## E.4 Konfiguration

`config.default.json` der Auswertung, Startwerte (Prüfung an echten Protokollen: OP-8):

```json
"eingriffe": {
  "toleranz_schritte": 1,
  "min_treffer": 3,
  "min_tage": 2,
  "min_trefferquote": 0.5
}
```

**Beispiel Ladevorgang:** An drei Tagen wird nur „Ladevorgang Auto – ein“ protokolliert, das Ende nicht. Alle drei treffen eine Ein-Flanke desselben Störbilds, kein weiterer Ladestart ohne Treffer → 3 Treffer, 3 Tage, Quote 1,0, widerspruchsfrei → `eingriff_bestaetigt`, Zuordnung `on → Ein-Flanke`.

## E.5 Tests in der Auswertung

Ergänzen AUFTRAG 5.1, Test „Eingriff“ ersetzen.

| Test | Erwartung |
| --- | --- |
| 3 × `on` an 3 Tagen auf Ein-Flanken | bestätigt, Zuordnung `on → Ein-Flanke` |
| 3 × `on` an 3 Tagen auf **Aus**-Flanken | bestätigt, Zuordnung `on → Aus-Flanke` |
| 2 × `on` an 2 Tagen | nur Hinweis |
| `on` und `off` am selben Tag auf entgegengesetzten Flanken | bestätigt |
| `on` und `off` am selben Tag auf **gleichgerichteten** Flanken | nicht bestätigt, `richtung_konsistent = false` |
| 3 Treffer, aber 4 weitere `on` ohne Treffer | Quote 0,43 → nur Hinweis |
| `on` mit Unsicherheit 60 min nahe Flanke | kein Treffer, Hinweis |
| `on` mit Unsicherheit 10 min an einer Flanke | Treffer |
| `on` in Datenlücke | nicht prüfbar, zählt nicht für die Quote |
| 3 × `undefined` an 3 Tagen, 2 an Ein-, 1 an Aus-Flanken | 3 Treffer, kein Widerspruch, bestätigt; `zuordnung` ohne `undefined` |
| `on` auf Ein-Flanke, dazu `undefined` auf Aus-Flanke | widerspruchsfrei |
| 3 × `on` an 3 Tagen mit Treffer, nie ein `off` | bestätigt; fehlendes `off` kein Gegenbeweis |
| Zwei Kategorien 2 min auseinander an derselben Flanke | Treffer mehrdeutig, zählt für keine; Hinweis nennt beide |
| Export mit unbekannter Formatversion (`enams-interventions/2`) | Auswertung bricht mit klarer Meldung ab |
| Startdaten Station 332 mit Messdaten 06.–08.12.2026 | Ergebnis nur protokollieren, keine Erwartung festschreiben |

## E.6 Entsprechend anzupassen in der Auswertung

- AUFTRAG: Abschnitt 3 (`beweisstufe`), 5.1 Schritt 6, 5.1 Ausgabe (Kennzahlen), 5.1 Tests.
- ARCH: 4d (Gerätebuch-Quelle: Export `enams-logbook/1` statt ODS), 7j (Eingriffe).
- **Englische Bezeichner** (RI-13):
  - Helfer `eingriffe`: Format `enams-interventions/1`, Felder `occurred_utc`, `uncertainty_min`, `switching` mit `on`/`off`/`undefined`, `category`.
  - Helfer `solar`: Feldschlüssel `solar_plant` statt `solaranlage`, Wert `yes`/`no` statt `ja`/`nein` (AUFTRAG 4.5).
  - Gerätebuch-Leser: Felder `location_name`, `latitude_deg`, `longitude_deg`, `country` und die Angaben zum Umfeld nach Anhang B, je Einsatz ohne Verlauf; kein Verantwortlicher mehr.
