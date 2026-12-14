# Anhang G: Schnittstellenspezifikation der Exportdaten für die Auswertung

Gehört zu [Architektur_WebApp_Eingriffsprotokoll.md](../Architektur_WebApp_Eingriffsprotokoll.md), Version 0.33.

Dieser Anhang richtet sich an die Entwickler des ENAMS-Auswerteprogramms. Er legt fest, wie die Auswertung die Exporte der App liest und wie sie die Daten zu verstehen hat. Er ist ohne das Architekturdokument lesbar; Verweise in Klammern nennen nur die Quelle einer Festlegung.

## G.1 Geltung und Verbindlichkeit

| Format | Inhalt | Für die Auswertung |
| --- | --- | --- |
| `enams-interventions/1` | Eingriffe (Handlungen am Standort mit Zeitpunkt, Schaltung und Kategorie) | **ja**, Hauptquelle für den Abgleich mit Störbildern (Anhang E) |
| `enams-logbook/1` | Gerätebuch: Geräteangaben, Einsätze mit Standort, Umfeld des Standorts mit Gültigkeitszeiträumen | **ja**, ersetzt die bisherige Tabelle `ENAMS_Gerätebuch.ods` |
| `enams-full/1` | Gesamtexport aller Tabellen für Sicherung und Gerätetausch | nein (G.10) |
| CSV der Eingriffe | Ansicht in Tabellenprogrammen | nein (G.11) |

- **Verbindlich für den Aufbau** sind die JSON-Schemata (Draft 2020-12) in [schemas/](schemas/). Dieser Anhang ist **verbindlich für die Bedeutung** der Felder und für die Regeln beim Einlesen. Die Beispiele (G.14) sind nicht verbindlich.
- Erzeuger ist die Browser-Version der App, ab Version 0.2.1. Die geplante Pi-Version liefert dieselben Formate.
- **Begriffe für Anforderungen:** „muss“ ist zwingend; „soll“ ist der Regelfall, Abweichungen sind zu begründen; „darf“ ist freigestellt.

## G.2 Bezugswege

| Weg | Eingriffe | Gerätebuch |
| --- | --- | --- |
| Datei aus der Browser-Version („Mehr → Exporte für die Auswertung“) | `enams-interventions_<station>_<von>_<bis>.json` | `enams-logbook_<station>_<von>_<bis>.json` |
| HTTP vom ENAMS-Gerät (Pi-Version, geplant) | `GET …/api/export/interventions` | `GET …/api/export/logbook` |

**Abfrageparameter** (HTTP; die Browser-Version bietet dieselben Möglichkeiten in der Oberfläche an):

| Parameter | Bedeutung | Standard |
| --- | --- | --- |
| `from`, `to` | Zeitraum, UTC-Zeitpunkt oder reines Datum `YYYY-MM-DD` (G.3) | `from`: frühester Eingriff bzw. Beginn des ersten Einsatzes, `to`: Zeitpunkt des Exports (G.4) |
| `deployment_uid` | statt `from`/`to`: genau ein Einsatz | – |
| `format` | nur Eingriffe: `json` oder `csv` | `json` |
| `include_cancelled` | nur Eingriffe: `1` = stornierte einschließen | `0` |
| `include_history` | nur Eingriffe, nur JSON: `1` = Änderungsprotokoll je Eingriff | `0` |

- Die Auswertung **soll** die Standardwerte verwenden, also ohne stornierte Eingriffe und ohne Änderungsprotokoll.
- Die Auswertung **soll** den Zeitraum um ihre größte Toleranz erweitern (Anhang E: `eingriffe.toleranz_schritte` × Messraster). Sonst fehlen Eingriffe, die kurz vor Beginn oder kurz nach Ende des betrachteten Zeitraums liegen.
- Beide Exporte **sollen** mit demselben Zeitraum und unmittelbar nacheinander abgerufen werden (G.8).
- Der Dateiname ist nicht verbindlich. Station, Zeitraum und Versionen **müssen** aus dem Inhalt gelesen werden.
- Beide Exporte kommen **unverändert** ins Rohdaten-ZIP der Auswertung, mit Prüfsumme und Abrufzeit im Protokoll (Architektur 3.3).

## G.3 Allgemeine Festlegungen

**Kodierung:** JSON nach RFC 8259, UTF-8 ohne BOM. Die App rückt mit zwei Leerzeichen ein; darauf darf sich kein Leser verlassen.

**Zeitpunkte:**

- Immer UTC, immer im Format `YYYY-MM-DDTHH:MM:SSZ`: genau Sekunden, ohne Bruchteile, ohne Zeitzonenversatz.
- Weil das Format fest ist, ist die Reihenfolge der Zeichenketten zugleich die zeitliche Reihenfolge.
- Die Oberfläche erfasst Uhrzeiten minutengenau. Die Sekunden sind deshalb meist `00`; garantiert ist das nicht.

**Zeiträume:**

