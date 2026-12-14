# ENAMS-Eingriffsprotokoll und Gerätebuch – Architekturdokumentation

Gliederung nach arc42 · Stand: 14.12.2026 · Entwurf, Version 0.35 · Änderungsverlauf am Ende des Dokuments

**Kennzeichnung:** *(Entwurf)* = Vorschlag, nicht abgestimmt · *(prüfen)* = am Gerät zu prüfen (11.4) · OP-n = offener Punkt (11.3) · RI-n = Risiko (11.1) · TS-n = Lücke im Entwurf (11.2) · ADR-n = Entscheidung (9)

## Inhalt

1. Einführung und Ziele
2. Randbedingungen
3. Kontextabgrenzung
4. Lösungsstrategie
5. Bausteinsicht
6. Laufzeitsicht
7. Verteilungssicht
8. Querschnittliche Konzepte
9. Architekturentscheidungen
10. Qualitätsanforderungen
11. Risiken, Lücken und offene Punkte
12. Glossar
13. Änderungsverlauf (ohne Nummer, am Ende)

Anhänge (eigene Dateien):

| Anhang | Inhalt |
| --- | --- |
| [A – Datenbankschema](anhang/A_Datenbankschema.md) | DDL, Trigger, Rechte, Zuordnung der Bezeichner bis 0.15 |
| [B – Umfeld des Standorts](anhang/B_Umfeld.md) | Angaben zum Umfeld eines Einsatzes: Werte und Anzeigetexte |
| [C – Schnittstellen](anhang/C_Schnittstellen.md) | API, Exportformate, Schnittstellenvertrag, CSV-Format; JSON-Schemata in [anhang/schemas/](anhang/schemas/) |
| [D – Testkatalog](anhang/D_Testkatalog.md) | Tests der App |
| [E – Bestätigungsregel der Auswertung](anhang/E_Bestaetigungsregel_Auswertung.md) | wie die Auswertung Eingriffe mit Störbildern abgleicht |
| [F – Zuordnung zur Gliederung bis 0.14](anhang/F_Zuordnung_Gliederung_0.14.md) | wo frühere Abschnitte jetzt stehen |
| [G – Schnittstellenspezifikation der Exportdaten](anhang/G_Schnittstellenspezifikation_Exporte.md) | für die Entwickler der Auswertung: wie die Exporte zu lesen und zu verstehen sind |

---

## 1. Einführung und Ziele

### 1.1 Aufgabenstellung

Die Web-App läuft auf dem ENAMS-2.0-Gerät und hat zwei Teile:

1. **Eingriffsprotokoll:** dokumentiert Eingriffe in die Umgebung (z. B. „Ladevorgang Auto gestartet“), damit die Auswertung Störbilder mit Eingriffen abgleichen kann (AUFTRAG 3, 5.1 Schritt 6).
2. **Gerätebuch:** ersetzt die bisher separat gepflegte Tabelle `ENAMS_Gerätebuch.ods`, die der Gerätebuch-Leser der Auswertung einliest (ARCH 4d): Geräteangaben, Einsätze mit Standort und Zeitraum sowie Umgebungsangaben mit Gültigkeitszeitraum.

- **Im Umfang:** Erfassen, Korrigieren, Stornieren, Anzeigen; Export beider Teile für die Auswertung; Gesamtexport und -import für Gerätetausch und Neuaufspielen.
- **Im Umfang außerdem:** Freigabe der zentralen Übertragung je Einsatz, Hinweis gegen personenbezogene Eingaben (8.9).
- **Browser-Version (Variante C):** dieselbe App als installierbare Web-App, die ganz im Browser läuft und ihre Daten im Browser speichert, ohne Pi und ohne Datenbank. Zweck (Festlegung 13.12.2026): Prototyp, Übergang bis zur Pi-Version, Rückfallebene, falls sich der Administrator gegen die Pi-Version entscheidet, und einfaches Erfassen zwischendurch an Stationen (7.5, 8.15).
- **Nicht im Umfang:** Auswertung selbst, Zugriff auf Messdaten oder die ENAMS-Datenbank, der Übertragungsweg nach Baunatal selbst (OP-3), Zugriff aus dem Internet.

**Wesentliche fachliche Anforderungen**

| Nr. | Anforderung | Details |
| --- | --- | --- |
| F1 | Eingriff erfassen: Zeitpunkt, Beschreibung, genau eine Kategorie; optional Schaltung (ein/aus/undefiniert) und Zeitunsicherheit | 8.1, 8.2 |
| F2 | Kategorie auswählen oder beim Erfassen neu anlegen | R3 |
| F3 | Eingriffe korrigieren und stornieren, einzeln nie löschen; Änderungen nachvollziehbar. Die Eingriffe eines Einsatzes lassen sich jederzeit gesammelt löschen (R13) | 8.5 |
| F4 | Eingriffe als Liste und als Zustandsverlauf „Kategorie über Tage“ anzeigen | 8.1.3, 8.10 |
| F5 | Gerätebuch pflegen: Geräteangaben, Einsätze mit festen Angaben zu Standort und Umfeld | 8.3 |
| F6 | Freigabe der zentralen Übertragung je Einsatz | 8.3.2, 8.9 |
| F7 | Export beider Teile als JSON/CSV für die Auswertung, mit formalem Vertrag; wahlweise für einen Zeitraum oder für einen einzelnen Einsatz | 6.8, 8.13, Anhang C |
| F8 | Mehrere Personen erfassen gleichzeitig, auch am Handy, ohne Anmeldung | 8.7, 8.8, 8.10 |
| F9 | Eingabe von Zeiten in Ortszeit, Speicherung in UTC, UTC gleichzeitig sichtbar | 8.6 |
| F10 | Gesamtexport und Import in ein leeres Gerät | 8.12 |

### 1.2 Qualitätsziele

| Prio | Qualitätsziel | Bedeutung | Grundlage |
| --- | --- | --- | --- |
| 1 | **Schnelle und einfache Eingabe am Handy** | Ein Eingriff ist ohne Anmeldung in wenigen Sekunden erfasst; Zeiten in Ortszeit | festgelegt 13.12.2026; 8.6, 8.10.2 |
| 2 | **Rückwirkungsfreiheit** | Die App beeinflusst den Messbetrieb nicht: keine Messlücken, ENAMS-Dienste und ihr Datenbankschema unberührt (ohne messbares Ressourcenbudget, ADR-43) | Grundsatz in 2.1 |
| 3 | **Integrität und Nachvollziehbarkeit** | Nichts geht verloren; jede Korrektur und jedes Storno ist mit Zeitpunkt nachvollziehbar | 8.5 |
| 4 | **Zeitliche Korrektheit** | Zeitpunkte sind verlässlich UTC und auf einen Messraster der Auswertung (bisher 10 min) genau | 8.6, Anhang E |
| 5 | **Datensparsamkeit** | Keine Personen im Datenmodell, Koordinaten nur gerundet, Übertragung nur mit Freigabe | 8.9 |

Priorität 1 ist festgelegt; die Reihenfolge von 2 bis 5 ist *(Entwurf)*.

### 1.3 Stakeholder

| Stakeholder | Erwartung |
| --- | --- |
| **ENAMS-Projektteam** | Messbetrieb unbeeinflusst; einheitliche Installation auf allen Stationen (langfristig geplant); Daten zentral nur mit Freigabe; stellt vermutlich den Administrator (OP-1) |
| **Verantwortlicher der lokalen Messstelle** | **Besitzer des Geräts auf Zeit** (für die Dauer eines Einsatzes). Gibt die **Freigabe für die Weitergabe seiner lokalen Daten** (`central_transfer_allowed`, G12). Erfasst die Eingriffe in seiner Umgebung, schnell am Handy, ohne Anmeldung *(Entwurf)* |
| **Stationsbetreiber** | **Eigentümer des Geräts.** Entscheidet, **wann das Gerät wohin kommt** (Einsätze: Standort und Zeitraum), und **wie mit den Daten außerhalb der Einsätze umzugehen ist** |
| **Entwickler der Auswertung** | stabile, formal beschriebene Exporte; **entscheidet über Änderungen an diesem Dokument** |

Abgrenzung der Rollen festgelegt am 13.12.2026 (ADR-54). Die App kennt keine Anmeldung; die Rollen sind organisatorisch, die App setzt sie nicht durch. Wer welche Eingaben macht, steht in 3.1.

Weitere Rollen ohne eigene Anforderungen: Administrator (Installation, Migrationen, 7), Gäste im lokalen Netz (haben Zugriff; akzeptiertes Risiko RI-3).

### 1.4 Bezug zu anderen Dokumenten

Dieses Dokument ist ohne die folgenden Dokumente lesbar. Verweise wie „(AUFTRAG 4.5)“ nennen nur die Quelle einer Aussage; die Aussage selbst steht jeweils hier.

| Kürzel | Dokument | wofür hier verwendet |
| --- | --- | --- |
| AUFTRAG | Arbeitsauftrag Phase 2 des ENAMS-Auswerteprogramms (`claude/Arbeitsauftrag_Phase2_Helfer_und_Hypothesen.md`) | Anforderungen der Auswertung an Eingriffe und Gerätebuch |
| ARCH | Architekturdokumentation des ENAMS-Auswerteprogramms | Gerätebuch-Leser, Berichtsinhalte, Begriffe (Glossar, OP-30) |
| Startdaten | `claude/Eingriffe_Station332_Startdaten.md`: erste echte Eingriffe der Station 332 vom 06.–08.12.2026 | nur Testdaten; die App wird ohne sie ausgeliefert (8.10) |
| Vorlage | `ENAMS_Gerätebuch.ods`: bisheriges Gerätebuch der Station 332 | einmalige Übernahme (8.3.4) |

---

## 2. Randbedingungen

### 2.1 Technische Randbedingungen (Befund vom 08.12.2026)

| Punkt | Wert | Folge |
| --- | --- | --- |
| Rechner | Raspberry Pi 5 Model B Rev 1.1, NVMe-SSD (215 GB frei), RTC mit Batterie | ausreichend; Uhr läuft auch ohne Netz weiter |
| System | Debian GNU/Linux 12 (bookworm), Python 3.11.2 | Pakete über `apt`; `pip` nur in einer virtuellen Umgebung (PEP 668) |
| Zeit | `systemd-timesyncd` aktiv, RTC in UTC; **Stationen haben nicht immer Internet** | NTP nicht verlässlich; die App warnt bei Abweichung zwischen Browser- und Serveruhr (8.6) |
| Zeitzone | `Europe/Berlin` | Die App verwendet **nie** die Systemzeitzone (8.6) |
| Datenbank | `mariadb.service`, MariaDB 10.11.14, lauscht auf `0.0.0.0:3306` | Ziel der Tabellen; UUID-Datentyp, CHECK, Trigger verfügbar |
| Webserver | `apache2.service`, Apache 2.4.66 auf Port 80. `/` liefert 10 701 Byte, Stand 31.10.2024 – vermutlich die Debian-Standardseite *(prüfen)* | App hinter Apache unter `/eingriffe/` (Variante A) oder eigener Port (Variante B) |
| ENAMS-Dienste | `ENAMS-monitor.service` (SDR-HD-Monitor), `ENAMS-scpi.service` (Port 5025, nur lokal) | nicht anfassen |
| Rechte | Benutzer `enams` ist **nicht** in der sudoers-Datei | Installation braucht einen Administrator (7) |
| Weitere | `cron.service` läuft | Startweg für Variante B |

**Grundsatz:** Die App darf den Messbetrieb nicht beeinflussen. Sie hat ein eigenes Datenbankschema und einen eigenen Datenbankbenutzer mit Rechten nur auf dieses Schema. Sie greift weder auf den Red Pitaya noch auf die Tabellen der ENAMS-Software zu.

**Vorgabe der Auswertung:** Die Auswertung vergleicht Eingriffe und Flanken im **Messraster**, den sie aus den Messdaten bestimmt; bei den bisherigen Messdaten sind das **10 Minuten** (Festlegung 13.12.2026). Eingriffe müssen auf diese Genauigkeit erfasst sein, um als Treffer zu zählen (Anhang E).

### 2.2 Organisatorische Randbedingungen

- Über Änderungen an diesem Dokument entscheidet der Entwickler der Auswertung.
- Die App soll **langfristig auf allen ENAMS-Stationen** laufen: Installation per Skript wiederholbar, keine stationsspezifischen Anpassungen im Code (die Stationsnummer steht in den Geräteangaben). Sprache für Stationen außerhalb Deutschlands: OP-29.
- Datenbankschema, Datenbankbenutzer und Trigger legt in jedem Fall ein Administrator an (7); wer das ist, ist offen (OP-1).
- Zur Laufzeit kein Internetzugriff nötig: kein CDN, keine Build-Kette. Die Browser-Version braucht Internet nur zum Installieren und für Updates (7.5).
- **iPhones müssen unterstützt werden** (Festlegung 13.12.2026), auch von der Browser-Version; damit gelten die Einschränkungen von Safari unter iOS (8.15).
- Lizenzen aller Abhängigkeiten kommen ins Lizenzregister des Projekts (AUFTRAG 7).
- Versionsnummern nach den Versionsregeln des Auswerteprojekts (AUFTRAG 0, Regel 3; Inhalt nachzutragen, OP-30).
- Kein DARC-Logo in der App, solange die Nutzung nicht geklärt ist (OP-9).
- Die App ist ein **privates Projekt** und kein offizieller Bestandteil von ENAMS; das ENAMS-Projektteam hat sie weder entwickelt noch geprüft oder freigegeben. Das steht in der README des Repositorys und in der App unter „Mehr → Über diese App“ (Festlegung 13.12.2026).

### 2.3 Konventionen

- **Datenmodell und alle technischen Bezeichner englisch:** Tabellen, Spalten, Aufzählungswerte, Feldschlüssel, API-Pfade, JSON-Felder der Exporte, Konfigurationsschlüssel, Python-Pakete. Schreibweise `snake_case`, API-Pfade mit Bindestrich.
- **Alle Anzeigetexte deutsch:** Seiten, Beschriftungen, Meldungen, Fehlertexte der API (`error`), Beschriftungen der Auswahlwerte (z. B. Einordnung „Wohngebiet (residential)“). Die vom Nutzer sichtbare Adresse bleibt `/eingriffe/`.
- Zuordnung der deutschen Begriffe zu den englischen Bezeichnern: Glossar (12) und Anhang A.
- Zeitformat nach außen: `YYYY-MM-DDTHH:MM:SSZ`, immer UTC.
- Jeder Datensatz wird über seine `uid` (UUID) angesprochen; es gibt keine fortlaufenden IDs.
- SQL: Fremdschlüssel immer als eigene `CONSTRAINT … FOREIGN KEY`-Klausel. Kein `NOW()` oder `CURRENT_TIMESTAMP` in SQL; Zeiten setzt die App.
- Fachliche Regeln tragen feste Nummern (R… Eingriffsprotokoll, G… Gerätebuch), Entscheidungen ein Datum (9).

---

## 3. Kontextabgrenzung

### 3.1 Fachlicher Kontext

```text
  Stationsbetreiber, Verantwortlicher            Administrator
  der Messstelle (Browser im lokalen Netz)       (Installation, Migrationen)
             │                                          │
             ▼                                          ▼
  ┌───────────────────────────────────────────────────────────┐
  │     ENAMS-Eingriffsprotokoll und Gerätebuch (diese App)      │
  └───────────────────────────────────────────────────────────┘
             │ Exporte (JSON/CSV)                       ┆ künftig, Weg offen (OP-3)
             ▼                                          ▼
  Auswertung enams                              zentraler ENAMS-Server (Baunatal)
  (Helfer eingriffe, Gerätebuch-Leser)

  Nachbar ohne Schnittstelle: ENAMS-Software (teilt Rechner und MariaDB-Server)
  Einmalige Übernahme: ENAMS_Gerätebuch.ods (manuell, 8.3.4)
```

| Partner | Eingabe an die App | Ausgabe der App |
| --- | --- | --- |
| Verantwortlicher der lokalen Messstelle | Freigabe der zentralen Übertragung je Einsatz; Eingriffe, Korrekturen, Stornos *(Entwurf)*; Angaben zum Umfeld des Standorts *(Entwurf)* | Listen, Zustandsverlauf, Gerätebuch |
| Stationsbetreiber | Geräteangaben; Einsätze anlegen, beenden, korrigieren (Standort, Zeitraum); Umgang mit Daten außerhalb der Einsätze; Gesamtexport und -import (Gerätetausch, Neuaufspielen) | Gerätebuch, Gesamtexport |
| Auswertung `enams` | – | Export Eingriffe, Export Gerätebuch (Anhang C) |
| zentraler ENAMS-Server | – | künftig Daten freigegebener Einsätze; Weg offen (OP-3) |
| ENAMS-Software | – | – (keine Schnittstelle; App greift nie auf deren Tabellen zu) |
| Administrator | Installation, Migrationen, Löschen ganzer Einsätze (8.9) | Sicherungen |

### 3.2 Technischer Kontext

| Kanal | Protokoll | Variante A | Variante B |
| --- | --- | --- | --- |
| Browser → App | HTTP (ohne TLS), IPv4 und IPv6 | Apache `:80`, Pfad `/eingriffe/` → `127.0.0.1:8081` | direkt `:8080` |
| App → MariaDB | Unix-Socket `/run/mysqld/mysqld.sock`, nie TCP | Benutzer `interventions` (`unix_socket`) | Benutzer `interventions_app` (Passwort) |
| Auswertung → App | HTTP GET `…/api/export/…` oder gespeicherte Exportdatei | `http://<pi>/eingriffe/api/export/…` | `http://<pi>:8080/api/export/…` |
| App → Betriebssystem | Systemuhr (UTC), NTP-Status von `systemd-timesyncd`, Netze der Schnittstellen (`ip -j addr`) | | |

### 3.3 Datenübernahme durch die Auswertung

- Der Helfer `eingriffe` der Auswertung liest den Eingriffs-Export als Datei oder vom Gerät (`http://<pi>/eingriffe/api/export/interventions`).
- Der Gerätebuch-Leser der Auswertung liest künftig den Gerätebuch-Export (`…/api/export/logbook`) statt der ODS-Datei.
- Die Feldschlüssel sind jetzt englisch (z. B. `solar_plant` statt `solaranlage`); die Auswertung muss angepasst werden (RI-13, Anhang E).
- Beide Exporte kommen **unverändert** ins Rohdaten-ZIP der Auswertung (Festlegung 13.12.2026), Prüfsumme und Abrufzeit ins Protokoll (AUFTRAG 0, Regel 5). Tests der Auswertung verwenden gespeicherte Exporte, nie das Gerät.
- Die Auswertung greift **nie direkt** auf die MariaDB zu.
- Stornierte Datensätze gehen nicht in die Auswertung ein.
- Wie die Auswertung Eingriffe mit Störbildern abgleicht: Anhang E.
- Wie die Auswertung die Exporte liest und versteht (Zeiträume, abgeleitete Felder, wiederholte Abrufe, Prüfungen beim Einlesen): Anhang G.

---

## 4. Lösungsstrategie

| Ziel oder Randbedingung | Ansatz | Details |
| --- | --- | --- |
| Schnelle Eingabe am Handy | **eine Oberfläche in JavaScript für alle Varianten** (ohne Framework, ohne Build-Kette), mobile first, Ortszeit mit UTC daneben (umschaltbar auf UTC, ADR-76), „Jetzt“-Knopf, zuletzt verwendete Kategorien, keine Anmeldung; Eingaben bleiben bei Fehlern erhalten | 8.6, 8.10, 8.11 |
| Rückwirkungsfreiheit | eigenes Schema, eigener Datenbankbenutzer nur mit Rechten darauf; kein Zugriff auf Red Pitaya oder ENAMS-Tabellen | 2.1, 8.4 |
| Integrität und Nachvollziehbarkeit | kein `DELETE`-Recht, Storno statt Löschen, Löschen der Eingriffe eines Einsatzes nur über eine geprüfte Prozedur (R13), Trigger, Änderungsprotokoll in derselben Transaktion, CHECK-Constraints, strikter `sql_mode` | 8.4, 8.5 |
| Gleichzeitige Zugriffe mit geringem Aufwand | ein Arbeits-Thread, Versionszähler bei Korrekturen, `uid` vom Client | 8.8 |
| Zeitliche Korrektheit | UTC überall, Umrechnung der Ortszeit im Browser, Uhrwarnung | 8.6 |
| Datensparsamkeit | keine Personen im Datenmodell, Rundung der Koordinaten bei der Eingabe, Hinweis bei Freitext, Freigabe je Einsatz | 8.9 |
| Benutzer `enams` ohne Root | einmalige Installation durch einen Administrator; Variante A (empfohlen) oder B | 7 |
| Offline und einfacher Betrieb | Python aus dem Debian-Archiv, kein CDN, keine Build-Kette | 5.1 |
| Lose Kopplung zur Auswertung | versionierte Exporte mit JSON-Schema; Auswertung nie direkt auf der Datenbank | 3.3, 8.13 |
| Gerätetausch, Neuaufspielen, Sicherung | ein einziges Format für Gesamtexport, Sicherung und Übernahme | 8.12 |
| Betrieb ohne Pi und ohne Administrator | Browser-Version als installierbare Web-App; Daten im Browser; Austausch über die Exportdateien | 7.5, 8.15 |
| Daten aus mehreren Geräten oder aus der Browser-Version übernehmen | Zusammenführen über `uid`: vorhandene Datensätze gewinnen, Abweichungen werden gemeldet und können unter neuer `uid` angelegt werden | 8.12.1 |
| Gleiches Verhalten beider Umsetzungen | gemeinsame Testfälle aus Anhang D gegen Pi- und Browser-Version | 8.14 |
| Einfaches Gerätebuch | Umfeld des Standorts als feste Angaben des Einsatzes, ohne Verlauf; ändert sich etwas, beginnt ein neuer Einsatz (ADR-77) | 8.3.2 |

---

## 5. Bausteinsicht

### 5.1 Ebene 1: Gesamtsystem

```text
Browser (Handy/Laptop im lokalen Netz)
        │ HTTP
        ▼
Apache :80  ──/eingriffe/──►  App (Flask + Waitress, 1 Arbeits-Thread) 127.0.0.1:8081   [Variante A]
        (Variante B ohne Administrator: App direkt auf :8080)
                                   │  Unix-Socket /run/mysqld/mysqld.sock
                                   ▼
                     MariaDB 10.11 – Schema enams_interventions
                     (getrennt vom Schema der ENAMS-Software)
                                   │
                     Export-API (JSON/CSV) ──► Auswertung enams:
                                                Helfer eingriffe, Gerätebuch-Leser
```

| Baustein | Wahl | Begründung |
| --- | --- | --- |
| Sprache | Python 3.11 | wie die Auswertung |
| Web-Framework | Flask (`python3-flask`) | klein, keine Build-Kette |
| App-Server | Waitress (`python3-waitress`), ein Arbeits-Thread | reines Python, im Debian-Archiv; ein Thread löst Gleichzeitigkeit (8.8) |
| Datenbanktreiber | PyMySQL (`python3-pymysql`) | reines Python, im Debian-Archiv, unterstützt Unix-Socket |
| Datenbank | vorhandene MariaDB, eigenes Schema `enams_interventions` | Festlegung 08.12.2026; Trennung vom ENAMS-Schema |
| Oberfläche | **eine Oberfläche für alle Varianten** in reinem JavaScript ohne Framework (5.4); der Pi liefert sie als statische Dateien aus und beantwortet die API (Anhang C) | Festlegung 13.12.2026 (ADR-69); kein CDN, keine Build-Kette |
| Diagramm „Kategorie über Tage“ | im Browser erzeugtes SVG | keine Bibliothek |
| Zeitzonen | nur im Browser (`Intl.DateTimeFormat`); der Server rechnet ausschließlich in UTC | Eingabe und Anzeige in Ortszeit, umschaltbar auf UTC (8.6) |

