# Anhang A: Datenbankschema

Gehört zu [Architektur_WebApp_Eingriffsprotokoll.md](../Architektur_WebApp_Eingriffsprotokoll.md), Version 0.32. Grundsätze: Abschnitt 8.4 und 8.5.

Bezeichner englisch, Kommentare deutsch. Jeder Datensatz hat eine `uid` (UUID4) als Primärschlüssel; nur `site_field` hat den Feldschlüssel als Primärschlüssel.

## A.1 Schema

```sql
CREATE DATABASE enams_interventions
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE schema_version (
  version INT NOT NULL
) ENGINE=InnoDB;
```

## A.2 Tabellen des Eingriffsprotokolls

```sql
CREATE TABLE category (
  uid         UUID NOT NULL PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,           -- vom Nutzer vergebener Name (Anzeigetext)
  created_utc DATETIME NOT NULL,
  CONSTRAINT uq_category_name UNIQUE (name),
  CONSTRAINT ck_category_name CHECK (CHAR_LENGTH(TRIM(name)) > 0)
) ENGINE=InnoDB;

CREATE TABLE intervention (
  uid             UUID NOT NULL PRIMARY KEY,   -- vom Client vorgegeben oder von der App erzeugt
  occurred_utc    DATETIME NOT NULL,           -- wann der Eingriff war
  uncertainty_min SMALLINT UNSIGNED NULL,      -- NULL = zeitgenau; sonst ± Minuten
  switching       ENUM('on', 'off', 'undefined') NOT NULL DEFAULT 'undefined',
  description     TEXT NOT NULL,
  category_uid    UUID NOT NULL,
  recorded_utc    DATETIME NOT NULL,           -- wann eingetragen
  cancelled_utc   DATETIME NULL,
  cancel_reason   VARCHAR(500) NULL,
  row_version     INT UNSIGNED NOT NULL DEFAULT 1,  -- Versionszähler, erhöht durch Trigger
  CONSTRAINT fk_intervention_category    FOREIGN KEY (category_uid) REFERENCES category (uid),
  CONSTRAINT ck_intervention_description CHECK (CHAR_LENGTH(TRIM(description)) > 0),
  CONSTRAINT ck_intervention_uncertainty CHECK (uncertainty_min IS NULL OR uncertainty_min BETWEEN 1 AND 1440),
  INDEX ix_intervention_time (occurred_utc),
  INDEX ix_intervention_category_time (category_uid, occurred_utc)
) ENGINE=InnoDB;

-- Nachvollziehbarkeit: jede Korrektur und jedes Storno, für Eingriffe und Gerätebuch
CREATE TABLE change_log (
  uid            UUID NOT NULL PRIMARY KEY,
  change_set_uid UUID NOT NULL,                -- gleich für alle Zeilen eines Vorgangs
  table_name     ENUM('intervention', 'device', 'deployment', 'site_value') NOT NULL,
  record_uid     UUID NOT NULL,                -- uid des geänderten Datensatzes
  field_name     VARCHAR(64) NOT NULL,         -- englischer Spaltenname
  old_value      TEXT NULL,
  new_value      TEXT NULL,
  changed_utc    DATETIME NOT NULL,
  INDEX ix_change_log_record (table_name, record_uid),
  INDEX ix_change_log_set (change_set_uid)
) ENGINE=InnoDB;
```

## A.3 Tabellen des Gerätebuchs