| Zeitraum | Beginn | Ende | `null` als Ende |
| --- | --- | --- | --- |
| Einsatz (`start_utc`, `end_utc`) | einschließlich | **ausschließlich** | Einsatz läuft noch |
| Wert eines Einsatzfelds (`valid_from_utc`, `valid_to_utc`) | einschließlich | **ausschließlich** | gilt bis auf Weiteres |
| Zeitraum des Exports (`period.from`, `period.to`) | einschließlich | **einschließlich** | kommt nicht vor |

**Reines Datum:** Ein Datum ohne Uhrzeit gilt als UTC-Kalendertag, ohne Umrechnung aus der Ortszeit (Regel G6).

- Als Beginn steht es als `YYYY-MM-DDT00:00:00Z` im Export, als Ende als `YYYY-MM-DDT23:59:59Z`.
- Ein Einsatzende `…T23:59:59Z` bedeutet „bis Ende dieses UTC-Tags“. Weil Enden ausschließlich sind, gehört die letzte Sekunde des Tags zu keinem Einsatz. So schließen „Bis 30.11.“ und „Von 01.12.“ ohne Überschneidung aneinander an.
- Die Auswertung **darf** solche Enden nicht verändern. Eine Messung um 23:59:59 UTC liegt dann außerhalb des Einsatzes; bei einem 10-min-Messraster kommt das nicht vor.

**Kennungen (`uid`):**

- UUID in Kleinbuchstaben, 36 Zeichen.
- Eine `uid` ändert sich nicht durch Korrektur, Storno, Übernahme in ein anderes Gerät oder Zusammenführen.
- Einzige Ausnahme: Weicht beim Zusammenführen ein Datensatz von dem mit gleicher `uid` ab, darf die Person ihn unter einer neuen `uid` anlegen lassen (Anhang C.8). Er erscheint dann als eigener Datensatz.
- Gleiche `uid` bedeutet derselbe Datensatz. Die Auswertung **soll** Datensätze über die `uid` erkennen, nicht über ihren Inhalt.

**Fehlende Werte:**

- `null` bedeutet „nicht gesetzt“ oder „unbekannt“; welches davon, steht beim jeweiligen Feld. Ein leerer Text kommt nicht vor.
- Wahrheitswerte sind JSON `true`/`false`.

**Zahlen:**

- Koordinaten sind JSON-Zahlen mit Punkt als Dezimaltrenner und höchstens einer Nachkommastelle.
- Ganze Grad erscheinen ohne Nachkommastelle: `50` steht für 50,0°.
- Leser **müssen** ganze Zahlen und Gleitkommazahlen gleich behandeln. In Python liefert `json.load` für `50` ein `int`; deshalb ist `float(...)` anzuwenden.

**Unbekannte Felder:** Leser **müssen** Felder ignorieren, die dieser Anhang nicht nennt (G.12).

**Reihenfolge:**

- Eingriffe sind nach `occurred_utc`, bei Gleichstand nach `recorded_utc` aufsteigend sortiert.
- Werte eines Einsatzes sind nach `field_key` und `valid_from_utc` sortiert.
- Leser **sollen** nicht von der Reihenfolge abhängen.

## G.4 Kopf beider Formate

| Feld | Typ | Bedeutung | Regel für die Auswertung |
| --- | --- | --- | --- |
| `format` | Text | Formatkennung `name/N` | **muss** geprüft werden; unbekannte Kennung oder Version → Abbruch mit klarer Meldung (G.12) |
| `station` | Zahl oder `null` | ENAMS-ID des Geräts (`device.enams_id`) | **muss** mit der Station der Messdaten übereinstimmen; sonst Abbruch. `null` heißt: In der App sind noch keine Geräteangaben erfasst; die Datei **soll** dann abgewiesen werden |
| `app_version` | Text | Version der App, die den Export erzeugt hat | nur für das Protokoll; keine Logik daran knüpfen |
| `schema_version` | Zahl | Version des Datenmodells der App, derzeit `1` | nur für das Protokoll; maßgeblich für die Kompatibilität ist `format` |
| `created_utc` | Zeitpunkt | Zeitpunkt des Exports | Stand der Daten. Abgeleitete Felder (G.5) gelten zu diesem Zeitpunkt |
| `deployment_uid` | UUID oder `null` | gesetzt, wenn der Export auf einen Einsatz beschränkt ist | optional; fehlt das Feld, gilt `null` |
| `period.from`, `period.to` | Zeitpunkt | abgefragter Zeitraum, beide Grenzen einschließlich | Ohne Angabe von `from`: beim Eingriffs-Export der früheste enthaltene Eingriff, beim Gerätebuch der Beginn des ersten Einsatzes, ohne Daten `created_utc`. Ohne Angabe von `to`: `created_utc`. Beim Export je Einsatz: dessen Beginn und Ende, bei laufendem Einsatz `created_utc` |

## G.5 Eingriffe (`enams-interventions/1`)