Lizenzen der Abhängigkeiten (Flask BSD-3-Clause, Waitress ZPL 2.1, PyMySQL MIT) kommen ins Lizenzregister (AUFTRAG 7).

### 5.2 Ebene 2: Bausteine der App *(Entwurf)*

| Baustein (Python-Paket `interventions`) | Verantwortung |
| --- | --- |
| `interventions.server` | Start: Konfiguration lesen, Schemaversion prüfen, Waitress starten (6.7) |
| `interventions.access` | Zugriffsprüfung: Adresse des Clients in einem direkt angeschlossenen Netz oder Loopback (8.7) |
| `interventions.web` | liefert die gemeinsame Oberfläche (5.4) als statische Dateien aus, dazu `variant.json` mit `{"backend": "http"}` |
| `interventions.api` | JSON-Endpunkte (Anhang C), einheitliches Fehlerformat |
| `interventions.domain` | fachliche Regeln R1–R13 und G1–G14, Rundung der Koordinaten, Normalisierung von Kategorienamen, Idempotenz |
| `interventions.db` | Verbindung über Unix-Socket, Sitzungseinstellungen, eine Transaktion je Anfrage; einziger Baustein mit SQL |
| `interventions.clock` | einzige Quelle für „jetzt“ (UTC), Zeitformat, NTP-Status |
| `interventions.export` | Exporte JSON und CSV, Gesamtexport und -import (8.12) |
| `interventions.backup` | tägliche Sicherung als Gesamtexport (8.12) |
| `interventions.migrate` | Migrationen ausführen (nur Administrator) |

Weitere Dateien: `migrations/` (SQL), `ui/` (die gemeinsame Oberfläche aus 5.4, mit deutschen Anzeigetexten und CSS mit allen Farben als Variablen), `schemas/` (JSON-Schemata der Exporte), `tools/delete_deployment.sql`, `install.sh`, Dienst- und Apache-Konfiguration (7).

Abhängigkeitsregel: `api` ruft `domain` und `export`; diese nutzen `db` und `clock`. `web` liefert nur Dateien. `domain` kennt Flask nicht. Zustandsverlauf und Diagramm erzeugt die Oberfläche im Browser (5.4).

### 5.3 Datenbankschema `enams_interventions`

| Tabelle | deutsch | Inhalt |
| --- | --- | --- |
| `schema_version` | Schemaversion | Stand der Migrationen |
| `category` | Kategorie | Kategorien, Name eindeutig ohne Groß-/Kleinschreibung |
| `intervention` | Eingriff | Zeitpunkt, Unsicherheit, Schaltung, Beschreibung, Storno, Versionszähler |
| `change_log` | Änderungsprotokoll | jede Korrektur und jedes Storno je Feld, gruppiert je Vorgang |
| `device` | Geräteangaben | genau ein Datensatz |
| `deployment` | Einsatz | Zeitraum, Standort, Umfeld (Einordnung, Solaranlage, Wallbox, Wärmepumpe, Batteriespeicher, Powerline-Adapter), Freigabe, Storno, Versionszähler |

Alle Datensätze haben eine `uid` (UUID) als Primärschlüssel. Einzige Beziehung: `intervention` → `category`. Zwischen `intervention` und `deployment` gibt es keinen Fremdschlüssel; die Zuordnung wird aus dem Zeitraum abgeleitet (8.1.1). DDL, Trigger und Rechte: Anhang A.

### 5.4 Gemeinsame Oberfläche und Bausteine der Browser-Version *(Entwurf)*

```text
https://enams-log.da1ee.de (HTTPS, nur statische Dateien)
        │ einmal laden, Updates
        ▼
Browser (iPhone, Android, PC) – installierte Web-App, läuft offline
  Oberfläche ──► lokale API (gleiche Operationen und Fehlercodes wie Anhang C)
                   │
                   ├─ Regeln R1–R13, G1–G14 in JavaScript
                   └─ IndexedDB: je Datenbestand „enams-data-<id>“ (gleiche Tabellen wie 5.3),
                      Verzeichnis „enams-registry“
  Exportdateien (enams-interventions/1, enams-logbook/1, enams-full/1) ──► Auswertung, Pi-Version
```

| Baustein (Datei) | Verantwortung |
| --- | --- |
| `index.html`, `app.js` | gemeinsame Oberfläche aller Varianten mit den Seiten aus 8.10, im Browser erzeugt |
| `boot.js` | Startüberwachung (6.14): zeigt nach 8 s ohne Start den Schritt, bei dem die App steht, und aufgetretene Fehler |
| `api.js` | wählt die API nach `variant.json`; einziger Zugang der Oberfläche zu den Daten |
| `api-local.js` | **lokale API:** dieselben Pfade, Operationen, Datenformate und Fehlercodes wie die Endpunkte in Anhang C, dazu die Datenbestände (`/local/datasets`, Anhang C.9) |
| `api-http.js` | Anbindung an die HTTP-API des Pi; schreibende Anfragen mit Kopf `X-ENAMS-Request` (8.7) |
| `domain.js` | fachliche Regeln R1–R13 und G1–G14, Rundung der Koordinaten, Normalisierung von Kategorienamen, Idempotenz |
| `store.js` | IndexedDB: eine Datenbank je Datenbestand (8.15), darin ein Objektspeicher je Tabelle aus 5.3; eine Transaktion je Operation, Versionszähler |
| `datasets.js` | Verzeichnis der Datenbestände; der aktive Datenbestand steht in `localStorage` (8.15) |
| `export.js` | Exporte und Gesamtexport als Datei, Übernahme und Zusammenführen (8.12) |
| `jsonschema.js` | Prüfung eingelesener Dateien gegen die JSON-Schemata in `schemas/` (Teilmenge von Draft 2020-12) |
| `time.js`, `uuid.js` | UTC und Anzeigezone Ortszeit/UTC (8.6, ADR-76), `uid` aus `crypto.getRandomValues()` (8.8) |
| `views.js` | Zustandsverlauf und SVG „Kategorie über Tage“ |
| `persist.js` | dauerhafte Speicherung anfragen, Status und Hinweis (8.15) |
| `sw.js`, `manifest.webmanifest`, Symbole | Service Worker (Dateien für den Offline-Betrieb), Installierbarkeit |
| `schemas/` | dieselben Dateien wie in der Pi-Version |
| `tests/` | gemeinsame Testfälle als Daten und Läufer für die Browser-Version (8.14); wird nicht ausgeliefert |

Umsetzung: Ordner `webapp/` des Projekts, Browser-Version 0.3.1 (14.12.2026); Aufbau, Tests und Auslieferung in `webapp/README.md`.

Es gibt **eine Oberfläche für alle Varianten** (Festlegung 13.12.2026, ADR-69). Sie spricht ihre Daten nur über `api.js` an. Welche API dahinter steht, sagt die Datei `variant.json`, die mit der Oberfläche ausgeliefert wird:

| Variante | `variant.json` | API hinter `api.js` |
| --- | --- | --- |
| A, B (Pi) | `{"backend": "http"}`, vom Pi ausgeliefert | HTTP-API des Pi (Anhang C); Regeln in Python |
| C (Browser) | `{"backend": "local"}`, vom HTTPS-Webserver ausgeliefert | lokale API mit `domain.js` und `store.js` |

Über den Pi (HTTP ohne TLS) gibt es keinen Service Worker und keine Installation; die Pi-Version braucht ohnehin die Verbindung zum Pi.

Reines JavaScript ohne Framework, ohne Build-Kette und ohne Bibliotheken zur Laufzeit. Gemeinsam mit der Pi-Version sind die ganze Oberfläche, JSON-Schemata, Exportformate und die Testfälle (8.14); nur die Regeln gibt es zweimal, in Python und in JavaScript (RI-18).

---

## 6. Laufzeitsicht *(Entwurf)*

### 6.1 Eingriff erfassen, mit neuer Kategorie

1. Der Browser zeigt „Erfassen“. Die Oberfläche erzeugt eine neue `uid` (8.8) und startet die Uhrprüfung (6.9, nur Pi).
2. Die Person wählt den Zeitpunkt in Ortszeit (vorbelegt „jetzt“); daneben steht laufend die UTC-Zeit. Sie wählt die Schaltung, schreibt die Beschreibung und tippt einen noch unbekannten Kategorienamen; die Seite zeigt „neue Kategorie“ und ähnliche vorhandene Namen.
3. Die Oberfläche sendet den Eintrag als JSON mit `uid` und dem Zeitpunkt in UTC (8.6). Die App prüft Zugriff, die Kennzeichnung der Anfrage und den `Host`-Header (8.7), dann R2, R4, R5 und normalisiert den Kategorienamen (R3).
4. In **einer Transaktion**: Kategorie per Name suchen, sonst mit neuer `uid` anlegen; `INSERT` in `intervention` mit `recorded_utc` = jetzt (UTC). Gibt es die `uid` schon, gilt R10.
5. Commit; die Seite bestätigt den Eintrag und erhält eine neue `uid` für den nächsten. Bei einem Fehler wird nichts gespeichert; die Eingaben bleiben stehen, eine Warnung erklärt den Grund (8.11).

### 6.2 Eingriff korrigieren

1. Detailseite, „Korrigieren“ (mit denselben Hinweisen wie beim Erfassen). Das Formular enthält den `row_version` des geladenen Stands.
2. `PATCH /api/interventions/{uid}` mit `row_version`. In einer Transaktion: `UPDATE … WHERE uid = ? AND row_version = ?`; der Trigger erhöht `row_version` und weist Änderungen an stornierten Eingriffen sowie an `uid`/`recorded_utc` ab (R9).
3. Betrifft das `UPDATE` keine Zeile, hat inzwischen jemand anderes geändert: 409, Warnung „Der Eintrag wurde inzwischen geändert. Bitte neu laden.“ (R11).
4. Sonst je geändertem Feld eine Zeile in `change_log`, alle mit derselben `change_set_uid` (R7).

### 6.3 Eingriff stornieren

`POST /api/interventions/{uid}/cancel` mit optionalem Grund setzt `cancelled_utc` und `cancel_reason` und schreibt eine Zeile in `change_log`. Danach ist der Eingriff unveränderlich (Trigger, R6). „Stornierte zeigen“ in der Liste blendet ihn wieder ein.

### 6.4 Neuer Einsatz, während ein Einsatz läuft (G2a)

1. Der Stationsbetreiber füllt den neuen Einsatz aus, mit allen Angaben zum Umfeld (G3) und der Pflichtfrage zur Freigabe (G12). Die Freigabe ist die Entscheidung des Verantwortlichen der lokalen Messstelle; sie muss beim Anlegen vorliegen.
2. Läuft ein Einsatz (`end_utc` leer) mit früherem Beginn, fragt die Oberfläche: „Der Einsatz … läuft noch. Soll er zum … beendet werden?“. Die API antwortet auf `POST /api/deployments` ohne `"end_running": true` mit 409 (`deployment_running`) und nennt den laufenden Einsatz.
3. Mit Zustimmung in **einer Transaktion**: `end_utc` des laufenden Einsatzes = neuer Beginn, Zeile in `change_log`. Dann `INSERT` des neuen Einsatzes (Trigger prüft G2).
4. Ohne Zustimmung, oder wenn eine Prüfung scheitert, wird nichts gespeichert; die Meldung nennt den Grund. Ändert sich „Von“ nach der Rückfrage, wird erneut gefragt.

### 6.5 Zeitraum eines Einsatzes korrigieren (G14)

1. `PATCH /api/deployments/{uid}` mit neuem Beginn und/oder Ende und `row_version`.
2. Der Trigger prüft G2. Je geändertem Feld eine Zeile in `change_log`, alle mit derselben `change_set_uid` (R7). Die Angaben zum Umfeld gelten weiter für den ganzen, neuen Zeitraum.
3. Eingriffe werden nicht verändert. Fallen sie aus dem Zeitraum, gehören sie zu keinem Einsatz mehr und werden nie zentral übertragen (R12).

### 6.6 Umfeld eines Einsatzes ändern oder korrigieren (G8, ADR-77)

Die Angaben zum Umfeld gelten für den ganzen Einsatz.

- **Das Umfeld ändert sich** (z. B. neue Wallbox): Der Stationsbetreiber legt einen neuen Einsatz ab diesem Zeitpunkt an, mit denselben Angaben zum Standort und dem neuen Umfeld; der laufende endet auf Rückfrage zum neuen Beginn (6.4).
- **Eine Angabe war falsch:** `PATCH /api/deployments/{uid}` wie bei Standort oder Land; die App prüft G4 und schreibt je geänderter Angabe eine Zeile in `change_log`.

### 6.7 Start der App

1. Konfiguration lesen; Verbindung über den Unix-Socket; Sitzungseinstellungen setzen (8.4). Ist die Datenbank nicht erreichbar, beendet sich die App mit Fehler; systemd startet sie nach 10 s neu (Variante A).
2. `schema_version` lesen; ist das Schema älter als erwartet, startet die App nicht (Verhalten bei neuerem Schema: OP-22).
3. Netze der Schnittstellen ermitteln (8.7); Waitress mit einem Arbeits-Thread starten.

### 6.8 Export für die Auswertung

1. Die Auswertung ruft `GET /api/export/interventions?from=&to=` bzw. `/api/export/logbook?from=&to=` ab, den Zeitraum um ihre größte Toleranz erweitert.
2. Die App liefert JSON (oder CSV) nach dem Vertrag in Anhang C: Formatkennung, Station (`device.enams_id`), App- und Schemaversion; je Eingriff der abgeleitete Einsatz und die Freigabe; stornierte Datensätze nur auf Anforderung.
3. Die Auswertung prüft die Formatkennung, legt den Export unverändert ins Rohdaten-ZIP und protokolliert Prüfsumme und Abrufzeit (3.3).

**Export für einen einzelnen Einsatz** (z. B. Bericht nur zu diesem Einsatz): statt `from`/`to` der Parameter `deployment_uid`, in beiden Exporten. Die App setzt `period` auf den Zeitraum des Einsatzes (laufender Einsatz: bis zum Zeitpunkt des Exports) und liefert genau die Eingriffe, die diesem Einsatz zugeordnet sind (8.1.1), bzw. nur diesen Einsatz mit seinen Angaben. In der Oberfläche: Gerätebuch → Einsatz → „Eingriffe exportieren“ (JSON oder CSV) und „Gerätebuch dieses Einsatzes exportieren“ (Festlegung 13.12.2026: der Bericht braucht Standort und Einordnung des Einsatzes). Format und Formatkennung bleiben gleich; der Export trägt zusätzlich `deployment_uid` (Anhang C).

### 6.9 Uhrprüfung

Die Seite holt `GET /api/time` (Serverzeit UTC, NTP-Status) und vergleicht mit der Browseruhr. Ab 60 s Abweichung erscheint die Warnung „Die Uhr dieses Geräts weicht um … von der Uhr der Station ab.“ Der NTP-Status wird nur unter „Mehr → Status“ angezeigt, ohne Warnung, weil Stationen oft ohne Internet laufen.

### 6.10 Tägliche Sicherung

Ein Timer (Variante A) bzw. ein Crontab-Eintrag (Variante B) startet täglich `python3 -m interventions.backup`. Er schreibt einen Gesamtexport (8.12) komprimiert ins Zustandsverzeichnis und löscht Sicherungen, die älter als 30 Tage sind.

### 6.11 Gerätetausch oder Neuaufspielen

1. Auf dem alten Gerät „Mehr → Daten exportieren“ (Gesamtexport) und die Datei auf einem PC sichern, oder die letzte tägliche Sicherung verwenden.
2. Auf dem neuen bzw. neu aufgespielten Gerät installiert der Administrator die App mit leerem Schema (7).
3. „Mehr → Daten übernehmen“ lädt die Datei. Die App prüft Formatkennung und JSON-Schema und dass die Datenbank leer ist, und schreibt alles in einer Transaktion mit den ursprünglichen `uid`s und Zeitpunkten.
4. Danach die Geräteangaben prüfen und bei einem anderen Gerät korrigieren (S/N, Gerätename).

### 6.12 Update durch den Administrator

Code in `/opt` tauschen, `python3 -m interventions.migrate` (legt vorher automatisch einen `mariadb-dump` des Schemas an), Dienst neu starten (7.4, OP-22).

### 6.13 Eingriffe eines Einsatzes löschen (R13)

1. Im Gerätebuch beim Einsatz „Eingriffe löschen …“ wählen, bei laufenden wie bei beendeten Einsätzen. Die Seite zeigt Zeitraum und Anzahl der Eingriffe darin (aus `GET /api/deployments`, Feld `intervention_count`), auch stornierte.
2. Rückfrage: „N Eingriffe von … bis … endgültig löschen? Das lässt sich nicht rückgängig machen. Sicherungen enthalten sie noch bis zu 30 Tage.“ (Browser-Version ohne automatische Sicherung: „Frühere Exportdateien enthalten sie weiterhin.“) mit dem Knopf „N Eingriffe endgültig löschen“ und dem Verweis „vorher exportieren“ auf den Export dieses Einsatzes (6.8).
3. `POST /api/deployments/{uid}/delete-interventions` mit `{"expected_count": N}`. Die App ruft die Prozedur `delete_deployment_interventions` auf (Anhang A.4). Sie prüft in **einer Transaktion**, dass der Einsatz aktiv (nicht storniert) ist und die Anzahl noch stimmt, löscht die `change_log`-Zeilen der Eingriffe und die Eingriffe und schreibt in `change_log` je gelöschtem Eingriff eine Zeile `deleted` mit dessen `uid` und eine Zeile `interventions_deleted` mit der Anzahl zum Einsatz.
4. Stimmt die Anzahl nicht mehr (inzwischen erfasst oder korrigiert), wird nichts gelöscht (409 `count_mismatch`); die Seite zeigt die neue Anzahl. Ein zweiter Aufruf nach dem Löschen findet keine Eingriffe mehr und meldet 0 gelöscht.

### 6.14 Start der Browser-Version (Variante C)

1. Die installierte Web-App startet aus dem Speicher des Service Workers, auch ohne Netz. Ist sie nach 8 s nicht gestartet, zeigt sie „Die App startet nicht“ mit dem Schritt, bei dem sie steht (z. B. „Datenbank umbauen“, „wartet: Die Datenbank ist in einem anderen Fenster … geöffnet“), den bis dahin aufgetretenen Fehlern und „Neu laden“ (`boot.js`, ab 0.3.1). Das hilft auf dem iPhone, wo keine Entwicklerwerkzeuge greifbar sind.
2. Bei **jedem Aufruf** prüft sie mit `navigator.storage.persisted()`, ob der Speicher dauerhaft ist, und fragt sonst mit `navigator.storage.persist()` an (Festlegung 13.12.2026). Fehlt die Schnittstelle, gilt der Speicher als nicht dauerhaft.
3. Sie prüft die Bedingungen für den Hinweis (8.15) und zeigt ihn bei Bedarf oben auf jeder Seite, mit dem Knopf „Jetzt exportieren“.
4. „Jetzt exportieren“ lädt einen Gesamtexport `enams-full/1` als Datei herunter (auf dem iPhone über „Teilen → In Dateien sichern“) und merkt sich den Zeitpunkt.

### 6.15 Daten zusammenführen (beide Varianten)

1. „Mehr → Daten zusammenführen“, Datei `enams-full/1` wählen.
2. **Prüfen** (nichts wird gespeichert): Die App ordnet jeden Datensatz der Datei ein als *neu*, *gleich* oder *abweichend* (8.12.1) und zeigt die Anzahlen.
3. Gibt es abweichende Datensätze, erscheint der Hinweis: „K Datensätze gibt es hier schon mit anderem Inhalt. Beim Zusammenführen bleiben die vorhandenen; die abweichenden Daten aus der Datei gehen verloren.“ und die Frage „Sollen sie unter einer neuen Kennung neu angelegt werden?“ mit „Alle neu anlegen“, „Keine neu anlegen“ und einer Liste zur Auswahl einzelner.
4. Stammt die Datei von einer anderen Station (`enams_id`), wird nicht zusammengeführt (ADR-73). Die Pi-Version weist die Datei ab. Die Browser-Version bietet an, sie als **eigenen Datenbestand** anzulegen (Übernahme in einen neuen, leeren Datenbestand).
5. **Zusammenführen** in einer Transaktion. Danach zeigt die App, was übernommen, übersprungen, neu angelegt und wegen einer Regel nicht übernommen wurde.

---

## 7. Verteilungssicht

### 7.1 Infrastruktur

Ein Rechner: das ENAMS-2.0-Gerät (Raspberry Pi 5, 2.1). Darauf laufen unverändert die ENAMS-Dienste; die App teilt sich mit ihnen den Apache (Variante A) und den MariaDB-Server, nicht aber deren Schema.

Der Benutzer `enams` hat keine Root-Rechte. **Datenbankschema, Datenbankbenutzer und Trigger muss in jedem Fall ein Administrator anlegen** (MariaDB-Root). Für den Betrieb der App auf dem Pi gibt es zwei Varianten; ob Variante B weiter gebraucht wird, ist offen (OP-23). Variante C läuft ohne Pi ganz im Browser (7.5).

| | Variante A (empfohlen) | Variante B | Variante C (Browser) |
| --- | --- | --- | --- |
| Wer installiert | Administrator, einmalig `install.sh` | Administrator nur Schema und Datenbankbenutzer; den Rest der Benutzer `enams` | jede Person selbst, „Zum Home-Bildschirm“ bzw. „Installieren“ |
| Programme | Debian-Pakete über `apt` | virtuelle Umgebung mit `pip` (einmal Internet nötig) | statische Dateien von einem HTTPS-Webserver (einmal Internet nötig) |
| Erreichbar unter | `http://<pi>/eingriffe/` (über Apache) | `http://<pi>:8080/` | Symbol auf dem Gerät; ausgeliefert von `https://enams-log.da1ee.de` |
| Start, Neustart | systemd-Dienst, Neustart nach Absturz | Crontab `@reboot`, kein Neustart nach Absturz | beim Öffnen |
| Daten | MariaDB auf dem Pi, für alle im lokalen Netz | MariaDB auf dem Pi, für alle im lokalen Netz | IndexedDB, nur in diesem Browser auf diesem Gerät |
| Datenbankanmeldung | `unix_socket`, ohne Passwort | Passwort in Datei | – |
| Sicherung | systemd-Timer | Crontab | Gesamtexport von Hand, mit Hinweis (8.15) |
| Exporte für die Auswertung | per HTTP oder als Datei | per HTTP oder als Datei | nur als Datei |

### 7.2 Variante A – mit Administrator (empfohlen)

Einmalig durch den Administrator, als Skript `install.sh` geliefert:

```sh
apt install python3-flask python3-waitress python3-pymysql
useradd --system --home /var/lib/enams-interventions --shell /usr/sbin/nologin interventions
mariadb < migrations/0001_init.sql          # Schema, Tabellen, Trigger, Benutzer, Rechte
a2enmod proxy proxy_http headers
a2enconf enams-interventions && systemctl reload apache2
systemctl enable --now enams-interventions.service enams-interventions-backup.timer
```

| Pfad | Inhalt |
| --- | --- |
| `/opt/enams-interventions/` | Code (Paket `interventions`), JSON-Schemata |
| `/etc/enams-interventions/config.json` | Adresse/Port, Datenbank, Toleranzen (die Stationsnummer steht in den Geräteangaben) |
| `/var/lib/enams-interventions/` | Sicherungen (`backup/`) |