```sql
-- Geräteangaben: genau ein Datensatz
CREATE TABLE device (
  uid           UUID NOT NULL PRIMARY KEY,
  singleton     TINYINT UNSIGNED NOT NULL DEFAULT 1,
  enams_id      INT UNSIGNED NOT NULL,         -- Stationsnummer, z. B. 332
  device_name   VARCHAR(100) NOT NULL,         -- z. B. Franken 2
  serial_number VARCHAR(50) NOT NULL,          -- z. B. 35 (Text, falls künftig mit Buchstaben)
  updated_utc   DATETIME NOT NULL,
  row_version   INT UNSIGNED NOT NULL DEFAULT 1,
  CONSTRAINT uq_device_singleton UNIQUE (singleton),
  CONSTRAINT ck_device_singleton CHECK (singleton = 1),
  CONSTRAINT ck_device_name      CHECK (CHAR_LENGTH(TRIM(device_name)) > 0),
  CONSTRAINT ck_device_serial    CHECK (CHAR_LENGTH(TRIM(serial_number)) > 0)
) ENGINE=InnoDB;

CREATE TABLE deployment (
  uid                      UUID NOT NULL PRIMARY KEY,
  start_utc                DATETIME NOT NULL,
  end_utc                  DATETIME NULL,      -- NULL = laufend
  location_name            VARCHAR(200) NOT NULL,  -- Ortsname, z. B. Bayreuth
  latitude_deg             DECIMAL(3,1) NOT NULL,  -- auf 0,1° gerundet, z. B. 49.9
  longitude_deg            DECIMAL(4,1) NOT NULL,  -- auf 0,1° gerundet, z. B. 11.6
  country                  CHAR(2) NOT NULL,       -- ISO 3166-1 Alpha-2, z. B. DE
  central_transfer_allowed BOOLEAN NOT NULL,       -- Freigabe zentraler Server; kein DEFAULT, muss gewählt werden
  remark                   TEXT NULL,
  recorded_utc             DATETIME NOT NULL,
  cancelled_utc            DATETIME NULL,
  cancel_reason            VARCHAR(500) NULL,
  row_version              INT UNSIGNED NOT NULL DEFAULT 1,
  CONSTRAINT ck_deployment_period    CHECK (end_utc IS NULL OR end_utc > start_utc),
  CONSTRAINT ck_deployment_latitude  CHECK (latitude_deg BETWEEN -90 AND 90),
  CONSTRAINT ck_deployment_longitude CHECK (longitude_deg BETWEEN -180 AND 180),
  CONSTRAINT ck_deployment_country   CHECK (country COLLATE utf8mb4_bin REGEXP '^[A-Z]{2}$'),
  CONSTRAINT ck_deployment_location  CHECK (CHAR_LENGTH(TRIM(location_name)) > 0),
  INDEX ix_deployment_period (start_utc, end_utc)
) ENGINE=InnoDB;

CREATE TABLE site_field (
  field_key   VARCHAR(64) NOT NULL PRIMARY KEY, -- z. B. solar_plant
  label       VARCHAR(200) NOT NULL,           -- deutscher Anzeigetext, z. B. Solaranlage
  value_type  ENUM('yes_no', 'number', 'text', 'choice') NOT NULL,
  unit        VARCHAR(20) NULL,
  options     JSON NULL,                       -- bei value_type = choice: [{"value": "...", "label": "..."}]
  required    BOOLEAN NOT NULL DEFAULT FALSE,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order  INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE site_value (
  uid            UUID NOT NULL PRIMARY KEY,
  deployment_uid UUID NOT NULL,
  field_key      VARCHAR(64) NOT NULL,
  field_value    TEXT NULL,                    -- NULL = ausdrücklich unbekannt; yes_no als yes/no
  valid_from_utc DATETIME NOT NULL,
  remark         TEXT NULL,
  recorded_utc   DATETIME NOT NULL,
  cancelled_utc  DATETIME NULL,
  -- je Einsatz, Feld und Beginn höchstens ein aktiver Wert (MariaDB kennt keine Teilindizes)
  active_flag    TINYINT AS (IF(cancelled_utc IS NULL, 1, NULL)) PERSISTENT,
  CONSTRAINT uq_site_value_active      UNIQUE (deployment_uid, field_key, valid_from_utc, active_flag),
  CONSTRAINT fk_site_value_deployment  FOREIGN KEY (deployment_uid) REFERENCES deployment (uid),
  CONSTRAINT fk_site_value_field       FOREIGN KEY (field_key)      REFERENCES site_field (field_key)
) ENGINE=InnoDB;
```