Ein **Eingriff** ist eine Handlung am Standort zu einem Zeitpunkt, z. B. „Ladevorgang Auto gestartet“. Er gehört zu genau einer **Kategorie**. Eine Kategorie steht für eine Vermutung über eine Störquelle, z. B. „die Wallbox stört“. Die Auswertung prüft alle Eingriffe einer Kategorie gemeinsam (Anhang E).

**Umfang:** Der Export enthält alle Eingriffe mit `period.from` ≤ `occurred_utc` ≤ `period.to`. Stornierte enthält er nur mit `include_cancelled=1`. Beim Export je Einsatz enthält er genau die Eingriffe mit diesem `deployment_uid`.

| Feld | Typ | Bedeutung | Hinweise für die Auswertung |
| --- | --- | --- | --- |
| `uid` | UUID | Kennung des Eingriffs | Schlüssel für Abgleich und Duplikate (G.9) |
| `occurred_utc` | Zeitpunkt | wann die Handlung stattfand | maßgeblicher Zeitpunkt für den Abgleich mit Flanken |
| `uncertainty_min` | Zahl 1–1440 oder `null` | Zeitunsicherheit in Minuten, symmetrisch: Die Handlung lag zwischen `occurred_utc` − u und `occurred_utc` + u. `null` = zeitgenau erfasst | Nach Anhang E erzeugt ein Eingriff mit u größer als ein Messraster keinen Treffer, nur einen Hinweis |
| `switching` | `on`, `off`, `undefined` | was getan wurde: eingeschaltet, ausgeschaltet, nicht angegeben | beschreibt die **Handlung**, nicht die Wirkung. Ob `on` ein Störbild beginnt oder beendet, ermittelt die Auswertung je Kategorie. `undefined` gibt keine Richtung an |
| `description` | Text | Freitext, z. B. „Ladevorgang beendet, Zeit geschätzt“ | nur für Berichte; **nicht** maschinell auswerten |
| `category` | Text | Name der Kategorie zum Zeitpunkt des Exports | für Berichte. Innerhalb einer Station eindeutig, ohne Unterscheidung von Groß- und Kleinschreibung |
| `category_uid` | UUID | Kennung der Kategorie | **soll** als Schlüssel für die Gruppierung dienen. Kategorien verschiedener Stationen sind unabhängig, auch bei gleichem Namen |
| `recorded_utc` | Zeitpunkt | wann der Eingriff eingetragen wurde | Liegt er deutlich nach `occurred_utc`, ist der Eingriff ein Nachtrag. Bei der Erfassung liegt `occurred_utc` höchstens 5 min nach der Uhr des Geräts (Regel R2); nach einer Korrektur kann `occurred_utc` auch nach `recorded_utc` liegen |
| `cancelled_utc` | Zeitpunkt oder `null` | Zeitpunkt des Stornos; `null` = gültig | Stornierte Eingriffe **müssen** unberücksichtigt bleiben. Das gilt auch dann, wenn sie trotz Standardabruf in einer Datei stehen |
| `deployment_uid` | UUID oder `null` | **abgeleitet:** der Einsatz, in dessen Zeitraum `occurred_utc` liegt; `null` = außerhalb jedes Einsatzes | Stand `created_utc` (G.8). Eingriffe außerhalb eines Einsatzes sind zulässig; für sie ist kein Standort bekannt |
| `central_transfer_allowed` | Wahrheitswert | **abgeleitet:** Freigabe des Einsatzes für den zentralen ENAMS-Server; außerhalb eines Einsatzes `false` | für die lokale Auswertung ohne Bedeutung. Jede Komponente, die Daten an den zentralen Server sendet, **muss** Eingriffe mit `false` auslassen (Regel R12) |
| `changes` | Liste | nur mit `include_history=1`: Änderungsprotokoll des Eingriffs | Beschreibung unten |

**Änderungsprotokoll (`changes`):**

- Je geändertem Feld gibt es eine Zeile mit `field_name`, `old_value`, `new_value` (beide als Text oder `null`) und `changed_utc`.
- Zeilen eines Vorgangs tragen dieselbe `change_set_uid`.
- Ein Storno erscheint als Änderung von `cancelled_utc` und `cancel_reason`. Den Grund des Stornos gibt es nur hier.
- Bei einer Korrektur der Kategorie heißt das Feld `category_uid`; in `old_value` und `new_value` stehen die Kennungen der Kategorien.
- Für den Abgleich ist das Protokoll nicht nötig; es dient der Nachvollziehbarkeit.

**Eigenschaften, die die App garantiert:**

- `uid` ist im Export eindeutig.
- `uncertainty_min` ist `null` oder eine ganze Zahl von 1 bis 1440.
- `switching` hat einen der drei Werte; ohne Angabe bei der Erfassung steht `undefined`.
- Jeder Eingriff hat genau eine Kategorie.

**Veränderlichkeit:**

- Eingriffe dürfen nachträglich korrigiert werden, z. B. ein anderer Zeitpunkt oder eine andere Kategorie. Die `uid` bleibt dabei gleich.
- Die Eingriffe eines Einsatzes lassen sich gesammelt endgültig löschen (Regel R13), etwa wenn das Gerät die Messstelle verlässt. Sie fehlen dann in allen späteren Exporten.
- Ein Export ist deshalb eine **Momentaufnahme** seines Zeitraums, kein Zuwachs gegenüber früheren Exporten (G.9).