Apache (`/etc/apache2/conf-available/enams-interventions.conf`):

```apache
ProxyPreserveHost On
ProxyPass        /eingriffe/ http://127.0.0.1:8081/
ProxyPassReverse /eingriffe/ http://127.0.0.1:8081/
<Location /eingriffe/>
  RequestHeader set X-Forwarded-Prefix "/eingriffe"
  # Zugriffsprüfung in der App (8.7): direkt angeschlossene Netze und Loopback
  Require all granted
</Location>
```

systemd (`/etc/systemd/system/enams-interventions.service`):

```ini
[Unit]
Description=ENAMS Eingriffsprotokoll und Gerätebuch
After=network.target mariadb.service
Requires=mariadb.service

[Service]
User=interventions
Group=interventions
Environment=TZ=UTC
WorkingDirectory=/opt/enams-interventions
ExecStart=/usr/bin/python3 -m interventions.server --config /etc/enams-interventions/config.json
StateDirectory=enams-interventions
Restart=on-failure
RestartSec=10
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
```

Sicherung (`enams-interventions-backup.service` und `.timer`) *(Entwurf)*:

```ini
# enams-interventions-backup.service
[Service]
Type=oneshot
User=interventions
Group=interventions
Environment=TZ=UTC
WorkingDirectory=/opt/enams-interventions
ExecStart=/usr/bin/python3 -m interventions.backup --config /etc/enams-interventions/config.json
StateDirectory=enams-interventions
Nice=10
IOSchedulingClass=idle

# enams-interventions-backup.timer
[Timer]
OnCalendar=daily
Persistent=true

[Install]
WantedBy=timers.target
```

`Persistent=true` holt eine Sicherung nach, wenn das Gerät zur geplanten Zeit ausgeschaltet war.

Konfiguration:

```json
{
  "listen": "127.0.0.1:8081",
  "threads": 1,
  "database": {"socket": "/run/mysqld/mysqld.sock", "schema": "enams_interventions", "user": "interventions"},
  "future_tolerance_s": 300,
  "clock_warning_s": 60,
  "backup_keep_days": 30
}
```

### 7.3 Variante B – App ohne Root-Rechte

Nur sinnvoll, wenn der Administrator Schema und Benutzer `interventions_app` (Passwort) angelegt hat, aber Apache und systemd nicht angepasst werden sollen.

- Code und virtuelle Umgebung unter `~/enams-interventions/` (`pip install flask waitress pymysql`, braucht einmal Internet).
- Konfiguration und Zugangsdaten unter `~/.config/enams-interventions/` (Rechte 600), Zustand und Sicherungen unter `~/.local/state/enams-interventions/`.
- App hört auf `0.0.0.0:8080` und `[::]:8080` und prüft den Zugriff selbst (8.7).
- Start über die Crontab des Benutzers: `@reboot …/venv/bin/python -m interventions.server --config …`, Sicherung täglich über `@daily …/venv/bin/python -m interventions.backup --config …`. Kein automatischer Neustart nach Absturz (TS-4); besser wäre ein systemd-Benutzerdienst mit „Linger“, das Einschalten braucht aber vermutlich einmal den Administrator *(prüfen: `loginctl show-user enams -p Linger`)*.
- Erreichbar unter `http://<pi>:8080/`.

### 7.4 Updates

Code in `/opt` tauschen, Migrationen ausführen (8.4.4), Dienst neu starten – braucht wieder den Administrator. Wie neuer Code aufs Gerät kommt und wie ein Rückweg aussieht: OP-22. Updates der Browser-Version: 7.5.

### 7.5 Variante C – nur im Browser (installierbare Web-App)

- **Auslieferung** als installierbare Web-App (Festlegung 13.12.2026): statische Dateien (5.4) unter **`https://enams-log.da1ee.de`** (Festlegung 13.12.2026, ADR-74). HTTPS ist Pflicht, weil Browser Service Worker, Installation, dauerhafte Speicherung und `crypto.randomUUID()` nur in einer sicheren Umgebung erlauben. Der Webserver liefert nur Dateien; Daten erreichen ihn nie.
- **Installation:**
  - iPhone: in Safari öffnen, „Teilen → Zum Home-Bildschirm“. **Zuerst installieren, dann erfassen:** Die installierte Web-App hat unter iOS einen eigenen Speicher, getrennt von Safari; in Safari Erfasstes ist dort nicht sichtbar (RI-17).
  - Android, PC: „Installieren“ im Browsermenü bzw. in der Adressleiste.
- **Offline:** Der Service Worker legt alle Dateien beim ersten Aufruf ab. Danach läuft die App ohne Netz.
- **Updates:** Bei bestehender Verbindung lädt der Service Worker neue Dateien im Hintergrund; die App zeigt „Neue Version verfügbar – neu laden“. Ändert sich das Datenmodell, baut die App die IndexedDB beim ersten Start der neuen Version um (Versionsnummer der IndexedDB). Vorher legt sie einen Gesamtexport zum Herunterladen nahe *(Entwurf, noch nicht umgesetzt)*. Bisher ein Umbau: App 0.3.0 (IndexedDB-Version 2) übernimmt je Einsatz das Umfeld zu Beginn in den Einsatz; spätere Werte und die Protokollzeilen der Werte entfallen (ADR-77). Der Umbau beginnt erst, wenn kein anderes Fenster der App die Datenbank mehr offen hat. Ab 0.3.1 wartet die neue Version darauf (statt abzubrechen) und zeigt es in der Startüberwachung (6.14); eine offene Seite ab 0.3.1 gibt die Datenbank bei einem Umbau selbst frei und lädt neu. Ältere Seiten (bis 0.3.0) tun das nicht: Sie müssen geschlossen werden.
- **Übergang zur Pi-Version:** Gesamtexport aus der Browser-Version, in der Pi-Version „Daten übernehmen“ (leere Datenbank) oder „Daten zusammenführen“ (8.12.1).

---

## 8. Querschnittliche Konzepte

### 8.1 Fachliches Modell

#### 8.1.1 Begriffe und Beziehungen

- **Eingriff** (`intervention`): Handlung in der Umgebung zu einem Zeitpunkt, mit Beschreibung, genau einer Kategorie, optionaler Schaltung und Zeitunsicherheit.
- **Kategorie** (`category`): steht für eine Vermutung über eine Störquelle („die Wallbox stört“). Die Auswertung prüft alle Eingriffe einer Kategorie gemeinsam (Anhang E).
- **Schaltung** (`switching`: `on`, `off`, `undefined`; angezeigt als ein, aus, undefiniert): beschreibt die Handlung, nicht die Wirkung. Ob „ein“ ein Störbild startet oder beendet, ermittelt die Auswertung je Kategorie aus den Daten.
- **Einsatz** (`deployment`): Standortzeitraum des Geräts mit festen Angaben, darunter das **Umfeld** des Standorts (Einordnung, Solaranlage, Wallbox, Wärmepumpe, Batteriespeicher, Powerline-Adapter); es gilt für den ganzen Einsatz (8.3).
- Eingriffe gehören zeitlich zu einem Einsatz; die Zuordnung wird abgeleitet (Zeitpunkt im Einsatzzeitraum), nicht gespeichert. **Eingriffe außerhalb eines Einsatzes sind erlaubt**; für sie gibt es keine Freigabe der zentralen Übertragung (R12). Wie mit ihnen sonst umzugehen ist (z. B. aufbewahren, für eigene Auswertungen nutzen), entscheidet der Stationsbetreiber als Eigentümer des Geräts (1.3).
- Gerätebuch beschreibt **Zustände** („Wallbox: ja“ während des Einsatzes), Eingriffe beschreiben **Handlungen** („Ladevorgang gestartet 15:00“).
- Wartung am Gerät (Antenne versetzt, Kabel getauscht) kann als Eingriff mit eigener Kategorie erfasst werden; ein separates Freitext-Logbuch ist nicht vorgesehen (OP-4).

#### 8.1.2 Gegenereignisse

Das Gegenereignis lässt sich oft nicht zeitgenau protokollieren (z. B. Ende eines Ladevorgangs). Deshalb gibt es keine gespeicherte Verknüpfung zwischen Ein- und Ausschalten; Paare werden aus der Schaltung abgeleitet, und die Bestätigung eines Störbilds hängt nicht von vollständigen Paaren ab (Festlegung 08.12.2026, Anhang E). Die Auswertung prüft je zwei Eingriffe derselben Kategorie auf Zusammenhänge; die App liefert dafür nur die Zeitpunkte mit Schaltung. Grundsätze der Auswertung (Festlegung 13.12.2026, Anhang E):

- Ein Zusammenhang wird umso wahrscheinlicher, je **mehr** Ereignisse (Ein- und Ausschalten) und je **besser** sie zusammenpassen.
- `undefined` gibt die **Richtung nicht an**: Ein solcher Eingriff kann zu einer Ein- wie zu einer Aus-Flanke passen.
- **Fehlende Gegenereignisse sind der übliche Fall** und kein Gegenbeweis.

#### 8.1.3 Abgeleiteter Zustandsverlauf (nur Anzeige)

Für die Ansicht „Kategorie über Tage“ leitet die App je Kategorie einen Zustand ab, ohne ihn zu speichern:

- Jeder nicht stornierte Eingriff `on` setzt den Zustand auf **eingeschaltet**, jeder `off` auf **ausgeschaltet**. Der Zustand gilt bis zum nächsten `on`/`off` derselben Kategorie.
- Damit werden Zeiträume in **beiden Richtungen** sichtbar: eingeschaltet (`on → off`, z. B. Ladevorgang 16:14–16:34) und ausgeschaltet (`off → on`, z. B. Haus vom Netz getrennt 16:36–17:16).
- Vor dem ersten `on`/`off` einer Kategorie ist der Zustand **unbekannt**.
- Folgen zwei gleiche Schaltungen aufeinander (z. B. zweimal „Auto angesteckt“), fehlt dazwischen ein Gegenereignis. Die Ansicht markiert den Abschnitt als „Gegenereignis nicht protokolliert“, als neutralen Hinweis, nicht als Fehler (8.1.2); der Zustand bleibt bis dahin wie zuletzt gesetzt.
- `undefined` ändert den Zustand nicht und erscheint als einzelne Marke.

Die Auswertung verwendet diesen Zustandsverlauf **nicht**; sie arbeitet mit den einzelnen Eingriffen (Anhang E).

### 8.2 Fachliche Regeln

**Eingriffsprotokoll**

| Nr. | Regel | erzwungen durch |
| --- | --- | --- |
| R1 | Zeitpunkte werden in UTC gespeichert und nach außen im Format `YYYY-MM-DDTHH:MM:SSZ` ausgegeben; Eingabe und Anzeige in Ortszeit oder, umgeschaltet, in UTC (8.6) | Sitzung `time_zone`, App |
| R2 | Zeitpunkt höchstens 5 min in der Zukunft (gegen die Serveruhr); Nachträge in die Vergangenheit erlaubt | App |
| R3 | Kategorie: bestehende auswählen oder neuen Namen eingeben → wird in derselben Transaktion angelegt. Namen getrimmt, mehrfache Leerzeichen zusammengefasst; „Wallbox“ und „wallbox“ sind dieselbe Kategorie | UNIQUE mit `_ci`-Sortierfolge, App |
| R4 | Schaltung ist `on`, `off` oder `undefined`; ohne Angabe `undefined` | ENUM, DEFAULT |
| R5 | Zeitunsicherheit leer (= zeitgenau) oder 1–1440 min | CHECK |
| R6 | Kein Löschen einzelner Datensätze. Storno mit Zeitpunkt und optionalem Grund; endgültig. Einzige Ausnahme: R13 | Rechte, Trigger |
| R7 | Jede Korrektur und jedes Storno schreibt je geändertem Feld eine Zeile in `change_log`; alle Zeilen eines Vorgangs tragen dieselbe `change_set_uid`. Korrekturen brauchen keinen Grund | App, dieselbe Transaktion |
| R8 | Es wird nicht gespeichert, wer etwas eingetragen, korrigiert oder storniert hat (Festlegung 10.12.2026) | Schema (keine Spalte dafür) |
| R9 | `uid` und `recorded_utc` sind unveränderlich | Trigger |
| R10 | Die `uid` eines neuen Datensatzes darf der Client vorgeben. Gleiche `uid` mit gleichem Inhalt: nichts wird neu angelegt, Antwort wie beim ersten Mal; gleiche `uid` mit anderem Inhalt: 409 (`uid_conflict`), nichts gespeichert | Primärschlüssel, App |
| R11 | Korrekturen senden den `row_version` des geladenen Stands; weicht er ab, 409 (`version_conflict`), nichts gespeichert | Trigger, App |
| R12 | Eingriffe außerhalb jedes Einsatzes sind zulässig und werden nie zentral übertragen | App, Export |
| R13 | Die Eingriffe eines Einsatzes lassen sich gesammelt und endgültig löschen: alle Eingriffe mit `occurred_utc` im Zeitraum des Einsatzes, auch stornierte, mit ihren Zeilen in `change_log`. Jederzeit möglich, auch bei einem laufenden Einsatz (Festlegung 13.12.2026); dann alle Eingriffe ab Beginn, später erfasste bleiben. Nicht bei einem stornierten Einsatz; nur, wenn die bestätigte Anzahl noch stimmt. Es bleiben in `change_log` eine Zeile `interventions_deleted` mit Zeitpunkt und Anzahl beim Einsatz und je gelöschtem Eingriff eine Zeile `deleted` mit seiner `uid`, ohne Inhalte (Festlegung 13.12.2026); beim Zusammenführen werden so gelöschte Eingriffe übersprungen (8.12.1). Einsatz und Kategorien bleiben | Prozedur `delete_deployment_interventions` (einziges Löschrecht der App) |

**Gerätebuch**

| Nr. | Regel | erzwungen durch |
| --- | --- | --- |
| G1 | Geräteangaben: genau ein Datensatz je Datenbestand; ein Datenbestand gehört zu genau einem Gerät (ADR-73); jede Änderung schreibt eine Zeile je Feld in `change_log` | UNIQUE/CHECK auf `singleton`, App |
| G2 | Aktive Einsätze **desselben Geräts** überlappen sich nicht; Einsätze verschiedener Geräte dürfen sich überschneiden (Festlegung 13.12.2026). Weil ein Datenbestand zu genau einem Gerät gehört (G1), liegen Einsätze verschiedener Geräte in verschiedenen Datenbeständen (ADR-73) | Trigger `deployment_bi`/`deployment_bu`, ein Arbeits-Thread (8.8) |
| G2a | Neuer Einsatz, während ein Einsatz läuft (`end_utc` leer) und dieser **früher** begonnen hat: Die App fragt nach, ob der laufende Einsatz zum Beginn des neuen beendet werden soll. Bei Zustimmung setzt sie in **derselben Transaktion** zuerst `end_utc` des laufenden Einsatzes (Eintrag in `change_log`) und legt dann den neuen an; G2 bleibt damit erfüllt. Ohne Zustimmung wird nichts gespeichert. Nicht möglich, wenn der neue Beginn nicht nach dem Beginn des laufenden liegt; dann Fehlermeldung mit Grund. Überschneidungen mit abgeschlossenen Einsätzen werden weiter abgewiesen | App, Trigger |
| G3 | Beim Anlegen eines Einsatzes wird jede Angabe zum Umfeld ausdrücklich gewählt; „unbekannt“ ist zulässig | App |
| G4 | Angaben zum Umfeld nur aus ihrer Auswahl: Einordnung `rural`, `residential`, `city`; die übrigen `yes`, `no` (angezeigt ja, nein); jeweils `NULL` = unbekannt (Anhang B) | `ENUM`, App |
| G5 | *entfällt* (0.34, ADR-77; bisher: aktive Werte liegen im Zeitraum ihres Einsatzes) | – |
| G6 | Ein **reines Datum** (ohne Uhrzeit) gilt als Kalendertag in **UTC**, ohne Umrechnung aus der Ortszeit: als Beginn (Von, `from`) `YYYY-MM-DDT00:00:00Z`, als Ende (Bis, `to`) `YYYY-MM-DDT23:59:59Z` desselben Tages. Das Ende ist wie jedes Ende ausschließlich (8.1.1): Die letzte Sekunde des Tages gehört zu keinem Einsatz; Bis 30.11. und Von 01.12. schließen ohne Überschneidung aneinander an (Festlegung 13.12.2026) | App (Browser), API |
| G7 | Land wird in Großbuchstaben gespeichert | CHECK, App |
| G8 | Die festen Angaben eines Einsatzes, auch das Umfeld, gelten für seinen ganzen Zeitraum; einen Verlauf innerhalb eines Einsatzes gibt es nicht. Sie dürfen korrigiert werden (protokolliert in `change_log`) | Schema, App |
| G9 | *entfällt* (0.34, ADR-77; bisher: Storno eines Einsatzes erst ohne aktive Werte) | – |
| G10 | *entfällt* (0.34, ADR-77; bisher: gültiger Wert zu einem Zeitpunkt) | – |
| G11 | Koordinaten: Eingabe (Komma oder Punkt, beliebig viele Stellen) wird vor jeder weiteren Verarbeitung kaufmännisch auf 0,1° gerundet (`Decimal.quantize(Decimal('0.1'), ROUND_HALF_UP)`). Der ungerundete Wert wird weder gespeichert noch protokolliert noch an den Browser zurückgegeben | App; Spaltentyp `DECIMAL(3,1)`/`DECIMAL(4,1)` als zweite Sperre |
| G12 | `central_transfer_allowed` muss beim Anlegen ausdrücklich gewählt werden; Änderungen werden protokolliert | `NOT NULL` ohne DEFAULT, App |
| G13 | *entfällt* (0.34, ADR-77; bisher: Startwerte bei Korrektur des Beginns verschieben) | – |
| G14 | Eine Korrektur des Einsatzzeitraums ändert keine Eingriffe | App |

### 8.3 Gerätebuch

#### 8.3.1 Abbildung des bisherigen Gerätebuchs

Bisher eine Tabelle `ENAMS_Gerätebuch.ods` je Gerät (ein Blatt, Kopf mit Geräteangaben, darunter eine Zeile je Einsatz). Abbildung in der App:

| Bereich | Spalte der Vorlage | Beispiel Station 332 | in der App |
| --- | --- | --- | --- |
| Kopf | ENAMS-ID | 332 | `device.enams_id` |
| Kopf | Gerätename | Franken 2 | `device.device_name` |
| Kopf | Geräte S/N | 35 | `device.serial_number` |
| Zeile | Von | 2026-11-16 | `deployment.start_utc` |
| Zeile | Bis | (leer) | `deployment.end_utc` (leer = laufend) |
| Zeile | Verantwortlicher | (Rufzeichen) | **entfällt** (Festlegung 13.12.2026) |
| Zeile | Unterschrift | (leer) | **entfällt** (Festlegung 08.12.2026) |
| Zeile | Standort | Bayreuth | `deployment.location_name` |
| Zeile | Breitengrad, Längengrad | in der Vorlage mit 3 Nachkommastellen | `deployment.latitude_deg`, `longitude_deg`, auf 0,1° gerundet (49,9 / 11,6) |
| neu | – | – | `deployment.central_transfer_allowed` (Freigabe ja/nein) |
| Zeile | Land | DE | `deployment.country` (ISO 3166-1 Alpha-2) |
| Zeile | Einordnung (rural/residential/city) | residential | `deployment.classification` |
| Zeile | Solaranlage | Ja | `deployment.solar_plant` |
| neu | – | – | `deployment.wallbox`, `heat_pump`, `battery_storage`, `powerline` |

Was die App gegenüber der Tabelle verbessert:

- Ändert sich das Umfeld (z. B. Wallbox neu), beginnt wie in der Vorlage ein neuer Einsatz (eine neue Zeile). Die App beendet den laufenden dabei auf Rückfrage zum neuen Beginn (G2a, ADR-77).
- Von/Bis waren reine Datumsangaben ohne Zeitzone. In der App sind es Zeitpunkte in UTC; ein reines Datum bedeutet als Beginn 00:00:00 UTC, als Ende 23:59:59 UTC (G6).
- Wann was geändert wurde, ist nachvollziehbar (`change_log`).

#### 8.3.2 Grundsätze

- **Geräteangaben** (ENAMS-ID, Gerätename, S/N) werden separat gepflegt, in einer eigenen Tabelle mit genau einem Datensatz und ohne Verlauf; sie ändern sich praktisch nie. Korrekturen werden in `change_log` protokolliert. Die Stationsnummer in den Exporten ist `device.enams_id`.
- **Einsatz** = eine Zeile der Vorlage: ein Standortzeitraum mit festen Angaben (Standort, Koordinaten, Land, Umfeld). Einsätze überlappen sich nicht.
- **Umfeld als feste Angaben** (Festlegung 14.12.2026, ADR-77): Einordnung, Solaranlage, Wallbox, Wärmepumpe, Batteriespeicher und Powerline-Adapter sind Spalten des Einsatzes und gelten für seinen ganzen Zeitraum. Ändert sich etwas, beginnt ein neuer Einsatz; eine falsche Angabe wird korrigiert und protokolliert (G8, 6.6). Ein Bericht für eine vergangene Woche liest die Angaben des Einsatzes, der damals lief.
- **Weitere Angaben** brauchen eine Migration (8.4.4), ein neues Feld in den Exporten (nach Anhang G.12 kompatibel, wenn es nur hinzukommt) und eine neue Version der App. Einen Feldkatalog gibt es nicht mehr (bis 0.33: `site_field`, `site_fields.json`).
- **Koordinaten nur gerundet:** Die App rundet die Eingabe sofort auf eine Nachkommastelle (0,1°, wie im Bericht der Auswertung, ARCH 4d) und speichert, zeigt, protokolliert und exportiert nur diesen Wert. Die Spaltentypen erlauben keine weitere Nachkommastelle.
- **Freigabe der zentralen Übertragung:** Beim Anlegen eines Einsatzes muss ja oder nein gewählt werden, ohne Vorauswahl. Die Freigabe gilt für die Gerätebuch-Angaben des Einsatzes und alle Eingriffe in seinem Zeitraum. Eingriffe außerhalb eines Einsatzes haben keine Freigabe (R12). Die Freigabe erteilt der **Verantwortliche der lokalen Messstelle**; sie betrifft seine lokalen Daten (1.3) und gilt **nur für die Übertragung an den zentralen ENAMS-Server** (Festlegung 13.12.2026). Stationsbetreiber und nächste Messstelle sehen die Daten auf dem Gerät unabhängig von ihr; wer das nicht will, löscht die Eingriffe des Einsatzes (R13). Die Freigabe lässt sich ändern; jede Änderung steht in `change_log` (8.9).
- **Keine Unterschrift, keine Bestätigung** (Festlegung 08.12.2026); **kein Verantwortlicher** (Festlegung 13.12.2026).
- **Kein Feld PV-Ausrichtung** (Festlegung 05.12.2026).

#### 8.3.3 Umfeld des Standorts

Spalten, Werte und Anzeigetexte: Anhang B.

- Die Werte von `classification` entsprechen den Rauschkategorien nach ITU-R P.372 (Rural, Residential, City; 12.2), wie in der bisherigen Vorlage (`rural`, `residential`, `city`).
- Alle Angaben sind Pflicht, „unbekannt“ ist zulässig. So ist bei jedem Einsatz erkennbar, ob eine Angabe fehlt oder ausdrücklich nicht bekannt ist.
- Gemeint ist jeweils das Umfeld des Standorts, nicht nur das eigene Haus; eigene Anlagen und die der Nachbarn lassen sich in den Messdaten nicht trennen (AUFTRAG 0). Bekannte Anlagen der Nachbarn gehören in die Bemerkung des Einsatzes.
- Wie `solar_plant` sind die übrigen Angaben **Kontext** für den Bericht, kein Kriterium der Auswertung (AUFTRAG 4.5). `powerline` ist Kontext für die Störungskategorie `PLC_VDSL` der Auswertung (Glossar).
- `powerline`: Adapter, die Netzwerkdaten über die Stromleitung übertragen (z. B. dLAN). Adapter der Nachbarn sind meist nicht bekannt; „nein“ heißt daher nur „im eigenen Gebäude keine bekannt“, sonst „unbekannt“.