Der Unique-Schlüssel `uq_site_value_active` beginnt mit `deployment_uid, field_key, valid_from_utc` und dient zugleich als Index für die Abfrage „Stand am …“.

## A.4 Trigger und Prozedur

Anlegen durch den Administrator (bei aktivem Binärlog sind dafür erweiterte Rechte nötig *(prüfen, P-2)*). Trigger laufen mit den Rechten ihres Erstellers; der App-Benutzer braucht dafür keine zusätzlichen Rechte.

Meldungstexte sind englisch und technisch; die App übersetzt sie in deutsche Warnungen (Abschnitt 8.11).

Stornierte Datensätze sind von den Prüfungen auf Überschneidung und Zeitraum ausgenommen. Nur so lässt sich ein Gesamtexport mit stornierten Einsätzen und Werten wieder einlesen (Abschnitt 8.12).

```sql
DELIMITER //

-- Eingriff: Storno endgültig, Erfassungsdaten unveränderlich, Versionszähler (R6, R9, R11)
CREATE TRIGGER intervention_bu BEFORE UPDATE ON intervention FOR EACH ROW
BEGIN
  IF OLD.cancelled_utc IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'intervention_cancelled_immutable';
  END IF;
  IF NOT (NEW.uid <=> OLD.uid AND NEW.recorded_utc <=> OLD.recorded_utc) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'intervention_recording_immutable';
  END IF;
  SET NEW.row_version = OLD.row_version + 1;
END//

-- Geräteangaben: uid unveränderlich, Versionszähler (G1, R11)
CREATE TRIGGER device_bu BEFORE UPDATE ON device FOR EACH ROW
BEGIN
  IF NOT (NEW.uid <=> OLD.uid) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'device_uid_immutable';
  END IF;
  SET NEW.row_version = OLD.row_version + 1;
END//

-- Einsatz anlegen: keine Überschneidung mit aktiven Einsätzen (G2)
CREATE TRIGGER deployment_bi BEFORE INSERT ON deployment FOR EACH ROW
BEGIN
  IF NEW.cancelled_utc IS NULL AND EXISTS (
       SELECT 1 FROM deployment d
        WHERE d.cancelled_utc IS NULL
          AND NEW.start_utc < COALESCE(d.end_utc, '9999-12-31 23:59:59')
          AND COALESCE(NEW.end_utc, '9999-12-31 23:59:59') > d.start_utc) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'deployment_overlap';
  END IF;
END//

-- Einsatz ändern: Storno endgültig, Erfassungsdaten unveränderlich, kein Storno mit aktiven Werten,
-- keine Überschneidung, aktive Werte im Zeitraum, Versionszähler (G2, G5, G9, R9, R11)
CREATE TRIGGER deployment_bu BEFORE UPDATE ON deployment FOR EACH ROW
BEGIN
  IF OLD.cancelled_utc IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'deployment_cancelled_immutable';
  END IF;
  IF NOT (NEW.uid <=> OLD.uid AND NEW.recorded_utc <=> OLD.recorded_utc) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'deployment_recording_immutable';
  END IF;
  IF NEW.cancelled_utc IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM site_value v
                WHERE v.deployment_uid = NEW.uid AND v.cancelled_utc IS NULL) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'deployment_has_active_values';
    END IF;
  ELSE
    IF EXISTS (
         SELECT 1 FROM deployment d
          WHERE d.uid <> NEW.uid
            AND d.cancelled_utc IS NULL
            AND NEW.start_utc < COALESCE(d.end_utc, '9999-12-31 23:59:59')
            AND COALESCE(NEW.end_utc, '9999-12-31 23:59:59') > d.start_utc) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'deployment_overlap';
    END IF;
    IF EXISTS (
         SELECT 1 FROM site_value v
          WHERE v.deployment_uid = NEW.uid
            AND v.cancelled_utc IS NULL
            AND (v.valid_from_utc < NEW.start_utc
                 OR (NEW.end_utc IS NOT NULL AND v.valid_from_utc >= NEW.end_utc))) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'site_value_outside_deployment';
    END IF;
  END IF;
  SET NEW.row_version = OLD.row_version + 1;
END//

-- Wert anlegen: aktiver Wert nur im Zeitraum eines aktiven Einsatzes (G5)
CREATE TRIGGER site_value_bi BEFORE INSERT ON site_value FOR EACH ROW
BEGIN
  IF NEW.cancelled_utc IS NULL AND NOT EXISTS (
       SELECT 1 FROM deployment d
        WHERE d.uid = NEW.deployment_uid
          AND d.cancelled_utc IS NULL
          AND NEW.valid_from_utc >= d.start_utc
          AND (d.end_utc IS NULL OR NEW.valid_from_utc < d.end_utc)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'site_value_outside_deployment';
  END IF;
END//

-- Wert ändern: nur Storno erlaubt, Storno endgültig (G8)
CREATE TRIGGER site_value_bu BEFORE UPDATE ON site_value FOR EACH ROW
BEGIN
  IF OLD.cancelled_utc IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'site_value_cancelled_immutable';
  END IF;
  IF NOT (NEW.uid <=> OLD.uid
          AND NEW.deployment_uid <=> OLD.deployment_uid
          AND NEW.field_key <=> OLD.field_key
          AND NEW.field_value <=> OLD.field_value
          AND NEW.valid_from_utc <=> OLD.valid_from_utc
          AND NEW.remark <=> OLD.remark
          AND NEW.recorded_utc <=> OLD.recorded_utc) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'site_value_only_cancel';
  END IF;
END//

DELIMITER ;
```

