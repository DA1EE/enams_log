// Bedingungen des Hinweisbands (8.15, Anhang D.9), ohne Browser.
//   node tests/banner.mjs
import { bannerMessages } from '../js/persist.js';

const now = Date.parse('2026-12-13T10:00:00Z');
const ds = (o) => ({ id: 'x', enams_id: 332, device_name: 'Franken 2', has_data: true, last_export_utc: null, changes_since_export: 0, ...o });
const P = { supported: true, persisted: true };
const cases = [
  ['leer, Desktop: kein Band', { datasets: [ds({ has_data: false })], persist: { persisted: false } }, []],
  ['Eingriff erfasst, nie exportiert', { datasets: [ds({ changes_since_export: 1 })], persist: P }, ['Deine Daten liegen nur in diesem Browser. Noch nie exportiert.']],
  ['Export vor 8 Tagen, 3 Änderungen', { datasets: [ds({ last_export_utc: '2026-12-05T09:00:00Z', changes_since_export: 3 })], persist: P }, ['Letzter Export vor 8 Tagen. Seitdem 3 Änderungen.']],
  ['Export vor 8 Tagen, keine Änderung', { datasets: [ds({ last_export_utc: '2026-12-05T09:00:00Z' })], persist: P }, []],
  ['Export vor 3 Tagen, Änderungen', { datasets: [ds({ last_export_utc: '2026-12-10T09:00:00Z', changes_since_export: 5 })], persist: P }, []],
  ['nicht dauerhaft', { datasets: [ds({ last_export_utc: '2026-12-12T09:00:00Z' })], persist: { persisted: false } }, ['Der Browser kann diese Daten löschen. Bitte regelmäßig exportieren.']],
  ['iPhone, nicht vom Home-Bildschirm', { datasets: [ds({ has_data: false })], persist: P, ios: true, standalone: false }, ['Bitte zum Home-Bildschirm hinzufügen. Sonst löscht Safari die Daten nach 7 Tagen ohne Nutzung.']],
  ['iPhone, vom Home-Bildschirm', { datasets: [ds({ has_data: false })], persist: P, ios: true, standalone: true }, []],
  ['zwei Datenbestände: mit Name', { datasets: [ds({ last_export_utc: '2026-12-12T09:00:00Z' }), ds({ id: 'y', enams_id: 400, device_name: 'Oberpfalz 1', last_export_utc: '2026-12-01T09:00:00Z', changes_since_export: 1 })], persist: P },
    ['ENAMS 400 Oberpfalz 1: Letzter Export vor 12 Tagen. Seitdem 1 Änderung.']],
];
let fail = 0;
for (const [name, args, want] of cases) {
  const got = bannerMessages({ ios: false, standalone: false, now, ...args });
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`  ${ok ? 'ok   ' : 'FEHLER'} D.9 Hinweis: ${name}${ok ? '' : `\n         ${JSON.stringify(got)}`}`);
}
console.log(`\n${cases.length - fail} bestanden, ${fail} fehlgeschlagen`);
process.exit(fail ? 1 : 0);
