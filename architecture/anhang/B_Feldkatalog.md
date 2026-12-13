# Anhang B: Feldkatalog

Gehört zu [Architektur_WebApp_Eingriffsprotokoll.md](../Architektur_WebApp_Eingriffsprotokoll.md), Version 0.32. Erläuterungen zu den Feldern: Abschnitt 8.3.3.

Startinhalt von `site_fields.json`. Schlüssel und Werte sind englisch, `label` ist der deutsche Anzeigetext.

```json
[
  {"field_key": "classification", "label": "Einordnung", "value_type": "choice", "required": true, "sort_order": 10,
   "options": [
     {"value": "rural",       "label": "ländlich (rural)"},
     {"value": "residential", "label": "Wohngebiet (residential)"},
     {"value": "city",        "label": "Stadt (city)"}
   ]},
  {"field_key": "solar_plant",     "label": "Solaranlage",              "value_type": "yes_no", "required": true, "sort_order": 20},
  {"field_key": "wallbox",         "label": "Wallbox",                  "value_type": "yes_no", "required": true, "sort_order": 30},
  {"field_key": "heat_pump",       "label": "Wärmepumpe",               "value_type": "yes_no", "required": true, "sort_order": 40},
  {"field_key": "battery_storage", "label": "Batteriespeicher",         "value_type": "yes_no", "required": true, "sort_order": 50},
  {"field_key": "powerline",       "label": "Powerline-Adapter (dLAN)", "value_type": "yes_no", "required": true, "sort_order": 60}
]
```

| Typ | gespeicherter Wert | Anzeige |
| --- | --- | --- |
| `yes_no` | `yes`, `no`, `NULL` | ja, nein, unbekannt |
| `choice` | `value` einer Option oder `NULL` | `label` der Option, unbekannt |
| `number` | Zahl mit Punkt als Dezimaltrenner oder `NULL` | Zahl mit Komma, Einheit, unbekannt |
| `text` | Text oder `NULL` | Text, unbekannt |

Die deutschen Beschriftungen der Einordnung sind *(Entwurf)*; die englischen Werte entsprechen den Rauschkategorien nach ITU-R P.372 (Rural, Residential, City), wie in der bisherigen Vorlage.
