// Oberfläche (8.10): eine einzige Oberfläche für alle Varianten (ADR-69).
// Sie spricht nur über die API (lokal oder HTTP) mit den Daten.

import { createApi } from './api.js';
import * as T from './time.js';
import { uuid } from './uuid.js';
import { roundCoordinate, APP_VERSION } from './domain.js';
import { deriveState, zoneDays, timelineSvg } from './views.js';
import { requestPersistence, storageEstimate, bannerMessages, isIos } from './persist.js';

// ---------- Grundlagen ----------

const main = document.getElementById('main');
const dlg = document.getElementById('dlg');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
let api;

const ui = {
  page: 'erfassen', prefill: null, formUid: uuid(),
  filter: { from: '', to: '', cat: '', sw: '', cancelled: false },
  tlCat: null, tlDays: 14, depSel: null, standAm: '', showCancelledDeps: false,
  persist: { supported: false, persisted: false }, datasets: [], local: true,
  exportRange: { from: '', to: '', cancelled: false, history: false },
};

const PAGES = ['erfassen', 'eingriffe', 'tage', 'geraetebuch', 'mehr'];

async function call(method, path, body) {
  return (await api.request(method, path, body)).body;
}
const get = (path) => call('GET', path);

function errText(e) {
  if (e && e.code === 'database_unavailable') return `${e.message} Die Eingaben bleiben im Formular.`;
  return e && e.message ? e.message : String(e);
}

function showError(id, e) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = `<div class="fehlerkasten" role="alert">${esc(errText(e))}</div>`;
}

let toastTimer;
function toast(text) {
  const t = document.getElementById('toast');
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
}

function openDialog(html) {
  dlg.innerHTML = html;
  if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
  const first = dlg.querySelector('input:not([type=hidden]):not([type=radio]),select,textarea,button');
  if (first) first.focus();
}
function closeDialog() { if (dlg.open) dlg.close(); dlg.innerHTML = ''; }
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog(); });

// Datei speichern; auf dem iPhone über „Teilen → In Dateien sichern“ (6.14).
async function saveFile(filename, text, type) {
  const blob = new Blob([text], { type: type || 'application/octet-stream' });
  if (isIos() && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: blob.type });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}

async function exportFile(path) {
  const r = await api.request('GET', path);
  const text = typeof r.body === 'string' ? r.body : JSON.stringify(r.body, null, 2);
  await saveFile(r.filename || 'export.json', text, r.contentType);
  return r;
}

async function exportFullNow() {
  try {
    await exportFile('/api/export/full');
    toast('Gesamtexport erstellt');
  } catch (e) { toast(errText(e)); }
  await render();
}

// ---------- Anzeigehilfen ----------

const SW_TEXT = { on: 'ein', off: 'aus', undefined: 'undefiniert' };
const SW_CLASS = { on: 'ein', off: 'aus', undefined: 'undefiniert' };
const swMark = (s) => `<span class="sch ${SW_CLASS[s]}"><i></i>${SW_TEXT[s]}</span>`;

const FIELD_NAMES = {
  occurred_utc: 'Zeitpunkt', uncertainty_min: 'Zeitunsicherheit', switching: 'Schaltung', description: 'Beschreibung',
  category_uid: 'Kategorie', cancelled_utc: 'storniert am', cancel_reason: 'Grund', start_utc: 'Von', end_utc: 'Bis',
  location_name: 'Standort', latitude_deg: 'Breitengrad', longitude_deg: 'Längengrad', country: 'Land',
  central_transfer_allowed: 'Übertragung zentral', remark: 'Bemerkung', enams_id: 'ENAMS-ID', device_name: 'Gerätename',
  serial_number: 'Geräte-S/N', recreated_from_uid: 'neu angelegt beim Zusammenführen', interventions_deleted: 'Eingriffe gelöscht',
  deleted: 'gelöscht', field_value: 'Wert', valid_from_utc: 'gültig ab', name: 'Name', deployment_uid: 'Einsatz',
  field_key: 'Feld', recorded_utc: 'erfasst am', row_version: 'Version',
};
const TABLE_NAMES = { intervention: 'Eingriff', deployment: 'Einsatz', site_value: 'Wert eines Einsatzfelds', category: 'Kategorie', device: 'Geräteangaben' };
const REJECT_TEXT = {
  deployment_overlap: 'überschneidet sich mit einem vorhandenen Einsatz',
  site_value_outside_deployment: 'liegt außerhalb des Einsatzzeitraums',
  parent_rejected: 'gehört zu einem Datensatz, der nicht übernommen wurde',
  validation_failed: 'verletzt eine Regel',
};

function changeValue(field, v, cats) {
  if (v === null || v === undefined) return '–';
  if (/_utc$/.test(field) && T.isUtc(v)) return field === 'start_utc' || field === 'end_utc' || field === 'valid_from_utc' ? T.formatLogbookTime(v) : T.formatZone(v);
  if (field === 'switching') return SW_TEXT[v] || v;
  if (field === 'category_uid') return (cats.find((c) => c.uid === v) || {}).name || '(Kategorie)';
  if (v === 'true') return 'ja';
  if (v === 'false') return 'nein';
  if (field === 'uncertainty_min') return `± ${v} min`;
  if (field === 'latitude_deg' || field === 'longitude_deg') return `${String(v).replace('.', ',')}°`;
  return v;
}

function changesHtml(changes, cats) {
  if (!changes.length) return '<p class="leise">Keine Änderungen.</p>';
  return `<table class="liste"><thead><tr><th>Zeitpunkt</th><th>Feld</th><th>alt</th><th>neu</th></tr></thead><tbody>${changes.map((c) => `
    <tr><td class="zahl">${esc(T.formatZone(c.changed_utc))}</td><td>${esc(FIELD_NAMES[c.field_name] || c.field_name)}</td>
    <td>${esc(changeValue(c.field_name, c.old_value, cats))}</td><td>${esc(changeValue(c.field_name, c.new_value, cats))}</td></tr>`).join('')}</tbody></table>`;
}

function fieldValueText(field, value) {
  if (value === null || value === undefined) return 'unbekannt';
  if (field.value_type === 'yes_no') return value === 'yes' ? 'ja' : value === 'no' ? 'nein' : value;
  if (field.value_type === 'choice') return ((field.options || []).find((o) => o.value === value) || {}).label || value;
  if (field.value_type === 'number') return `${String(value).replace('.', ',')}${field.unit ? ` ${field.unit}` : ''}`;
  return value;
}

const coord = (v) => `${String(v).replace('.', ',')}°`;
const PRIVACY = '<div class="hinweis warn">Keine personenbezogenen Daten eingeben, z. B. keine Namen, Rufzeichen oder Adressen.</div>';

function categoryExplanation(id) {
  return `<div class="hinweis" id="${id}">Eine Kategorie steht für eine Vermutung, z. B. „die Wallbox stört“. Verwende für Ein- und Ausschalten desselben Verbrauchers immer dieselbe Kategorie: „Wallbox“ für „Wallbox eingeschaltet“ und „Wallbox ausgeschaltet“.</div>
  <details class="erklaerung"><summary>Warum ist das wichtig?</summary>
    <p>Die Auswertung prüft alle Eingriffe einer Kategorie gemeinsam. Sie sucht Muster wie: Immer wenn Verbraucher X eingeschaltet wird, treten danach breitbandige Störungen auf, und sie verschwinden, wenn Verbraucher X wieder ausgeschaltet wird.</p>
    <p>Erst wenn sich ein solches Muster an mehreren Tagen wiederholt, gilt der Verbraucher als wahrscheinliche Störquelle. Getrennte Kategorien für denselben Verbraucher („Wallbox an“, „Ladung Wallbox“) zerlegen das Muster, und keine Kategorie erreicht genug Treffer.</p>
    <p>Verschiedene Verbraucher gehören dagegen in verschiedene Kategorien, auch wenn sie zur selben Zeit geschaltet werden.</p>
  </details>`;
}

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
const cmp = (s) => norm(s).toLocaleLowerCase('de-DE');

function levenshtein(a, b) {
  const m = a.length; const n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[m][n];
}

// Datums- und Zeitfelder in der Anzeigezone → UTC. Ohne Uhrzeit: reines Datum (G6).
function boundFromInputs(date, time, kind) {
  if (!date) return null;
  if (!time) return kind === 'end' ? T.dateEnd(date) : T.dateStart(date);
  return T.zoneToUtc(date, time);
}

function utcHint(utc, dateOnly) {
  if (!utc) return '';
  if (dateOnly) return `= ${T.formatUtc(utc, true)} (ganzer Tag, ohne Umrechnung)`;
  return `= ${T.formatOther(utc)}`;
}

function inputsFromBound(utc, kind) {
  if (!utc) return { date: '', time: '' };
  if ((kind === 'start' && T.isDateOnlyStart(utc)) || (kind === 'end' && T.isDateOnlyEnd(utc))) return { date: utc.slice(0, 10), time: '' };
  return T.utcToZoneParts(utc);
}

// ---------- Kopf, Hinweisband, Navigation ----------

async function refreshFrame() {
  const head = document.getElementById('kopf-bestand');
  const band = document.getElementById('band');
  if (!ui.local) { head.hidden = true; band.hidden = true; return; }
  const ds = await get('/local/datasets');
  ui.datasets = ds.datasets;
  const active = ds.datasets.find((d) => d.active);
  if (ds.datasets.length > 1 && active) {
    head.hidden = false;
    head.innerHTML = active.enams_id !== null && active.enams_id !== undefined
      ? `ENAMS ${esc(active.enams_id)}${active.device_name ? `<span class="bestand-name"> · ${esc(active.device_name)}</span>` : ''}`
      : 'ohne Geräteangaben';
    head.title = `Aktiver Datenbestand${active.device_name ? `: ${active.device_name}` : ''}`;
  } else head.hidden = true;
  const msgs = bannerMessages({ datasets: ds.datasets, persist: ui.persist });
  band.hidden = msgs.length === 0;
  band.innerHTML = msgs.length ? `<div class="innen"><ul>${msgs.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
    <button class="btn" type="button" data-a="export-jetzt">Jetzt exportieren</button></div>` : '';
}

