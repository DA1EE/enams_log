// Zeitfunktionen. Gespeichert wird immer UTC im Format YYYY-MM-DDTHH:MM:SSZ (R1).
// Ortszeit gibt es nur in der Oberfläche (8.6); dort wahlweise auch UTC (ADR-76).

export const UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_UTC = '9999-12-31T23:59:59Z';

export function toUtc(date) {
  return date.toISOString().slice(0, 19) + 'Z';
}

export function nowUtc() {
  return toUtc(new Date());
}

export function isUtc(s) {
  if (typeof s !== 'string' || !UTC_RE.test(s)) return false;
  const d = new Date(s);
  return !Number.isNaN(d.getTime()) && toUtc(d) === s;
}

export function addSeconds(utc, seconds) {
  return toUtc(new Date(new Date(utc).getTime() + seconds * 1000));
}

export function diffSeconds(a, b) {
  return (new Date(a).getTime() - new Date(b).getTime()) / 1000;
}

// G6: reines Datum als Beginn = 00:00:00 UTC, als Ende = 23:59:59 UTC.
export function dateStart(date) { return `${date}T00:00:00Z`; }
export function dateEnd(date) { return `${date}T23:59:59Z`; }

// Wert aus der API (from/to): UTC-Zeitpunkt oder reines Datum (G6).
export function parseBound(value, kind) {
  if (value === undefined || value === null || value === '') return null;
  if (DATE_RE.test(value)) return kind === 'end' ? dateEnd(value) : dateStart(value);
  if (isUtc(value)) return value;
  return undefined;
}

export function isDateOnlyStart(utc) { return typeof utc === 'string' && utc.endsWith('T00:00:00Z'); }
export function isDateOnlyEnd(utc) { return typeof utc === 'string' && utc.endsWith('T23:59:59Z'); }

// ---------- Anzeigezone (ADR-76) ----------
// Die Oberfläche zeigt und erfasst Zeiten in der Anzeigezone: Ortszeit des Geräts
// (Standard) oder UTC, umschaltbar. Die jeweils andere Zeit steht daneben (8.6).
// Gespeichert wird immer UTC; reine Daten bleiben UTC-Tage (G6, ADR-53).

let zoneMode = 'local';
export function setZoneMode(mode) { zoneMode = mode === 'utc' ? 'utc' : 'local'; }
export function getZoneMode() { return zoneMode; }
export const isUtcMode = () => zoneMode === 'utc';
export function zoneLabel() { return isUtcMode() ? 'UTC' : 'Ortszeit'; }
export function otherZoneLabel() { return isUtcMode() ? 'Ortszeit' : 'UTC'; }

const pad = (n) => String(n).padStart(2, '0');

// Eingabefelder (Datum, Uhrzeit in der Anzeigezone) -> UTC. In Ortszeit löst der Browser
// Zeitumstellungen auf; die Anzeige daneben zeigt das Ergebnis.
export function zoneToUtc(dateStr, timeStr, mode = zoneMode) {
  if (!DATE_RE.test(dateStr || '')) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = (timeStr || '00:00').split(':').map(Number);
  if ([hh, mm].some(Number.isNaN)) return null;
  const date = mode === 'utc' ? new Date(Date.UTC(y, m - 1, d, hh, mm, 0, 0)) : new Date(y, m - 1, d, hh, mm, 0, 0);
  if (Number.isNaN(date.getTime())) return null;
  return toUtc(date);
}

export function utcToZoneParts(utc, mode = zoneMode) {
  const d = new Date(utc);
  if (mode === 'utc') return { date: utc.slice(0, 10), time: utc.slice(11, 16) };
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

// Datumstext + n Tage (Kalenderrechnung ohne Zeitzone)
export function addDaysToDate(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const fmtCache = new Map();
function fmt(options, mode) {
  const key = mode + JSON.stringify(options);
  if (!fmtCache.has(key)) fmtCache.set(key, new Intl.DateTimeFormat('de-DE', mode === 'utc' ? { ...options, timeZone: 'UTC' } : options));
  return fmtCache.get(key);
}

export function formatUtc(utc, withSeconds = false) {
  if (!utc) return '';
  const d = utc.slice(8, 10) + '.' + utc.slice(5, 7) + '.' + utc.slice(0, 4);
  const t = withSeconds ? utc.slice(11, 19) : utc.slice(11, 16);
  return `${d} ${t} UTC`;
}

export function formatUtcTime(utc, withSeconds = false) {
  return (withSeconds ? utc.slice(11, 19) : utc.slice(11, 16)) + ' UTC';
}

// Datum und Uhrzeit in der Anzeigezone; in UTC mit dem Zusatz „UTC“.
export function formatZone(utc, withSeconds = false, mode = zoneMode) {
  if (!utc) return '';
  if (mode === 'utc') return formatUtc(utc, withSeconds);
  return fmt({ day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}) }, 'local').format(new Date(utc));
}

// nur Uhrzeit in der Anzeigezone, ohne Zusatz
export function formatZoneTime(utc, withSeconds = false, mode = zoneMode) {
  return fmt({ hour: '2-digit', minute: '2-digit', ...(withSeconds ? { second: '2-digit' } : {}) }, mode).format(new Date(utc));
}

export function formatZoneDay(utc, mode = zoneMode) {
  return fmt({ weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' }, mode).format(new Date(utc));
}

// Die jeweils andere Zone, als zweite Angabe neben der Anzeigezone.
export function formatOther(utc, withSeconds = false) {
  return isUtcMode() ? `${formatZone(utc, withSeconds, 'local')} Ortszeit` : formatUtc(utc, withSeconds);
}
export function formatOtherTime(utc) {
  return isUtcMode() ? `${formatZoneTime(utc, false, 'local')} Ortszeit` : formatUtcTime(utc);
}

// Gerätebuch (ADR-53): reine Daten als Datum mit „UTC“, sonst Anzeigezone.
export function formatLogbookTime(utc) {
  if (!utc) return '';
  if (isDateOnlyStart(utc) || isDateOnlyEnd(utc)) {
    return `${utc.slice(8, 10)}.${utc.slice(5, 7)}.${utc.slice(0, 4)} (UTC)`;
  }
  return formatZone(utc);
}

export function localTimeZone() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
}

export function zoneName() { return isUtcMode() ? 'UTC' : `Ortszeit, ${localTimeZone()}`; }

export function zoneDayKey(utc) {
  return utcToZoneParts(utc).date;
}

// Tage der Anzeigezone für „Kategorie über Tage“: Beginn (ms) eines Tages und des nächsten.
// In Ortszeit haben Tage mit Zeitumstellung 23 bzw. 25 Stunden, in UTC immer 24.
export function zoneDayStart(ms, mode = zoneMode) {
  if (mode === 'utc') return Math.floor(ms / 86400000) * 86400000;
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
export function zoneNextDay(startMs, mode = zoneMode) {
  if (mode === 'utc') return startMs + 86400000;
  const d = new Date(startMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}
export function zoneDayParts(ms, mode = zoneMode) {
  const d = new Date(ms);
  return mode === 'utc'
    ? { weekday: d.getUTCDay(), day: d.getUTCDate(), month: d.getUTCMonth() + 1 }
    : { weekday: d.getDay(), day: d.getDate(), month: d.getMonth() + 1 };
}