**Kein Trigger nötig:**

- `category` und `change_log`: Der App-Benutzer hat kein `UPDATE`; Kategorien und Protokollzeilen sind damit unveränderlich.
- `site_field`: wird nur beim Start aus dem Feldkatalog abgeglichen.

**Zusammenspiel mit der App:**

- G2a: Zuerst `end_utc` des laufenden Einsatzes setzen (`deployment_bu` weist ab, wenn Werte ab dem neuen Beginn gelten), dann den neuen Einsatz anlegen (`deployment_bi`).
- G13: Zuerst die Startwerte stornieren, dann den Einsatz ändern, dann die Startwerte ab dem neuen Beginn neu anlegen. In dieser Reihenfolge sind die Trigger in beide Richtungen erfüllt, ob der Beginn früher oder später liegt.
- Optimistisches Sperren (R11): `UPDATE … SET … WHERE uid = ? AND row_version = ?`. Betrifft das keine Zeile, meldet die App 409 `version_conflict`. Die App setzt `row_version` nie selbst.

**Prozedur zum Löschen der Eingriffe eines Einsatzes (R13, 6.13; ADR-57)**

Die Prozedur legt der Administrator an. Sie läuft mit seinen Rechten (`SQL SECURITY DEFINER`); der App-Benutzer darf sie nur aufrufen. Fehlermeldungen sind englische Codes wie bei den Triggern. Die App ruft sie außerhalb einer offenen Transaktion auf.