#### 8.3.4 Übernahme des bisherigen Gerätebuchs

Die Vorlage enthält drei Geräteangaben und einen Einsatz. Ein Importskript lohnt sich dafür nicht (es bräuchte eine zusätzliche Bibliothek zum Lesen von ODS). Die Station 332 erfasst die Werte nach der Installation einmalig selbst über die Oberfläche; die App bringt sie nicht mit (8.10):

| Was | Wert |
| --- | --- |
| Geräteangaben | ENAMS-ID 332, Gerätename Franken 2, S/N 35 |
| Einsatz | Bayreuth, 49,9 / 11,6, DE, Beginn 2026-11-16 (reines Datum = 2026-11-16T00:00:00Z, G6), laufend; Übertragung zentral: vom Verantwortlichen der Messstelle zu wählen |
| `classification` | residential |
| `solar_plant` | ja |
| `wallbox`, `heat_pump`, `battery_storage`, `powerline` | nicht in der Vorlage; vom Verantwortlichen der Messstelle anzugeben, sonst „unbekannt“ |

Die Spalte „Verantwortlicher“ wird nicht übernommen. Die ODS-Datei wird danach archiviert und nicht mehr gepflegt. Sie enthält die genaueren Koordinaten und den Verantwortlichen; beim Archivieren beachten oder dort entfernen bzw. runden.

### 8.4 Persistenz

#### 8.4.1 Schema und Verbindung

- **Eigenes Schema** `enams_interventions` statt Tabellen im ENAMS-Schema: Updates der ENAMS-Software können es nicht beschädigen, Rechte lassen sich sauber trennen. Alternative siehe OP-3.
- **Sortierfolge** `utf8mb4_unicode_ci`: Namen sind ohne Unterschied von Groß-/Kleinschreibung und Akzenten eindeutig („Wallbox“ = „wallbox“, aber auch „Lüfter“ = „Lufter“).
- **Schlüssel:** jeder Datensatz hat eine `uid` vom Typ `UUID` als Primärschlüssel (UUID4; vom Client vorgegeben oder von der App erzeugt). Keine fortlaufenden IDs.
- **Verbindung** nur über den Unix-Socket, nie über TCP.
- **Jede Sitzung** setzt:
  ```sql
  SET time_zone = '+00:00';
  SET sql_mode = 'STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO,NO_ENGINE_SUBSTITUTION';
  ```
- **Zeitspalten** sind `DATETIME` (ohne Zeitzone) und enthalten immer UTC. Kein `TIMESTAMP`, weil MariaDB diesen Typ mit der Sitzungszeitzone umrechnet. Kein `NOW()` oder `CURRENT_TIMESTAMP` in SQL; Zeiten setzt die App.
- **Transaktionen:** eine je Anfrage, InnoDB, Autocommit aus.

#### 8.4.2 Datenbankbenutzer und Rechte

| Benutzer | Anmeldung | Zweck |
| --- | --- | --- |
| `interventions`@`localhost` | Variante A: `unix_socket` (OS-Benutzer `interventions`, kein Passwort) | Betrieb der App |
| `interventions_app`@`localhost` | Variante B: Passwort in Datei mit Rechten 600 | Betrieb der App |
| Administrator (`root` über `sudo mariadb`) | – | Anlegen, Migrationen, Trigger |

- Kein `DELETE`, kein DDL, keine Rechte auf andere Schemas (GRANTs in Anhang A). Einzige Löschmöglichkeit ist `EXECUTE` auf die Prozedur `delete_deployment_interventions` (R13); sie läuft mit den Rechten des Administrators und prüft selbst, was gelöscht werden darf.
- Der Benutzer gilt nur für `localhost`; obwohl MariaDB auf `0.0.0.0` lauscht, ist er aus dem Netz nicht nutzbar.

#### 8.4.3 Integritätsregeln in der Datenbank

CHECK-Constraints für Pflichttexte, Wertebereiche, Land und Einsatzzeitraum; UNIQUE für Kategorienamen und den Einzeldatensatz der Geräteangaben; Fremdschlüssel; `ENUM` für die Angaben zum Umfeld; Trigger für Unveränderlichkeit, Überschneidung von Einsätzen und Versionszähler (8.5, Anhang A).

#### 8.4.4 Migrationen

- SQL-Dateien `migrations/0001_init.sql`, `0002_…` im Code; `schema_version` hält den Stand.
- Ausführung durch den Administrator mit `python3 -m interventions.migrate` (vorher automatisch `mariadb-dump` des Schemas).
- Die App prüft beim Start nur die Version und startet nicht, wenn das Schema älter ist als erwartet.
- `0001_init.sql` legt auch den Datenbankbenutzer an, der je Variante verschieden ist (TS-8).

### 8.5 Nachvollziehbarkeit, Storno und Unveränderlichkeit

- **Kein Löschen:** Der App-Benutzer hat kein `DELETE`. Datensätze werden storniert (`cancelled_utc`, optional `cancel_reason`); ein Storno ist endgültig. Ausnahme: die Eingriffe eines Einsatzes über die Prozedur `delete_deployment_interventions` (R13, 6.13).
- **Änderungsprotokoll** (`change_log`): Jede Korrektur und jedes Storno an Eingriff, Geräteangaben oder Einsatz schreibt in derselben Transaktion je geändertem Feld eine Zeile (Feld, alt, neu, Zeitpunkt). Alle Zeilen eines Vorgangs tragen dieselbe `change_set_uid`; die Detailseite zeigt sie als eine Korrektur. Der Bezug zum Datensatz läuft über dessen `uid`. Kategorien fassen Eingriffe zusammen, nicht Änderungen.
- **Unveränderlichkeit durch Trigger** (Anhang A.4):
  - `intervention_bu`, `deployment_bu`: keine Änderung an stornierten Datensätzen, an `uid` oder `recorded_utc`; erhöhen `row_version`.
  - `deployment_bi`, `deployment_bu`: keine Überschneidung aktiver Einsätze (G2).
  - `device_bu`: `uid` unveränderlich; erhöht `row_version`.
- Stornierte Datensätze sind von den Prüfungen auf Überschneidung und Zeitraum ausgenommen; so lässt sich ein Gesamtexport mit Stornos wieder einlesen (8.12).
- Trigger legt der Administrator an (bei aktivem Binärlog sind dafür erweiterte Rechte nötig *(prüfen)*, RI-10).
- **Zwei Zeiten:** wann etwas war und wann es eingetragen wurde (8.6).
- **Vollständiges Entfernen** eines Einsatzes nur durch den Administrator (8.9); seine Eingriffe kann die App löschen (R13).

### 8.6 Zeit

- **Speicherung:** immer UTC. Serverseitig ausschließlich `datetime.now(timezone.utc)`; Dienst läuft zusätzlich mit `TZ=UTC`; Datenbanksitzung mit `time_zone = '+00:00'`.
- **Eingabe in Ortszeit:** Datums- und Zeitfelder gelten in der Zeitzone des Browsers, vorbelegt mit „jetzt“. Neben dem Feld steht laufend die zugehörige UTC-Zeit („= 14:05 UTC“). Der Browser rechnet um und sendet nur UTC; **die angezeigte UTC-Zeit ist die gespeicherte**. Die App rechnet Eingaben nie selbst um.
- **Zeitumstellung:** Eine Uhrzeit, die es am Tag der Umstellung nicht gibt oder zweimal gibt, löst der Browser auf; die UTC-Anzeige zeigt das Ergebnis, bei Bedarf passt die Person die Zeit an oder setzt eine Zeitunsicherheit.
- **Reines Datum** wird nicht aus der Ortszeit umgerechnet: Beginn 00:00:00 UTC, Ende 23:59:59 UTC des Tages (G6). Die UTC-Anzeige neben dem Feld zeigt dann „= 00:00:00 UTC“ bzw. „= 23:59:59 UTC“. Dasselbe gilt für `from`/`to` der API, wenn dort nur ein Datum steht.
- **Anzeige reiner Daten:** Von und Bis, die genau auf 00:00:00 bzw. 23:59:59 UTC fallen, zeigt das Gerätebuch als Datum mit dem Zusatz „UTC“, nicht in Ortszeit umgerechnet; sonst stünde dort z. B. „01.12. 00:59:59“ statt „30.11.“ (Festlegung 13.12.2026, ADR-53).
- **Anzeige in Ortszeit:** Listen, Detailseiten und „Kategorie über Tage“ zeigen Ortszeit, die UTC-Zeit zusätzlich (Detail, kleine zweite Zeile in Listen). Die Oberfläche formatiert im Browser mit `Intl.DateTimeFormat` in der Zeitzone des Geräts; der Server liefert nur UTC. Kein Cookie.
- **Umschalter Ortszeit | UTC** (Festlegung 13.12.2026, ADR-76): Im Kopf jeder Seite schaltet ein Umschalter die **Anzeigezone** zwischen Ortszeit (Standard, ADR-36) und UTC um. Sie gilt für Eingabe und Anzeige: Datums- und Zeitfelder, Listen, Detailseiten, Uhr auf „Erfassen“, Filter und Tage von „Kategorie über Tage“ (in UTC immer 24 Stunden). Daneben steht jeweils die andere Zeit: in Ortszeit „= 14:05 UTC“, in UTC „= 15:05 Ortszeit“. Reine Daten bleiben UTC-Tage (G6) und werden weiter als „30.11.2026 (UTC)“ angezeigt (ADR-53). Die Einstellung gilt für das Gerät (alle Datenbestände) und bleibt in `localStorage`; beim Umschalten bleiben angefangene Eingaben im Formular „Erfassen“ als derselbe Zeitpunkt erhalten. Gespeicherte Daten und Exporte ändern sich nicht.
- **Genauigkeit:** Der Messraster der Auswertung wird aus den Messdaten bestimmt, bisher 10 min; Eingriffe mit Zeitunsicherheit über einem Messraster erzeugen in der Auswertung keine Treffer, nur Hinweise (Anhang E).
- **Zeitunsicherheit:** Auswahl „genau“ (Standard) oder „ungefähr ± … min“ für Nachträge und schlecht beobachtbare Ereignisse (z. B. „Ladevorgang beendet, ca. 22:00 ± 60 min“).
- **Uhrprüfung:** Stationen haben nicht immer Internet; der Pi 5 hält die Zeit mit seiner RTC-Batterie. Die Seite holt `GET /api/time` und vergleicht mit der Browseruhr; ab 60 s Abweichung erscheint eine Warnung (6.9). Der NTP-Status erscheint nur unter „Mehr → Status“.
- Gespeichert werden immer zwei Zeiten: wann etwas war (`occurred_utc`, `start_utc`) und wann es eingetragen wurde (`recorded_utc`).

### 8.7 Zugriff und Sicherheit

- **Nur lokales Netz** (Festlegung 07.12.2026), **ohne Passwort**, auch wenn Gäste dasselbe Netz nutzen (Festlegung 08.12.2026; akzeptiertes Risiko, Festlegung 13.12.2026, RI-3).
- **Zugriffsprüfung in der App** (`interventions.access`): Erlaubt sind
  - Loopback `127.0.0.1` und `::1` (z. B. ein Tunnel des ENAMS-Projektteams, der auf dem Gerät endet),
  - alle Adressen in Netzen, die direkt an einer Schnittstelle des Pi anliegen, für IPv4 und IPv6 – auch globale IPv6-Präfixe, die der Router vergibt und ändern kann.

  Die App ermittelt die Netze beim Start und danach alle 60 s mit `ip -j addr show` (Adresse und Präfixlänge je Schnittstelle). Andere Adressen erhalten 403 mit deutscher Meldung.
- **Adresse des Clients:** Variante A: Apache leitet alles weiter (`Require all granted`); die App wertet `X-Forwarded-For` nur aus, wenn die Verbindung von `127.0.0.1`/`::1` kommt, und dann nur den **letzten** Eintrag (den Apache selbst anhängt; frühere Einträge kann der Client fälschen). Variante B: die Adresse der TCP-Verbindung.
- HTTP ohne TLS.
- **Schutz vor fremden Webseiten:** Schreibende Anfragen müssen JSON (`Content-Type: application/json`) sein und den Kopf `X-ENAMS-Request: 1` tragen. Eine fremde Webseite kann beides nur mit Erlaubnis der App senden (CORS-Vorabanfrage); die App erteilt sie nie *(Entwurf; ersetzt das Formular-Token)*.
- Die App prüft den **`Host`-Header** (erlaubte Namen: OP-14).
- `X-Forwarded-Prefix` wertet die App nur vom Proxy auf `127.0.0.1` aus.
- Datenbank: Benutzer nur für `localhost`, Verbindung nur über den Unix-Socket, Rechte nur auf das eigene Schema (8.4.2). MariaDB selbst lauscht im ganzen lokalen Netz (OP-7, RI-11).

### 8.8 Gleichzeitige Zugriffe

Gleichzeitige Änderungen sind sehr selten; die Lösung soll wenig Aufwand machen (Festlegung 13.12.2026).

| Fall | Lösung |
| --- | --- |
| Zwei Anfragen gleichzeitig (z. B. zwei neue Einsätze, zwei neue Kategorien gleichen Namens) | Waitress mit **einem Arbeits-Thread**: die App bearbeitet Anfragen nacheinander. Langsame Verbindungen blockieren nicht, weil Waitress Anfragen vollständig empfängt, bevor der Arbeits-Thread sie bearbeitet. Die Trigger bleiben als zweite Sperre |
| Zwei Personen korrigieren denselben Datensatz (beide laden, beide speichern) | **Versionszähler** `row_version` in `intervention`, `deployment`, `device`: das Formular sendet den geladenen Stand mit; weicht er ab, 409 und Warnung „Der Eintrag wurde inzwischen geändert. Bitte neu laden.“ (R11). Der Trigger erhöht den Zähler bei jeder Änderung |
| Formular wird doppelt gesendet (Doppeltipp, erneutes Senden nach Verbindungsabbruch) | `uid` steht schon im Formular; die App erkennt die Wiederholung (R10). Die Oberfläche erzeugt die `uid` beim Öffnen des Formulars als UUID Version 4 aus `crypto.getRandomValues()`; das ist anders als `crypto.randomUUID()` auch über HTTP ohne TLS verfügbar *(Entwurf)* |
| Import wird wiederholt | gleiche Regel R10 je Eintrag |

### 8.9 Datenschutz

Hinweis: technischer Entwurf, keine Rechtsberatung.

- **Keine Personen im Datenmodell:** Die App speichert nicht, wer etwas eingetragen, korrigiert oder storniert hat (Festlegung 10.12.2026), und auch keinen Verantwortlichen eines Einsatzes (Festlegung 13.12.2026). Es gibt keine Anmeldung, keine Personenauswahl und kein Personen-Cookie. Nachvollziehbar bleibt, **wann** etwas eingetragen, geändert oder storniert wurde.
- **Einschätzung (13.12.2026):** Die Daten lassen sich nicht zu einer einzelnen Person zurückverfolgen. Ein Betreiberwechsel des Geräts ist deshalb unproblematisch.
- **Kein Datenschutzhinweis** in der App (Festlegung 10.12.2026).
- **Hinweis bei Freitext:** Nur unter den Feldern **Kategorie** und **Beschreibung** (Erfassen und Korrigieren) steht: „Keine personenbezogenen Daten eingeben, z. B. keine Namen, Rufzeichen oder Adressen.“ Andere Felder erhalten keinen solchen Hinweis.
- **Datensparsamkeit:** Standort nur als Ortsname, keine Adressfelder; Koordinaten bei der Eingabe auf 0,1° gerundet (8.3.2, G11).
- **Zentrale Übertragung nur mit Freigabe je Einsatz** (`central_transfer_allowed`, 8.3.2). Übertragen werden dann die Gerätebuch-Angaben des Einsatzes und die Eingriffe in seinem Zeitraum; Eingriffe außerhalb eines Einsatzes nie (R12). Wird die Freigabe später zurückgenommen, überträgt die App nichts mehr; bereits übertragene Daten muss das ENAMS-Projektteam zentral löschen.
- **Zugriff im lokalen Netz** ohne Passwort, auch für Gäste im selben Netz (Festlegung 08.12.2026).
- **Löschen der Eingriffe eines Einsatzes** in der App (R13, 6.13), z. B. wenn das Gerät die Messstelle verlässt. Gelöscht wird auf dem Gerät; nicht erfasst werden Sicherungen (enthalten die Eingriffe bis zu 30 Tage, 8.12; Festlegung 13.12.2026), bereits an die Auswertung gegebene Exporte (Rohdaten-ZIP) und bereits zentral übertragene Daten (löscht das ENAMS-Projektteam). Wer löschen darf, regelt die App nicht (1.3).
- **Vollständiges Entfernen eines Einsatzes:** Muss ein Einsatz ganz entfernt werden, nutzt der Administrator `tools/delete_deployment.sql`: löscht den Einsatz mit allen Eingriffen in seinem Zeitraum und den zugehörigen `change_log`-Zeilen. Sicherungen enthalten die Daten noch bis zu 30 Tage (8.12).

### 8.10 Oberfläche

Alle Anzeigetexte deutsch; die englischen Bezeichner des Datenmodells erscheinen nie in der Oberfläche.

**Keine Vorbelegung** (Festlegung 13.12.2026): Die App startet in allen Varianten leer, ohne Geräteangaben, Einsätze, Kategorien und Eingriffe. Die bisher bereitgestellten Beispiel- und Startdaten (Station 332) dienen nur als Testdaten (Anhang D) und werden nicht ausgeliefert. Solange keine Geräteangaben erfasst sind, verweist ein Hinweis auf das Gerätebuch *(Entwurf)*.

#### 8.10.1 Seiten

Navigation: **Erfassen · Eingriffe · Kategorien über Tage · Gerätebuch · Mehr**

| Seite | Inhalt |
| --- | --- |
| **Erfassen** (Startseite) | Reihenfolge: Zeitpunkt in Ortszeit, daneben laufend die UTC-Zeit, mit Zeitunsicherheit; Schaltung als drei Schaltflächen ein, aus, undefiniert (vorbelegt: undefiniert); Beschreibung; **Kategorie darunter**. Die Kategorie hat eine Vorschlagsliste, zuletzt verwendete Kategorien als Tippflächen und Vorschläge „passend zur Beschreibung“ (Kategorien, deren Name als Wort in der Beschreibung vorkommt). Ein unbekannter Name legt eine neue Kategorie an, mit Hinweis „neue Kategorie“ und ähnlichen vorhandenen Namen. Darunter der Hinweistext aus 8.10.3. Unter Beschreibung und unter Kategorie zusätzlich: „Keine personenbezogenen Daten eingeben, z. B. keine Namen, Rufzeichen oder Adressen.“ (8.9) |
| **Eingriffe** | Filter Zeitraum, Kategorie, Schaltung, „stornierte zeigen“; Spalten Zeitpunkt (Ortszeit, darunter klein UTC; mit ± bei Unsicherheit), Kategorie, Schaltung, Beschreibung, erfasst am. Je Zeile „Gegenstück erfassen“ (gleiche Kategorie, entgegengesetzte Schaltung, Zeit „jetzt“), „Korrigieren“, „Stornieren“ |
| **Kategorie über Tage** | Je Tag (Ortszeit) eine Zeile, x-Achse 00–24 Uhr Ortszeit; Tage mit Zeitumstellung haben 23 bzw. 25 Stunden. Zustandsverlauf (8.1.3): eingeschaltet als gefüllter Balken, ausgeschaltet als schraffierter Balken, unbekannt leer; Schaltzeitpunkte als Marken, `undefined` als Raute; fehlende Gegenereignisse markiert. Zeitunsicherheit als Fehlerbalken |
| **Eingriff** (Detail) | alle Felder, Zeiten in Ortszeit und UTC, Einsatz (abgeleitet) oder „außerhalb eines Einsatzes“; Änderungsprotokoll je Korrektur (Zeitpunkt, Feld, alt, neu). Korrigieren mit denselben Hinweisen wie beim Erfassen |
| **Gerätebuch** | Oben Geräteangaben (ENAMS-ID, Gerätename, S/N) mit eigenem Knopf „Bearbeiten“. Darunter der laufende Einsatz mit Standort, Koordinaten, Land und Umfeld des Standorts; darunter frühere Einsätze als Tabelle wie in der Vorlage. Das Umfeld gilt für den ganzen Einsatz, mit dem Hinweis, bei einer Änderung einen neuen Einsatz anzulegen |
| **Einsatz** | Anlegen (mit allen Angaben zum Umfeld, ohne Vorauswahl, „unbekannt“ wählbar; läuft noch ein Einsatz, steht oben ein Hinweis, und vor dem Speichern kommt die Rückfrage „Der Einsatz … läuft noch. Soll er zum … beendet werden?“ mit den Knöpfen „… beenden und neuen Einsatz anlegen“ und „Nicht beenden“; ändert sich danach „Von“, wird erneut gefragt), Korrigieren (auch das Umfeld), Beenden (setzt Bis), Stornieren, „Eingriffe exportieren“ und „Gerätebuch dieses Einsatzes exportieren“ (6.8), „Eingriffe löschen …“ mit Anzahl und Rückfrage (6.13). Datumseingabe ohne Uhrzeit: Von = 00:00:00 UTC, Bis = 23:59:59 UTC des Tages (G6). Koordinaten mit Komma oder Punkt; Hinweis „wird auf 0,1° gerundet (etwa 10 km)“, nach dem Speichern nur der gerundete Wert sichtbar. Pflichtfrage „Übertragung an den zentralen ENAMS-Server erlaubt?“ ohne Vorauswahl, mit einem Satz, was übertragen würde. In der Liste der Einsätze ist die Freigabe als Spalte sichtbar |
| **Mehr** | Status (App- und Schemaversion, Datenbank erreichbar, letzte Sicherung, NTP-Status, Zeitzone der Anzeige: Ortszeit mit Name der Zeitzone oder UTC); „Daten exportieren“ (Gesamtexport); „Daten übernehmen“ (nur bei leerer Datenbank, 8.12); „Über diese App“: Hinweis, dass die App ein privates Projekt und kein offizieller Bestandteil von ENAMS ist, mit Verweis auf das ENAMS-Projektteam und auf GitHub für Fragen (Festlegung 13.12.2026) |

„Ortszeit“ in dieser Tabelle meint die Anzeigezone: Ortszeit oder, umgeschaltet, UTC; die zweite Angabe ist dann die Ortszeit (8.6, ADR-76).

#### 8.10.2 Responsive Darstellung und Eingabe am Handy