## G.6 Gerätebuch (`enams-logbook/1`)

Das Gerätebuch beschreibt **Zustände** („Wallbox: ja ab 01.12.“). Eingriffe beschreiben **Handlungen** („Ladevorgang gestartet 15:00“).

**Umfang:** Der Export enthält alle nicht stornierten Einsätze, deren Zeitraum den Zeitraum des Exports berührt. Zu jedem Einsatz enthält er alle nicht stornierten Werte, deren Gültigkeit den Zeitraum berührt. Beim Export je Einsatz sind es dieser Einsatz und alle seine Werte.

### G.6.1 `device`

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `enams_id` | Zahl | ENAMS-ID; gleich `station` im Kopf |
| `device_name` | Text | Gerätename |
| `serial_number` | Text | Seriennummer, als Text (kann führende Nullen oder Buchstaben enthalten) |

`device` ist `null`, solange keine Geräteangaben erfasst sind. Die Datei **soll** dann abgewiesen werden (G.4).

### G.6.2 `site_fields` (Katalog der Einsatzfelder)

Der Katalog beschreibt die Felder, deren Werte unter `values` stehen.

| Feld | Bedeutung |
| --- | --- |
| `field_key` | Schlüssel, englisch, `^[a-z][a-z0-9_]*$` |
| `label` | deutscher Anzeigetext; nur für Berichte |
| `value_type` | `yes_no`, `choice`, `number` oder `text` |
| `unit` | Einheit bei `number`, sonst `null` |
| `options` | bei `choice` die erlaubten Werte mit Anzeigetext, sonst `null` |

**Kodierung der Werte** (`value` ist immer Text oder `null`):

| `value_type` | Werte | `null` |
| --- | --- | --- |
| `yes_no` | `yes`, `no` | unbekannt |
| `choice` | ein `value` aus `options` | unbekannt |
| `number` | Dezimalzahl als Text mit Punkt, z. B. `"12.5"` | unbekannt |
| `text` | Freitext | unbekannt |

**Felder des aktuellen Katalogs** (Anhang B):

| `field_key` | Typ | Bedeutung für die Auswertung |
| --- | --- | --- |
| `classification` | `choice`: `rural`, `residential`, `city` | Einordnung des Standorts nach den Rauschkategorien von ITU-R P.372 (Rural, Residential, City) |
| `solar_plant` | `yes_no` | Solaranlage im Umfeld; Kontext für den Bericht, kein Kriterium (AUFTRAG 4.5) |
| `wallbox` | `yes_no` | Wallbox im Umfeld; Kontext |
| `heat_pump` | `yes_no` | Wärmepumpe im Umfeld; Kontext |
| `battery_storage` | `yes_no` | Batteriespeicher im Umfeld; Kontext |
| `powerline` | `yes_no` | Powerline-Adapter (dLAN) im Umfeld; Kontext für die Störungskategorie `PLC_VDSL` |

„Im Umfeld“ heißt: am Standort und in der Nachbarschaft, soweit bekannt. Eigene und fremde Anlagen lassen sich in den Messdaten nicht trennen.

**Erweiterungen:**

- Der Katalog kann um Felder erweitert werden, ohne dass sich die Formatkennung ändert.
- Die Auswertung **muss** Felder, die sie nicht kennt, überspringen.
- Der Katalog kann auch Felder enthalten, die nicht mehr erfasst werden.
- Fehlt für ein Feld zu einem Zeitpunkt ein Wert, gilt es als unbekannt. Das passiert z. B. bei einem Feld, das erst nach Beginn des Einsatzes in den Katalog kam.

### G.6.3 `deployments` (Einsätze)

Ein Einsatz ist ein Zeitraum, in dem das Gerät an einem Standort misst.

| Feld | Typ | Bedeutung | Hinweise für die Auswertung |
| --- | --- | --- | --- |
| `uid` | UUID | Kennung des Einsatzes | Ziel von `deployment_uid` der Eingriffe |
| `start_utc` | Zeitpunkt | Beginn, einschließlich | |
| `end_utc` | Zeitpunkt oder `null` | Ende, ausschließlich; `null` = läuft noch | Zu `…T23:59:59Z` siehe G.3 |
| `location_name` | Text | Ortsname, keine Adresse | für den Bericht |
| `latitude_deg`, `longitude_deg` | Zahl | Koordinaten in Grad (WGS 84), **auf 0,1° gerundet** | genauere Werte gibt es nicht, auch nicht in der App |
| `country` | Text | Land nach ISO 3166-1 Alpha-2, Großbuchstaben | steuert die Wahl der Wetterquelle (Bright Sky nur für `DE`) |
| `central_transfer_allowed` | Wahrheitswert | Freigabe der Übertragung an den zentralen ENAMS-Server | für die lokale Auswertung ohne Bedeutung. Komponenten, die zentral senden, **müssen** Einsätze mit `false` auslassen |
| `values` | Liste | Werte der Einsatzfelder mit Gültigkeit | siehe G.6.4 |