```sql
DELIMITER //

CREATE DEFINER = 'root'@'localhost'
PROCEDURE delete_deployment_interventions(
    IN p_deployment_uid UUID,
    IN p_expected_count INT,
    IN p_change_set_uid UUID)
SQL SECURITY DEFINER
MODIFIES SQL DATA
BEGIN
  DECLARE v_start     DATETIME DEFAULT NULL;
  DECLARE v_end       DATETIME DEFAULT NULL;
  DECLARE v_cancelled DATETIME DEFAULT NULL;
  DECLARE v_found     INT DEFAULT 0;
  DECLARE v_count     INT DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION BEGIN ROLLBACK; RESIGNAL; END;

  START TRANSACTION;

  SELECT COUNT(*), MIN(start_utc), MIN(end_utc), MIN(cancelled_utc)
    INTO v_found, v_start, v_end, v_cancelled
    FROM deployment WHERE uid = p_deployment_uid FOR UPDATE;

  IF v_found = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_found';
  END IF;
  IF v_cancelled IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'cancelled';
  END IF;
  SET v_end = COALESCE(v_end, '9999-12-31 23:59:59');   -- laufender Einsatz: alle Eingriffe ab Beginn

  SELECT COUNT(*) INTO v_count FROM intervention
   WHERE occurred_utc >= v_start AND occurred_utc < v_end
   FOR UPDATE;

  IF v_count > 0 THEN
    IF v_count <> p_expected_count THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'count_mismatch';
    END IF;

    DELETE c FROM change_log c
      JOIN intervention i ON c.table_name = 'intervention' AND c.record_uid = i.uid
     WHERE i.occurred_utc >= v_start AND i.occurred_utc < v_end;

    -- je gelöschtem Eingriff eine Zeile mit seiner uid, ohne Inhalte (OP-36)
    INSERT INTO change_log (uid, change_set_uid, table_name, record_uid,
                            field_name, old_value, new_value, changed_utc)
    SELECT UUID(), p_change_set_uid, 'intervention', uid,
           'deleted', NULL, NULL, UTC_TIMESTAMP()
      FROM intervention
     WHERE occurred_utc >= v_start AND occurred_utc < v_end;

    DELETE FROM intervention
     WHERE occurred_utc >= v_start AND occurred_utc < v_end;

    INSERT INTO change_log (uid, change_set_uid, table_name, record_uid,
                            field_name, old_value, new_value, changed_utc)
    VALUES (UUID(), p_change_set_uid, 'deployment', p_deployment_uid,
            'interventions_deleted', CAST(v_count AS CHAR), NULL, UTC_TIMESTAMP());
  END IF;

  COMMIT;
  SELECT v_count AS deleted_count;
END//

DELIMITER ;
```

- Gelöscht wird nach dem **aktuellen** Zeitraum des Einsatzes und dem **aktuellen** Zeitpunkt der Eingriffe, wie bei der abgeleiteten Zuordnung (8.1.1).
- Ein zweiter Aufruf findet keine Eingriffe mehr und gibt 0 zurück, ohne Fehler und ohne neue Protokollzeile; damit ist das Löschen wiederholbar (R10).
- Es bleiben nur die Zeile `interventions_deleted` mit der Anzahl und je gelöschtem Eingriff eine Zeile `deleted` mit seiner `uid`; keine Inhalte. Sie gehen wie alle Zeilen von `change_log` in den Gesamtexport ein; das Zusammenführen überspringt Eingriffe mit einer Zeile `deleted` (Architektur 8.12.1).
- Am Gerät zu prüfen: P-9.

## A.5 Rechte

```sql
CREATE USER 'interventions'@'localhost' IDENTIFIED VIA unix_socket;   -- Variante A

GRANT SELECT, INSERT         ON enams_interventions.category       TO 'interventions'@'localhost';
GRANT SELECT, INSERT, UPDATE ON enams_interventions.intervention   TO 'interventions'@'localhost';
GRANT SELECT, INSERT         ON enams_interventions.change_log     TO 'interventions'@'localhost';
GRANT SELECT, INSERT, UPDATE ON enams_interventions.device         TO 'interventions'@'localhost';
GRANT SELECT, INSERT, UPDATE ON enams_interventions.deployment     TO 'interventions'@'localhost';
GRANT SELECT, INSERT, UPDATE ON enams_interventions.site_field     TO 'interventions'@'localhost';
GRANT SELECT, INSERT, UPDATE ON enams_interventions.site_value     TO 'interventions'@'localhost';
GRANT SELECT                 ON enams_interventions.schema_version TO 'interventions'@'localhost';
GRANT EXECUTE ON PROCEDURE enams_interventions.delete_deployment_interventions
                                                                    TO 'interventions'@'localhost';
```

Löschen verhindern die Rechte: Der App-Benutzer hat kein `DELETE`. Er kann nur über die Prozedur `delete_deployment_interventions` die Eingriffe eines Einsatzes löschen (R13). Für Variante B gelten dieselben Rechte für `interventions_app`@`localhost` (Anmeldung mit Passwort; TS-8).