| Punkt | Anforderung |
| --- | --- |
| Aufbau | Mobile first, eine Spalte; Inhalt höchstens 880 px breit |
| Navigation | unter 900 px Breite feste Leiste am unteren Rand (Erfassen, Eingriffe, Über Tage, Gerätebuch, Mehr), ab 900 px Reiter unter dem Kopf; berücksichtigt `safe-area-inset` (iPhone) |
| Bedienelemente | Tippflächen mindestens 44 × 44 px; Schrift in Eingabefeldern 16 px, damit iOS nicht zoomt |
| Eingabefelder | native Datums- und Zeitfelder (`type=date`, `type=time`) in Ortszeit, UTC daneben; Koordinaten mit `inputmode=decimal`; Zahlen mit `inputmode=numeric`; Schaltung und Zeitangabe als große Umschalter statt Auswahllisten |
| Kopf | Titel (unter 480 px Breite kurz „ENAMS Log“), aktiver Datenbestand (nur bei mehreren, 8.15), Umschalter „Ortszeit \| UTC“ (ADR-76) |
| Schnelle Erfassung | Uhr oben mit Ortszeit und UTC, Knopf „Jetzt“, zuletzt verwendete Kategorien als Tippflächen, Formular passt ohne Querscrollen auf 360 px Breite |
| Dialoge | am Handy als Blatt vom unteren Rand, am Desktop zentriert |
| Liste | nach Tag (Ortszeit) gruppiert, Tagesüberschrift bleibt beim Scrollen stehen |
| Zeitachse „Über Tage“ | passt sich der Breite an: unter 620 px Stunden 0/6/12/18/24 und kurze Tagesnamen, sonst 3-Stunden-Raster |
| Darstellung | helles und dunkles Farbschema nach Systemeinstellung; sichtbarer Tastaturfokus; reduzierte Bewegung wird beachtet |
| Farben | angelehnt an den DARC e.V.: Kopfzeile in DARC-Blau mit weißer Schrift, Blau als Akzentfarbe für Schaltflächen, aktive Reiter und die Zustände in der Zeitachse; sonst Weiß und kühles Grau. Alle Farben stehen als CSS-Variablen an einer Stelle. Die Werte im Prototyp (`#00468C`, dunkel `#002F5F`) sind Näherungen (OP-9). Kein DARC-Logo in der App, solange die Nutzung nicht geklärt ist |

#### 8.10.3 Hinweistext zu Kategorien

Unter dem Feld Kategorie (Erfassen und Korrigieren) steht dauerhaft:

> Eine Kategorie steht für eine Vermutung, z. B. „die Wallbox stört“. Verwende für Ein- und Ausschalten desselben Verbrauchers immer dieselbe Kategorie: „Wallbox“ für „Wallbox eingeschaltet“ und „Wallbox ausgeschaltet“.

Aufklappbar darunter „Warum ist das wichtig?“:

> Die Auswertung prüft alle Eingriffe einer Kategorie gemeinsam. Sie sucht Muster wie: Immer wenn Verbraucher X eingeschaltet wird, treten danach breitbandige Störungen auf, und sie verschwinden, wenn Verbraucher X wieder ausgeschaltet wird.
>
> Erst wenn sich ein solches Muster an mehreren Tagen wiederholt, gilt der Verbraucher als wahrscheinliche Störquelle. Getrennte Kategorien für denselben Verbraucher („Wallbox an“, „Ladung Wallbox“) zerlegen das Muster, und keine Kategorie erreicht genug Treffer.
>
> Verschiedene Verbraucher gehören dagegen in verschiedene Kategorien, auch wenn sie zur selben Zeit geschaltet werden.

Der Text beschreibt in einfachen Worten die Regel aus Anhang E (Treffer je Kategorie, Wiederholung an mehreren Tagen, Widerspruchsfreiheit, mehrdeutige Treffer).

#### 8.10.4 Klick-Prototyp

`prototypes/ENAMS_Eingriffe_Prototyp.html` (im Ordner derzeit als `ENAMS_Eingriffe_Prototyp(2).html`; nur lokal, nicht im Repository, weil er echte Daten der Station 332 enthält) ist eine einzelne HTML-Datei ohne Server und ohne Internetzugriff. Sie zeigt Oberfläche und Regeln des Entwurfs 0.14 mit den Startdaten der Station 332. Daten bleiben im Browser (`localStorage`); „Mehr → Prototyp zurücksetzen“ lädt die Startdaten neu. Die Browser-Version übernimmt das nicht: Sie startet leer (8.10).

Abweichungen vom Zielsystem: keine Datenbank und keine Trigger, Regeln in JavaScript nachgebildet; Freigabe gilt nur in diesem Browser; Server-Uhrprüfung entfällt; Einsatz Bayreuth ohne gewählte Freigabe, um die Pflichtfrage zu zeigen. **Noch nicht nachgezogen** (Stand 0.14): Eingabe in UTC statt Ortszeit, Feld Verantwortlicher, Seite „Mehr“ ohne Status und Gesamtexport. Er dient der Abstimmung der Bedienung, nicht als Grundlage für den Code. Die Browser-Version (Variante C, 7.5) übernimmt künftig die Rolle des Prototyps.

### 8.11 Fehlerbehandlung, Warnungen, Logging und Status

**Warnungen an den Nutzer** (Festlegung 13.12.2026):

| Lage | Verhalten |
| --- | --- |
| Verbindung zum Gerät weg (WLAN, Zeitüberschreitung) | Formulare werden per JavaScript gesendet. Schlägt das fehl, bleibt die Seite mit allen Eingaben stehen, Warnung „Nicht gespeichert – keine Verbindung zur Station. Die Eingaben bleiben erhalten; bitte erneut senden.“ Erneutes Senden ist sicher (R10) |
| Datenbank nicht erreichbar | API antwortet 503 (`database_unavailable`); Warnung „Nicht gespeichert – die Datenbank der Station ist nicht erreichbar.“ Eingaben bleiben erhalten |
| Inzwischen geändert | 409 (`version_conflict`), Warnung mit Knopf „Neu laden“ (8.8) |
| Uhren weichen ab | Warnung ab 60 s (8.6) |
| Fachliche Regel verletzt | 400 bzw. 409 mit deutscher Meldung, die den Grund nennt |

**Fehlerformat der API:** `{"error": "<deutsche Meldung>", "code": "<englischer Code>"}` mit passendem HTTP-Status (Anhang C).

**Start und Neustart:** Die App startet nicht, wenn das Schema älter ist als erwartet (8.4.4). Variante A: systemd startet den Dienst bei Absturz oder nicht erreichbarer Datenbank nach 10 s neu; Variante B nicht (TS-4).

**Logging** *(Entwurf, OP-24)*: Variante A schreibt nach `stdout` ins Journal; Variante B in eine Datei im Zustandsverzeichnis mit Rotation durch die App. Je Anfrage Methode, Pfad, Status und Dauer; Fehler mit Stacktrace. **Nie** Inhalte von Anfragen (Freitext, Koordinaten); ungerundete Koordinaten erscheinen nirgends (G11).

**Status** *(Entwurf)*: „Mehr → Status“ und `GET /api/status` zeigen App- und Schemaversion, ob die Datenbank erreichbar ist, Zeitpunkt der letzten Sicherung und NTP-Status. Eine automatische Überwachung gibt es nicht.

### 8.12 Sicherung, Gesamtexport und Übernahme

Ein Format für drei Zwecke *(Entwurf für die Sicherung)*:

- **Gesamtexport** (`GET /api/export/full`, Format `enams-full/1`, Anhang C): alle Tabellen vollständig, mit stornierten Datensätzen und Änderungsprotokoll. In der Oberfläche „Mehr → Daten exportieren“.
- **Übernahme** (`POST /api/import/full`; „Mehr → Daten übernehmen“): nur in eine **leere** Datenbank (keine Geräteangaben, keine Einsätze, keine Eingriffe). Alles oder nichts, mit den ursprünglichen `uid`s und Zeitpunkten; Trigger bleiben aktiv. Verwendung: Gerätetausch und Neuaufspielen (6.11).
- **Ältere Gesamtexporte** (bis App 0.2.1, `schema_version` 1, Umfeld mit Verlauf in `site_values`): Übernahme und Zusammenführen wandeln sie vorher um. Je Einsatz und Angabe gilt der früheste aktive Wert (bei einem stornierten Einsatz der früheste überhaupt), sonst „unbekannt“; Zeilen in `change_log` zu Werten entfallen. Die Antwort nennt mit `legacy_values_dropped` die Zahl der späteren Werte, die dabei wegfallen (ADR-77).
- **Tägliche Sicherung:** ein Gesamtexport, komprimiert unter `backup/` im Zustandsverzeichnis; Aufbewahrung 30 Tage (6.10). Wiederherstellen = App neu installieren und die Sicherung übernehmen. Damit braucht die Sicherung keine Rechte für `mariadb-dump`.
- **Kopie außerhalb des Geräts:** bis OP-6 geklärt ist, durch „Daten exportieren“ auf einen PC.
- **Browser-Version:** keine automatische Sicherung; Gesamtexport von Hand mit Hinweis (8.15).

#### 8.12.1 Zusammenführen

Für Daten von mehreren Geräten, aus der Browser-Version oder aus einer anderen Installation, in **beiden** Varianten. Eingabe ist ein Gesamtexport `enams-full/1`; Ablauf in 6.15, Schnittstelle in Anhang C.8.

| Fall | Behandlung |
| --- | --- |
| `uid` hier unbekannt | *neu*: wird mit ihrer `uid` übernommen |
| Eingriff, dessen `uid` hier als gelöscht vermerkt ist (Zeile `deleted`) | *gelöscht*: übersprungen |
| `uid` vorhanden, Inhalt gleich (alle Felder außer `row_version`) | *gleich*: übersprungen |
| `uid` vorhanden, Inhalt abweichend | *abweichend*: **der vorhandene Datensatz gewinnt** (Festlegung 13.12.2026). Hinweis, dass die Daten aus der Datei verloren gehen, und Frage, ob sie **unter einer neuen `uid` neu angelegt** werden sollen |
| Kategorie mit anderem `uid`, aber gleichem Namen (R3) | gilt als dieselbe Kategorie; Eingriffe der Datei werden ihr zugeordnet *(Entwurf)* |
| Geräteangaben | Hier noch keine: aus der Datei übernommen. Sonst gewinnen die vorhandenen. Andere `enams_id` in der Datei: kein Zusammenführen (ADR-73); Pi-Version: 409 `station_mismatch`; Browser-Version: Angebot, die Datei als eigenen Datenbestand anzulegen. Datei ohne Geräteangaben: wird in den aktiven Datenbestand zusammengeführt (bestätigt 13.12.2026) |
| Zeilen in `change_log` | unbekannte `uid` übernommen, bekannte übersprungen |

**Neu anlegen unter neuer `uid`** *(Entwurf)*:

- Der Datensatz bekommt eine neue `uid`; Verweise in der Datei auf die alte `uid` (Eingriffe einer Kategorie, Zeilen in `change_log`) zeigen dann auf die neue.
- Es gelten alle Regeln wie beim Erfassen, z. B. keine Überschneidung von Einsätzen (G2) und genau eine Geräteangabe (G1). Verletzt ein Datensatz eine Regel, wird er nicht angelegt, mit ihm alles, was von ihm abhängt; die Ergebnisliste nennt den Grund.
- Die App schreibt eine Zeile `recreated_from_uid` mit der alten `uid` in `change_log`. Wird dieselbe Datei noch einmal zusammengeführt, gilt ein so angelegter Datensatz mit gleichem Inhalt als *gleich*; es entstehen keine Doppel.

Zusammenführen ist wiederholbar: Dieselbe Datei ein zweites Mal ergibt nur *gleich*. Alles, was die Regeln erfüllt, wird in einer Transaktion gespeichert.

**Gelöschte Eingriffe** (R13, Festlegung 13.12.2026): Eingriffe, deren `uid` hier eine Zeile `deleted` hat, gelten als *gelöscht* und werden mit ihren Zeilen in `change_log` übersprungen, auch wenn eine ältere Datei sie noch enthält. Zeilen `deleted` aus der Datei werden übernommen, wenn der Eingriff hier nicht vorhanden ist; ist er hier vorhanden, gewinnt er, und die Zeile wird übersprungen.

### 8.13 Versionierung und Schnittstellenvertrag

- App-Version: Browser-Version 0.3.1 (14.12.2026; 0.1.0 erste Umsetzung, 0.2.0 Umschalter Ortszeit/UTC, 0.2.1 Hinweis „Über diese App“, 0.3.0 Umfeld als feste Angaben des Einsatzes, 0.3.1 Startüberwachung) *(Entwurf)*; die Nummer dieses Dokuments ist davon unabhängig. Versionsregeln des Auswerteprojekts (2.2). Version in jeder Seite (Fußzeile) und in allen Exporten.
- Schemaversion in `schema_version`, in allen Exporten als `schema_version`: derzeit 2 (1 bis App 0.2.1, Umfeld mit Verlauf).
- Exportformate tragen eine eigene Kennung `name/N` (`enams-interventions/1`, `enams-logbook/1`, `enams-full/1`). Mit den englischen Bezeichnern beginnen alle Formate neu bei 1.
- **Vertrag** (Festlegung 13.12.2026), Einzelheiten in Anhang C:
  - Je Format ein JSON-Schema (Draft 2020-12) in [anhang/schemas/](anhang/schemas/); es ist verbindlich, die Beispiele sind es nicht.
  - `N` steigt nur bei inkompatiblen Änderungen (Feld entfernt, umbenannt, Typ oder Bedeutung geändert). Neue optionale Felder ändern `N` nicht; Empfänger ignorieren unbekannte Felder.
  - Die Auswertung prüft die Kennung und weist unbekannte `N` ab.
  - CSV-Format: Anhang C.

### 8.14 Tests

- Tests der App laufen gegen ein eigenes Testschema `enams_interventions_test` (lokale MariaDB, nie das Betriebsschema), ohne Netz. Katalog: Anhang D.
- Alle Beispiel-Exporte und erzeugten Exporte werden gegen die JSON-Schemata geprüft.
- Tests der Auswertung verwenden gespeicherte Exporte, nie das Gerät (3.3); ihr Katalog zur Bestätigungsregel steht in Anhang E.
- **Gemeinsame Testfälle** (Festlegung 13.12.2026): Der Testkatalog läuft gegen **beide** Umsetzungen, Pi-Version und Browser-Version. Dafür sind die Testfälle Daten, nicht Code *(Entwurf)*:
  - je Testfall ein Ausgangsstand (Gesamtexport `enams-full/1`), eine Folge von Operationen der API aus Anhang C und die erwarteten Antworten (Status, `code`) und Daten;
  - ein Läufer je Umsetzung: für die Pi-Version `pytest` gegen die App mit Testschema, für die Browser-Version ein Läufer, der die lokale API (5.4) in einem Browser aufruft, mit WebKit (wie Safari auf dem iPhone) und Chromium, z. B. über Playwright (nur Entwicklungswerkzeug, nicht zur Laufzeit);
  - jeder Testfall trägt, wofür er gilt: *beide*, *Pi* (Zugriff, Trigger, Rechte, Dienst, Sicherung, Uhrprüfung) oder *Browser* (dauerhafte Speicherung, Hinweis, Offline-Betrieb). Zuordnung: Anhang D.0.

### 8.15 Browser-Version (Variante C)

**Was gleich bleibt:** Seiten und Bedienung (8.10), Datenmodell mit `uid`, Versionszähler und Änderungsprotokoll, alle Regeln R1–R13 und G1–G14, Eingabe in Ortszeit mit UTC daneben, umschaltbar auf UTC (8.6), Exportformate mit ihren JSON-Schemata, Gesamtexport, Übernahme und Zusammenführen (8.12).

**Was anders ist:**

| Thema | Browser-Version |
| --- | --- |
| Speicher | IndexedDB im Browser; ein Objektspeicher je Tabelle *(Entwurf)* |
| Wer sieht die Daten | nur dieser Browser auf diesem Gerät. Typisch erfasst eine Person auf einem Gerät; mehrere Handys oder PCs führen ihre Daten über die Exportdatei zusammen (8.12.1) |
| Mehrere ENAMS-Geräte | ein **Datenbestand je ENAMS-Gerät** (ADR-73); siehe unten |
| Regeln | in JavaScript (`domain.js`) statt Trigger und Rechte; gleiche Fehlercodes |
| Gleichzeitigkeit | mehrere Fenster derselben App: IndexedDB-Transaktionen und Versionszähler (R11) |
| Zugriff | kein Netzzugriff auf die Daten; Zugriffsprüfung (8.7) entfällt |
| Uhr | nur die Uhr des Geräts; die Uhrprüfung (6.9) entfällt (RI-20) |
| Exporte für die Auswertung | nur als Datei |
| Löschen (R13) | dieselbe Regel, in einer IndexedDB-Transaktion |
| Sicherung | keine automatische; Gesamtexport von Hand |

**Mehrere Datenbestände** (Festlegung 13.12.2026, ADR-73): Wer Eingriffe für mehrere ENAMS-Geräte erfasst, hat in der Browser-Version je Gerät einen eigenen Datenbestand. Einzelheiten (bestätigt 13.12.2026):

- Jeder Datenbestand ist eine eigene IndexedDB-Datenbank mit eigenen Geräteangaben, Einsätzen, Kategorien und Eingriffen. Datenmodell, Regeln und Exportformate bleiben unverändert; Einsätze verschiedener Datenbestände dürfen sich überschneiden (G2).
- Der Kopf jeder Seite zeigt den aktiven Datenbestand mit ENAMS-ID und Gerätename, damit nicht versehentlich beim falschen Gerät erfasst wird. Gibt es nur einen, entfällt die Anzeige.
- „Mehr → Datenbestände“: umschalten, neu anlegen (leer), umbenennen ist nicht nötig (Name aus den Geräteangaben). Der zuletzt aktive Datenbestand bleibt beim nächsten Öffnen aktiv; das Erfassen bleibt so schnell wie mit einem.
- Exporte, Gesamtexport, Übernahme, Zusammenführen, Löschen und der Hinweis (siehe unten) gelten je Datenbestand. Die dauerhafte Speicherung gilt für alle zugleich.
- Einen Datenbestand entfernen: nur nach Gesamtexport und ausdrücklicher Rückfrage.
- Die Pi-Version hat immer genau einen Datenbestand: den des Geräts, auf dem sie läuft.

**Dauerhafte Speicherung** (Festlegung 13.12.2026): Bei jedem Aufruf fragt die App den Browser mit `navigator.storage.persist()` nach dauerhaftem Speicher, solange er nicht gewährt ist. Ohne diese Zusage darf der Browser die Daten bei Platzmangel löschen. Safari löscht außerdem Daten von Websites nach 7 Tagen ohne Nutzung, nicht aber die einer zum Home-Bildschirm hinzugefügten Web-App (RI-17). Fehlt die Schnittstelle (`navigator.storage` gibt es nur über HTTPS), gilt der Speicher als nicht dauerhaft; dann schützen nur die Installation auf dem Home-Bildschirm und der regelmäßige Export. Auf dem iPhone gewährt Safari die Zusage für die Web-App vom Home-Bildschirm über HTTPS; über `http://` fehlt die Schnittstelle (P-10).

**Deutlicher Hinweis** (Festlegung 13.12.2026): ein farbiges Band oben auf **jeder Seite**, nicht wegklickbar, mit dem Knopf „Jetzt exportieren“, sobald eine dieser Bedingungen gilt *(Schwellen: Entwurf)*:

| Bedingung | Text |
| --- | --- |
| Daten vorhanden, noch nie exportiert | „Deine Daten liegen nur in diesem Browser. Noch nie exportiert.“ |
| letzter Gesamtexport älter als 7 Tage und seitdem Änderungen (je Datenbestand) | „Letzter Export vor N Tagen. Seitdem M Änderungen.“; bei mehreren Datenbeständen mit Name |
| dauerhafte Speicherung nicht gewährt und Daten vorhanden (in einem Datenbestand) | „Der Browser kann diese Daten löschen. Bitte regelmäßig exportieren.“ |
| iPhone/iPad, nicht vom Home-Bildschirm gestartet | „Bitte zum Home-Bildschirm hinzufügen. Sonst löscht Safari die Daten nach 7 Tagen ohne Nutzung.“ |

Ohne diese Bedingungen steht unter „Mehr → Status“: Speicher dauerhaft ja/nein/nicht unterstützt, letzter Export, Anzahl der Änderungen seitdem, belegter Speicher (`navigator.storage.estimate()`). „Letzter Export“ ist der Zeitpunkt, zu dem die App den Gesamtexport zum Herunterladen angeboten hat; ob die Datei gespeichert wurde, kann sie nicht feststellen.

**Datenbestand entfernen:** Die App erlaubt es nur, wenn der Datenbestand leer ist oder der letzte Gesamtexport nach der letzten Änderung liegt; sonst bietet sie zuerst den Gesamtexport an (Fehlercode `export_required`, Anhang C.9). Danach fragt sie ausdrücklich nach.

**Datenschutz:** Die Daten verlassen den Browser nur als Exportdatei, die die Person selbst weitergibt. Eine Content-Security-Policy (`connect-src 'self'`) verhindert, dass die Seite Daten an andere Server sendet. Der Webserver sieht nur, dass die App-Dateien geladen werden (IP-Adresse, Zeitpunkt).

---

## 9. Architekturentscheidungen

**Status:** *festgelegt* = ausdrücklich abgestimmt (mit Datum) · *Entwurf* = im Entwurf getroffen, nicht eigens abgestimmt · *aufgehoben*. Festlegungen trifft der Entwickler der Auswertung (2.2).

