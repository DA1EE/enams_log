# ENAMS Eingriffe und Gerätebuch

Web-App für Funkamateure, die eine Rauschmessstation **ENAMS 2.0** betreiben. Sie dokumentiert

- **Eingriffe:** wann am Standort ein Verbraucher ein- oder ausgeschaltet wurde (z. B. Wallbox, Solaranlage), damit die Auswertung prüfen kann, ob er Störungen verursacht;
- das **Gerätebuch:** Geräteangaben, Einsätze mit Standort (auf 0,1° gerundet), Ausstattung des Standorts und Freigabe für den zentralen ENAMS-Server.

Gespeichert wird immer UTC; erfasst und angezeigt wird wahlweise in Ortszeit oder UTC. Die Exporte (`enams-interventions/1`, `enams-logbook/1`, `enams-full/1`) sind durch JSON-Schemata festgelegt und gehen in die Auswertung.

## Hinweis

Dies ist ein privates Projekt eines Funkamateurs. Es ist kein offizieller Bestandteil von ENAMS und wird vom [ENAMS-Projektteam](https://www.enams.de/index.php/de/das-team) weder entwickelt noch geprüft, freigegeben oder betreut.

- Der Name ENAMS bezeichnet nur das Messsystem, für das die App gedacht ist.
- Exportformate und die vorgesehene Übertragung an den zentralen ENAMS-Server sind Vorschläge dieses Projekts. Sie sind nicht mit dem ENAMS-Projektteam abgestimmt.
- Die Farbgebung ist an den DARC e.V. angelehnt. Daraus folgt keine Verbindung zum DARC e.V.
- Fragen und Fehlermeldungen zu dieser App bitte als [Issue](https://github.com/DA1EE/enams_log/issues) in diesem Repository, nicht an das ENAMS-Projektteam.
- Die Nutzung erfolgt auf eigene Verantwortung und ohne Gewähr (siehe [Lizenz](LICENSE)).

## Stand

| Teil | Stand |
| --- | --- |
| Architektur | Version 0.34 (arc42), [architecture/](architecture/) |
| Browser-Version (Variante C) | Version 0.3.0, [webapp/](webapp/): installierbare Web-App, Daten nur im Browser (IndexedDB), offline nutzbar, auf iPhone und Chromium getestet |
| Pi-Version (Python, Flask, MariaDB) | noch nicht begonnen; nutzt dieselbe Oberfläche |

## Ordner

| Ordner | Inhalt |
| --- | --- |
| [architecture/](architecture/) | [Architekturdokument](architecture/Architektur_WebApp_Eingriffsprotokoll.md) und Anhänge A–G: Datenbankschema, Umfeld des Standorts, Schnittstellen, Testkatalog, Bestätigungsregel der Auswertung, [Schnittstellenspezifikation der Exportdaten](architecture/anhang/G_Schnittstellenspezifikation_Exporte.md); [JSON-Schemata](architecture/anhang/schemas/) der Exportformate |
| [webapp/](webapp/) | gemeinsame Oberfläche und Browser-Version; Aufbau, Tests und Auslieferung in [webapp/README.md](webapp/README.md) |

## Schnellstart

```sh
cd webapp
python3 -m http.server 8765 --bind 127.0.0.1    # dann http://127.0.0.1:8765/
node tests/run.mjs && node tests/banner.mjs      # Tests (Node 22 oder neuer)
```

Keine Abhängigkeiten, kein Build-Schritt.

## Datenschutz

Die Browser-Version sendet keine Daten an einen Server; sie verlassen den Browser nur als Exportdatei. Die App startet leer. In die Oberfläche gehören keine personenbezogenen Daten (Namen, Rufzeichen, Adressen).

## Lizenz

[MIT](LICENSE)