**Garantiert:**

- Einsätze eines Geräts überlappen sich nicht (Regel G2).
- Zwischen Einsätzen darf es Lücken geben. Für Zeiten in einer Lücke ist kein Standort bekannt.

### G.6.4 `values` (Werte der Einsatzfelder)

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `uid` | UUID | Kennung des Werts |
| `field_key` | Text | Feld aus `site_fields` |
| `value` | Text oder `null` | Wert nach G.6.2; `null` = unbekannt |
| `valid_from_utc` | Zeitpunkt | gültig ab, einschließlich |
| `valid_to_utc` | Zeitpunkt oder `null` | gültig bis, ausschließlich: Beginn des nächsten Werts desselben Felds, sonst Ende des Einsatzes; `null` = bis auf Weiteres |

**Wert eines Felds zum Zeitpunkt t:** Maßgeblich ist der Wert desselben Einsatzes und Felds mit `valid_from_utc` ≤ t < `valid_to_utc` (bzw. ohne Ende). Je Einsatz, Feld und Zeitpunkt gibt es höchstens einen solchen Wert (Regel G10).

**Garantiert:**

- Jeder Wert liegt im Zeitraum seines Einsatzes (Regel G5).
- Je Einsatz und Feld haben keine zwei Werte dasselbe `valid_from_utc`; deshalb gilt `valid_from_utc` < `valid_to_utc`.
- Beim Anlegen eines Einsatzes wird für jedes Pflichtfeld des Katalogs ein Wert ab Beginn erfasst; dieser Wert darf `null` sein (Regel G3). Wird ein Wert später storniert, kann für einen Zeitraum ein Wert fehlen; das Feld gilt dann dort als unbekannt.

Ein Export mit Zeitraum enthält nur die Werte, die den Zeitraum berühren. Frühere Werte, die vor `period.from` endeten, fehlen.

## G.7 Zeitliche Zuordnung von Messdaten

- **Messdaten zu Einsatz:** Eine Messung zum Zeitpunkt t gehört zu dem Einsatz mit `start_utc` ≤ t < `end_utc` (bzw. ohne Ende). Gibt es keinen, ist für t kein Standort bekannt.
- **Messdaten zu Umfeld:** Das Umfeld zum Zeitpunkt t bestimmt sich nach G.6.4 im Einsatz von t.
- **Tage:** Tagesbezogene Kennzahlen der Auswertung, z. B. „Treffer an mindestens 2 Tagen“ (Anhang E), verwenden **UTC-Tage**.

## G.8 Zusammenspiel der beiden Exporte

- `deployment_uid` eines Eingriffs verweist auf `deployments[].uid` im Gerätebuch. Beide Exporte **sollen** mit demselben Zeitraum abgerufen werden. Dann ist jeder Einsatz, auf den ein Eingriff verweist, im Gerätebuch enthalten.
- `deployment_uid` ist zum Zeitpunkt `created_utc` abgeleitet. Wird der Zeitraum eines Einsatzes später korrigiert, kann sich die Zuordnung in einem neueren Export ändern; die Eingriffe selbst ändern sich dadurch nicht (Regel G14).
- Liegen zwischen den beiden Abrufen Änderungen, kann ein Verweis ins Leere gehen. Die Auswertung **soll** das als Warnung melden.
- Die Auswertung **darf** die Zuordnung stattdessen selbst nach G.7 aus `occurred_utc` und den Einsätzen bestimmen. Das Ergebnis ist bei gleichem Datenstand identisch.

## G.9 Wiederholte Abrufe und Duplikate

- Jeder Export ist eine vollständige Momentaufnahme seines Zeitraums zum Zeitpunkt `created_utc`.
- Überschneiden sich zwei Exporte derselben Station, gilt für jede `uid` der Inhalt aus dem Export mit dem späteren `created_utc`.
- Ein Eingriff, der in einem älteren Export steht, im neueren aber fehlt, obwohl sein Zeitpunkt in dessen Zeitraum liegt, ist storniert oder gelöscht. Er **muss** unberücksichtigt bleiben.
- Hält die Auswertung Eingriffe über mehrere Läufe vor, **soll** sie für den Zeitraum eines neuen Exports alle vorgehaltenen Eingriffe durch dessen Inhalt ersetzen, nicht ergänzen.

## G.10 Gesamtexport (`enams-full/1`)

Der Gesamtexport dient der Sicherung, dem Gerätetausch und dem Zusammenführen zwischen Geräten. Die Auswertung **soll** ihn nicht verwenden. Er unterscheidet sich so von den beiden Exporten für die Auswertung:

- Er enthält die Tabellen der App vollständig: `device`, `site_fields`, `categories`, `deployments`, `site_values`, `interventions`, `change_log`. Darin sind auch stornierte Datensätze und `row_version`.
- Es gibt kein Feld `station` im Kopf; die Station ist `device.enams_id`.
- Es gibt keine abgeleiteten Felder. Eingriffe verweisen nur über `category_uid` auf `categories`. Einsatz und Freigabe sind nach G.7 zu bestimmen.
- Werte heißen dort `site_values` mit dem Feld `field_value` und haben kein `valid_to_utc`.
- `change_log` enthält Löschvermerke nach Regel R13: eine Zeile `deleted` je gelöschtem Eingriff (`table_name` `intervention`, nur die `uid`) und eine Zeile `interventions_deleted` mit der Anzahl beim Einsatz.

Muss die Auswertung ausnahmsweise einen Gesamtexport lesen, gelten G.3 bis G.7 sinngemäß. Stornierte Datensätze sind dann ausdrücklich auszufiltern.

## G.11 CSV der Eingriffe

CSV dient nur der Ansicht in Tabellenprogrammen. Maßgeblich für die Auswertung ist JSON. Muss CSV doch gelesen werden, gilt:

| Punkt | Festlegung |
| --- | --- |
| Zeichensatz | UTF-8 **mit** BOM |
| Trennzeichen | Semikolon `;` |
| Anführungszeichen | `"` nach RFC 4180, nur wenn nötig; `"` im Text verdoppelt |
| Zeilenende | CRLF |
| Kopfzeile | `uid;occurred_utc;uncertainty_min;switching;description;category;category_uid;recorded_utc;cancelled_utc;deployment_uid;central_transfer_allowed` |
| Werte | wie JSON; leeres Feld = `null`; Wahrheitswerte `true`/`false` |
| fehlt | Kopf (`format`, `station`, Versionen, `period`) und Änderungsprotokoll; die Station steht nur im Dateinamen |

## G.12 Versionen und Kompatibilität

- Die Formatkennung `name/N` ist das einzige Merkmal für die Kompatibilität.
- `N` steigt nur bei **inkompatiblen** Änderungen: ein Feld entfällt oder wird umbenannt, sein Typ oder seine Bedeutung ändert sich, oder ein neues Pflichtfeld kommt hinzu.
- **Kompatibel** und ohne neue Kennung sind:
  - neue optionale Felder auf jeder Ebene;
  - neue Felder im Katalog der Einsatzfelder;
  - neue Kategorien.
- Die Auswertung **muss** eine Datei mit unbekanntem `name` oder unbekanntem `N` abweisen und dabei die gefundene Kennung nennen, z. B. „Format enams-interventions/2 wird nicht unterstützt“.
- Die Auswertung **muss** unbekannte Felder ignorieren.
- Die App liefert je Format genau eine Version.
- Die JSON-Schemata erlauben zusätzliche Felder. Eine Prüfung gegen das Schema bleibt deshalb auch bei neueren App-Versionen mit gleicher Kennung gültig.

## G.13 Prüfungen beim Einlesen

| Nr. | Prüfung | Bei Verstoß |
| --- | --- | --- |
| 1 | Datei ist gültiges JSON in UTF-8 | Abbruch |
| 2 | `format` ist bekannt (`enams-interventions/1` bzw. `enams-logbook/1`) | Abbruch mit Nennung der Kennung |
| 3 | Datei erfüllt das JSON-Schema aus [schemas/](schemas/) | Abbruch mit Nennung der Fehler |
| 4 | `station` ist gesetzt und gleich der Station der Messdaten; beim Gerätebuch zusätzlich `device.enams_id` = `station` | Abbruch |
| 5 | `period` deckt den Auswertezeitraum samt Toleranz ab | Warnung |
| 6 | Stornierte Eingriffe (`cancelled_utc` ≠ `null`) herausfiltern | – |
| 7 | Jede `deployment_uid` eines Eingriffs ist im Gerätebuch enthalten | Warnung (G.8) |
| 8 | Werte mit unbekanntem `field_key` überspringen | Hinweis im Protokoll |

**Weitere Prüfungen:** Die folgenden Eigenschaften garantiert die App. Ein Verstoß bedeutet eine beschädigte oder von Hand bearbeitete Datei; die Auswertung **darf** sie prüfen und **soll** dann abbrechen:

- `uid`s eindeutig;
- Einsätze ohne Überlappung;
- jeder Wert im Zeitraum seines Einsatzes;
- `valid_from_utc` < `valid_to_utc`;
- Koordinaten mit höchstens einer Nachkommastelle;
- `country` in Großbuchstaben.

## G.14 Beispiele

Die Beispiele hat die App 0.2.1 erzeugt; die Daten sind erfunden.

- **Einsatz:** „Musterstadt“ ab 16.11.2026 (reines Datum), läuft noch.
- **Werte:** Am 01.12. wurde eine Wallbox ergänzt.
- **Erfassung:**
  - Der Ladeende-Eingriff ist ein Nachtrag mit ± 60 min.
  - Der Eingriff „Wechselrichter“ wurde von 16:40 auf 16:30 korrigiert.
  - Ein vierter Eingriff wurde storniert und fehlt deshalb im Standardexport.

