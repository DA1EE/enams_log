// Abgeleiteter Zustandsverlauf (8.1.3) und SVG „Kategorie über Tage“ (8.10.1).
// Nur Anzeige; die Auswertung verwendet ihn nicht. Tage und Uhrzeiten in der Anzeigezone (ADR-76).

import { zoneDayStart, zoneNextDay, zoneDayParts, formatZoneTime } from './time.js';

const ms = (utc) => Date.parse(utc);
const pad = (n) => String(n).padStart(2, '0');

export function deriveState(interventions, nowMs = Date.now()) {
  const events = interventions.filter((e) => !e.cancelled_utc).sort((a, b) => ms(a.occurred_utc) - ms(b.occurred_utc));
  const defined = events.filter((e) => e.switching !== 'undefined');
  const segments = defined.map((e, i) => {
    const next = defined[i + 1];
    return {
      from: ms(e.occurred_utc), to: next ? ms(next.occurred_utc) : Math.max(nowMs, ms(e.occurred_utc)),
      state: e.switching, missing: !!(next && next.switching === e.switching), open: !next, start: e, end: next || null,
    };
  });
  return { events, segments };
}

// Tage der Anzeigezone von first bis last (ms), höchstens maxDays; ältere werden abgeschnitten.
export function zoneDays(firstMs, lastMs, maxDays = 31) {
  const days = [];
  let cur = zoneDayStart(Math.max(firstMs, zoneDayStart(lastMs) - (maxDays + 2) * 86400000));
  while (cur <= lastMs) {
    const next = zoneNextDay(cur);
    days.push({ start: cur, end: next, parts: zoneDayParts(cur) });
    cur = next;
  }
  return days.slice(-maxDays);
}

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const WD_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

const escText = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const hm = (t) => formatZoneTime(new Date(t).toISOString());
function dayLabel(p, narrow) {
  const dd = `${pad(p.day)}.${pad(p.month)}.`;
  return narrow ? `${WD[p.weekday]} ${dd}` : `${WD_LONG[p.weekday].slice(0, 2)}, ${dd}`;
}

export function timelineSvg({ events, segments, days, narrow, label }) {
  const W = narrow ? 420 : 1000;
  const L = narrow ? 70 : 92;
  const R = W - 8;
  const B = R - L;
  const Hk = 26;
  const Hz = narrow ? 40 : 38;
  const H = Hk + days.length * Hz + 6;
  const hours = narrow ? [0, 6, 12, 18, 24] : [0, 3, 6, 9, 12, 15, 18, 21, 24];
  let svg = `<svg class="tl" style="font-size:${narrow ? 14 : 13}px" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escText(label)}">
    <defs><pattern id="schraffur" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7"/><path d="M0 0V7"/></pattern></defs>`;
  // Stundenachse: nominell 0–24 Uhr; Tage mit Zeitumstellung werden auf die Zeilenbreite gestaucht bzw. gestreckt.
  for (const h of hours) {
    const xx = L + (h / 24) * B;
    svg += `<line class="gitter" x1="${xx}" x2="${xx}" y1="${Hk - 6}" y2="${H - 4}"/><text x="${xx}" y="16" text-anchor="${h === 24 ? 'end' : h === 0 ? 'start' : 'middle'}">${pad(h)}</text>`;
  }
  days.forEach((day, i) => {
    const y = Hk + i * Hz;
    const mid = y + Hz / 2;
    const len = day.end - day.start;
    const x = (t) => L + ((t - day.start) / len) * B;
    svg += `<line class="gitter" x1="${L}" x2="${R}" y1="${y + Hz}" y2="${y + Hz}"/>`;
    const hoursOfDay = Math.round(len / 3600000);
    svg += `<text class="tagtext" x="2" y="${mid + 5}">${dayLabel(day.parts, narrow)}</text>`;
    if (hoursOfDay !== 24) svg += `<text x="${L - 4}" y="${y + Hz - 4}" text-anchor="end" font-size="10">${hoursOfDay} h</text>`;
    for (const s of segments) {
      const a = Math.max(s.from, day.start);
      const b = Math.min(s.to, day.end);
      if (b <= a) continue;
      const x1 = x(a); const x2 = x(b);
      const what = s.state === 'on' ? 'eingeschaltet' : 'ausgeschaltet';
      svg += `<rect class="${s.state === 'on' ? 'ein' : 'aus'}" x="${x1}" y="${y + 9}" width="${Math.max(x2 - x1, 1.5)}" height="${Hz - 18}" rx="2"><title>${what} ab ${hm(s.from)}${s.end ? ` bis ${hm(s.to)}` : ' (offen)'}${s.missing ? '. Gegenereignis nicht protokolliert' : ''}</title></rect>`;
      if (s.missing) svg += `<rect class="fehlt" x="${x1}" y="${y + 5}" width="${Math.max(x2 - x1, 1.5)}" height="${Hz - 10}" rx="3"/>`;
    }
    for (const e of events) {
      const t = ms(e.occurred_utc);
      if (t < day.start || t >= day.end) continue;
      const xx = x(t);
      if (e.uncertainty_min) {
        const d = (e.uncertainty_min * 60000 * B) / len;
        svg += `<line class="unsicher" x1="${Math.max(L, xx - d)}" x2="${Math.min(R, xx + d)}" y1="${y + 5}" y2="${y + 5}"/>`;
      }
      const tip = `${hm(t)}${e.uncertainty_min ? ` ± ${e.uncertainty_min} min` : ''} ${e.switching === 'on' ? 'ein' : e.switching === 'off' ? 'aus' : 'undefiniert'}: ${escText(e.description)}`;
      if (e.switching === 'undefined') svg += `<path class="raute" d="M${xx} ${mid - 8}L${xx + 8} ${mid}L${xx} ${mid + 8}L${xx - 8} ${mid}Z"><title>${tip}</title></path>`;
      else svg += `<line class="strich" x1="${xx}" x2="${xx}" y1="${y + 3}" y2="${y + Hz - 3}"><title>${tip}</title></line>`;
    }
  });
  return svg + '</svg>';
}