function setNav() {
  document.querySelectorAll('nav.haupt button').forEach((b) => {
    if (b.dataset.tab === ui.page) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}

function footer() {
  return `<p class="fuss">ENAMS Eingriffe und Gerätebuch · App ${APP_VERSION} · ${ui.local ? 'Browser-Version, Daten nur in diesem Browser' : 'ENAMS-Gerät'}</p>`;
}

let renderSeq = 0;
async function render() {
  const seq = ++renderSeq;
  setNav();
  try {
    await refreshFrame();
    const html = await PAGE_RENDER[ui.page]();
    if (seq !== renderSeq) return;
    main.innerHTML = html + footer();
    PAGE_WIRE[ui.page]?.();
  } catch (e) {
    if (seq !== renderSeq) return;
    main.innerHTML = `<div class="fehlerkasten" role="alert">${esc(errText(e))}</div>${footer()}`;
  }
}

function go(page) {
  if (location.hash !== `#${page}`) location.hash = page; else render();
}

window.addEventListener('hashchange', () => {
  const p = location.hash.slice(1);
  ui.page = PAGES.includes(p) ? p : 'erfassen';
  closeDialog();
  render().then(() => { main.focus({ preventScroll: true }); window.scrollTo(0, 0); });
});

// ---------- Erfassen ----------

async function pageErfassen() {
  const [cats, device, recent] = await Promise.all([get('/api/categories'), get('/api/device'), get('/api/interventions')]);
  ui.cats = cats;
  const v = ui.prefill || {};
  const t = T.utcToZoneParts(v.occurred_utc || T.nowUtc());
  const lastCats = [...new Map(recent.slice().sort((a, b) => b.recorded_utc.localeCompare(a.recorded_utc))
    .map((i) => [i.category_uid, i.category])).values()].slice(0, 6);
  const sw = v.switching || 'undefined';
  const unc = v.uncertainty_min || null;
  return `
  ${device ? '' : `<p class="banner">Noch keine Geräteangaben. Bitte im <a href="#geraetebuch">Gerätebuch</a> ENAMS-ID, Gerätename und Seriennummer erfassen und einen Einsatz anlegen.</p>`}
  <div class="uhr" aria-live="off"><span class="zeit" id="uhr-zeit">--:--:--</span><span class="zone">${T.zoneLabel()}</span><span class="rest" id="uhr-rest"></span></div>
  <h1>Eingriff erfassen</h1>
  ${v.title ? `<p class="banner">${esc(v.title)}</p>` : ''}
  <form data-form="erfassen" data-uid="${ui.formUid}" novalidate>
    ${interventionFields('e', { date: t.date, time: t.time, unc, sw, description: v.description || '', category: v.category || '' }, cats, lastCats)}
    <div id="e-fehler"></div>
    <button class="btn voll" type="submit">Eingriff speichern</button>
    ${ui.prefill ? '<div class="knoepfe"><button class="btn ruhig" type="button" data-a="vorbelegung-weg">Formular leeren</button></div>' : ''}
  </form>`;
}

function interventionFields(p, v, cats, lastCats = []) {
  return `
    <div class="feld"><span class="lbl">Zeitpunkt (${T.zoneLabel()})</span>
      <div class="zeile">
        <input type="date" name="datum" value="${esc(v.date)}" aria-label="Datum (${T.zoneLabel()})" required>
        <input type="time" name="zeit" value="${esc(v.time)}" aria-label="Uhrzeit (${T.zoneLabel()})" required>
        <button class="btn ruhig fest" type="button" data-a="jetzt">Jetzt</button>
      </div>
      <div class="hinweis" data-utc-fuer="datum"></div>
    </div>
    <div class="feld"><span class="lbl" id="${p}-l-gen">Zeitangabe</span>
      <div class="seg" role="radiogroup" aria-labelledby="${p}-l-gen">
        <label><input type="radio" name="genau" value="genau" ${v.unc ? '' : 'checked'}><span>genau</span></label>
        <label><input type="radio" name="genau" value="ungefaehr" ${v.unc ? 'checked' : ''}><span>ungefähr</span></label>
      </div>
      <div data-unsicher ${v.unc ? '' : 'hidden'} style="margin-top:8px">
        <label class="leise" for="${p}-uns">Unsicherheit ± Minuten</label>
        <input id="${p}-uns" name="unsicherheit" type="number" inputmode="numeric" min="1" max="1440" step="1" value="${v.unc || 30}">
      </div>
    </div>
    <div class="feld"><span class="lbl" id="${p}-l-sch">Schaltung</span>
      <div class="seg" role="radiogroup" aria-labelledby="${p}-l-sch">
        ${['on', 'off', 'undefined'].map((s) => `<label><input type="radio" name="schaltung" value="${s}" ${s === v.sw ? 'checked' : ''}><span><span class="sch ${SW_CLASS[s]}"><i></i></span>${SW_TEXT[s]}</span></label>`).join('')}
      </div>
      <div class="hinweis">Was wurde getan? Ob das eine Störung startet oder beendet, ermittelt die Auswertung.</div>
    </div>
    <div class="feld"><label for="${p}-beschr">Beschreibung</label>
      <textarea id="${p}-beschr" name="beschreibung" maxlength="2000" placeholder="z. B. Wallbox eingeschaltet">${esc(v.description)}</textarea>
      ${PRIVACY}
    </div>
    <div class="feld"><label for="${p}-kat">Kategorie</label>
      <input id="${p}-kat" name="kategorie" type="text" list="${p}-kat-liste" autocomplete="off" maxlength="100" value="${esc(v.category)}" placeholder="z. B. Wallbox" aria-describedby="${p}-kat-erkl">
      <datalist id="${p}-kat-liste">${cats.map((c) => `<option value="${esc(c.name)}">`).join('')}</datalist>
      <div data-kat-vorschlag></div>
      ${lastCats.length ? `<div class="chips" aria-label="Zuletzt verwendet">${lastCats.map((n) => `<button class="chip" type="button" data-a="kat-chip" data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
      <div data-kat-hinweis></div>
      ${PRIVACY}
      ${categoryExplanation(`${p}-kat-erkl`)}
    </div>`;
}

function wireInterventionForm(f) {
  const cats = ui.cats || [];
  const utcEl = f.querySelector('[data-utc-fuer="datum"]');
  const showUtc = () => {
    const u = f.datum.value && f.zeit.value ? T.zoneToUtc(f.datum.value, f.zeit.value) : null;
    utcEl.textContent = u ? `= ${T.formatOther(u)}` : 'Bitte Datum und Uhrzeit angeben.';
  };
  f.datum.addEventListener('input', showUtc); f.zeit.addEventListener('input', showUtc); showUtc();
  f.querySelectorAll('input[name=genau]').forEach((r) => r.addEventListener('change', () => {
    f.querySelector('[data-unsicher]').hidden = f.genau.value !== 'ungefaehr';
  }));
  const katHint = () => {
    const el = f.querySelector('[data-kat-hinweis]');
    const n = norm(f.kategorie.value);
    if (!n) { el.innerHTML = ''; return; }
    const same = cats.find((c) => cmp(c.name) === cmp(n));
    if (same) { el.innerHTML = `<div class="hinweis">Bestehende Kategorie: ${esc(same.name)}</div>`; return; }
    const similar = cats.filter((c) => { const a = cmp(c.name); const b = cmp(n); return levenshtein(a, b) <= 2 || (b.length >= 4 && (a.includes(b) || b.includes(a))); });
    el.innerHTML = `<div class="hinweis warn">Neue Kategorie „${esc(n)}“ wird angelegt.${similar.length ? ` Ähnlich: ${similar.map((c) => `<button class="chip" type="button" data-a="kat-chip" data-name="${esc(c.name)}">${esc(c.name)}</button>`).join(' ')}` : ''}</div>`;
  };
  const katSuggest = () => {
    const el = f.querySelector('[data-kat-vorschlag]');
    const text = ` ${cmp(f.beschreibung.value).replace(/[^a-z0-9äöüß]+/g, ' ')} `;
    const hits = cats.filter((c) => cmp(c.name).split(/[^a-z0-9äöüß]+/).filter((w) => w.length >= 4).some((w) => text.includes(` ${w}`)))
      .filter((c) => cmp(c.name) !== cmp(f.kategorie.value)).slice(0, 4);
    el.innerHTML = hits.length ? `<div class="chips" aria-label="Passend zur Beschreibung"><span class="leise" style="align-self:center">Passend zur Beschreibung:</span>${hits.map((c) => `<button class="chip vorschlag" type="button" data-a="kat-chip" data-name="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div>` : '';
  };
  f.kategorie.addEventListener('input', () => { katHint(); katSuggest(); });
  f.beschreibung.addEventListener('input', katSuggest);
  f.addEventListener('kat-gesetzt', () => { katHint(); katSuggest(); });
  katHint(); katSuggest();
}

function interventionBody(f) {
  const occurred = f.datum.value && f.zeit.value ? T.zoneToUtc(f.datum.value, f.zeit.value) : null;
  return {
    occurred_utc: occurred,
    uncertainty_min: f.genau.value === 'ungefaehr' ? Number(f.unsicherheit.value) : null,
    switching: f.schaltung.value || 'undefined',
    description: f.beschreibung.value,
    category_name: f.kategorie.value,
  };
}

function wireErfassen() {
  const f = main.querySelector('form[data-form="erfassen"]');
  wireInterventionForm(f);
  tick();
}

function tick() {
  const z = document.getElementById('uhr-zeit');
  if (!z) return;
  const d = new Date();
  const now = T.toUtc(d);
  z.textContent = T.formatZoneTime(now, true);
  const r = document.getElementById('uhr-rest');
  if (r) r.textContent = `${T.formatZoneDay(now)} · ${T.isUtcMode() ? `${T.formatZoneTime(now, true, 'local')} Ortszeit` : T.formatUtcTime(now, true)}`;
}
setInterval(tick, 1000);

// ---------- Eingriffe ----------

function entryHtml(i) {
  const tl = T.formatZoneTime(i.occurred_utc);
  return `<button type="button" class="eintrag ${i.cancelled_utc ? 'storniert' : ''}" data-a="detail" data-uid="${i.uid}">
    <span class="t">${tl}${i.uncertainty_min ? `<span class="utc">± ${i.uncertainty_min} min</span>` : ''}<span class="utc">${T.formatOtherTime(i.occurred_utc)}</span></span>
    <span class="k">${esc(i.category)} ${swMark(i.switching)}${i.cancelled_utc ? ' <span class="marke">storniert</span>' : ''}</span>
    <span class="b">${esc(i.description)}</span>
    <span class="m">erfasst ${esc(T.formatZone(i.recorded_utc))}${i.deployment_uid ? '' : ' · außerhalb eines Einsatzes'}</span>
  </button>`;
}

// Tage der Anzeigezone als UTC-Zeitraum für die API
function zoneRange(fromDate, toDate) {
  const q = [];
  if (fromDate) q.push(`from=${enc(T.zoneToUtc(fromDate, '00:00'))}`);
  if (toDate) {
    const next = T.zoneToUtc(T.addDaysToDate(toDate, 1), '00:00');
    q.push(`to=${enc(T.toUtc(new Date(Date.parse(next) - 1000)))}`);
  }
  return q;
}

async function pageEingriffe() {
  const f = ui.filter;
  const q = zoneRange(f.from, f.to);
  if (f.cat) q.push(`category_uid=${enc(f.cat)}`);
  if (f.sw) q.push(`switching=${enc(f.sw)}`);
  if (f.cancelled) q.push('include_cancelled=1');
  const [cats, list] = await Promise.all([get('/api/categories'), get(`/api/interventions?${q.join('&')}`)]);
  ui.cats = cats;
  const groups = new Map();
  for (const i of list.slice().reverse()) {
    const k = T.zoneDayKey(i.occurred_utc);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  }
  return `<h1>Eingriffe</h1>
  <form class="filter" data-form="filter">
    <div><label for="f-von">von (${T.zoneLabel()})</label><input id="f-von" name="von" type="date" value="${esc(f.from)}"></div>
    <div><label for="f-bis">bis (${T.zoneLabel()})</label><input id="f-bis" name="bis" type="date" value="${esc(f.to)}"></div>
    <div><label for="f-kat">Kategorie</label><select id="f-kat" name="kat"><option value="">alle</option>${cats.map((c) => `<option value="${c.uid}" ${c.uid === f.cat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div><label for="f-sch">Schaltung</label><select id="f-sch" name="sch"><option value="">alle</option>${['on', 'off', 'undefined'].map((s) => `<option value="${s}" ${s === f.sw ? 'selected' : ''}>${SW_TEXT[s]}</option>`).join('')}</select></div>
    <label class="check"><input type="checkbox" name="storno" ${f.cancelled ? 'checked' : ''}> stornierte zeigen</label>
  </form>
  ${list.length ? '' : '<p class="flaeche leer">Keine Eingriffe für diese Auswahl.</p>'}
  ${[...groups.entries()].map(([day, items]) => `<div class="tag-kopf">${esc(T.formatZoneDay(items[0].occurred_utc))}</div>${items.map(entryHtml).join('')}`).join('')}
  <p class="leise" style="margin-top:12px">Zeiten in ${esc(T.zoneName())}, darunter ${T.otherZoneLabel()}.</p>`;
}

async function detailDialog(uid) {
  const [i, deps, cats] = await Promise.all([get(`/api/interventions/${uid}`), get('/api/deployments'), get('/api/categories')]);
  ui.cats = cats;
  const dep = deps.find((d) => d.uid === i.deployment_uid);
  openDialog(`<div class="inhalt"><h2>Eingriff</h2>
    <dl class="angaben">
      <dt>Zeitpunkt</dt><dd class="zahl">${esc(T.formatZone(i.occurred_utc))}<span class="utc">${esc(T.formatOther(i.occurred_utc, true))}</span></dd>
      <dt>Zeitangabe</dt><dd>${i.uncertainty_min ? `ungefähr, ± ${i.uncertainty_min} min` : 'genau'}</dd>
      <dt>Schaltung</dt><dd>${swMark(i.switching)}</dd>
      <dt>Kategorie</dt><dd>${esc(i.category)}</dd>
      <dt>Beschreibung</dt><dd>${esc(i.description)}</dd>
      <dt>Einsatz</dt><dd>${dep ? `${esc(dep.location_name)} <span class="utc">${esc(T.formatLogbookTime(dep.start_utc))} – ${dep.end_utc ? esc(T.formatLogbookTime(dep.end_utc)) : 'laufend'}; Übertragung zentral: ${dep.central_transfer_allowed ? 'ja' : 'nein'}</span>` : 'außerhalb eines Einsatzes'}</dd>
      <dt>Erfasst</dt><dd class="zahl">${esc(T.formatZone(i.recorded_utc))}</dd>
      ${i.cancelled_utc ? `<dt>Storniert</dt><dd>${esc(T.formatZone(i.cancelled_utc))}${i.cancel_reason ? `: ${esc(i.cancel_reason)}` : ''}</dd>` : ''}
    </dl>
    <h3>Änderungsprotokoll</h3>
    ${changesHtml(i.changes, cats)}
    <div class="knoepfe">
      ${!i.cancelled_utc && i.switching !== 'undefined' ? `<button class="btn ruhig" type="button" data-a="gegenstueck" data-uid="${i.uid}">Gegenstück erfassen</button>` : ''}
      ${!i.cancelled_utc ? `<button class="btn ruhig" type="button" data-a="korrigieren" data-uid="${i.uid}">Korrigieren</button>
      <button class="btn gefahr" type="button" data-a="stornieren" data-uid="${i.uid}">Stornieren</button>` : ''}
      <button class="btn ruhig" type="button" data-a="schliessen">Schließen</button>
    </div></div>`);
}

async function correctDialog(uid) {
  const [i, cats] = await Promise.all([get(`/api/interventions/${uid}`), get('/api/categories')]);
  ui.cats = cats;
  const t = T.utcToZoneParts(i.occurred_utc);
  openDialog(`<form data-form="korrigieren" data-uid="${i.uid}" data-rv="${i.row_version}" novalidate><h2>Eingriff korrigieren</h2>
    ${interventionFields('k', { date: t.date, time: t.time, unc: i.uncertainty_min, sw: i.switching, description: i.description, category: i.category }, cats)}
    <div id="k-fehler"></div>
    <div class="knoepfe"><button class="btn" type="submit">Änderungen speichern</button><button class="btn ruhig" type="button" data-a="schliessen">Abbrechen</button></div>
  </form>`);
  wireInterventionForm(dlg.querySelector('form'));
}

function cancelDialog(kind, uid, extra = '') {
  const what = { eingriff: 'Eingriff', einsatz: 'Einsatz', wert: 'Wert' }[kind];
  openDialog(`<form data-form="storno" data-kind="${kind}" data-uid="${uid}" novalidate><h2>${what} stornieren</h2>
    <p>Stornierte Einträge bleiben mit Grund sichtbar und zählen nicht mehr.${extra}</p>
    ${kind !== 'wert' ? `<div class="feld"><label for="s-grund">Grund (optional)</label><input id="s-grund" name="grund" type="text" maxlength="500"></div>` : ''}
    <div id="s-fehler"></div>
    <div class="knoepfe"><button class="btn gefahr" type="submit">Stornieren</button><button class="btn ruhig" type="button" data-a="schliessen">Abbrechen</button></div></form>`);
}

// ---------- Kategorie über Tage ----------

async function pageTage() {
  const cats = (await get('/api/categories')).filter((c) => c.intervention_count > 0);
  if (!cats.length) return '<h1>Kategorie über Tage</h1><p class="flaeche leer">Noch keine Eingriffe.</p>';
  if (!cats.some((c) => c.uid === ui.tlCat)) ui.tlCat = cats[0].uid;
  const list = await get(`/api/interventions?category_uid=${enc(ui.tlCat)}`);
  const now = Date.now();
  const { events, segments } = deriveState(list, now);
  const first = Date.parse(events[0].occurred_utc);
  const last = Math.max(Date.parse(events[events.length - 1].occurred_utc), now);
  const days = zoneDays(first, last, ui.tlDays);
  const narrow = (main.clientWidth || window.innerWidth) < 620;
  const catName = cats.find((c) => c.uid === ui.tlCat).name;
  const svg = timelineSvg({ events, segments, days, narrow, label: `Zustandsverlauf ${catName}` });
  const gaps = segments.filter((s) => s.missing);
  return `<h1>Kategorie über Tage</h1>
  <div class="zeile">
    <div class="feld"><label for="tl-kat">Kategorie</label><select id="tl-kat" data-change="tl-kat">${cats.map((c) => `<option value="${c.uid}" ${c.uid === ui.tlCat ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div class="feld fest"><label for="tl-tage">Tage</label><select id="tl-tage" data-change="tl-tage">${[7, 14, 31, 92].map((n) => `<option value="${n}" ${n === ui.tlDays ? 'selected' : ''}>letzte ${n}</option>`).join('')}</select></div>
  </div>
  <div class="tl-wrap">${svg}</div>
  <div class="legende">
    <span><i style="background:var(--accent)"></i>eingeschaltet</span>
    <span><i style="background:repeating-linear-gradient(45deg,var(--accent) 0 2px,var(--accent-weak) 2px 6px)"></i>ausgeschaltet</span>
    <span><i style="border:2px dashed var(--warn)"></i>Gegenereignis nicht protokolliert</span>
    <span>◇ undefiniert</span><span>leer: Zustand unbekannt</span>
  </div>
  ${gaps.length ? `<h2>Hinweise</h2><ul>${gaps.map((s) => `<li>Zwischen ${esc(T.formatZone(s.start.occurred_utc))} und ${esc(T.formatZone(s.end.occurred_utc))} zweimal „${SW_TEXT[s.state]}“: Gegenereignis nicht protokolliert.</li>`).join('')}</ul>` : ''}
  <h2>Eingriffe dieser Kategorie</h2>
  ${events.slice().reverse().map(entryHtml).join('')}
  <p class="leise" style="margin-top:12px">Zeitachse in ${esc(T.zoneName())}. Die Anzeige leitet den Zustand aus ein/aus ab; die Auswertung nutzt die einzelnen Eingriffe.</p>`;
}

// ---------- Gerätebuch ----------

async function pageGeraetebuch() {
  const [device, deps, fields] = await Promise.all([get('/api/device'), get('/api/deployments?include_cancelled=1'), get('/api/site-fields')]);
  ui.fields = fields;
  ui.deps = deps;
  const active = deps.filter((d) => !d.cancelled_utc);
  const shown = ui.showCancelledDeps ? deps : active;
  if (!ui.depSel || !deps.some((d) => d.uid === ui.depSel)) ui.depSel = (active.find((d) => !d.end_utc) || active[0] || {}).uid || null;
  const sel = deps.find((d) => d.uid === ui.depSel);
  return `<h1>Gerätebuch</h1>
  <section class="flaeche">
    <div class="einsatz-kopf"><h2>Gerät</h2><button class="btn ruhig klein" type="button" data-a="geraet">${device ? 'Bearbeiten' : 'Geräteangaben erfassen'}</button></div>
    ${device ? `<dl class="angaben" style="margin-top:10px"><dt>ENAMS-ID</dt><dd>${esc(device.enams_id)}</dd><dt>Gerätename</dt><dd>${esc(device.device_name)}</dd><dt>Geräte-S/N</dt><dd>${esc(device.serial_number)}</dd></dl>`
    : '<p class="leise" style="margin-top:10px">Noch keine Geräteangaben. Sie bestimmen die Station in allen Exporten.</p>'}
  </section>
  <h2>Einsätze</h2>
  ${shown.length ? `<div class="liste-einsaetze">${shown.map((d) => `<button type="button" data-a="einsatz-waehlen" data-uid="${d.uid}" aria-current="${d.uid === ui.depSel}">
    <b>${esc(d.location_name)}</b>${d.cancelled_utc ? ' <span class="marke">storniert</span>' : ''}${!d.cancelled_utc && !d.end_utc ? ' <span class="marke neutral">laufend</span>' : ''}<br>
    <span class="leise zahl">${esc(T.formatLogbookTime(d.start_utc))} bis ${d.end_utc ? esc(T.formatLogbookTime(d.end_utc)) : 'heute'} · ${esc(d.country)} · Übertragung zentral: ${d.central_transfer_allowed ? 'ja' : 'nein'} · ${d.intervention_count} Eingriffe</span></button>`).join('')}</div>`
    : '<p class="flaeche leer">Noch keine Einsätze.</p>'}
  <div class="knoepfe">
    <button class="btn ruhig" type="button" data-a="einsatz-neu">Neuen Einsatz anlegen</button>
    ${deps.length > active.length ? `<label class="check"><input type="checkbox" data-change="dep-storno" ${ui.showCancelledDeps ? 'checked' : ''}> stornierte zeigen</label>` : ''}
  </div>
  ${sel ? deploymentDetail(sel, fields) : ''}`;
}

function deploymentDetail(d, fields) {
  const live = !d.cancelled_utc;
  const standAm = ui.standAm || T.utcToZoneParts(T.nowUtc()).date;
  const stichtag = T.dateEnd(standAm);
  const values = d.values;
  const fieldsShown = fields.filter((f) => f.active || values.some((v) => v.field_key === f.field_key));
  const valueAt = (key) => values.filter((v) => !v.cancelled_utc && v.field_key === key && v.valid_from_utc <= stichtag)
    .sort((a, b) => b.valid_from_utc.localeCompare(a.valid_from_utc))[0] || null;
  return `<section class="flaeche" style="margin-top:18px">
    <div class="einsatz-kopf"><h2>${esc(d.location_name)}</h2>
      ${live ? `<div class="knoepfe" style="margin:0">
        <button class="btn ruhig klein" type="button" data-a="einsatz-korrigieren" data-uid="${d.uid}">Korrigieren</button>
        ${!d.end_utc ? `<button class="btn ruhig klein" type="button" data-a="einsatz-beenden" data-uid="${d.uid}">Beenden</button>` : ''}
        <button class="btn gefahr klein" type="button" data-a="einsatz-stornieren" data-uid="${d.uid}">Stornieren</button></div>` : '<span class="marke">storniert</span>'}
    </div>
    <dl class="angaben" style="margin-top:12px">
      <dt>Von</dt><dd class="zahl">${esc(T.formatLogbookTime(d.start_utc))}</dd>
      <dt>Bis</dt><dd class="zahl">${d.end_utc ? esc(T.formatLogbookTime(d.end_utc)) : 'laufend'}</dd>
      <dt>Koordinaten</dt><dd class="zahl">${coord(d.latitude_deg)} / ${coord(d.longitude_deg)} <span class="leise">(auf 0,1° gerundet)</span></dd>
      <dt>Land</dt><dd>${esc(d.country)}</dd>
      <dt>Übertragung zentral</dt><dd>${d.central_transfer_allowed ? 'erlaubt' : 'nicht erlaubt'}</dd>
      ${d.remark ? `<dt>Bemerkung</dt><dd>${esc(d.remark)}</dd>` : ''}
      <dt>Eingriffe im Zeitraum</dt><dd>${d.intervention_count}</dd>
      ${d.cancelled_utc ? `<dt>Storniert</dt><dd>${esc(T.formatZone(d.cancelled_utc))}${d.cancel_reason ? `: ${esc(d.cancel_reason)}` : ''}</dd>` : ''}
    </dl>
    ${live ? `<div class="knoepfe">
      <button class="btn ruhig klein" type="button" data-a="export-einsatz" data-uid="${d.uid}" data-fmt="json">Eingriffe exportieren (JSON)</button>
      <button class="btn ruhig klein" type="button" data-a="export-einsatz" data-uid="${d.uid}" data-fmt="csv">Eingriffe exportieren (CSV)</button>
      <button class="btn ruhig klein" type="button" data-a="export-einsatz-gb" data-uid="${d.uid}">Gerätebuch dieses Einsatzes exportieren</button>
      <button class="btn gefahr klein" type="button" data-a="einsatz-loeschen" data-uid="${d.uid}" ${d.intervention_count ? '' : 'disabled'}>Eingriffe löschen …</button>
    </div>` : ''}
    <h3>Ausstattung des Standorts</h3>
    <div class="feld" style="max-width:240px"><label for="stand-am">Stand am</label><input id="stand-am" type="date" value="${esc(standAm)}" data-change="stand-am"></div>
    <table class="felder"><thead><tr><th>Feld</th><th>Wert</th><th>seit</th><th></th></tr></thead><tbody>
    ${fieldsShown.map((f) => {
    const w = valueAt(f.field_key);
    const hist = values.filter((v) => v.field_key === f.field_key).sort((a, b) => b.valid_from_utc.localeCompare(a.valid_from_utc));
    return `<tr><td><b>${esc(f.label)}</b>${f.active ? '' : ' <span class="marke neutral">nicht mehr im Katalog</span>'}
        <details class="verlauf"><summary>Verlauf (${hist.length})</summary><ul>${hist.map((v) => `<li class="${v.cancelled_utc ? 'leise' : ''}">${esc(T.formatLogbookTime(v.valid_from_utc))}: ${esc(fieldValueText(f, v.field_value))}${v.remark ? ` (${esc(v.remark)})` : ''}${v.cancelled_utc ? ' – storniert' : (live ? ` <button class="chip" type="button" data-a="wert-storno" data-uid="${v.uid}">stornieren</button>` : '')}</li>`).join('')}</ul></details></td>
        <td>${w ? esc(fieldValueText(f, w.field_value)) : '<span class="leise">–</span>'}</td><td class="zahl leise">${w ? esc(T.formatLogbookTime(w.valid_from_utc)) : ''}</td>
        <td class="aktion">${live && f.active ? `<button class="btn ruhig klein" type="button" data-a="wert-neu" data-dep="${d.uid}" data-feld="${f.field_key}">Neuer Wert ab …</button>` : ''}</td></tr>`;
  }).join('')}
    </tbody></table>
    <h3>Änderungsprotokoll</h3>
    <div data-dep-changes="${d.uid}"><button class="btn ruhig klein" type="button" data-a="dep-changes" data-uid="${d.uid}">anzeigen</button></div>
  </section>`;
}

function valueSelect(f, name, current, requireChoice) {
  if (f.value_type === 'number' || f.value_type === 'text') {
    return `<input name="${name}" type="text" ${f.value_type === 'number' ? 'inputmode="decimal"' : ''} value="${current === undefined || current === null ? '' : esc(current)}" placeholder="leer = unbekannt">`;
  }
  const opts = f.value_type === 'yes_no' ? [{ value: 'yes', label: 'ja' }, { value: 'no', label: 'nein' }] : (f.options || []);
  return `<select name="${name}">
    ${requireChoice ? `<option value="" ${current === undefined ? 'selected' : ''}>bitte wählen</option>` : ''}
    ${opts.map((o) => `<option value="${esc(o.value)}" ${current === o.value ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
    <option value="__null" ${current === null ? 'selected' : ''}>unbekannt</option></select>`;
}

function readValue(f, raw) {
  if (f.value_type === 'number' || f.value_type === 'text') return raw === '' ? null : raw;
  if (raw === '__null') return null;
  return raw === '' ? undefined : raw;
}

function boundInputs(prefix, label, v, kind, hint) {
  return `<div class="feld"><span class="lbl">${label}</span><div class="zeile">
    <input type="date" name="${prefix}_datum" value="${esc(v.date)}" aria-label="${label}: Datum">
    <input type="time" name="${prefix}_zeit" value="${esc(v.time)}" aria-label="${label}: Uhrzeit (${T.zoneLabel()}, optional)"></div>
    <div class="hinweis" data-bound="${prefix}" data-kind="${kind}"></div>
    <div class="hinweis">${hint}</div></div>`;
}

function wireBounds(f) {
  f.querySelectorAll('[data-bound]').forEach((el) => {
    const p = el.dataset.bound;
    const show = () => {
      const date = f[`${p}_datum`].value; const time = f[`${p}_zeit`].value;
      const u = boundFromInputs(date, time, el.dataset.kind);
      el.textContent = u ? utcHint(u, !time) : '';
    };
    f[`${p}_datum`].addEventListener('input', show); f[`${p}_zeit`].addEventListener('input', show); show();
  });
}

function deploymentDialog(d) {
  const isNew = !d;
  const running = (ui.deps || []).find((x) => !x.cancelled_utc && !x.end_utc && (!d || x.uid !== d.uid));
  const start = inputsFromBound(isNew ? null : d.start_utc, 'start');
  if (isNew) start.date = T.utcToZoneParts(T.nowUtc()).date;
  const end = inputsFromBound(isNew ? null : d.end_utc, 'end');
  const fields = (ui.fields || []).filter((f) => f.active);
  openDialog(`<form data-form="einsatz" ${isNew ? '' : `data-uid="${d.uid}" data-rv="${d.row_version}"`} novalidate>
    <h2>${isNew ? 'Neuer Einsatz' : 'Einsatz korrigieren'}</h2>
    ${isNew && running ? `<p class="banner">Der Einsatz „${esc(running.location_name)}“ läuft noch (seit ${esc(T.formatLogbookTime(running.start_utc))}). Beim Anlegen fragt die App, ob er zum Beginn des neuen Einsatzes beendet werden soll.</p>` : ''}
    ${boundInputs('von', 'Von', start, 'start', `Uhrzeit in ${T.zoneLabel()}. Ohne Uhrzeit gilt der ganze Tag ab 00:00:00 UTC.`)}
    ${boundInputs('bis', 'Bis (leer = laufend)', end, 'end', 'Ohne Uhrzeit gilt der Tag bis 23:59:59 UTC.')}
    <div class="feld"><label for="ei-ort">Standort (Ortsname, keine Adresse)</label><input id="ei-ort" name="standort" type="text" maxlength="200" value="${isNew ? '' : esc(d.location_name)}"></div>
    <div class="zeile">
      <div class="feld"><label for="ei-br">Breitengrad</label><input id="ei-br" name="breite" type="text" inputmode="decimal" value="${isNew ? '' : esc(String(d.latitude_deg).replace('.', ','))}"></div>
      <div class="feld"><label for="ei-la">Längengrad</label><input id="ei-la" name="laenge" type="text" inputmode="decimal" value="${isNew ? '' : esc(String(d.longitude_deg).replace('.', ','))}"></div>
    </div>
    <p class="hinweis" id="ei-rund">Wird auf 0,1° gerundet (etwa 10 km). Genauere Werte werden nicht gespeichert.</p>
    <div class="feld"><label for="ei-land">Land (2 Buchstaben nach ISO 3166-1)</label><input id="ei-land" name="land" type="text" maxlength="2" autocapitalize="characters" value="${isNew ? 'DE' : esc(d.country)}"></div>
    <div class="feld"><span class="lbl" id="ei-l-frei">Übertragung an den zentralen ENAMS-Server erlaubt?</span>
      <p class="hinweis">Übertragen würden die Gerätebuch-Angaben dieses Einsatzes (Ort, gerundete Koordinaten, Land, Ausstattung) und die Eingriffe in seinem Zeitraum. Die lokale Auswertung darf alle Daten verwenden.</p>
      <div class="seg" role="radiogroup" aria-labelledby="ei-l-frei">
        <label><input type="radio" name="freigabe" value="ja" ${!isNew && d.central_transfer_allowed ? 'checked' : ''}><span>Ja</span></label>
        <label><input type="radio" name="freigabe" value="nein" ${!isNew && !d.central_transfer_allowed ? 'checked' : ''}><span>Nein</span></label></div></div>
    ${isNew ? `<h3>Ausstattung zu Beginn</h3><p class="hinweis">Für jedes Feld einen Wert wählen; „unbekannt“ ist erlaubt.</p>
    ${fields.map((f) => `<div class="feld"><label>${esc(f.label)}${valueSelect(f, `f_${f.field_key}`, undefined, true)}</label></div>`).join('')}` : ''}
    <div class="feld"><label for="ei-bem">Bemerkung</label><input id="ei-bem" name="bemerkung" type="text" maxlength="500" value="${isNew ? '' : esc(d.remark || '')}"></div>
    <div id="ei-rueckfrage"></div>
    <div id="ei-fehler"></div>
    <div class="knoepfe"><button class="btn" type="submit">${isNew ? 'Einsatz anlegen' : 'Änderungen speichern'}</button><button class="btn ruhig" type="button" data-a="schliessen">Abbrechen</button></div>
  </form>`);
  const f = dlg.querySelector('form');
  wireBounds(f);
  const showRound = () => {
    const r = (v, lim) => { try { return v ? String(roundCoordinate(v, lim, '')).replace('.', ',') : '?'; } catch { return '?'; } };
    document.getElementById('ei-rund').textContent = f.breite.value || f.laenge.value
      ? `Wird gespeichert als ${r(f.breite.value, 90)}° / ${r(f.laenge.value, 180)}°. Genauere Werte werden nicht gespeichert.`
      : 'Wird auf 0,1° gerundet (etwa 10 km). Genauere Werte werden nicht gespeichert.';
  };
  f.breite.addEventListener('input', showRound); f.laenge.addEventListener('input', showRound); showRound();
  const reset = () => { delete f.dataset.endRunning; document.getElementById('ei-rueckfrage').innerHTML = ''; };
  f.von_datum.addEventListener('input', reset); f.von_zeit.addEventListener('input', reset);
}

async function submitDeployment(f) {
  const isNew = !f.dataset.uid;
  const body = {
    start_utc: boundFromInputs(f.von_datum.value, f.von_zeit.value, 'start'),
    end_utc: boundFromInputs(f.bis_datum.value, f.bis_zeit.value, 'end'),
    location_name: f.standort.value, latitude_deg: f.breite.value, longitude_deg: f.laenge.value, country: f.land.value,
    remark: f.bemerkung.value,
  };
  if (f.freigabe.value) body.central_transfer_allowed = f.freigabe.value === 'ja';
  if (isNew) {
    body.values = {};
    for (const fld of (ui.fields || []).filter((x) => x.active)) {
      const v = readValue(fld, f[`f_${fld.field_key}`].value);
      if (v !== undefined) body.values[fld.field_key] = v;
    }
    if (!f.dataset.uidNew) f.dataset.uidNew = uuid();
    body.uid = f.dataset.uidNew;
    if (f.dataset.endRunning) body.end_running = true;
  } else body.row_version = Number(f.dataset.rv);
  if (!body.start_utc) { showError('ei-fehler', { message: 'Bitte „Von“ angeben.' }); return; }
  try {
    const res = isNew ? await call('POST', '/api/deployments', body) : await call('PATCH', `/api/deployments/${f.dataset.uid}`, body);
    ui.depSel = res.uid;
    closeDialog(); toast(isNew ? 'Einsatz angelegt' : 'Einsatz gespeichert'); render();
  } catch (e) {
    if (e.code === 'deployment_running') {
      const r = e.extra.running;
      document.getElementById('ei-rueckfrage').innerHTML = `<div class="banner"><p>Der Einsatz „${esc(r.location_name)}“ läuft noch. Soll er zum ${esc(T.formatLogbookTime(body.start_utc))} beendet werden?</p>
        <div class="knoepfe"><button class="btn" type="button" data-a="einsatz-beenden-ok">„${esc(r.location_name)}“ beenden und neuen Einsatz anlegen</button>
        <button class="btn ruhig" type="button" data-a="einsatz-nicht-beenden">Nicht beenden</button></div></div>`;
      document.getElementById('ei-fehler').innerHTML = '';
      return;
    }
    showError('ei-fehler', e);
  }
}

function endDialog(d) {
  const now = T.utcToZoneParts(T.nowUtc());
  openDialog(`<form data-form="beenden" data-uid="${d.uid}" data-rv="${d.row_version}" novalidate><h2>Einsatz „${esc(d.location_name)}“ beenden</h2>
    ${boundInputs('bis', 'Bis', now, 'end', `Uhrzeit in ${T.zoneLabel()}. Ohne Uhrzeit gilt der Tag bis 23:59:59 UTC.`)}
    <div id="b-fehler"></div>
    <div class="knoepfe"><button class="btn" type="submit">Einsatz beenden</button><button class="btn ruhig" type="button" data-a="schliessen">Abbrechen</button></div></form>`);
  wireBounds(dlg.querySelector('form'));
}

function valueDialog(depUid, fieldKey) {
  const f = ui.fields.find((x) => x.field_key === fieldKey);
  const now = T.utcToZoneParts(T.nowUtc());
  openDialog(`<form data-form="wert" data-dep="${depUid}" data-feld="${fieldKey}" data-uid-neu="${uuid()}" novalidate><h2>${esc(f.label)}: neuer Wert</h2>
    <p class="leise">Der bisherige Wert bleibt im Verlauf.</p>
    <div class="feld"><label>Wert ${valueSelect(f, 'wert', undefined, true)}</label></div>
    ${boundInputs('ab', 'Gültig ab', { date: now.date, time: '' }, 'start', `Uhrzeit in ${T.zoneLabel()}. Ohne Uhrzeit gilt der Tag ab 00:00:00 UTC.`)}
    <div class="feld"><label for="w-bem">Bemerkung</label><input id="w-bem" name="bemerkung" type="text" maxlength="500" placeholder="z. B. Anlage beim Nachbarn"></div>
    <div id="w-fehler"></div>
    <div class="knoepfe"><button class="btn" type="submit">Wert speichern</button><button class="btn ruhig" type="button" data-a="schliessen">Abbrechen</button></div></form>`);
  wireBounds(dlg.querySelector('form'));
}

function deviceDialog(device) {
  openDialog(`<form data-form="geraet" ${device ? `data-rv="${device.row_version}"` : ''} novalidate><h2>Geräteangaben</h2>
    <div class="feld"><label for="g-id">ENAMS-ID</label><input id="g-id" name="enams_id" type="text" inputmode="numeric" value="${device ? esc(device.enams_id) : ''}"></div>
    <div class="feld"><label for="g-name">Gerätename</label><input id="g-name" name="device_name" type="text" maxlength="100" value="${device ? esc(device.device_name) : ''}"></div>
    <div class="feld"><label for="g-sn">Geräte-S/N</label><input id="g-sn" name="serial_number" type="text" maxlength="50" value="${device ? esc(device.serial_number) : ''}"></div>
    ${ui.local ? '<p class="hinweis">Ein Datenbestand gehört zu genau einem ENAMS-Gerät. Für ein weiteres Gerät unter „Mehr → Datenbestände“ einen neuen Datenbestand anlegen.</p>' : ''}
    <div id="g-fehler"></div>
    <div class="knoepfe"><button class="btn" type="submit">Speichern</button><button class="btn ruhig" type="button" data-a="schliessen">Abbrechen</button></div></form>`);
}

function deleteDialog(d, count) {
  openDialog(`<form data-form="loeschen" data-uid="${d.uid}" data-count="${count}" novalidate><h2>Eingriffe löschen</h2>
    <p><b>${count} Eingriffe</b> von ${esc(T.formatLogbookTime(d.start_utc))} bis ${d.end_utc ? esc(T.formatLogbookTime(d.end_utc)) : 'jetzt'} (Einsatz „${esc(d.location_name)}“) endgültig löschen?
    Das lässt sich nicht rückgängig machen. ${ui.local ? 'Frühere Exportdateien enthalten sie weiterhin.' : 'Sicherungen enthalten sie noch bis zu 30 Tage.'}</p>
    <p>Einsatz, Werte der Einsatzfelder und Kategorien bleiben. <button class="btn ruhig klein" type="button" data-a="export-einsatz" data-uid="${d.uid}" data-fmt="json">vorher exportieren</button></p>
    <div id="l-fehler"></div>
    <div class="knoepfe"><button class="btn gefahr" type="submit">${count} Eingriffe endgültig löschen</button><button class="btn ruhig" type="button" data-a="schliessen">Abbrechen</button></div></form>`);
}

// ---------- Mehr ----------

async function pageMehr() {
  const status = await get('/api/status');
  const est = ui.local ? await storageEstimate() : null;
  const mb = (n) => (n === null || n === undefined ? 'unbekannt' : `${(n / 1048576).toLocaleString('de-DE', { maximumFractionDigits: 1 })} MB`);
  const r = ui.exportRange;
  const empty = ui.local ? !status.has_data : false;
  return `<h1>Mehr</h1>
  <section class="flaeche"><h2 style="margin-top:0">Status</h2>
    <dl class="angaben">
      <dt>App</dt><dd>${esc(status.app_version)} (Schema ${esc(status.schema_version)})</dd>
      <dt>Betrieb</dt><dd>${ui.local ? 'Browser-Version: Daten nur in diesem Browser' : 'ENAMS-Gerät'}</dd>
      ${ui.local ? `<dt>Speicher dauerhaft</dt><dd>${ui.persist.supported ? (ui.persist.persisted ? '<span class="ok">ja</span>' : 'nein') : 'nicht unterstützt'}</dd>
      <dt>Belegter Speicher</dt><dd>${mb(est.usage)}</dd>
      <dt>Letzter Export</dt><dd>${status.last_export_utc ? esc(T.formatZone(status.last_export_utc)) : 'noch nie'}</dd>
      <dt>Änderungen seitdem</dt><dd>${status.changes_since_export}</dd>
      ${api.memoryOnly ? '<dt>Achtung</dt><dd class="fehler">Dieser Browser erlaubt keine Speicherung (privates Fenster?). Daten gehen beim Schließen verloren.</dd>' : ''}`
    : `<dt>Datenbank</dt><dd>${status.database_ok ? 'erreichbar' : 'nicht erreichbar'}</dd>
      <dt>Letzte Sicherung</dt><dd>${status.last_backup_utc ? esc(T.formatZone(status.last_backup_utc)) : '–'}</dd>
      <dt>NTP</dt><dd>${status.ntp_synchronized ? 'synchronisiert' : 'nicht synchronisiert'}</dd>`}
      <dt>Zeitzone der Anzeige</dt><dd>${esc(T.zoneName())}${T.isUtcMode() ? ` (Gerät: ${esc(T.localTimeZone())})` : ''}; umschalten oben rechts</dd>
    </dl>
  </section>

  ${ui.local ? datasetsSection() : ''}

  <h2>Exporte für die Auswertung</h2>
  <form class="flaeche" data-form="export">
    <div class="zeile">
      <div class="feld"><label for="x-von">von (UTC-Tag)</label><input id="x-von" name="von" type="date" value="${esc(r.from)}"></div>
      <div class="feld"><label for="x-bis">bis (UTC-Tag)</label><input id="x-bis" name="bis" type="date" value="${esc(r.to)}"></div>
    </div>
    <p class="hinweis">Leer = alles. Ein Tag gilt von 00:00:00 bis 23:59:59 UTC. Exporte je Einsatz gibt es im Gerätebuch.</p>
    <label class="check"><input type="checkbox" name="storno" ${r.cancelled ? 'checked' : ''}> stornierte Eingriffe einschließen</label>
    <label class="check"><input type="checkbox" name="historie" ${r.history ? 'checked' : ''}> mit Änderungsprotokoll (nur JSON)</label>
    <div class="knoepfe">
      <button class="btn ruhig" type="button" data-a="export-x" data-art="eingriffe-json">Eingriffe (JSON)</button>
      <button class="btn ruhig" type="button" data-a="export-x" data-art="eingriffe-csv">Eingriffe (CSV)</button>
      <button class="btn ruhig" type="button" data-a="export-x" data-art="geraetebuch">Gerätebuch (JSON)</button>
    </div>
    <div id="x-fehler"></div>
  </form>

  <h2>Daten exportieren</h2>
  <div class="flaeche"><p>Gesamtexport aller Daten${ui.local && ui.datasets.length > 1 ? ' dieses Datenbestands' : ''} mit stornierten Einträgen und Änderungsprotokoll; zur Sicherung, für den Umzug auf ein anderes Gerät oder in die Pi-Version.</p>
    <button class="btn" type="button" data-a="export-jetzt">Daten exportieren</button></div>

  <h2>Daten übernehmen</h2>
  <div class="flaeche">${empty || !ui.local
    ? `<p>Gesamtexport in ${ui.local ? 'diesen leeren Datenbestand' : 'die leere Datenbank'} übernehmen, alles oder nichts.</p>
      <input class="datei" type="file" accept=".json,application/json" data-file="uebernehmen" aria-label="Gesamtexport wählen">`
    : '<p class="leise">Nur in einen leeren Datenbestand möglich. Zum Ergänzen „Daten zusammenführen“ verwenden.</p>'}
    <div id="u-ergebnis" class="ergebnis"></div></div>

  <h2>Daten zusammenführen</h2>
  <div class="flaeche"><p>Gesamtexport eines anderen Handys oder PCs mit den Daten hier zusammenführen. Zuerst wird nur geprüft.</p>
    <input class="datei" type="file" accept=".json,application/json" data-file="zusammenfuehren" aria-label="Gesamtexport wählen">
    <div id="z-ergebnis" class="ergebnis"></div></div>

  <h2>Eingriffe nachtragen</h2>
  <div class="flaeche"><p>Liste von Eingriffen als JSON nachtragen (z. B. ein Export der Eingriffe oder eine Liste mit Zeitpunkt, Schaltung, Beschreibung und Kategorie). Alles oder nichts; schon vorhandene werden nicht doppelt angelegt.</p>
    <input class="datei" type="file" accept=".json,application/json" data-file="nachtragen" aria-label="JSON-Datei wählen">
    <div id="n-ergebnis" class="ergebnis"></div></div>

  <h2 id="ueber">Über diese App</h2>
  <div class="flaeche ueber">
    <p style="margin-top:0"><b>Privates Projekt.</b> Diese App ist kein offizieller Bestandteil von ENAMS. Das <a href="https://www.enams.de/index.php/de/das-team" target="_blank" rel="noopener noreferrer">ENAMS-Projektteam</a> hat sie weder entwickelt noch geprüft oder freigegeben und betreut sie nicht.</p>
    <ul>
      <li>Der Name ENAMS bezeichnet nur das Messsystem, für das die App gedacht ist.</li>
      <li>Exportformate und die vorgesehene Übertragung an den zentralen ENAMS-Server sind Vorschläge dieses Projekts. Sie sind nicht mit dem ENAMS-Projektteam abgestimmt.</li>
      <li>Die Farbgebung ist an den DARC e.V. angelehnt. Daraus folgt keine Verbindung zum DARC e.V.</li>
      <li>Fragen und Fehlermeldungen bitte über <a href="https://github.com/DA1EE/enams_log/issues" target="_blank" rel="noopener noreferrer">GitHub</a>, nicht an das ENAMS-Projektteam.</li>
      <li>Nutzung auf eigene Verantwortung und ohne Gewähr (MIT-Lizenz).</li>
    </ul>
  </div>`;
}

function datasetsSection() {
  const name = (d) => (d.enams_id !== null && d.enams_id !== undefined ? `ENAMS ${d.enams_id}${d.device_name ? ` · ${d.device_name}` : ''}` : 'ohne Geräteangaben');
  return `<h2 id="datenbestaende">Datenbestände</h2>
  <div class="flaeche">
    <p class="hinweis" style="margin-top:0">Je ENAMS-Gerät ein Datenbestand. Exporte, Übernahme und Zusammenführen gelten für den aktiven.</p>
    <table class="liste"><thead><tr><th>Gerät</th><th>letzter Export</th><th></th></tr></thead><tbody>
    ${ui.datasets.map((d) => `<tr><td><b>${esc(name(d))}</b>${d.active ? ' <span class="marke neutral">aktiv</span>' : ''}</td>
      <td class="zahl">${d.last_export_utc ? esc(T.formatZone(d.last_export_utc)) : (d.has_data ? 'noch nie' : '–')}</td>
      <td><div class="dl-zeile">${d.active ? '' : `<button class="btn ruhig klein" type="button" data-a="ds-aktiv" data-id="${d.id}">Aktivieren</button>`}
        ${ui.datasets.length > 1 ? `<button class="btn gefahr klein" type="button" data-a="ds-entfernen" data-id="${d.id}">Entfernen …</button>` : ''}</div></td></tr>`).join('')}
    </tbody></table>
    <div class="knoepfe"><button class="btn ruhig" type="button" data-a="ds-neu">Neuen Datenbestand anlegen</button></div>
  </div>`;
}

async function readFileJson(input) {
  const file = input.files && input.files[0];
  if (!file) return null;
  const text = await file.text();
  try { return JSON.parse(text.replace(/^﻿/, '')); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
}

let mergeFile = null;

async function mergeCheck(file) {
  mergeFile = file;
  const out = document.getElementById('z-ergebnis');
  try {
    const r = await call('POST', '/api/import/merge', { mode: 'check', file });
    const c = r.counts;
    const recreatable = r.different.filter((x) => x.recreatable !== false);
    const fileRec = (x) => {
      const key = { intervention: 'interventions', deployment: 'deployments', site_value: 'site_values', category: 'categories', device: 'device' }[x.table];
      const rec = key === 'device' ? file.device : (file[key] || []).find((y) => y.uid === x.uid);
      if (!rec) return '';
      if (x.table === 'intervention') return `${T.formatZone(rec.occurred_utc)}: ${rec.description}`;
      if (x.table === 'deployment') return `${rec.location_name}, ${T.formatLogbookTime(rec.start_utc)}`;
      if (x.table === 'category') return rec.name;
      return '';
    };
    out.innerHTML = `<p><b>Geprüft, noch nichts gespeichert.</b> Neu: ${c.new} · gleich: ${c.same} · abweichend: ${c.different} · hier gelöscht: ${c.deleted_here}</p>
    ${c.different ? `<div class="banner"><p>${c.different} ${c.different === 1 ? 'Datensatz gibt' : 'Datensätze gibt'} es hier schon mit anderem Inhalt. Beim Zusammenführen bleiben die vorhandenen; die abweichenden Daten aus der Datei gehen verloren.</p>
      ${recreatable.length ? `<p><b>Sollen sie unter einer neuen Kennung neu angelegt werden?</b></p>
      <div class="unterschiede">${recreatable.map((x) => `<label><input type="checkbox" name="neu" value="${x.uid}"><span><b>${esc(TABLE_NAMES[x.table])}</b> ${esc(fileRec(x))}<br><span class="leise">abweichend: ${x.fields.map((k) => esc(FIELD_NAMES[k] || k)).join(', ')}</span></span></label>`).join('')}</div>
      <div class="knoepfe"><button class="btn" type="button" data-a="merge" data-recreate="all">Alle neu anlegen</button>
      <button class="btn ruhig" type="button" data-a="merge" data-recreate="none">Keine neu anlegen</button>
      <button class="btn ruhig" type="button" data-a="merge" data-recreate="selected">Ausgewählte neu anlegen</button></div>` : '<div class="knoepfe"><button class="btn" type="button" data-a="merge" data-recreate="none">Zusammenführen</button></div>'}
      ${r.different.some((x) => x.table === 'device') ? '<p class="hinweis">Die Geräteangaben hier bleiben unverändert.</p>' : ''}</div>`
    : `<div class="knoepfe"><button class="btn" type="button" data-a="merge" data-recreate="none" ${c.new ? '' : 'disabled'}>Zusammenführen</button></div>${c.new ? '' : '<p class="leise">Nichts Neues in der Datei.</p>'}`}`;
  } catch (e) {
    if (e.code === 'station_mismatch' && ui.local) {
      out.innerHTML = `<div class="banner"><p>${esc(e.message)}</p><p>Die Datei kann als eigener Datenbestand für Station ${esc(e.extra.station_file)} angelegt werden. Der Datenbestand hier bleibt unverändert.</p>
        <div class="knoepfe"><button class="btn" type="button" data-a="als-bestand">Als eigenen Datenbestand anlegen</button></div></div>`;
      return;
    }
    out.innerHTML = `<div class="fehlerkasten">${esc(errText(e))}</div>`;
  }
}

async function mergeApply(mode) {
  const out = document.getElementById('z-ergebnis');
  let recreate = [];
  if (mode === 'all') recreate = 'all';
  if (mode === 'selected') recreate = [...out.querySelectorAll('input[name=neu]:checked')].map((x) => x.value);
  try {
    const r = await call('POST', '/api/import/merge', { mode: 'apply', file: mergeFile, recreate });
    mergeFile = null;
    await render();
    document.getElementById('z-ergebnis').innerHTML = `<p class="ok"><b>Zusammengeführt.</b></p>
      <ul><li>übernommen: ${r.inserted}</li><li>übersprungen, weil gleich: ${r.skipped_same}</li><li>verworfen, weil abweichend: ${r.discarded_different}</li>
      <li>neu angelegt: ${r.recreated.length}</li><li>hier gelöscht, übersprungen: ${r.counts.deleted_here}</li></ul>
      ${r.rejected.length ? `<p><b>Nicht übernommen (${r.rejected.length}):</b></p><ul>${r.rejected.map((x) => `<li>${esc(TABLE_NAMES[x.table] || x.table)}: ${esc(REJECT_TEXT[x.code] || x.code)}</li>`).join('')}</ul>` : ''}`;
  } catch (e) {
    out.insertAdjacentHTML('beforeend', `<div class="fehlerkasten">${esc(errText(e))}</div>`);
  }
}

function toInterventionList(data) {
  const list = Array.isArray(data) ? data : data && data.interventions;
  if (!Array.isArray(list)) throw new Error('Die Datei enthält keine Liste von Eingriffen.');
  return list.filter((i) => !i.cancelled_utc).map((i) => ({
    uid: i.uid, occurred_utc: i.occurred_utc, uncertainty_min: i.uncertainty_min ?? null, switching: i.switching,
    description: i.description, category_name: i.category_name ?? i.category,
  }));
}

// ---------- Ereignisse ----------

document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-a]');
  if (!b) return;
  const a = b.dataset.a;
  const uid = b.dataset.uid;
  try {
    switch (a) {
      case 'schliessen': closeDialog(); break;
      case 'export-jetzt': await exportFullNow(); break;
      case 'jetzt': {
        const f = b.closest('form'); const t = T.utcToZoneParts(T.nowUtc());
        f.datum.value = t.date; f.zeit.value = t.time; f.datum.dispatchEvent(new Event('input')); break;
      }
      case 'kat-chip': {
        const f = b.closest('form'); f.kategorie.value = b.dataset.name; f.dispatchEvent(new Event('kat-gesetzt')); break;
      }
      case 'vorbelegung-weg': ui.prefill = null; render(); break;
      case 'detail': await detailDialog(uid); break;
      case 'gegenstueck': {
        const i = await get(`/api/interventions/${uid}`);
        closeDialog();
        ui.prefill = { category: i.category, switching: i.switching === 'on' ? 'off' : 'on', title: `Gegenstück zu „${i.description}“ (${T.formatZone(i.occurred_utc)})` };
        ui.formUid = uuid();
        go('erfassen'); break;
      }
      case 'korrigieren': await correctDialog(uid); break;
      case 'stornieren': cancelDialog('eingriff', uid); break;
      case 'geraet': deviceDialog(await get('/api/device')); break;
      case 'einsatz-waehlen': ui.depSel = uid; render(); break;
      case 'einsatz-neu': deploymentDialog(null); break;
      case 'einsatz-korrigieren': deploymentDialog(ui.deps.find((d) => d.uid === uid)); break;
      case 'einsatz-beenden': endDialog(ui.deps.find((d) => d.uid === uid)); break;
      case 'einsatz-beenden-ok': { const f = b.closest('form'); f.dataset.endRunning = '1'; await submitDeployment(f); break; }
      case 'einsatz-nicht-beenden':
        document.getElementById('ei-rueckfrage').innerHTML = '<div class="hinweis warn">Nicht angelegt: Solange der laufende Einsatz nicht beendet ist, kann kein weiterer Einsatz beginnen.</div>'; break;
      case 'einsatz-stornieren': {
        const d = ui.deps.find((x) => x.uid === uid);
        const n = d.values.filter((v) => !v.cancelled_utc).length;
        cancelDialog('einsatz', uid, n ? ` Die ${n} aktiven Werte der Einsatzfelder werden mit storniert. Die Eingriffe bleiben, gehören dann aber zu keinem Einsatz mehr.` : '');
        break;
      }
      case 'einsatz-loeschen': {
        const d = await get(`/api/deployments/${uid}`);
        deleteDialog(d, d.intervention_count); break;
      }
      case 'export-einsatz': await exportFile(`/api/export/interventions?deployment_uid=${enc(uid)}&format=${b.dataset.fmt}&include_cancelled=1`); break;
      case 'export-einsatz-gb': await exportFile(`/api/export/logbook?deployment_uid=${enc(uid)}`); break;
      case 'dep-changes': {
        const [d, cats] = await Promise.all([get(`/api/deployments/${uid}`), get('/api/categories')]);
        document.querySelector(`[data-dep-changes="${uid}"]`).innerHTML = changesHtml(d.changes, cats); break;
      }
      case 'wert-neu': valueDialog(b.dataset.dep, b.dataset.feld); break;
      case 'wert-storno': cancelDialog('wert', uid); break;
      case 'export-x': {
        const f = b.closest('form'); const r = ui.exportRange;
        r.from = f.von.value; r.to = f.bis.value; r.cancelled = f.storno.checked; r.history = f.historie.checked;
        const q = [];
        if (r.from) q.push(`from=${r.from}`);
        if (r.to) q.push(`to=${r.to}`);
        try {
          if (b.dataset.art === 'geraetebuch') await exportFile(`/api/export/logbook?${q.join('&')}`);
          else {
            if (r.cancelled) q.push('include_cancelled=1');
            if (r.history && b.dataset.art === 'eingriffe-json') q.push('include_history=1');
            q.push(`format=${b.dataset.art === 'eingriffe-csv' ? 'csv' : 'json'}`);
            await exportFile(`/api/export/interventions?${q.join('&')}`);
          }
          document.getElementById('x-fehler').innerHTML = '';
        } catch (e) { showError('x-fehler', e); }
        break;
      }
      case 'merge': await mergeApply(b.dataset.recreate); break;
      case 'als-bestand': {
        await call('POST', '/local/datasets/import-new', { file: mergeFile });
        mergeFile = null; toast('Neuer Datenbestand angelegt und aktiviert'); await render(); break;
      }
      case 'ds-aktiv': await call('POST', `/local/datasets/${b.dataset.id}/activate`, {}); ui.depSel = null; ui.tlCat = null; toast('Datenbestand gewechselt'); render(); break;
      case 'ds-neu': {
        await call('POST', '/local/datasets', {}); ui.depSel = null; ui.tlCat = null;
        toast('Neuer, leerer Datenbestand aktiv. Bitte Geräteangaben erfassen.'); go('geraetebuch'); break;
      }
      case 'ds-entfernen': removeDatasetDialog(ui.datasets.find((d) => d.id === b.dataset.id)); break;
      case 'ds-export': {
        const r = await api.exportFullOf(b.dataset.id);
        await saveFile(r.filename, JSON.stringify(r.body, null, 2), 'application/json');
        removeDatasetDialog((await get('/local/datasets')).datasets.find((d) => d.id === b.dataset.id)); break;
      }
      case 'ds-entfernen-ok': {
        await call('DELETE', `/local/datasets/${b.dataset.id}`, { confirm: true });
        closeDialog(); ui.depSel = null; ui.tlCat = null; toast('Datenbestand entfernt'); render(); break;
      }
      default: break;
    }
  } catch (e) {
    toast(errText(e));
  }
});

function removeDatasetDialog(d) {
  const name = d.enams_id !== null && d.enams_id !== undefined ? `ENAMS ${d.enams_id}${d.device_name ? ` · ${d.device_name}` : ''}` : 'ohne Geräteangaben';
  const exported = !d.has_data || (d.last_export_utc && !d.changes_since_export);
  openDialog(`<div class="inhalt"><h2>Datenbestand „${esc(name)}“ entfernen</h2>
    ${exported ? `<p>Alle Daten dieses Datenbestands werden aus diesem Browser gelöscht.${d.has_data ? ` Letzter Gesamtexport: ${esc(T.formatZone(d.last_export_utc))}.` : ''} Das lässt sich nicht rückgängig machen.</p>
      <div class="knoepfe"><button class="btn gefahr" type="button" data-a="ds-entfernen-ok" data-id="${d.id}">Endgültig entfernen</button><button class="btn ruhig" type="button" data-a="schliessen">Abbrechen</button></div>`
    : `<p>Vor dem Entfernen bitte einen Gesamtexport dieses Datenbestands herunterladen.</p>
      <div class="knoepfe"><button class="btn" type="button" data-a="ds-export" data-id="${d.id}">Gesamtexport herunterladen</button><button class="btn ruhig" type="button" data-a="schliessen">Abbrechen</button></div>`}
  </div>`);
}

document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.closest('form[data-form="filter"]')) {
    const f = t.form;
    ui.filter = { from: f.von.value, to: f.bis.value, cat: f.kat.value, sw: f.sch.value, cancelled: f.storno.checked };
    render(); return;
  }
  if (t.dataset.change === 'tl-kat') { ui.tlCat = t.value; render(); }
  if (t.dataset.change === 'tl-tage') { ui.tlDays = Number(t.value); render(); }
  if (t.dataset.change === 'stand-am') { ui.standAm = t.value; render(); }
  if (t.dataset.change === 'dep-storno') { ui.showCancelledDeps = t.checked; render(); }
  if (t.dataset.file) {
    const kind = t.dataset.file;
    const outId = { uebernehmen: 'u-ergebnis', zusammenfuehren: 'z-ergebnis', nachtragen: 'n-ergebnis' }[kind];
    const out = document.getElementById(outId);
    try {
      const data = await readFileJson(t);
      if (!data) return;
      if (kind === 'zusammenfuehren') { await mergeCheck(data); return; }
      if (kind === 'uebernehmen') {
        const r = await call('POST', '/api/import/full', { file: data });
        await render();
        const im = r.imported;
        document.getElementById(outId).innerHTML = `<p class="ok">Übernommen: ${im.deployments} Einsätze, ${im.categories} Kategorien, ${im.interventions} Eingriffe.</p>`;
        return;
      }
      if (kind === 'nachtragen') {
        const r = await call('POST', '/api/interventions/import', { interventions: toInterventionList(data) });
        await render();
        document.getElementById(outId).innerHTML = `<p class="ok">${r.interventions.length} Eingriffe verarbeitet (schon vorhandene nicht doppelt).</p>`;
      }
    } catch (e) {
      if (e.code === 'station_mismatch') return;
      out.innerHTML = `<div class="fehlerkasten">${esc(errText(e))}</div>`;
    } finally { t.value = ''; }
  }
});

document.addEventListener('submit', async (ev) => {
  const f = ev.target;
  const kind = f.dataset.form;
  if (!kind) return;
  ev.preventDefault();
  const btn = f.querySelector('button[type=submit]');
  if (btn) btn.disabled = true;
  try {
    switch (kind) {
      case 'erfassen': {
        const body = { uid: f.dataset.uid, ...interventionBody(f) };
        try {
          const r = await call('POST', '/api/interventions', body);
          const isNewCat = !(ui.cats || []).some((c) => c.uid === r.category_uid);
          ui.prefill = null; ui.formUid = uuid();
          await render();
          toast(`Eingriff gespeichert${isNewCat ? ', neue Kategorie angelegt' : ''}`);
        } catch (e) { showError('e-fehler', e); }
        break;
      }
      case 'korrigieren': {
        const body = { row_version: Number(f.dataset.rv), ...interventionBody(f) };
        try {
          await call('PATCH', `/api/interventions/${f.dataset.uid}`, body);
          closeDialog(); toast('Korrektur gespeichert'); render();
        } catch (e) { showError('k-fehler', e); }
        break;
      }
      case 'storno': {
        const k = f.dataset.kind;
        const path = { eingriff: '/api/interventions', einsatz: '/api/deployments', wert: '/api/site-values' }[k];
        const body = { reason: f.grund ? f.grund.value : undefined };
        if (k === 'einsatz') body.with_values = true;
        try {
          await call('POST', `${path}/${f.dataset.uid}/cancel`, body);
          closeDialog(); toast('Storniert'); render();
        } catch (e) { showError('s-fehler', e); }
        break;
      }
      case 'geraet': {
        const body = { enams_id: f.enams_id.value.trim(), device_name: f.device_name.value, serial_number: f.serial_number.value };
        if (f.dataset.rv) body.row_version = Number(f.dataset.rv);
        try {
          await call('PUT', '/api/device', body);
          closeDialog(); toast('Geräteangaben gespeichert'); render();
        } catch (e) { showError('g-fehler', e); }
        break;
      }
      case 'einsatz': await submitDeployment(f); break;
      case 'beenden': {
        const end = boundFromInputs(f.bis_datum.value, f.bis_zeit.value, 'end');
        try {
          if (!end) throw new Error('Bitte „Bis“ angeben.');
          await call('PATCH', `/api/deployments/${f.dataset.uid}`, { row_version: Number(f.dataset.rv), end_utc: end });
          closeDialog(); toast('Einsatz beendet'); render();
        } catch (e) { showError('b-fehler', e); }
        break;
      }
      case 'wert': {
        const fld = ui.fields.find((x) => x.field_key === f.dataset.feld);
        const value = readValue(fld, f.wert.value);
        try {
          if (value === undefined) throw new Error('Bitte einen Wert wählen („unbekannt“ ist erlaubt).');
          const from = boundFromInputs(f.ab_datum.value, f.ab_zeit.value, 'start');
          if (!from) throw new Error('Bitte „Gültig ab“ angeben.');
          await call('POST', '/api/site-values', {
            uid: f.dataset.uidNeu, deployment_uid: f.dataset.dep, field_key: fld.field_key, value, valid_from_utc: from, remark: f.bemerkung.value,
          });
          closeDialog(); toast('Wert gespeichert'); render();
        } catch (e) { showError('w-fehler', e); }
        break;
      }
      case 'loeschen': {
        try {
          const r = await call('POST', `/api/deployments/${f.dataset.uid}/delete-interventions`, { expected_count: Number(f.dataset.count) });
          closeDialog(); toast(`${r.deleted} Eingriffe gelöscht`); render();
        } catch (e) {
          if (e.code === 'count_mismatch') {
            const n = e.extra.current_count;
            f.dataset.count = n;
            f.querySelector('button[type=submit]').textContent = `${n} Eingriffe endgültig löschen`;
          }
          showError('l-fehler', e);
        }
        break;
      }
      default: break;
    }
  } finally {
    if (btn && btn.isConnected) btn.disabled = false;
  }
});

document.getElementById('nav').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-tab]');
  if (b) go(b.dataset.tab);
});

document.getElementById('kopf-bestand').addEventListener('click', () => { go('mehr'); setTimeout(() => document.getElementById('datenbestaende')?.scrollIntoView(), 200); });

const PAGE_RENDER = { erfassen: pageErfassen, eingriffe: pageEingriffe, tage: pageTage, geraetebuch: pageGeraetebuch, mehr: pageMehr };
const PAGE_WIRE = { erfassen: wireErfassen };

// ---------- Umschalter Ortszeit / UTC (ADR-76) ----------

const ZONE_KEY = 'enams.zoneMode';
function readZoneMode() { try { return localStorage.getItem(ZONE_KEY) || 'local'; } catch { return 'local'; } }

function setZoneToggle() {
  document.querySelectorAll('#zone-umschalter button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.zone === T.getZoneMode())));
}

// Eingaben im Formular „Erfassen“ behalten: als UTC-Zeitpunkt merken, in der neuen Zone wieder anzeigen.
function keepErfassenInputs() {
  const f = main.querySelector('form[data-form="erfassen"]');
  if (!f) return;
  const b = interventionBody(f);
  ui.prefill = {
    ...(ui.prefill || {}), occurred_utc: b.occurred_utc || undefined, switching: b.switching, description: b.description,
    category: b.category_name, uncertainty_min: b.uncertainty_min,
  };
}

document.getElementById('zone-umschalter').addEventListener('click', (ev) => {
  const b = ev.target.closest('button[data-zone]');
  if (!b || b.dataset.zone === T.getZoneMode()) return;
  keepErfassenInputs();
  T.setZoneMode(b.dataset.zone);
  try { localStorage.setItem(ZONE_KEY, b.dataset.zone); } catch { /* privat */ }
  setZoneToggle();
  ui.filter.from = ''; ui.filter.to = '';
  render();
  toast(b.dataset.zone === 'utc' ? 'Zeiten in UTC' : 'Zeiten in Ortszeit');
});

// ---------- Start (6.14) ----------

async function start() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  T.setZoneMode(readZoneMode());
  setZoneToggle();
  api = await createApi();
  ui.local = api.kind === 'local';
  if (ui.local) ui.persist = await requestPersistence();
  const p = location.hash.slice(1);
  ui.page = PAGES.includes(p) ? p : 'erfassen';
  await render();
  window.enamsReady = true;
}

let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (ui.page === 'tage') render(); }, 250); });

start().catch((e) => { main.innerHTML = `<div class="fehlerkasten">Die App konnte nicht starten: ${esc(errText(e))}</div>`; });