**Eingriffe**, abgerufen mit `from=2026-12-01&to=2026-12-07`:

```json
{
  "format": "enams-interventions/1",
  "station": 100,
  "app_version": "0.2.1",
  "schema_version": 1,
  "created_utc": "2026-12-08T10:00:00Z",
  "deployment_uid": null,
  "period": {"from": "2026-12-01T00:00:00Z", "to": "2026-12-07T23:59:59Z"},
  "interventions": [
    {
      "uid": "88110bff-6c52-41d9-aef2-79116f7f3f07",
      "occurred_utc": "2026-12-02T15:00:00Z",
      "uncertainty_min": null,
      "switching": "on",
      "description": "Ladevorgang Auto gestartet",
      "category": "Wallbox",
      "category_uid": "6e4f288d-bfbc-42a3-9d5c-58fa44c09577",
      "recorded_utc": "2026-12-02T15:01:12Z",
      "cancelled_utc": null,
      "deployment_uid": "66989ccb-1dc7-4646-9d2b-36a270805095",
      "central_transfer_allowed": true
    },
    {
      "uid": "9de47a77-7c00-401d-9ab4-67c603e11f27",
      "occurred_utc": "2026-12-02T21:30:00Z",
      "uncertainty_min": 60,
      "switching": "off",
      "description": "Ladevorgang beendet, Zeit geschätzt",
      "category": "Wallbox",
      "category_uid": "6e4f288d-bfbc-42a3-9d5c-58fa44c09577",
      "recorded_utc": "2026-12-03T06:45:30Z",
      "cancelled_utc": null,
      "deployment_uid": "66989ccb-1dc7-4646-9d2b-36a270805095",
      "central_transfer_allowed": true
    },
    {
      "uid": "d8a99570-4a8a-4c6e-a12a-9532f0be0bf8",
      "occurred_utc": "2026-12-04T16:30:00Z",
      "uncertainty_min": null,
      "switching": "off",
      "description": "Wechselrichter vom Netz getrennt",
      "category": "Solaranlage",
      "category_uid": "fc03123c-d013-4cfa-b098-78feb9c2cefb",
      "recorded_utc": "2026-12-04T16:41:00Z",
      "cancelled_utc": null,
      "deployment_uid": "66989ccb-1dc7-4646-9d2b-36a270805095",
      "central_transfer_allowed": true
    }
  ]
}
```

**Derselbe Zeitraum mit `include_cancelled=1&include_history=1`:**

- Zusätzlich erscheint der stornierte Eingriff; daneben der korrigierte, mit seinem Protokoll.
- Ohne `include_history` fehlen die `changes`.
- Ausschnitt, die übrigen Eingriffe weggelassen:

```json
[
  {
    "uid": "1987bc87-11cc-4b80-894e-da7d618b5d9e",
    "occurred_utc": "2026-12-03T07:20:00Z",
    "uncertainty_min": null,
    "switching": "undefined",
    "description": "Wärmepumpe taktet hörbar",
    "category": "Wärmepumpe",
    "category_uid": "ed7c0416-b83a-44aa-9085-e104252f484c",
    "recorded_utc": "2026-12-03T07:22:05Z",
    "cancelled_utc": "2026-12-05T08:00:00Z",
    "deployment_uid": "66989ccb-1dc7-4646-9d2b-36a270805095",
    "central_transfer_allowed": true,
    "changes": [
      {"change_set_uid": "c00a57de-cc3b-4f67-85a0-66d9acc386e2", "field_name": "cancelled_utc", "old_value": null, "new_value": "2026-12-05T08:00:00Z", "changed_utc": "2026-12-05T08:00:00Z"},
      {"change_set_uid": "c00a57de-cc3b-4f67-85a0-66d9acc386e2", "field_name": "cancel_reason", "old_value": null, "new_value": "falsche Kategorie", "changed_utc": "2026-12-05T08:00:00Z"}
    ]
  },
  {
    "uid": "d8a99570-4a8a-4c6e-a12a-9532f0be0bf8",
    "occurred_utc": "2026-12-04T16:30:00Z",
    "uncertainty_min": null,
    "switching": "off",
    "description": "Wechselrichter vom Netz getrennt",
    "category": "Solaranlage",
    "category_uid": "fc03123c-d013-4cfa-b098-78feb9c2cefb",
    "recorded_utc": "2026-12-04T16:41:00Z",
    "cancelled_utc": null,
    "deployment_uid": "66989ccb-1dc7-4646-9d2b-36a270805095",
    "central_transfer_allowed": true,
    "changes": [
      {"change_set_uid": "0753cca1-ecfc-4bcc-b376-5b306cb56fc8", "field_name": "occurred_utc", "old_value": "2026-12-04T16:40:00Z", "new_value": "2026-12-04T16:30:00Z", "changed_utc": "2026-12-04T19:02:44Z"}
    ]
  }
]
```

**Gerätebuch**, derselbe Zeitraum:

- Der Wert `wallbox = no` galt bis 01.12. 00:00 UTC (ausschließlich). Er berührt den Zeitraum nicht und fehlt deshalb.
- Die Koordinaten 50,0° und 10,0° stehen als `50` und `10` im Export.

```json
{
  "format": "enams-logbook/1",
  "station": 100,
  "app_version": "0.2.1",
  "schema_version": 1,
  "created_utc": "2026-12-08T10:00:00Z",
  "deployment_uid": null,
  "period": {"from": "2026-12-01T00:00:00Z", "to": "2026-12-07T23:59:59Z"},
  "device": {"enams_id": 100, "device_name": "Musterstation", "serial_number": "7"},
  "site_fields": [
    {"field_key": "classification", "label": "Einordnung", "value_type": "choice", "unit": null,
     "options": [
       {"value": "rural", "label": "ländlich (rural)"},
       {"value": "residential", "label": "Wohngebiet (residential)"},
       {"value": "city", "label": "Stadt (city)"}
     ]},
    {"field_key": "solar_plant", "label": "Solaranlage", "value_type": "yes_no", "unit": null, "options": null},
    {"field_key": "wallbox", "label": "Wallbox", "value_type": "yes_no", "unit": null, "options": null},
    {"field_key": "heat_pump", "label": "Wärmepumpe", "value_type": "yes_no", "unit": null, "options": null},
    {"field_key": "battery_storage", "label": "Batteriespeicher", "value_type": "yes_no", "unit": null, "options": null},
    {"field_key": "powerline", "label": "Powerline-Adapter (dLAN)", "value_type": "yes_no", "unit": null, "options": null}
  ],
  "deployments": [
    {
      "uid": "66989ccb-1dc7-4646-9d2b-36a270805095",
      "start_utc": "2026-11-16T00:00:00Z",
      "end_utc": null,
      "location_name": "Musterstadt",
      "latitude_deg": 50,
      "longitude_deg": 10,
      "country": "DE",
      "central_transfer_allowed": true,
      "values": [
        {"uid": "5db18547-1bac-4ab9-b2f6-928d797b9f70", "field_key": "battery_storage", "value": "no", "valid_from_utc": "2026-11-16T00:00:00Z", "valid_to_utc": null},
        {"uid": "4fb4a1e7-d1a2-46e1-995e-6f6055b2bda7", "field_key": "classification", "value": "residential", "valid_from_utc": "2026-11-16T00:00:00Z", "valid_to_utc": null},
        {"uid": "d34b018a-b3f1-410d-89dd-bacae7e9d5ef", "field_key": "heat_pump", "value": null, "valid_from_utc": "2026-11-16T00:00:00Z", "valid_to_utc": null},
        {"uid": "5b8e16d2-6c58-4b99-b9e8-bb62f8707cd8", "field_key": "powerline", "value": "no", "valid_from_utc": "2026-11-16T00:00:00Z", "valid_to_utc": null},
        {"uid": "c47d8663-640c-4b87-9e08-a57fc2e89a6b", "field_key": "solar_plant", "value": "yes", "valid_from_utc": "2026-11-16T00:00:00Z", "valid_to_utc": null},
        {"uid": "6308089e-d30c-482e-b0b9-62aa4789eceb", "field_key": "wallbox", "value": "yes", "valid_from_utc": "2026-12-01T00:00:00Z", "valid_to_utc": null}
      ]
    }
  ]
}
```

**Auslegung des Beispiels durch die Auswertung:**

- Alle drei Eingriffe gehören zum Einsatz „Musterstadt“.
- **Wallbox** hat zwei Eingriffe: `on` am 02.12. um 15:00 UTC, zeitgenau, und `off` am 02.12. um 21:30 UTC ± 60 min. Bei einem 10-min-Messraster kann nur der erste einen Treffer erzeugen; der zweite ergibt höchstens einen Hinweis (Anhang E).
- Der Eingriff der Kategorie **Solaranlage** zählt mit 16:30 UTC, dem korrigierten Zeitpunkt.
- **Umfeld** am 02.12.: Wohngebiet, Solaranlage ja, Wallbox ja, Wärmepumpe unbekannt, Batteriespeicher nein, Powerline nein.

## G.15 Bezug zu anderen Festlegungen

- Die HTTP-Schnittstelle und die übrigen Endpunkte beschreibt Anhang C. Dieser Anhang ersetzt C.3 bis C.7 nicht, sondern ergänzt sie um die Sicht des Lesers.
- Die Regel, nach der die Auswertung Eingriffe mit Störbildern abgleicht, steht in Anhang E.
- Die Angaben „Regel …“ verweisen auf die fachlichen Regeln in Abschnitt 8.2 des Architekturdokuments: „Regel R…“ für Eingriffe, „Regel G…“ für das Gerätebuch. Sie sind nicht mit den Abschnitten G.1 bis G.15 dieses Anhangs zu verwechseln.
- Ein Format für die Übertragung an den zentralen ENAMS-Server ist nicht festgelegt.