| Nr. | Datum | Status | Entscheidung | Begründung | Verworfene Alternative |
| --- | --- | --- | --- | --- | --- |
| ADR-01 | 05.12.2026 (AUFTRAG) | festgelegt | Das Gerätebuch bekommt **kein Feld für die PV-Ausrichtung** | Vorgabe der Auswertung | – |
| ADR-02 | 07.12.2026 | festgelegt | Jeder Eingriff hat Zeitpunkt, Beschreibung und genau eine Kategorie; eine Kategorie wird ausgewählt oder beim Erfassen neu angelegt | Auswertung prüft Eingriffe je Kategorie (Anhang E) | – |
| ADR-03 | 07.12.2026 | festgelegt | Zugriff **nur im lokalen Netz**; mehrere Personen können eintragen | nicht dokumentiert | Zugriff aus dem Internet |
| ADR-04 | 07.12.2026 | festgelegt | Zielgerät **ENAMS 2.0**, die App läuft auf dessen Raspberry Pi | nicht dokumentiert | – |
| ADR-05 | 08.12.2026 | festgelegt | Speicherung in der **vorhandenen MariaDB** des Geräts | nicht dokumentiert | SQLite (Entwurf 0.1) |
| ADR-06 | 08.12.2026 | festgelegt | Das **Gerätebuch wird Teil der Web-App**; ein separates Dokument entfällt | UTC, Nachvollziehbarkeit (8.3.1); bis 0.33 auch Werte mit Verlauf statt neuer Einsätze (aufgehoben durch ADR-77) | Tabelle `ENAMS_Gerätebuch.ods` |
| ADR-07 | 08.12.2026 | festgelegt | Optionales Feld **Schaltung** (ein, aus, undefiniert; Standard undefiniert), beschreibt die Handlung, nicht die Wirkung. Die Verknüpfung „kehrt um“ **entfällt**; Paare werden abgeleitet. Die Bestätigung eines Störbilds hängt **nicht von vollständigen Paaren** ab | Das Gegenereignis lässt sich oft nicht zeitgenau protokollieren | Verweis „kehrt um“; kein Feld ein/aus (beide 07.12.2026) |
| ADR-08 | 08.12.2026 | festgelegt | Das Feld **Unterschrift entfällt ersatzlos**; keine Bestätigung in der App | nicht dokumentiert | Bestätigung statt Unterschrift (Entwurf 0.4) |
| ADR-09 | 08.12.2026 | festgelegt | **Geräteangaben** (ENAMS-ID, Gerätename, S/N) werden **separat gepflegt**, ohne Verlauf | ändern sich praktisch nie | – |
| ADR-10 | 08.12.2026 | festgelegt | **Wallbox, Wärmepumpe, Batteriespeicher** und **Powerline-Adapter (dLAN)** kommen als Felder ins Gerätebuch | Kontext für den Bericht (8.3.3) | – |
| ADR-11 | 08.12.2026 | festgelegt | Bei jedem Einsatz wird abgefragt, ob seine Daten an den **zentralen Server übertragen werden dürfen** | Datenschutz | – |
| ADR-12 | 08.12.2026 | festgelegt | **Zugang ohne Passwort** bleibt, auch wenn Gäste dasselbe Netz nutzen | einfache Bedienung; Risiko akzeptiert (ADR-44) | Passwort oder Anmeldung |
| ADR-13 | 08.12.2026 | festgelegt | Die App ist **responsive** und unterstützt die **Eingabe am Handy** | Qualitätsziel 1 | – |
| ADR-14 | 08.12.2026 | festgelegt | Wird ein **neuer Einsatz angelegt, während der vorherige noch läuft**, wird der vorherige **nach Rückfrage beendet** | einfachere Bedienung beim Standortwechsel | Abweisen der Eingabe (bis 0.11) |
| ADR-15 | 08.12.2026 | festgelegt | Die **farbliche Gestaltung** lehnt sich an den **Deutschen Amateur-Radio-Club e.V.** an | nicht dokumentiert | – |
| ADR-16 | 08.12.2026 | festgelegt | Im Formular steht die **Kategorie unter der Beschreibung**; ein **Hinweistext** erklärt, warum gleiche Vermutungen eine gemeinsame Kategorie brauchen | Qualität der Kategorien trägt die Auswertung (8.10.3) | – |
| ADR-17 | 08.12.2026 | festgelegt | **Koordinaten werden bei der Eingabe auf 0,1° gerundet**; auch die Datenbank kennt keine genauere Position als der Bericht | Datensparsamkeit; Bericht zeigt 0,1° (ARCH 4d) | genaue Speicherung, Rundung erst im Bericht |
| ADR-18 | 10.12.2026 | festgelegt | **Keine Personen im Datenmodell:** Es wird nicht gespeichert, wer etwas eingetragen, korrigiert oder storniert hat | Datensparsamkeit | Festhalten, wer eingetragen hat (07.12.2026); Tabelle `person` (bis 0.13) |
| ADR-19 | 10.12.2026 | festgelegt | **Kein Datenschutzhinweis** in der App; nur bei **Kategorie** und **Beschreibung** der Hinweis, **keine personenbezogenen Daten** einzugeben | Daten lassen sich nicht zu einer einzelnen Person zurückverfolgen (Einschätzung 13.12.2026) | Datenschutzhinweis mit Geräteeigentümer als Verantwortlichem (0.12–0.13) |
| ADR-20 | 10.12.2026 | **aufgehoben** 13.12.2026 | Der Verantwortliche eines Einsatzes bleibt im Datenmodell | – | ersetzt durch ADR-31 |
| ADR-21 | – | Entwurf | **Eigenes Schema** statt Tabellen im ENAMS-Schema | Updates der ENAMS-Software können es nicht beschädigen; Rechte sauber trennbar | Tabellen im ENAMS-Schema (mit ENAMS-Projektteam zu klären, OP-3) |
| ADR-22 | – | Entwurf | Python 3.11, Flask, Waitress, PyMySQL aus dem Debian-Archiv | wie die Auswertung; klein; reines Python; Installation über `apt` | – |
| ADR-23 | – | aufgehoben (ADR-69) | Serverseitig erzeugtes HTML und SVG, wenig JavaScript ohne Framework | läuft offline, kein CDN, keine Build-Kette | – |
| ADR-24 | – | Entwurf | Zeiten als `DATETIME` in UTC, nur die App setzt Zeiten | `TIMESTAMP` wird mit der Sitzungszeitzone umgerechnet | `TIMESTAMP`, `NOW()` in SQL |
| ADR-25 | – | Entwurf | Kein Löschen einzelner Datensätze (Ausnahme ADR-56); Storno und Änderungsprotokoll; Unveränderlichkeit per Rechte und Trigger | Nachvollziehbarkeit | – |
| ADR-26 | – | **aufgehoben** 14.12.2026 | Einsatzfelder als Feldkatalog (`site_field`/`site_value`) mit Gültigkeit ab Zeitpunkt | neues Feld ohne Schemaänderung; Bericht liest damals gültige Werte | ersetzt durch ADR-77 |
| ADR-27 | – | Entwurf | Die Auswertung liest nur die Exporte, **nie direkt** die Datenbank | Rohdaten-ZIP vollständig, Tests ohne Gerät | direkter Datenbankzugriff |
| ADR-28 | – | Entwurf | Übernahme des ODS-Gerätebuchs einmalig über die Oberfläche | nur drei Angaben und ein Einsatz; Import bräuchte eine ODS-Bibliothek | Importskript |
| ADR-29 | – | Entwurf | Variante A (Apache-Proxy, systemd) empfohlen; Variante B ohne Root als Ausweg | automatischer Neustart, eigener Systembenutzer | – (Bedarf an B: OP-23) |
| ADR-30 | 13.12.2026 | festgelegt | **Datenmodell englisch, Anzeigetexte deutsch** (2.3) | Rollout auf alle Stationen; einheitliche Bezeichner im Code | deutsche Bezeichner (bis 0.15) |
| ADR-31 | 13.12.2026 | festgelegt | Das Feld **Verantwortlicher eines Einsatzes entfällt** | Datensparsamkeit; keine Angaben zu Personen | Feld `verantwortlich` (bis 0.15) |
| ADR-32 | 13.12.2026 | festgelegt | Clients im eigenen Netz werden nicht gesperrt: Zugriff aus allen **direkt angeschlossenen Netzen** (IPv4, IPv6) und von **127.0.0.1/::1**; Prüfung in der App (8.7) | globale IPv6-Präfixe sind nicht fest | feste Liste privater Bereiche in Apache (bis 0.15, sperrte globale IPv6-Adressen) |
| ADR-33 | 13.12.2026 | festgelegt | **`uid` (UUID) als Primärschlüssel** aller Datensätze; die App **nimmt die `uid` vom Client an** (R10) | Übernahme zwischen Geräten, Idempotenz bei Wiederholung | fortlaufende `id` (bis 0.15) |
| ADR-34 | 13.12.2026 | festgelegt | Gleichzeitige Zugriffe mit **geringem Aufwand** lösen: ein Arbeits-Thread, Versionszähler bei Korrekturen (8.8) | Gleichzeitigkeit sehr selten | Sperren je Datensatz, Warteschlangen |
| ADR-35 | 13.12.2026 | festgelegt | **Eingriffe ohne Einsatz** sind erlaubt und erhalten **keine Übertragungsfreigabe** (R12) | – | – |
| ADR-36 | 13.12.2026 | festgelegt | **Eingabe in Ortszeit, Speicherung in UTC, UTC gleichzeitig angezeigt** (8.6) | Fehler von 1–2 h bei UTC-Eingabe durch Laien | Eingabe in UTC (bis 0.15) |
| ADR-37 | 13.12.2026 | festgelegt | Eine Korrektur des Einsatzzeitraums **ändert keine Eingriffe** (G14) | – | – |
| ADR-38 | 13.12.2026 | festgelegt | **Gesamtexport und späterer Import** für Gerätetausch und Neuaufspielen (8.12) | – | – |
| ADR-39 | 13.12.2026 | festgelegt | Stationen haben **nicht immer Internet**; die App **warnt bei Abweichung von Browser- und Serveruhr** | RTC mit Batterie hält die Zeit | Warnung bei fehlendem NTP |
| ADR-40 | 13.12.2026 | festgelegt | Bei Datenbankausfall oder Verbindungsverlust bekommt der Nutzer eine **Warnung** (8.11) | – | – |
| ADR-41 | 13.12.2026 | festgelegt | **Formaler Exportvertrag:** JSON-Schema, Kompatibilitätsregeln, CSV-Format (8.13) | stabile Schnittstelle zur Auswertung | – |
| ADR-42 | 13.12.2026 | festgelegt | Korrekturen brauchen **keinen Grund** | einfache Bedienung | Pflichtfeld Grund |
| ADR-43 | 13.12.2026 | festgelegt | **Kein messbares Ressourcenbudget** für den Dienst | – | `MemoryMax`, `CPUQuota` |
| ADR-44 | 13.12.2026 | festgelegt | Lesen und Ändern durch Gäste im lokalen Netz ist ein **akzeptiertes Risiko** | – | Anmeldung |
| ADR-45 | 13.12.2026 | festgelegt | **Langfristig Ausrollung auf alle ENAMS-Stationen** | – | – |
| ADR-46 | 13.12.2026 | festgelegt | Kategorien umbenennen oder zusammenführen **später** (OP-5) | – | – |
| ADR-47 | – | Entwurf | `change_set_uid` fasst die Zeilen einer Korrektur zusammen; auch Stornos stehen im Änderungsprotokoll (R7) | eine Korrektur als Ganzes anzeigbar | Gruppierung über den Zeitpunkt |
| ADR-48 | – | Entwurf | Tägliche Sicherung als **Gesamtexport** statt `mariadb-dump` (8.12) | ein Format für Sicherung und Übernahme; keine Dump-Rechte nötig | `mariadb-dump` (bis 0.15) |
| ADR-49 | 13.12.2026 | festgelegt (folgt aus ADR-69) | Ortszeit rechnet der **Browser** um, bei Eingabe und Anzeige; der Server kennt nur UTC (8.6) | die angezeigte UTC-Zeit ist die gespeicherte | Umrechnung im Server |
| ADR-50 | 13.12.2026 | festgelegt (folgt aus ADR-69) | Formulare werden **per JavaScript gesendet**; Eingaben bleiben bei Fehlern stehen (8.11) | Warnung statt Fehlerseite des Browsers | klassischer Formularversand |
| ADR-51 | – | **aufgehoben** 14.12.2026 | Bei Korrektur des Einsatzbeginns **verschiebt die App die Startwerte** (G13) | sonst müssten alle Werte von Hand neu erfasst werden | entfällt mit ADR-77 |
| ADR-52 | 13.12.2026 | festgelegt | **Reines Datum** gilt in UTC: Beginn 00:00:00 UTC, Ende 23:59:59 UTC des Tages (G6) | Kalendertage unabhängig von Zeitzone und Zeitumstellung; Gerätebuch-Daten bedeuten an jeder Station dasselbe | 00:00 Ortszeit (0.16) |
| ADR-53 | 13.12.2026 | festgelegt | Reine Daten werden im Gerätebuch als Datum mit „UTC“ angezeigt, nicht in Ortszeit (8.6) | sonst verschiebt die Anzeige das Datum | Anzeige in Ortszeit wie alle Zeiten |
| ADR-54 | 13.12.2026 | festgelegt | **Rollen:** Der Verantwortliche der lokalen Messstelle ist Besitzer auf Zeit und gibt die Freigabe für seine lokalen Daten; der Stationsbetreiber ist Eigentümer, entscheidet über Standort und Zeitraum der Einsätze und über die Daten außerhalb der Einsätze (1.3) | Freigabe liegt bei dem, dessen Umgebung die Daten beschreiben | – |
| ADR-55 | 13.12.2026 | festgelegt | Die Freigabe gilt **nur für den zentralen ENAMS-Server** (8.3.2) | – | Freigabe auch gegenüber Stationsbetreiber und nächster Messstelle |
| ADR-56 | 13.12.2026 | festgelegt | Die **Eingriffe eines Einsatzes lassen sich löschen** (R13), **jederzeit**, auch bei laufendem Einsatz; Sicherungen dürfen sie noch 30 Tage enthalten | Daten einer Messstelle müssen nicht auf dem Gerät bleiben | nur Löschen durch den Administrator |
| ADR-57 | 13.12.2026 | festgelegt | Löschen über eine Prozedur mit den Rechten des Administrators; mit bestätigter Anzahl; Protokollzeilen ohne Inhalte: Anzahl beim Einsatz, `uid` je gelöschtem Eingriff (OP-36) (6.13, Anhang A.4) | App-Benutzer behält kein `DELETE`; Löschen ist eng begrenzt und nachweisbar | `DELETE`-Recht mit Trigger; Löschen auch der Sicherungen |
| ADR-58 | 13.12.2026 | festgelegt | **Export der Eingriffe je Einsatz** über `deployment_uid`; ebenso Gerätebuch-Export je Einsatz mit Standort, Einordnung und den übrigen Angaben zum Umfeld (6.8) | Bericht zu einem einzelnen Einsatz braucht Standort und Einordnung | Zeitraum von Hand eingeben |
| ADR-59 | 13.12.2026 | festgelegt | Die 10 min sind der **Messraster**, den die Auswertung aus den Messdaten bestimmt; die **Exporte der App gehören ins Rohdaten-ZIP** (3.3) | – | – |
| ADR-60 | 13.12.2026 | festgelegt | Zusammenhang zweier Eingriffe einer Kategorie wird wahrscheinlicher mit mehr und besser passenden Ereignissen; `undefined` ohne Richtung; fehlende Gegenereignisse kein Gegenbeweis (8.1.2, Anhang E) | Gegenereignisse lassen sich oft nicht protokollieren | vollständige Paare verlangen |
| ADR-61 | 13.12.2026 | festgelegt | **Browser-Version (Variante C)** als installierbare Web-App mit Speicherung im Browser; Zweck: Prototyp, Übergang, Rückfallebene ohne Pi-Version, einfaches Erfassen zwischendurch (7.5, 8.15) | Betrieb ohne Administrator; schneller Einstieg an Stationen | nur Pi-Version |
| ADR-62 | 13.12.2026 | festgelegt | Browser-Version fragt **bei jedem Aufruf nach dauerhafter Speicherung** und zeigt einen **deutlichen Hinweis**, solange Daten gefährdet sind (8.15) | Daten liegen nur im Browser | – |
| ADR-63 | 13.12.2026 | festgelegt | **Zusammenführen** über `uid`: der vorhandene Datensatz gewinnt; Hinweis auf verlorene Daten; Frage, ob abweichende unter neuer `uid` neu angelegt werden (8.12.1) | mehrere Geräte, Übergang zur Pi-Version | Datei gewinnt; Felder mischen |
| ADR-64 | 13.12.2026 | festgelegt | Der **Testkatalog läuft gegen beide Umsetzungen** (8.14) | Regeln gibt es zweimal | getrennte Testkataloge |
| ADR-65 | 13.12.2026 | festgelegt | **iPhones** müssen unterstützt werden, auch von der Browser-Version (2.2) | – | – |
| ADR-66 | – | Entwurf | Browser-Version in reinem JavaScript ohne Framework und ohne Build-Kette; Speicher IndexedDB; Offline über Service Worker (5.4) | wie Pi-Version ohne Build-Kette; IndexedDB mit Transaktionen | `localStorage` wie im Klick-Prototyp |
| ADR-67 | – | Entwurf | Die Browser-Version bietet intern eine **lokale API** mit denselben Operationen und Fehlercodes wie Anhang C (5.4) | Grundlage der gemeinsamen Testfälle; Grundlage der einen Oberfläche (ADR-69) | Oberfläche greift direkt auf IndexedDB zu |
| ADR-68 | – | Entwurf | Einzelheiten des Zusammenführens: Kategorien nach Namen, Datei ohne Geräteangaben wird zusammengeführt, Regeln beim Neuanlegen, `recreated_from_uid` gegen Doppel (8.12.1) | wiederholbares Zusammenführen ohne Doppel | – |
| ADR-69 | 13.12.2026 | festgelegt | **Eine Oberfläche für alle Varianten** in JavaScript; sie spricht je nach `variant.json` die HTTP-API des Pi oder die lokale API an (5.4) | nur die Regeln gibt es zweimal | serverseitig erzeugte Seiten (ADR-23) |
| ADR-70 | 13.12.2026 | festgelegt | Einsätze **desselben Geräts** überschneiden sich nicht; Einsätze verschiedener Geräte dürfen es (G2) | – | – |
| ADR-71 | 13.12.2026 | festgelegt | Die App startet **ohne Vorbelegung**; Beispiel- und Startdaten nur als Testdaten (8.10) | – | Startdaten mitliefern |
| ADR-72 | 13.12.2026 | festgelegt | Gelöschte Eingriffe hinterlassen je eine Zeile `deleted` mit ihrer `uid`, ohne Inhalte; das Zusammenführen überspringt sie (R13, 8.12.1) | Löschen bleibt beim Zusammenführen wirksam | nur Anzahl speichern |
| ADR-73 | 13.12.2026 | festgelegt | **Ein Datenbestand je ENAMS-Gerät;** die Browser-Version kann mehrere halten und zwischen ihnen umschalten; Dateien einer anderen Station werden nicht zusammengeführt, sondern als eigener Datenbestand angelegt (Browser) bzw. abgewiesen (Pi) (8.12.1, 8.15) | Datenmodell, Exporte und Pi-Version unverändert; Erfassen bleibt schnell | Verweis auf das Gerät in Einsatz und Eingriff, Gerät beim Erfassen wählen |
| ADR-74 | 13.12.2026 | festgelegt | Die Browser-Version wird unter **`https://enams-log.da1ee.de`** ausgeliefert (7.5) | HTTPS für Installation, Offline-Betrieb und dauerhafte Speicherung | Server des ENAMS-Projektteams, GitHub Pages, Pi mit Zertifikat |
| ADR-75 | 13.12.2026 | **aufgehoben** 14.12.2026 | Einsatz stornieren mit `"with_values": true`: Werte und Einsatz in einer Transaktion (G9, Anhang C) | ein Schritt in der Oberfläche statt jeden Wert einzeln zu stornieren | entfällt mit ADR-77; das Feld wird ignoriert |
| ADR-76 | 13.12.2026 | festgelegt | **Umschalter Ortszeit \| UTC** für Eingabe und Anzeige im Kopf jeder Seite; Standard Ortszeit; die andere Zeit steht daneben; Einstellung je Gerät (8.6) | wer in UTC denkt oder mit der Auswertung (UTC) vergleicht, gibt direkt in UTC ein; Laien bleiben bei Ortszeit (ADR-36) | nur Ortszeit (ADR-36 allein); Einstellung je Datenbestand |
| ADR-77 | 14.12.2026 | festgelegt | **Umfeld als feste Angaben des Einsatzes:** Einordnung, Solaranlage, Wallbox, Wärmepumpe, Batteriespeicher und Powerline-Adapter sind Spalten von `deployment` und lassen sich innerhalb eines Einsatzes nicht ändern; ändert sich das Umfeld, beginnt ein neuer Einsatz; Fehler werden korrigiert (G8, 6.6). Feldkatalog, `site_value` und die Regeln G5, G9, G10, G13 entfallen; Exportformate bleiben `/1` (8.3.2, Anhang G) | einfacheres Datenmodell und weniger Regeln, Trigger und Bedienschritte; ein Einsatz entspricht wieder einer Zeile der bisherigen Vorlage; Formate `/1` sind erst seit 0.2.1 festgelegt und noch nicht ausgewertet | Feldkatalog mit Verlauf (ADR-26); Feldkatalog mit einem Wert je Einsatz; Formatkennung `/2` |

**Aufgehoben:**

| Datum | Festlegung | ersetzt durch |
| --- | --- | --- |
| 07.12.2026 | Optionaler Verweis „kehrt um“ auf einen früheren Eingriff derselben Kategorie | Feld Schaltung; Paare werden abgeleitet (8.1.2); bestätigt 08.12.2026 |
| 07.12.2026 | Kein Feld ein/aus | Feld Schaltung (08.12.2026) |
| 07.12.2026 | Wer eingetragen hat, wird festgehalten | keine Personen im Datenmodell (10.12.2026) |
| 08.12.2026 | Die App enthält einen Datenschutzhinweis | entfällt; nur Hinweis bei Kategorie und Beschreibung (10.12.2026) |
| 08.12.2026 | Verantwortlicher im Datenschutzhinweis ist der Geräteeigentümer; Stationsangaben aus den Geräteangaben | entfällt mit dem Datenschutzhinweis; keine Felder für Eigentümer und Kontakt (10.12.2026) |
| 10.12.2026 | Der Verantwortliche eines Einsatzes bleibt im Datenmodell | Feld entfällt (13.12.2026) |

---

## 10. Qualitätsanforderungen

### 10.1 Qualitätsbaum

- **Bedienbarkeit** (Priorität 1) – QS-8, QS-13, QS-14
- **Rückwirkungsfreiheit** – QS-1
- **Zuverlässigkeit** – Verfügbarkeit QS-2 · Integrität QS-3, QS-4 · Nachvollziehbarkeit QS-5 · Gleichzeitigkeit QS-9, QS-15 · Übernahme QS-16
- **Zeitliche Korrektheit** – QS-6, QS-7
- **Datensparsamkeit** – QS-10, QS-11
- **Interoperabilität** – QS-12

### 10.2 Qualitätsszenarien *(Entwurf)*

| Nr. | Auslöser | Erwartete Reaktion |
| --- | --- | --- |
| QS-1 | Installation und Betrieb der App | Messungen lückenlos; ENAMS-Dienste und ihr Datenbankschema unberührt |
| QS-2 | Neustart des Pi | Dienst läuft selbstständig wieder (Variante A) |
| QS-3 | App-Benutzer versucht `DELETE` | abgewiesen (Rechte) |
| QS-4 | Änderung an storniertem Eingriff oder an `recorded_utc` | abgewiesen (Trigger) |
| QS-5 | Korrektur eines Eingriffs | je geändertem Feld eine `change_log`-Zeile, alle mit derselben `change_set_uid` |
| QS-6 | Systemzeitzone `Europe/Berlin`, Server-`time_zone` abweichend | gespeicherte und exportierte Zeiten UTC |
| QS-7 | Browseruhr weicht ≥ 60 s ab | Warnung auf der Seite; fehlendes NTP allein löst keine Warnung aus |
| QS-8 | Erfassung am Handy mit 360 px Breite | Formular ohne Querscrollen, Tippflächen ≥ 44 px, kein Zoom unter iOS |
| QS-9 | Handy und PC erfassen gleichzeitig; zwei gleichzeitige Anlagen derselben Kategorie | beide Einträge in der Liste; genau eine Kategorie |
| QS-10 | Eingabe Breitengrad `50,123` | gespeichert und angezeigt 50.1; `50.123` weder in Antwort, Änderungsprotokoll noch Log |
| QS-11 | Einsatz mit Freigabe „nein“; Eingriff außerhalb eines Einsatzes | Export kennzeichnet beide mit `central_transfer_allowed = false`; Komponenten mit zentraler Übertragung lassen sie aus |
| QS-12 | Auswertung liest beide Exporte | Exporte erfüllen ihr JSON-Schema; Auswertung liest sie; Prüfsummen im Protokoll |
| QS-13 | Eingabe 15:30 Ortszeit im Winter (Browser `Europe/Berlin`) | neben dem Feld „= 14:30 UTC“; gespeichert `…T14:30:00Z` |
| QS-14 | WLAN bricht beim Speichern ab | Warnung, Eingaben bleiben; erneutes Senden legt genau einen Eingriff an |
| QS-15 | Zwei Personen korrigieren denselben Eingriff | die zweite erhält eine Warnung, nichts wird überschrieben |
| QS-17 | Eingriffe eines Einsatzes löschen | danach kein Eingriff und keine `change_log`-Zeile eines Eingriffs aus dem Zeitraum; eine Zeile `interventions_deleted` mit der Anzahl; Eingriffe außerhalb des Zeitraums unverändert; direktes `DELETE` weiter abgewiesen |
| QS-18 | iPhone: Browser-Version vom Home-Bildschirm im Flugmodus starten, Eingriff erfassen, App schließen und neu öffnen | App startet offline; Eingriff vorhanden; UTC-Anzeige neben der Eingabe |
| QS-19 | Gesamtexporte zweier Browser mit teils gleichen, teils abweichenden Datensätzen zusammenführen | neue übernommen, gleiche übersprungen, abweichende gemeldet; nach Wahl „neu anlegen“ unter neuer `uid` vorhanden; zweiter Lauf ergibt nur *gleich* |
| QS-20 | Browser-Version mit zwei Datenbeständen (Station 332 und 400), Einsätze überschneiden sich zeitlich | beide gespeichert; Kopf zeigt den aktiven; Exporte enthalten nur die Daten ihres Datenbestands |
| QS-16 | Gesamtexport von Gerät 1 in leeres Gerät 2 übernehmen | Gesamtexport von Gerät 2 enthält dieselben Datensätze mit denselben `uid`s |