## A.6 Zuordnung der Bezeichner bis 0.15

Für die Anpassung der Auswertung und zum Lesen älterer Fassungen.

| bis 0.15 (deutsch) | ab 0.16 (englisch) | Anzeige |
| --- | --- | --- |
| Schema `enams_eingriffe` | `enams_interventions` | – |
| `eingriff_kategorie` | `category` | Kategorie |
| `eingriff` | `intervention` | Eingriff |
| `eingriff.zeitpunkt_utc` | `occurred_utc` | Zeitpunkt |
| `eingriff.unsicherheit_min` | `uncertainty_min` | Zeitunsicherheit |
| `eingriff.schaltung` (`ein`, `aus`, `undefiniert`) | `switching` (`on`, `off`, `undefined`) | Schaltung (ein, aus, undefiniert) |
| `eingriff.beschreibung` | `description` | Beschreibung |
| `erfasst_utc` | `recorded_utc` | erfasst am |
| `storniert_utc`, `storno_grund` | `cancelled_utc`, `cancel_reason` | storniert am, Grund |
| `aenderung` (`tabelle`, `datensatz_id`, `feld`, `alt`, `neu`, `zeitpunkt_utc`) | `change_log` (`table_name`, `record_uid`, `field_name`, `old_value`, `new_value`, `changed_utc`) + `change_set_uid` | Änderungsprotokoll |
| `geraet` (`enams_id`, `geraetename`, `seriennummer`, `geaendert_utc`) | `device` (`enams_id`, `device_name`, `serial_number`, `updated_utc`) | Geräteangaben (ENAMS-ID, Gerätename, S/N) |
| `einsatz` | `deployment` | Einsatz |
| `einsatz.beginn_utc`, `ende_utc` | `start_utc`, `end_utc` | Von, Bis |
| `einsatz.standort` | `location_name` | Standort |
| `einsatz.breite_grad`, `laenge_grad` | `latitude_deg`, `longitude_deg` | Breitengrad, Längengrad |
| `einsatz.land` | `country` | Land |
| `einsatz.verantwortlich` | **entfällt** | – |
| `einsatz.uebertragung_zentral` | `central_transfer_allowed` | Übertragung an den zentralen ENAMS-Server erlaubt |
| `einsatz.bemerkung` | `remark` | Bemerkung |
| `gb_feld` (`schluessel`, `name`, `typ`, `einheit`, `auswahl`, `pflicht`, `aktiv`, `reihenfolge`) | `site_field` (`field_key`, `label`, `value_type`, `unit`, `options`, `required`, `active`, `sort_order`) | Einsatzfeld |
| `gb_feld.typ` (`ja_nein`, `zahl`, `text`, `auswahl`) | `value_type` (`yes_no`, `number`, `text`, `choice`) | – |
| `gb_wert` (`einsatz_id`, `feld`, `wert`, `gueltig_ab_utc`, `bemerkung`) | `site_value` (`deployment_uid`, `field_key`, `field_value`, `valid_from_utc`, `remark`) | Wert, gültig ab |
| Werte `ja`, `nein` | `yes`, `no` | ja, nein |
| Feld `einordnung` | `classification` | Einordnung |
| Feld `solaranlage` | `solar_plant` | Solaranlage |
| Feld `wallbox` | `wallbox` | Wallbox |
| Feld `waermepumpe` | `heat_pump` | Wärmepumpe |
| Feld `batteriespeicher` | `battery_storage` | Batteriespeicher |
| Feld `powerline` | `powerline` | Powerline-Adapter (dLAN) |
| fortlaufende `id` | `uid` (UUID) als Primärschlüssel | – |
| Datenbankbenutzer `eingriffe`, `eingriffe_app` | `interventions`, `interventions_app` | – |
| Python-Paket `eingriffe` | `interventions` | – |
| `geraetebuch_felder.json` | `site_fields.json` | – |
| `tools/einsatz_loeschen.sql` | `tools/delete_deployment.sql` | – |