### 10.3 Abnahme

- Dienst läuft nach Neustart des Pi selbstständig; Messbetrieb unverändert (Messungen lückenlos im Zeitraum der Installation; ENAMS-Dienste und ihr Datenbankschema unberührt).
- Handy (über IPv4 und IPv6) und PC erfassen gleichzeitig im lokalen Netz; beide Einträge erscheinen in der Liste.
- Nach der Installation bzw. dem ersten Aufruf enthält die App keine Daten.
- In einem Testsystem mit den Startdaten der Station 332 als Testdaten zeigt „Kategorie über Tage“ u. a. „Hausstrom“ am 07.12. von 16:36 bis 17:16 UTC als ausgeschaltet und für „Auto Ladekabel“ zwischen 06.12. 11:51 und 08.12. 16:51 UTC den Hinweis „Gegenereignis nicht protokolliert“.
- Gerätebuch aus `ENAMS_Gerätebuch.ods` übernommen (8.3.4); das Gerätebuch zeigt ENAMS-ID 332, Franken 2, S/N 35 und den Einsatz Bayreuth, DE, residential, Solaranlage ja und je eine Angabe für Wallbox, Wärmepumpe, Batteriespeicher und Powerline-Adapter; kein Verantwortlicher.
- Beide Exporte erfüllen ihr JSON-Schema und lassen sich von der Auswertung einlesen; das Rohdaten-ZIP enthält sie.
- `SELECT latitude_deg, longitude_deg FROM deployment` liefert nur Werte mit einer Nachkommastelle; Freigabe der Übertragung für den Einsatz Bayreuth gesetzt.
- Gesamtexport lässt sich in ein leeres Testsystem übernehmen (QS-16).
- Alle Tests aus Anhang D und Anhang E grün.

---

## 11. Risiken, Lücken und offene Punkte

### 11.1 Risiken

| Nr. | Risiko | Auswirkung | Maßnahme | Status |
| --- | --- | --- | --- | --- |
| RI-1 | Feste Liste privater Adressbereiche sperrt globale IPv6-Adressen | Handys im eigenen Netz abgewiesen | Zugriffsprüfung über direkt angeschlossene Netze (8.7) | behoben in 0.16 |
| RI-2 | Zeiteingabe in UTC durch Laien | Fehler von 1–2 h, keine Treffer | Eingabe in Ortszeit, UTC daneben (8.6) | behoben in 0.16 |
| RI-3 | Jeder im lokalen Netz kann lesen, korrigieren und stornieren; wer es war, ist nicht feststellbar | unbemerkte Verfälschung | – | akzeptiert (ADR-44) |
| RI-4 | Datenverlust durch SSD-Defekt oder Neuaufspielen des Images | Verlust aller Einträge | tägliche Sicherung, Gesamtexport auf PC (8.12) | gemindert; Kopie außerhalb des Geräts offen (OP-6) |
| RI-5 | Prüfung auf Überschneidung bei gleichzeitigen Transaktionen | überlappende Einsätze | ein Arbeits-Thread (8.8) | behoben in 0.16 |
| RI-6 | Gleichzeitige Korrekturen desselben Datensatzes | stilles Überschreiben | Versionszähler (8.8) | behoben in 0.16 |
| RI-7 | Doppeltes Absenden oder wiederholter Import | doppelte Eingriffe | `uid` vom Client, R10 | behoben in 0.16 |
| RI-8 | Uneinheitliche Kategorien für denselben Verbraucher | keine Kategorie erreicht die Schwellen der Auswertung | Hinweistext und ähnliche Namen (8.10) | akzeptiert bis OP-5 |
| RI-9 | Angaben zu Personen (Rufzeichen des Verantwortlichen) zusammen mit Standort und Eingriffen | Daten einer Person zuordenbar | Feld entfällt (ADR-31) | erledigt |
| RI-10 | Anlegen von Triggern bei aktivem Binärlog braucht erweiterte Rechte | Installation scheitert | am Gerät prüfen (P-2) | offen |
| RI-11 | MariaDB lauscht auf `0.0.0.0:3306` | Angriffsfläche im lokalen Netz (betrifft ENAMS-Software) | Hinweis an das ENAMS-Projektteam (OP-7) | offen |
| RI-12 | Falsch eingestellte Zeitzone im Handy (Uhr selbst richtig) | Eingabe wird falsch umgerechnet; die Uhrprüfung erkennt das nicht | UTC-Zeit neben jeder Eingabe; Zeitzone der Anzeige unter „Mehr → Status“; Umschalter auf UTC (ADR-76) | akzeptiert *(Entwurf)* |
| RI-13 | Englische Feldschlüssel und neue Exportformate | Auswertung (Helfer `eingriffe`, `solar`, Gerätebuch-Leser) liest die Exporte nicht mehr | Anpassung der Auswertung (Anhang E) | offen |
| RI-14 | Ein Arbeits-Thread: lange Anfragen (Gesamtexport, Übernahme) halten andere kurz auf | kurze Wartezeit | Datenmenge klein | akzeptiert *(Entwurf)* |
| RI-15 | Hängt der Pi direkt in einem fremden Netz (z. B. Gäste-WLAN eines Vereins), gelten alle dortigen Teilnehmer als lokal | Zugriff durch Fremde | wie RI-3 | akzeptiert *(Entwurf)* |
| RI-16 | Browser-Version: Browserdaten werden gelöscht (von Hand, bei Platzmangel, durch Safari) | Verlust aller nicht exportierten Einträge | dauerhafte Speicherung anfragen, deutlicher Hinweis, Gesamtexport (8.15) | gemindert |
| RI-17 | iPhone: In Safari Erfasstes ist in der installierten Web-App nicht sichtbar (getrennter Speicher); Safari löscht Daten nach 7 Tagen ohne Nutzung | Daten scheinbar weg oder tatsächlich verloren | „Zuerst installieren, dann erfassen“ (7.5); Hinweis, wenn nicht vom Home-Bildschirm gestartet | gemindert |
| RI-18 | Regeln zweimal umgesetzt (Python, JavaScript) | Pi- und Browser-Version verhalten sich verschieden | gemeinsame Testfälle (8.14) | gemindert |
| RI-19 | Gelöschte Eingriffe kommen über das Zusammenführen einer älteren Datei zurück | Löschen wirkungslos | Zeile `deleted` je gelöschtem Eingriff; Zusammenführen überspringt sie (8.12.1) | behoben in 0.26 |
| RI-20 | Browser-Version ohne Uhrprüfung | falsche Zeitpunkte bei falsch gehender Geräteuhr | Handyuhren stellen sich meist selbst; UTC neben jeder Eingabe | akzeptiert *(Entwurf)* |

### 11.2 Lücken im Entwurf und technische Schulden

| Nr. | Lücke | Status |
| --- | --- | --- |
| TS-1 | Trigger für Einsätze und Werte fehlten | erledigt (Anhang A.4) |
| TS-2 | Änderungsprotokoll ohne Gruppierung, Bezug über interne `id` | erledigt (`change_set_uid`, `record_uid`); Grund nicht nötig (ADR-42) |
| TS-3 | Sicherung nicht beschrieben, Variante B ohne Sicherung, kein Ablauf zur Wiederherstellung | erledigt (8.12, 7.2, 7.3) |
| TS-4 | Variante B: kein automatischer Neustart nach Absturz | offen (OP-23) |
| TS-5 | Freigabe für Eingriffe ohne Einsatz undefiniert; Eingriffs-Export ohne Freigabe | erledigt (R12, Anhang C) |
| TS-6 | Korrektur des Einsatzzeitraums nicht geregelt | erledigt (G14; G13 entfällt mit ADR-77) |
| TS-7 | Konzept für Logging und Überwachung | Warnungen festgelegt; Logging *(Entwurf)* (8.11, OP-24) |
| TS-8 | `0001_init.sql` legt den Datenbankbenutzer an, der je Variante verschieden ist (`interventions` mit `unix_socket` bzw. `interventions_app` mit Passwort); Parametrisierung offen | offen |
| TS-9 | Verhalten der App bei einem Schema, das neuer ist als erwartet | offen (OP-22) |
| TS-10 | Kategorien umbenennen oder zusammenführen nicht möglich | aufgeschoben (OP-5) |

### 11.3 Offene Punkte

**Offen, zurückgestellt am 13.12.2026**

Die folgenden Punkte bleiben offen, werden aber vorerst nicht weiter bearbeitet (Festlegung 13.12.2026).

| Nr. | Frage |
| --- | --- |
| OP-1 | **Administrator:** Wer hat Root- und MariaDB-Root-Rechte auf dem Gerät (ENAMS-Projektteam)? Führt er `install.sh` aus (Variante A) oder legt er nur Schema und Benutzer an (Variante B)? Wer spielt Updates ein? |
| OP-2 | **Apache:** Darf die Konfiguration ergänzt werden? Sind `proxy`/`proxy_http`/`headers` verfügbar? Was liefert Apache heute außer der Startseite? |
| OP-3 | **Schema und Übertragungsweg nach Baunatal:** Die Freigabe je Einsatz ist festgelegt (8.3.2), der Weg nicht: eigener Upload der App oder Mitnahme durch den vorhandenen ENAMS-Upload? Eigenes Schema (Entwurf) oder Tabellen im Schema der ENAMS-Software? Beides mit dem ENAMS-Projektteam klären. |
| OP-4 | **Gerätebuch:** Bedarf an einem Freitext-Logbuch? |
| OP-5 | **Kategorien umbenennen oder zusammenführen:** später (ADR-46); bis dahin Hinweis bei ähnlichen Namen. |
| OP-6 | **Sicherung außerhalb des Geräts:** Ziel offen; bis dahin Gesamtexport auf einen PC. |
| OP-7 | **Hinweis an das ENAMS-Projektteam (außerhalb dieses Auftrags):** MariaDB lauscht auf `0.0.0.0:3306`, also im ganzen lokalen Netz. |
| OP-8 | **Startwerte** `min_treffer`, `min_tage`, `min_trefferquote`: an echten Protokollen prüfen. |
| OP-9 | **DARC-Hausfarben:** exakte Farbwerte und ob ein DARC-Logo in der App erscheinen darf; beim Template Owner der Berichtsvorlage erfragen. |
| OP-14 | **Host-Prüfung:** Welche Namen sind erlaubt, wenn sich die IP-Adresse ändert? Vorschlag: alle eigenen Adressen des Pi als IP-Literal, der Rechnername und `<Rechnername>.local`, ergänzbar in der Konfiguration. |
| OP-22 | **Auslieferung:** Wie kommt neuer Code aufs Gerät (Git, Archiv, `.deb`)? Rückweg bei fehlgeschlagenem Update, auch für Migrationen? Verhalten bei neuerem Schema (TS-9)? |
| OP-23 | **Variante B:** Wird sie gebraucht? Gegenüberstellung in 7.1. |
| OP-24 | **Logging:** Vorschlag in 8.11 bestätigen. |
| OP-26 | **Ort der Bestätigungsregel (Anhang E):** in diesem Dokument oder in AUFTRAG? Sie beschreibt die Auswertung, nicht die App. |
| OP-29 | **Sprache:** Welche Sprache brauchen Stationen außerhalb Deutschlands (Rollout, ADR-45)? |
| OP-30 | **Versionsregeln aus ARCH:** Das Glossar ist aus dem Berichtsglossar ergänzt (12.2). Für die Versionsregeln (2.2) fehlt noch die Architekturdokumentation des Auswerteprogramms. |

**Erledigt am 13.12.2026**

| Nr. | Frage | Antwort |
| --- | --- | --- |
| OP-10 | Qualitätsziele, Ressourcenbudget | Priorität 1: schnelle und einfache Eingabe am Handy; kein messbares Budget |
| OP-11 | Wer entscheidet | der Entwickler der Auswertung |
| OP-12 | Einsatzbreite | langfristig alle ENAMS-Stationen (Sprache: OP-29) |
| OP-13 | Bedrohungsmodell | Zugriff von Gästen ist akzeptiertes Risiko; Anfragen von 127.0.0.1 sind erlaubt |
| OP-15 | Datenschutz | Feld Verantwortlicher entfällt; Daten nicht auf eine Person rückführbar |
| OP-16 | Betreiberwechsel | kein Problem |
| OP-17 | Gerätetausch, Neuaufspielen | Gesamtexport und späterer Import (8.12) |
| OP-18 | Rasterschritt | 10 Minuten; das ist der Messraster, den die Auswertung aus den Messdaten bestimmt (OP-33) |
| OP-19 | Zeitquelle | nicht immer Internet; RTC mit Batterie; Warnung bei Abweichung Browser/Server |
| OP-20 | Zeiteingabe | Ortszeit, Speicherung UTC, UTC daneben |
| OP-21 | Exportvertrag | ja (8.13, Anhang C) |
| OP-25 | Eingriffe ohne Einsatz | erlaubt, keine Übertragungsfreigabe |
| OP-27 | Referenzierte Dokumente | dieses Dokument ist ohne sie lesbar (1.4) |
| OP-28 | Aufteilung | Anhänge in eigenen Dateien, Änderungsverlauf am Ende |
| OP-33 | Abgleich mit dem Berichtsglossar | a) Die Auswertung prüft zwei Eingriffe derselben Kategorie auf Zusammenhänge; `undefined` gibt keine Richtung an; fehlende Gegenereignisse sind der übliche Fall und kein Gegenbeweis (ADR-60). b) Die 10 min sind der Messraster aus den Messdaten. c) Die Exporte gehören ins Rohdaten-ZIP (ADR-59) |
| OP-34 | Ort der Browser-Version | `https://enams-log.da1ee.de` (ADR-74) |
| OP-37 | Daten mehrerer Geräte | (a) ein Datenbestand je Gerät; die Browser-Version hält mehrere (ADR-73) |
| OP-35 | Eine Oberfläche für beide Varianten | ja, eine Oberfläche in JavaScript (ADR-69) |
| OP-36 | Gelöschte Eingriffe beim Zusammenführen | Zeile `deleted` mit der `uid` je gelöschtem Eingriff; Zusammenführen überspringt sie (R13, 8.12.1) |
| OP-32 | Reichweite der Freigabe | nur zentraler Server (ADR-55); Eingriffe eines Einsatzes lassen sich löschen (ADR-56, R13) |
| OP-31 | Rollen | Verantwortlicher der lokalen Messstelle: Besitzer auf Zeit, gibt die Freigabe für seine lokalen Daten. Stationsbetreiber: Eigentümer, entscheidet über Standort und Zeitraum der Einsätze und über die Daten außerhalb der Einsätze (ADR-54) |

### 11.4 Am Gerät zu prüfen

| Nr. | Prüfung | Bezug |
| --- | --- | --- |
| P-1 | Was liefert Apache unter `/` (vermutlich Debian-Standardseite)? Welche Sites und Konfigurationen sind aktiv (`ls /etc/apache2/sites-enabled /etc/apache2/conf-enabled`)? | 2.1, OP-2 |
| P-2 | Rechte zum Anlegen von Triggern bei aktivem Binärlog | 8.5, RI-10 |
| P-3 | `loginctl show-user enams -p Linger` | 7.3 |
| P-4 | Direktes `INSERT` mit `50.12345`: rundet MariaDB mit Hinweis statt Fehler? | Anhang D |
| P-5 | entfällt (Sicherung ohne `mariadb-dump`, ADR-48) | – |
| P-6 | Welche Adressen und Präfixe liefert `ip -j addr show` im Heimnetz (IPv4, IPv6 global, ULA)? Erreicht ein Handy die App über IPv6? | 8.7 |
| P-7 | Sind die Apache-Module `proxy`, `proxy_http`, `headers` vorhanden? | OP-2 |
| P-8 | entfällt (Ortszeit nur im Browser, ADR-49) | – |
| P-9 | Lässt sich die Prozedur `delete_deployment_interventions` mit `SQL SECURITY DEFINER` anlegen, und darf der App-Benutzer sie mit `EXECUTE` aufrufen, ohne selbst `DELETE` zu haben? | R13 |
| P-10 | iPhone: Gewährt Safari `navigator.storage.persist()` für die Web-App auf dem Home-Bildschirm? Bleiben die Daten nach mehr als 7 Tagen ohne Nutzung erhalten? Ergebnis 13.12.2026: Über HTTPS „Speicher dauerhaft: ja“; ohne HTTPS „nicht unterstützt“, weil die Schnittstelle fehlt. Offen: Daten nach mehr als 7 Tagen ohne Nutzung. | 8.15, RI-16, RI-17 |
| P-11 | iPhone: Funktionieren Herunterladen (Exportdatei sichern) und Hochladen (Übernahme, Zusammenführen) in der Web-App vom Home-Bildschirm? Ergebnis 13.12.2026: Export der Eingriffe, Gesamtexport und Einlesen einer vorhandenen Exportdatei funktionieren. | 6.14, 6.15 |

---

## 12. Glossar

Die Spalte „Datenmodell“ nennt den englischen Bezeichner. Begriffe der Auswertung stehen in 12.2, Wörter mit verschiedener Bedeutung in App und Bericht in 12.3.

### 12.1 Begriffe der App

| Begriff | Datenmodell | Bedeutung |
| --- | --- | --- |
| Administrator | – | Person mit Root- und MariaDB-Root-Rechten auf dem Gerät (OP-1) |
| Änderungsprotokoll | `change_log` | je geändertem Feld eine Zeile mit altem und neuem Wert; Zeilen eines Vorgangs mit gleicher `change_set_uid` |
| Anzeigezone | – | Zeitzone, in der die Oberfläche Zeiten zeigt und erfasst: Ortszeit (Standard) oder UTC, umschaltbar (8.6, ADR-76) |
| ARCH | – | Architekturdokumentation des ENAMS-Auswerteprogramms (1.4) |
| AUFTRAG | – | Arbeitsauftrag Phase 2 des ENAMS-Auswerteprogramms (1.4) |
| Browser-Version | – | Variante C: die App als installierbare Web-App, Daten nur im Browser (7.5, 8.15) |
| Datenbestand | – | alle Daten eines ENAMS-Geräts: Geräteangaben, Einsätze, Kategorien, Eingriffe, Änderungsprotokoll. Pi-Version: genau einer; Browser-Version: einer je Gerät (8.15) |
| Dauerhafte Speicherung | – | Zusage des Browsers, die Daten nicht von sich aus zu löschen (`navigator.storage.persist()`, 8.15) |
| Eingriff | `intervention` | protokollierte Handlung in der Umgebung zu einem Zeitpunkt, z. B. „Ladevorgang Auto gestartet“ |
| Einordnung | `deployment.classification` (`rural`, `residential`, `city`) | Rauschkategorie des Standorts laut Gerätebuch (12.2); die Auswertung vergleicht sie mit der aus den Messwerten bestimmten Rauschkategorie |
| Einsatz | `deployment` | Zeitraum, in dem das Gerät an einem Standort betrieben wird, mit festen Angaben; eine Zeile des bisherigen Gerätebuchs |
| ENAMS-ID, Station | `device.enams_id`, Export `station` | Nummer des Geräts, z. B. 332 |
| Erfasst am | `recorded_utc` | wann ein Datensatz eingetragen wurde |
| Freigabe | `central_transfer_allowed` | Erlaubnis je Einsatz, seine Daten an den zentralen ENAMS-Server zu übertragen |
| Gegenereignis, Gegenstück | – | Eingriff derselben Kategorie mit entgegengesetzter Schaltung |
| Geräteangaben | `device` | ENAMS-ID, Gerätename (`device_name`), Seriennummer (`serial_number`); genau ein Datensatz |
| Gerätebuch | Export `enams-logbook` | zweiter Teil der App: Geräteangaben und Einsätze mit ihrem Umfeld |
| Gesamtexport | Export `enams-full` | alle Daten der App, für Sicherung und Übernahme |
| Kategorie | `category` | Kategorie von Eingriffen, z. B. „Hausstrom“; steht für eine Vermutung über eine Störquelle; Einheit, in der die Auswertung Eingriffe gemeinsam prüft. Nicht zu verwechseln mit Merkmalskategorie und Rauschkategorie (12.3) |
| Lokale API | – | Schnittstelle innerhalb der Browser-Version mit denselben Operationen und Fehlercodes wie Anhang C (5.4) |
| Ortszeit | – | Zeitzone des Browsers; nur für Eingabe und Anzeige, Standard der Anzeigezone |
| Schaltung | `switching` (`on`, `off`, `undefined`) | ein, aus, undefiniert; beschreibt die Handlung, nicht ihre Wirkung |
| Standort | `location_name` | Ortsname des Einsatzes, keine Adresse |
| Stationsbetreiber | – | Eigentümer des Geräts; entscheidet, wann es wohin kommt, und über die Daten außerhalb der Einsätze (1.3) |
| Storno | `cancelled_utc`, `cancel_reason` | endgültiges Ungültigmachen eines Datensatzes, ohne ihn zu löschen |
| uid | `uid` | weltweit eindeutige Kennung (UUID) jedes Datensatzes |
| Umfeld (des Standorts) | `deployment.classification`, `solar_plant`, `wallbox`, `heat_pump`, `battery_storage`, `powerline` | feste Angaben eines Einsatzes zur Umgebung des Standorts; gelten für den ganzen Einsatz (8.3.3, Anhang B). Bis 0.33 „Einsatzfelder“ mit Verlauf |
| UTC | – | koordinierte Weltzeit; einzige Zeitbasis der Speicherung |
| Variante A, B, C | – | Betrieb auf dem Pi hinter Apache mit systemd (A) bzw. ohne Root-Rechte auf eigenem Port (B); C: Browser-Version ohne Pi (7.1, 7.5) |
| Verantwortlicher der lokalen Messstelle | – | Besitzer des Geräts auf Zeit, an dessen Standort ein Einsatz läuft; gibt die Freigabe für seine lokalen Daten (1.3) |
| Versionszähler | `row_version` | zählt Änderungen eines Datensatzes; erkennt gleichzeitige Korrekturen |
| Web-App, installierbare | – | Website, die sich wie eine App auf dem Gerät installieren lässt und offline läuft (Progressive Web App, PWA) |
| Zeitpunkt | `occurred_utc` | wann ein Eingriff war |
| Zeitunsicherheit | `uncertainty_min` | ± Minuten bei ungenau bekanntem Zeitpunkt |
| Zusammenführen | – | Daten aus einem Gesamtexport zu vorhandenen Daten hinzufügen; bei gleicher `uid` gewinnt der vorhandene Datensatz (8.12.1) |
| Zustandsverlauf | – | aus ein/aus abgeleiteter Zustand je Kategorie, nur zur Anzeige (8.1.3) |

### 12.2 Begriffe der Auswertung

Quelle „Berichtsglossar“: Glossar des Berichts der Auswertung, übernommen am 13.12.2026; Verweise auf Abschnitte des Berichts sind weggelassen. Nicht übernommen, weil sie für diese App keine Rolle spielen: Änderungshistorie (siehe 12.3), Band, Bericht-ID, Bin, dB über Rural, dB(μV/m), DCF77, FT8-Bereich, KI-Interpretation, Kennzahl, Oberwelle, Peak, Priorität, Protokoll (siehe 12.3), Prüfsumme (SHA-256), RMS, Tag und Nacht, Template-Version, Wasserfall, Wochen-Spektrum.

| Begriff | Bedeutung | Quelle |
| --- | --- | --- |
| Analyse-Helfer, Helfer | Versioniertes, deterministisches Prüfprogramm ohne KI, das die Messdaten auf eine bestimmte Auffälligkeit untersucht und dazu Merkmale erzeugt; im Bericht mit Name und Version aufgeführt. Für diese App wichtig: `eingriffe` (liest den Eingriffs-Export), `solar` (Kontext Solaranlage aus dem Gerätebuch), `kanten` (findet Flanken) | Berichtsglossar; Beispiele dieses Dokument |
| Auswertung | ENAMS-Auswerteprogramm `enams`; wertet Messdaten aus, erstellt Berichte und liest die Exporte dieser App | dieses Dokument |
| Beweisstufe | Einstufung in der Auswertung, wie gut die Ursache eines Störbilds belegt ist, z. B. `eingriff_bestaetigt` | dieses Dokument |
| Bright Sky | Wetterdienst, den die Auswertung nur für Standorte in Deutschland nutzt; Auswahl über das Land des Einsatzes | dieses Dokument |
| Flanke | Zeitpunkt, an dem ein Störbild einsetzt (Ein-Flanke) oder endet (Aus-Flanke) | dieses Dokument |
| ITU-R P.372 | Empfehlung der Internationalen Fernmeldeunion zum Funkrauschen. Sie beschreibt das zu erwartende Rauschen abhängig von Frequenz und Umgebung und definiert die Rauschkategorien | Berichtsglossar |
| Merkmal | Ergebnis einer automatischen Prüfung: eine beobachtete Eigenschaft eines Signals (z. B. Frequenzraster, geschaltete Oberwellen, Breitband-Anstieg) oder eine Aussage zur Datenqualität (z. B. Lücke, Gerätefehler). Jedes Merkmal hat Nummer, Merkmalskategorie, Schweregrad, Zeitbereich und Beschreibung. Eine einzelne Störquelle kann sich in mehreren Merkmalen zeigen. Datenlücken (Anhang E) sind Merkmale | Berichtsglossar |
| Merkmalskategorie | Art eines Merkmals laut Wissenskatalog, z. B. „Frequenzraster“, „Keine Messdaten (Ausfall)“ oder `PLC_VDSL`; im Bericht kurz „Kategorie“ (12.3) | Berichtsglossar |
| Messraster | Zeitlicher Abstand zwischen zwei Messungen eines Spektrums; die Auswertung bestimmt ihn aus den Daten. Bei den bisherigen Messdaten 10 Minuten. Zeitauflösung, in der die Auswertung Eingriffe und Flanken vergleicht | Berichtsglossar; Wert und Verwendung dieses Dokument |
| `PLC_VDSL` | Merkmalskategorie der Auswertung für Störungen durch Powerline-Adapter und VDSL | dieses Dokument |
| Rasterschritt | bis 0.20 verwendet für den Messraster; gleiche Bedeutung (Festlegung 13.12.2026) | dieses Dokument |
| Rauschkategorien | Typische Rauschpegel nach ITU-R P.372 für ländliche Umgebung (Rural), Wohngebiet (Residential) und Stadt (City). Residential und City liegen um feste Abstände über Rural. Im Bericht im Vergleich mit Erwartungswerten kurz „Kategorie“ (12.3) | Berichtsglossar |
| Rohdaten-ZIP | Archiv mit den unveränderten Messdaten des Berichtszeitraums, der verwendeten Konfiguration ohne Zugangsdaten und gegebenenfalls den abgerufenen Wetterdaten; Name, Größe und Prüfsumme (SHA-256) stehen im Bericht. Es enthält auch die Exporte dieser App (3.3; Festlegung 13.12.2026) | Berichtsglossar; Exporte dieses Dokument |
| Schweregrad | Bedeutung eines Merkmals: „info“ (Hinweis), „warnung“ (Ergebnis eingeschränkt) oder „fehler“ (Messungen in diesem Zeitbereich sind ungültig und zählen nicht zu den Kennzahlen) | Berichtsglossar |
| Störbild | Gruppe von Störer-Merkmalen, die vermutlich dieselbe Ursache haben: Merkmale, die gleichzeitig auftreten (stark korrelierte Aktivität), und Merkmale derselben Merkmalskategorie im gleichen Frequenzbereich, die wiederkehren. Ein Störbild ist eine Hypothese, keine bestätigte Störquelle; Eingriffe können es bestätigen (Anhang E). Im Bericht mit Großbuchstaben gekennzeichnet (A, B … Z, dann AA, AB …), chronologisch nach erstem Auftreten | Berichtsglossar |
| Störer | Merkmal, das auf ein unerwünschtes Signal einer technischen Quelle hinweist, z. B. Schaltnetzteil oder Wechselrichter. Störer werden zu Störbildern zusammengefasst | Berichtsglossar |
| Template Owner | Verantwortlicher für die Berichtsvorlage der Auswertung | dieses Dokument |
| Treffer, mehrdeutiger Treffer | Eingriff an einer Flanke innerhalb der Toleranz; mehrdeutig, wenn dort auch eine andere Kategorie liegt (Anhang E) | dieses Dokument |
| Wissenskatalog | Sammlung der Merkmalskategorien mit Beschreibung, Erkennungsmerkmalen und Beispielen; Grundlage für die Zuordnung der Merkmale | Berichtsglossar |

### 12.3 Gleiche Wörter, verschiedene Bedeutung

| Wort | in der App | im Bericht der Auswertung | Regel in diesem Dokument |
| --- | --- | --- | --- |
| Kategorie | Kategorie von Eingriffen (`category`), z. B. „Hausstrom“ | Merkmalskategorie laut Wissenskatalog; im Vergleich mit Erwartungswerten kurz für Rauschkategorie | „Kategorie“ allein meint die Kategorie von Eingriffen; sonst immer „Merkmalskategorie“ bzw. „Rauschkategorie“ |
| Eingriff | ein **Zeitpunkt** mit Schaltung ein, aus oder undefiniert; Aus- und Wiedereinschalten sind zwei Eingriffe derselben Kategorie | eine Handlung mit **Beginn**, z. B. „Gerät ab- und wieder eingeschaltet“; im Bericht mit Kleinbuchstaben (a, b, c …) gekennzeichnet, chronologisch nach Beginn; ihre Wirkung auf den Pegel wird gemessen | kein Widerspruch: Die App speichert Zeitpunkte; die Auswertung prüft zwei Eingriffe derselben Kategorie auf Zusammenhänge, z. B. ein Aus und das folgende Ein (Festlegung 13.12.2026). Die App bildet keine Paare und speichert keine Dauer |
| Gerätebuch | Teil der App auf einem Gerät: Geräteangaben und Einsätze dieses Geräts mit ihrem Umfeld | Stammdaten der ENAMS-Stationen und ihrer Einsätze: Standort, Zeitraum, Einordnung, Koordinaten bewusst auf 0,1° gerundet | gleiche Sache; die App rundet bereits bei der Eingabe (G11), die Auswertung erhält nur gerundete Koordinaten |
| Protokoll | Eingriffsprotokoll (erster Teil der App), Änderungsprotokoll (`change_log`) | maschinenlesbare Datei (JSON) zum Bericht mit Merkmalen, Kennzahlen, Parametern, Versionen und Prüfsummen der Eingabedateien | immer mit Zusatz: Eingriffsprotokoll, Änderungsprotokoll; „Protokoll“ allein meint die Datei zum Bericht |
| Änderungshistorie | bis 0.18 Bezeichnung der Änderungsanzeige eines Eingriffs | Liste aller Versionen eines Berichts mit Erstellzeit, Programm- und Template-Version und Beschreibung | Die App sagt jetzt „Änderungsprotokoll“ |
| Zeitangaben, UTC | Speicherung und Exporte in UTC; Eingabe und Anzeige in Ortszeit, UTC daneben (8.6) | alle Zeitangaben im Bericht in UTC | kein Widerspruch: die Auswertung erhält nur UTC |

---

## Änderungsverlauf

Abschnittsnummern in den Einträgen bis 0.14 beziehen sich auf die damalige Gliederung (Anhang F).

**0.35 (14.12.2026):** Browser-Version 0.3.1: Startüberwachung `boot.js` nach einem Start, der auf dem iPhone bei „Wird geladen …“ stehen blieb (5.4, 6.14); beim Umbau der IndexedDB wartet die App auf andere Fenster statt abzubrechen, offene Seiten geben die Datenbank frei (7.5); Anhang D.9.

**0.34 (14.12.2026):** Datenmodell vereinfacht (ADR-77): Einordnung, Solaranlage, Wallbox, Wärmepumpe, Batteriespeicher und Powerline-Adapter sind feste Angaben des Einsatzes (Spalten von `deployment`), ohne Verlauf; ändert sich das Umfeld, beginnt ein neuer Einsatz. Es entfallen `site_field`, `site_value`, der Feldkatalog `site_fields.json`, die Trigger `site_value_bi`/`site_value_bu`, die Regeln G5, G9, G10, G13, die Endpunkte `/api/site-fields` und `/api/site-values`, `with_values` und „Stand am …“ (ADR-26, ADR-51, ADR-75 aufgehoben); G3, G4, G8, 6.4 bis 6.7 neu gefasst. Exporte `enams-logbook/1` und `enams-full/1` mit den Angaben am Einsatz statt `values`/`site_values`/`site_fields`, Formatkennung bleibt `/1`; Schemaversion 2. Ältere Gesamtexporte werden beim Einlesen umgewandelt (8.12); die Browser-Version 0.3.0 baut die IndexedDB um (7.5). Anhang B neu als „Umfeld des Standorts“; Anhänge A, C, D, G angepasst.

**0.33 (13.12.2026):** Neuer Anhang G: Schnittstellenspezifikation der Exportdaten für die Auswertung, mit Beispielen aus der App 0.2.1 (3.3, Anhänge). Koordinaten im JSON mit höchstens einer Nachkommastelle, ganze Grad ohne (Anhang C.6).

**0.32 (13.12.2026):** Test auf dem iPhone: über HTTPS dauerhafte Speicherung gewährt, ohne HTTPS „nicht unterstützt“; Exporte und Einlesen einer Datei funktionieren (P-10, P-11, 8.15); fehlende Schnittstelle gilt als nicht dauerhaft (6.14, 8.15); Spalte „Bezug“ bei P-9 bis P-11 ergänzt; Hinweis „privates Projekt, kein offizieller Bestandteil von ENAMS“ in README und unter „Mehr → Über diese App“ (2.2, 8.10.1); Browser-Version 0.2.1 (5.4, 8.13).

**0.31 (13.12.2026):** Umschalter Ortszeit | UTC für Eingabe und Anzeige im Kopf jeder Seite (ADR-76, Festlegung 13.12.2026); Begriff Anzeigezone (8.6, 8.10, 12.1); R1, Lösungsstrategie, Baustein `time.js`, RI-12 ergänzt; Browser-Version 0.2.0 (8.13); Tests D.4.

**0.30 (13.12.2026):** Browser-Version 0.1.0 umgesetzt (`webapp/`); dabei nachgetragen: Bausteine `api-local.js`, `api-http.js`, `datasets.js`, `jsonschema.js`, `time.js`, `uuid.js`, `tests/` (5.4); Einsatz stornieren mit `with_values` (G9, ADR-75); `GET /api/deployments/{uid}`, lokale Endpunkte `/local/datasets`, Fehlercodes `export_required` und `storage_full`, Zusatzfelder in Fehlerantworten und beim Zusammenführen (Anhang C); Hinweis „Der Browser kann diese Daten löschen“ erst bei vorhandenen Daten, Entfernen eines Datenbestands, Content-Security-Policy (8.15); Text der Rückfrage beim Löschen in der Browser-Version (6.13); App-Version 0.1.0 (8.13); Testfälle als Dateien (Anhang D.0).

**0.29 (13.12.2026):** Browser-Version unter `https://enams-log.da1ee.de` (ADR-74, OP-34 erledigt). Übrige offene Punkte zurückgestellt.

**0.28 (13.12.2026):** Einzelheiten der Datenbestände bestätigt (8.15): Anzeige des aktiven Datenbestands, Verwaltung unter „Mehr → Datenbestände“, Geltung je Datenbestand, Entfernen nur nach Gesamtexport, Datei ohne Geräteangaben wird zusammengeführt.

**0.27 (13.12.2026):** Ein Datenbestand je ENAMS-Gerät; die Browser-Version hält mehrere und schaltet um; Dateien einer anderen Station werden nicht zusammengeführt (ADR-73, OP-37 erledigt; G1, G2, 6.15, 8.12.1, 8.15, Anhang C.8, D.9, D.10, QS-20).

**0.26 (13.12.2026):** Eine Oberfläche in JavaScript für alle Varianten (ADR-69, OP-35 erledigt): Pi liefert sie als statische Dateien aus; Ortszeit nur im Browser, Cookie `tz` und Formular-Token entfallen (Schutz über JSON und Kopf `X-ENAMS-Request`); `uid` aus `crypto.getRandomValues()`. Gelöschte Eingriffe hinterlassen Zeilen `deleted` (ADR-72, OP-36 erledigt). G2 gilt je Gerät (ADR-70); neu offen: Daten mehrerer Geräte (OP-37). App ohne Vorbelegung (ADR-71).

**0.25 (13.12.2026):** Browser-Version als Variante C (ADR-61 bis ADR-65): installierbare Web-App mit Speicherung im Browser, dauerhafte Speicherung bei jedem Aufruf angefragt, deutlicher Hinweis, iPhone-Unterstützung (1.1, 2.2, 5.4, 6.14, 7.5, 8.15). Zusammenführen für beide Varianten (6.15, 8.12.1, Anhang C.8). Gemeinsame Testfälle für beide Umsetzungen (8.14, Anhang D.0, D.9, D.10). Als Entwurf: ADR-66 bis ADR-68. Neu offen: OP-34 bis OP-36; Risiken RI-16 bis RI-20; Prüfpunkte P-10, P-11.

**0.24 (13.12.2026):** Umsetzung des Löschens festgelegt (ADR-57): Prozedur mit den Rechten des Administrators, bestätigte Anzahl, Protokollzeile ohne Inhalte.

**0.23 (13.12.2026):** Eingriffe eines Einsatzes jederzeit löschbar, auch bei laufendem Einsatz (R13, ADR-56); Fehlercode `deployment_not_ended` entfällt.

**0.22 (13.12.2026):** Sicherungen dürfen gelöschte Eingriffe noch 30 Tage enthalten (ADR-57, 8.9). Gerätebuch-Export je Einsatz festgelegt (ADR-58).

**0.21 (13.12.2026):** OP-33 erledigt: Grundsätze der Auswertung zu Zusammenhängen, `undefined` und fehlenden Gegenereignissen (8.1.2, Anhang E, ADR-60); Rasterschritt = Messraster aus den Messdaten, bisher 10 min; Exporte gehören ins Rohdaten-ZIP (ADR-59). Neu: Export je Einsatz mit `deployment_uid` (6.8, ADR-58, Anhang C, Schemata, Tests). Anhang E: `undefined` zählt an Flanken beider Richtungen und geht nicht in Zuordnung und Widerspruchsprüfung ein.

**0.20 (13.12.2026):** OP-33 a) beantwortet: Die Auswertung prüft zwei Eingriffe derselben Kategorie auf Zusammenhänge; die App bleibt bei Zeitpunkten (12.3). Anzeige reiner Daten als UTC-Datum festgelegt (ADR-53). Freigabe gilt nur für den zentralen Server (ADR-55, OP-32 erledigt). Neu: Eingriffe eines Einsatzes löschen (R13, ADR-56, 6.13, QS-17), umgesetzt als Prozedur `delete_deployment_interventions` mit `EXECUTE`-Recht (Anhang A.4, A.5; Entwurf ADR-57); Endpunkt in Anhang C; Tests in Anhang D; Prüfpunkt P-9. Verweise auf die Trigger korrigiert (Anhang A.4). Anhänge auf Version 0.20.

**0.19 (13.12.2026):** Glossar aus dem Berichtsglossar der Auswertung ergänzt und gegliedert in Begriffe der App (12.1), Begriffe der Auswertung (12.2) und Wörter mit verschiedener Bedeutung (12.3); neuer Begriff Einordnung; Störbild, Rohdaten-ZIP und Helfer nach dem Berichtsglossar; `PLC_VDSL` als Merkmalskategorie. Änderungsanzeige heißt jetzt „Änderungsprotokoll“. OP-30 auf die Versionsregeln eingeschränkt; neu offen: Abgleich mit dem Berichtsglossar (OP-33).

**0.18 (13.12.2026):** Rollen festgelegt (ADR-54, OP-31 erledigt): Verantwortlicher der lokalen Messstelle als Besitzer auf Zeit mit der Freigabe für seine lokalen Daten, Stationsbetreiber als Eigentümer mit der Entscheidung über Einsätze und über Daten außerhalb der Einsätze; Stakeholder (1.3), fachlicher Kontext (3.1), Laufzeitsicht 6.4, 8.1, 8.3.2 und Glossar angepasst. Neu offen: Reichweite der Freigabe (OP-32).

**0.17 (13.12.2026):** Reines Datum gilt in UTC: Beginn 00:00:00 UTC, Ende 23:59:59 UTC des Tages (G6, ADR-52); Beispiel Bayreuth, Anhang C und Testkatalog angepasst. Als Entwurf neu: Anzeige reiner Daten im Gerätebuch als UTC-Datum (ADR-53).

**0.16 (13.12.2026):** Entscheidungen vom 13.12.2026 eingearbeitet (ADR-30 bis ADR-46): Datenmodell und technische Bezeichner englisch, Anzeigetexte deutsch (Zuordnung in Anhang A); Feld Verantwortlicher entfällt; `uid` als Primärschlüssel, `uid` vom Client; Zugriff aus direkt angeschlossenen Netzen und Loopback statt fester Liste; Trigger für Einsätze, Werte und Geräteangaben; Gleichzeitigkeit über einen Arbeits-Thread und Versionszähler; Eingriffe ohne Einsatz ohne Freigabe, Freigabe je Eingriff im Export; Eingabe in Ortszeit, reines Datum = 00:00 Ortszeit; Warnung nur bei Abweichung Browser/Server; Warnungen bei Verbindungs- und Datenbankfehlern; Gesamtexport und Übernahme; formaler Exportvertrag mit JSON-Schemata, Formate neu bei Version 1; Qualitätsziel 1 und Stakeholder festgelegt; Rasterschritt 10 min. Als Entwurf neu: `change_set_uid`, Stornos im Änderungsprotokoll, Sicherung als Gesamtexport, Verschieben der Startwerte (G13), Logging und Status. Dokument ohne Fremddokumente lesbar (1.4); Anhänge in eigenen Dateien; Änderungsverlauf ans Ende.

**0.15 (13.12.2026):** Gliederung nach arc42; neue Kapitel als Entwurf (Qualitätsziele, Stakeholder, Lösungsstrategie, Bausteinsicht Ebene 2, Laufzeitsicht, Qualitätsszenarien, Risiken, Lücken, Glossar); offene Punkte mit festen Nummern OP-1 bis OP-28; Prüfpunkte am Gerät gesammelt; Querverweis „16.9 b“ korrigiert; keine Festlegung geändert.

**Änderungen gegenüber 0.13:** Keine Personen mehr im Datenmodell (Tabelle `person` und alle `…_von`-Spalten entfallen, keine Personenauswahl); Datenschutzhinweis entfällt, ebenso Eigentümer und Datenschutz-Kontakt in den Geräteangaben; stattdessen nur bei Kategorie und Beschreibung der Hinweis, keine personenbezogenen Daten einzugeben (1, 4, 5, 6, 8, 9, 13, 14, 15).

**Änderungen gegenüber 0.12:** Verantwortlicher im Sinne des Datenschutzes ist der Geräteeigentümer; Eigentümer und Datenschutz-Kontakt stehen in den Geräteangaben (Stationskonfiguration), der Datenschutzhinweis liest alle Stationsangaben von dort; `datenschutz`-Block in `config.json` entfällt (1, 5, 12, 15, 16).

**Änderungen gegenüber 0.11:** Neuer Einsatz bei laufendem Einsatz: Rückfrage und Beenden des laufenden Einsatzes statt Abweisung (1, 5.5 G2a, 8, 9, 13).

**Änderungen gegenüber 0.10:** Farben an den DARC e.V. angelehnt (8.1); Kategorie im Formular unter der Beschreibung, mit Vorschlag aus der Beschreibung und Hinweistext zu gemeinsamen Kategorien (8, 8.2); Startdaten: Ecoflow-Eingriffe in einer Kategorie.

**Änderungen gegenüber 0.9:** Anforderungen an responsive Darstellung und Eingabe am Handy (8.1); lokal ausführbarer Klick-Prototyp `ENAMS_Eingriffe_Prototyp.html` (8.3).

**Änderungen gegenüber 0.8:** Zugang ohne Passwort auch bei Gästen im selben Netz festgelegt (1, 15.2); verantwortliche Stelle bewusst offen (16.9).

**Änderungen gegenüber 0.7:** Freigabe der zentralen Übertragung je Einsatz (`uebertragung_zentral`); Koordinaten werden bei der Eingabe auf 0,1° gerundet und nur so gespeichert; neuer Abschnitt 15 Datenschutz mit Hinweistext; offene Punkte jetzt Abschnitt 16.

**Änderungen gegenüber 0.6:** Nach Durchsicht der ersten echten Eingriffe (Startdaten): Anzeige als Zustandsverlauf in beiden Richtungen statt Paaren ein → aus (4.6, 8); mehrdeutige Treffer zählen nicht für die Bestätigung (10.2); Import-Schnittstelle für Nachträge (9).

**Änderungen gegenüber 0.5:** Neues Einsatzfeld `powerline` (Powerline-Adapter/dLAN) (Abschnitte 1, 5).

**Änderungen gegenüber 0.4:** Unterschrift und Bestätigung entfallen; Geräteangaben in eigener Tabelle ohne Verlauf; neue Einsatzfelder Wallbox, Wärmepumpe, Batteriespeicher; Wegfall der Verknüpfung „kehrt um“ bestätigt (Abschnitte 1, 5).

**Änderungen gegenüber 0.3:** Gerätebuch nach der Vorlage `ENAMS_Gerätebuch.ods` ausgearbeitet: Abbildung der Spalten, feste Einsatzangaben (Standort, Land, Verantwortlicher), Feldkatalog, Bestätigung statt Unterschrift, Übernahme (Abschnitt 5); Stationsnummer kommt aus dem Gerätebuch statt aus der Konfiguration.

**Änderungen gegenüber 0.2:** Optionales Feld **Schaltung** (ein / aus / undefiniert) und optionale **Zeitunsicherheit** je Eingriff; die Verknüpfung „kehrt um“ entfällt, Paare werden abgeleitet (Abschnitte 1, 4, 8); Bestätigung von Störbildern funktioniert auch ohne protokolliertes Gegenereignis (Abschnitt 10.2).

**Änderungen gegenüber 0.1:** Speicherung in der vorhandenen MariaDB statt SQLite; Gerätebuch als zweiter Teil der App (Felder noch offen); Befund Apache und fehlende Root-Rechte; Betrieb mit und ohne Administrator.
