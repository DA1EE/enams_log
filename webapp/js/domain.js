// Fachliche Regeln R1–R13 und G1–G14 (Architektur 8.2) für die Browser-Version.
// Alle Funktionen arbeiten synchron auf einem WorkingSet (store.js); sie werfen
// ApiError mit denselben Codes wie die HTTP-API der Pi-Version (Anhang C).

import { isUtc, diffSeconds, MAX_UTC, parseBound, formatLogbookTime } from './time.js';
import { isUuid } from './uuid.js';

export const APP_VERSION = '0.2.1';
export const SCHEMA_VERSION = 1;
export const FUTURE_TOLERANCE_S = 300;

export class ApiError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
  toBody() { return { error: this.message, code: this.code, ...this.extra }; }
}

export const bad = (message, extra) => new ApiError(400, 'validation_failed', message, extra);
const notFound = (what) => new ApiError(404, 'not_found', `${what} nicht gefunden.`);
const cancelledErr = (what) => new ApiError(409, 'cancelled', `${what} ist storniert und kann nicht mehr geändert werden.`);

// ---------- Hilfen ----------

export function normName(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ');
}
const nameKey = (s) => normName(s).toLocaleLowerCase('de-DE');

function asText(v) {
  if (v === null || v === undefined) return null;
  return String(v);
}

const truthy = (v) => v === true || v === 1 || v === '1' || v === 'true';

function logChanges(ws, ctx, setUid, table, recordUid, before, after, fields) {
  let n = 0;
  for (const f of fields) {
    const oldV = asText(before ? before[f] : null);
    const newV = asText(after ? after[f] : null);
    if (oldV === newV) continue;
    ws.put('change_log', {
      uid: ctx.uuid(), change_set_uid: setUid, table_name: table, record_uid: recordUid,
      field_name: f, old_value: oldV, new_value: newV, changed_utc: ctx.now,
    });
    n++;
  }
  return n;
}

function logRow(ws, ctx, setUid, table, recordUid, field, oldV, newV) {
  ws.put('change_log', {
    uid: ctx.uuid(), change_set_uid: setUid, table_name: table, record_uid: recordUid,
    field_name: field, old_value: asText(oldV), new_value: asText(newV), changed_utc: ctx.now,
  });
}

function checkRowVersion(row, body) {
  const rv = Number(body.row_version);
  if (!Number.isInteger(rv)) throw bad('row_version fehlt.');
  if (rv !== row.row_version) {
    throw new ApiError(409, 'version_conflict', 'Der Eintrag wurde inzwischen geändert. Bitte neu laden.');
  }
}

function checkNewUid(body) {
  if (body.uid !== undefined && body.uid !== null && !isUuid(body.uid)) throw bad('Ungültige Kennung (uid).');
}

export const endOf = (d) => d.end_utc ?? MAX_UTC;
export const overlaps = (aStart, aEnd, bStart, bEnd) => aStart < (bEnd ?? MAX_UTC) && (aEnd ?? MAX_UTC) > bStart;

export function activeDeployments(ws) {
  return ws.all('deployment').filter((d) => !d.cancelled_utc).sort((a, b) => a.start_utc.localeCompare(b.start_utc));
}

// Abgeleitete Zuordnung (8.1.1): aktiver Einsatz, in dessen Zeitraum t liegt.
export function deploymentAt(ws, t, deployments = activeDeployments(ws)) {
  return deployments.find((d) => d.start_utc <= t && t < endOf(d)) || null;
}

function deploymentLabel(d) {
  return `„${d.location_name}“ (${formatLogbookTime(d.start_utc)} – ${d.end_utc ? formatLogbookTime(d.end_utc) : 'laufend'})`;
}

// ---------- Feldkatalog ----------

export function syncSiteFields(ws, catalog) {
  const known = new Set();
  for (const f of catalog) {
    known.add(f.field_key);
    const row = {
      field_key: f.field_key, label: f.label, value_type: f.value_type, unit: f.unit ?? null,
      options: f.options ?? null, required: !!f.required, active: true, sort_order: f.sort_order ?? 0,
    };
    const old = ws.get('site_field', f.field_key);
    if (!old || JSON.stringify(old) !== JSON.stringify(row)) ws.put('site_field', row);
  }
  for (const old of ws.all('site_field')) {
    if (!known.has(old.field_key) && old.active) ws.put('site_field', { ...old, active: false });
  }
}

export function listSiteFields(ws) {
  return ws.all('site_field').sort((a, b) => a.sort_order - b.sort_order);
}

// G4
export function normalizeSiteValue(field, value) {
  if (value === null || value === undefined || value === '') return null;
  switch (field.value_type) {
    case 'yes_no':
      if (value === 'yes' || value === true) return 'yes';
      if (value === 'no' || value === false) return 'no';
      throw bad(`${field.label}: erlaubt sind ja, nein oder unbekannt.`);
    case 'choice':
      if ((field.options || []).some((o) => o.value === value)) return value;
      throw bad(`${field.label}: Wert nicht in der Auswahlliste.`);
    case 'number': {
      const s = String(value).trim().replace(',', '.').replace(/^\+/, '');
      if (!/^-?\d+(\.\d+)?$/.test(s)) throw bad(`${field.label}: bitte eine Zahl eingeben.`);
      return s;
    }
    case 'text': {
      const s = String(value).trim();
      return s === '' ? null : s;
    }
    default:
      throw bad(`${field.label}: unbekannter Feldtyp.`);
  }
}

// ---------- Kategorien ----------

export function findCategoryByName(ws, name) {
  const key = nameKey(name);
  return ws.all('category').find((c) => nameKey(c.name) === key) || null;
}

export function listCategories(ws) {
  const counts = new Map();
  for (const i of ws.all('intervention')) if (!i.cancelled_utc) counts.set(i.category_uid, (counts.get(i.category_uid) || 0) + 1);
  return ws.all('category')
    .map((c) => ({ ...c, intervention_count: counts.get(c.uid) || 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

// R3: bestehende Kategorie per uid oder Name, sonst neu (wenn create).
function resolveCategory(ws, ctx, body, create) {
  if (body.category_uid) {
    if (!ws.get('category', body.category_uid)) throw bad('Kategorie nicht gefunden.');
    return body.category_uid;
  }
  const name = normName(body.category_name);
  if (!name) throw bad('Bitte eine Kategorie angeben.');
  if (name.length > 100) throw bad('Der Name der Kategorie ist zu lang (höchstens 100 Zeichen).');
  const found = findCategoryByName(ws, name);
  if (found) return found.uid;
  if (!create) return null;
  const uid = ctx.uuid();
  ws.put('category', { uid, name, created_utc: ctx.now });
  return uid;
}

// ---------- Eingriffe ----------

const INTERVENTION_FIELDS = ['occurred_utc', 'uncertainty_min', 'switching', 'description', 'category_uid'];

function validateOccurred(ctx, v) {
  if (!isUtc(v)) throw bad('Zeitpunkt fehlt oder ist ungültig.');
  if (diffSeconds(v, ctx.now) > FUTURE_TOLERANCE_S) throw bad('Der Zeitpunkt liegt mehr als 5 Minuten in der Zukunft.');
  return v;
}

function validateUncertainty(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 1440) throw bad('Zeitunsicherheit: leer (genau) oder 1 bis 1440 Minuten.');
  return n;
}

function validateSwitching(v) {
  if (v === null || v === undefined || v === '') return 'undefined';
  if (!['on', 'off', 'undefined'].includes(v)) throw bad('Schaltung: ein, aus oder undefiniert.');
  return v;
}

function validateDescription(v) {
  const s = String(v ?? '').trim();
  if (!s) throw bad('Bitte eine Beschreibung eingeben.');
  return s;
}

export function interventionView(ws, row, deployments = activeDeployments(ws)) {
  const cat = ws.get('category', row.category_uid);
  const dep = deploymentAt(ws, row.occurred_utc, deployments);
  return {
    ...row,
    category: cat ? cat.name : null,
    deployment_uid: dep ? dep.uid : null,
    central_transfer_allowed: dep ? !!dep.central_transfer_allowed : false,
  };
}

export function createIntervention(ws, ctx, body) {
  checkNewUid(body);
  const occurred_utc = validateOccurred(ctx, body.occurred_utc);
  const uncertainty_min = validateUncertainty(body.uncertainty_min);
  const switching = validateSwitching(body.switching);
  const description = validateDescription(body.description);

  if (body.uid && ws.get('intervention', body.uid)) {
    const ex = ws.get('intervention', body.uid);
    const catUid = resolveCategory(ws, ctx, body, false);
    const same = ex.occurred_utc === occurred_utc && ex.uncertainty_min === uncertainty_min && ex.switching === switching
      && ex.description === description && ex.category_uid === catUid;
    if (!same) throw new ApiError(409, 'uid_conflict', 'Diese Kennung ist schon mit anderem Inhalt vergeben.');
    return { status: 200, body: interventionView(ws, ex) };
  }
  const category_uid = resolveCategory(ws, ctx, body, true);
  const row = {
    uid: body.uid || ctx.uuid(), occurred_utc, uncertainty_min, switching, description, category_uid,
    recorded_utc: ctx.now, cancelled_utc: null, cancel_reason: null, row_version: 1,
  };
  ws.put('intervention', row);
  return { status: 201, body: interventionView(ws, row) };
}

export function importInterventions(ws, ctx, body) {
  const list = Array.isArray(body) ? body : body.interventions;
  if (!Array.isArray(list)) throw bad('Liste der Eingriffe fehlt.');
  const results = [];
  list.forEach((item, idx) => {
    try {
      results.push(createIntervention(ws, ctx, item).body);
    } catch (e) {
      if (e instanceof ApiError) { e.message = `Eintrag ${idx + 1}: ${e.message}`; }
      throw e;
    }
  });
  return { status: 201, body: { interventions: results } };
}

export function listInterventions(ws, query = {}) {
  const from = parseBound(query.from, 'start');
  const to = parseBound(query.to, 'end');
  if (from === undefined || to === undefined) throw bad('Zeitraum ungültig.');
  const incl = truthy(query.include_cancelled);
  const deps = activeDeployments(ws);
  return ws.all('intervention')
    .filter((i) => incl || !i.cancelled_utc)
    .filter((i) => !from || i.occurred_utc >= from)
    .filter((i) => !to || i.occurred_utc <= to)
    .filter((i) => !query.category_uid || i.category_uid === query.category_uid)
    .filter((i) => !query.switching || i.switching === query.switching)
    .sort((a, b) => a.occurred_utc.localeCompare(b.occurred_utc) || a.recorded_utc.localeCompare(b.recorded_utc))
    .map((i) => interventionView(ws, i, deps));
}

export function changesFor(ws, table, uid) {
  return ws.all('change_log')
    .filter((c) => c.table_name === table && c.record_uid === uid)
    .sort((a, b) => a.changed_utc.localeCompare(b.changed_utc));
}

export function getIntervention(ws, uid) {
  const row = ws.get('intervention', uid);
  if (!row) throw notFound('Eingriff');
  return { ...interventionView(ws, row), changes: changesFor(ws, 'intervention', uid) };
}

export function patchIntervention(ws, ctx, uid, body) {
  const row = ws.get('intervention', uid);
  if (!row) throw notFound('Eingriff');
  if (row.cancelled_utc) throw cancelledErr('Der Eingriff');
  checkRowVersion(row, body);
  for (const k of ['uid', 'recorded_utc', 'cancelled_utc', 'cancel_reason']) {
    if (k in body) throw bad('Dieses Feld kann nicht geändert werden. Zum Stornieren bitte „Stornieren“ verwenden.');
  }
  const next = { ...row };
  if ('occurred_utc' in body) next.occurred_utc = validateOccurred(ctx, body.occurred_utc);
  if ('uncertainty_min' in body) next.uncertainty_min = validateUncertainty(body.uncertainty_min);
  if ('switching' in body) next.switching = validateSwitching(body.switching);
  if ('description' in body) next.description = validateDescription(body.description);
  if ('category_uid' in body || 'category_name' in body) next.category_uid = resolveCategory(ws, ctx, body, true);
  const setUid = ctx.uuid();
  const n = logChanges(ws, ctx, setUid, 'intervention', uid, row, next, INTERVENTION_FIELDS);
  if (n === 0) return { status: 200, body: interventionView(ws, row) };
  next.row_version = row.row_version + 1;
  ws.put('intervention', next);
  return { status: 200, body: interventionView(ws, next) };
}

function validateReason(reason) {
  if (reason === undefined || reason === null) return null;
  const s = String(reason).trim();
  if (s.length > 500) throw bad('Der Grund ist zu lang (höchstens 500 Zeichen).');
  return s || null;
}

export function cancelIntervention(ws, ctx, uid, body = {}) {
  const row = ws.get('intervention', uid);
  if (!row) throw notFound('Eingriff');
  if (row.cancelled_utc) throw cancelledErr('Der Eingriff');
  const next = { ...row, cancelled_utc: ctx.now, cancel_reason: validateReason(body.reason), row_version: row.row_version + 1 };
  logChanges(ws, ctx, ctx.uuid(), 'intervention', uid, row, next, ['cancelled_utc', 'cancel_reason']);
  ws.put('intervention', next);
  return { status: 200, body: interventionView(ws, next) };
}

// ---------- Geräteangaben ----------

export function getDevice(ws) {
  return ws.all('device')[0] || null;
}

export function putDevice(ws, ctx, body) {
  const enams_id = Number(body.enams_id);
  if (!Number.isInteger(enams_id) || enams_id < 0 || String(body.enams_id).trim() === '') throw bad('ENAMS-ID: bitte eine ganze Zahl eingeben.');
  const device_name = String(body.device_name ?? '').trim();
  if (!device_name || device_name.length > 100) throw bad('Bitte einen Gerätenamen eingeben (höchstens 100 Zeichen).');
  const serial_number = String(body.serial_number ?? '').trim();
  if (!serial_number || serial_number.length > 50) throw bad('Bitte eine Seriennummer eingeben (höchstens 50 Zeichen).');
  const existing = getDevice(ws);
  if (!existing) {
    checkNewUid(body);
    const row = { uid: body.uid || ctx.uuid(), enams_id, device_name, serial_number, updated_utc: ctx.now, row_version: 1 };
    ws.put('device', row);
    return { status: 201, body: row };
  }
  checkRowVersion(existing, body);
  const next = { ...existing, enams_id, device_name, serial_number };
  const n = logChanges(ws, ctx, ctx.uuid(), 'device', existing.uid, existing, next, ['enams_id', 'device_name', 'serial_number']);
  if (n === 0) return { status: 200, body: existing };
  next.updated_utc = ctx.now;
  next.row_version = existing.row_version + 1;
  ws.put('device', next);
  return { status: 200, body: next };
}

// ---------- Einsätze ----------

// G11: kaufmännisch auf 0,1° runden, ohne Gleitkommafehler; der ungerundete Wert
// erscheint nirgends, auch nicht in Fehlermeldungen.
export function roundCoordinate(input, limit, label) {
  let s = String(input ?? '').trim().replace(',', '.');
  if (!/^[+-]?\d+(\.\d+)?$/.test(s)) throw bad(`${label}: bitte eine Zahl eingeben, z. B. 49,9.`);
  const neg = s.startsWith('-');
  s = s.replace(/^[+-]/, '');
  const [i, fRaw = ''] = s.split('.');
  const f = fRaw.padEnd(2, '0');
  let tenths = BigInt(i) * 10n + BigInt(f[0]);
  if (Number(f[1]) >= 5) tenths += 1n;
  let v = Number(tenths) / 10;
  if (neg && v !== 0) v = -v;
  if (Math.abs(v) > limit) throw bad(`${label}: erlaubt sind −${limit} bis ${limit} Grad.`);
  return v;
}

const DEPLOYMENT_FIELDS = ['start_utc', 'end_utc', 'location_name', 'latitude_deg', 'longitude_deg', 'country',
  'central_transfer_allowed', 'remark'];

function validateDeployment(src, partialBase) {
  const d = { ...(partialBase || {}) };
  const has = (k) => !partialBase || k in src;
  if (has('start_utc')) {
    if (!isUtc(src.start_utc)) throw bad('Beginn (Von) fehlt oder ist ungültig.');
    d.start_utc = src.start_utc;
  }
  if (has('end_utc')) {
    const e = src.end_utc;
    if (e === null || e === undefined || e === '') d.end_utc = null;
    else if (!isUtc(e)) throw bad('Ende (Bis) ist ungültig.');
    else d.end_utc = e;
  }
  if (d.end_utc && d.end_utc <= d.start_utc) throw bad('Das Ende (Bis) muss nach dem Beginn (Von) liegen.');
  if (has('location_name')) {
    const s = String(src.location_name ?? '').trim();
    if (!s || s.length > 200) throw bad('Bitte einen Standort (Ortsname) eingeben.');
    d.location_name = s;
  }
  if (has('latitude_deg')) d.latitude_deg = roundCoordinate(src.latitude_deg, 90, 'Breitengrad');
  if (has('longitude_deg')) d.longitude_deg = roundCoordinate(src.longitude_deg, 180, 'Längengrad');
  if (has('country')) {
    const c = String(src.country ?? '').trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) throw bad('Land: zwei Buchstaben nach ISO 3166-1, z. B. DE.');
    d.country = c;
  }
  if (has('central_transfer_allowed')) {
    if (typeof src.central_transfer_allowed !== 'boolean') {
      throw bad('Bitte wählen: Übertragung an den zentralen ENAMS-Server erlaubt – ja oder nein.');
    }
    d.central_transfer_allowed = src.central_transfer_allowed;
  }
  if (has('remark')) {
    const r = src.remark === null || src.remark === undefined ? '' : String(src.remark).trim();
    d.remark = r || null;
  }
  return d;
}

export function interventionsInDeployment(ws, d) {
  return ws.all('intervention').filter((i) => d.start_utc <= i.occurred_utc && i.occurred_utc < endOf(d));
}

export function deploymentView(ws, d) {
  return {
    ...d,
    intervention_count: interventionsInDeployment(ws, d).length,
    values: ws.all('site_value').filter((v) => v.deployment_uid === d.uid)
      .sort((a, b) => a.field_key.localeCompare(b.field_key) || a.valid_from_utc.localeCompare(b.valid_from_utc)),
  };
}

export function listDeployments(ws, query = {}) {
  const incl = truthy(query.include_cancelled);
  return ws.all('deployment').filter((d) => incl || !d.cancelled_utc)
    .sort((a, b) => b.start_utc.localeCompare(a.start_utc))
    .map((d) => deploymentView(ws, d));
}

export function getDeployment(ws, uid) {
  const d = ws.get('deployment', uid);
  if (!d) throw notFound('Einsatz');
  return { ...deploymentView(ws, d), changes: changesFor(ws, 'deployment', uid) };
}

function activeValuesOf(ws, depUid) {
  return ws.all('site_value').filter((v) => v.deployment_uid === depUid && !v.cancelled_utc);
}

function valuesInput(body) {
  const v = body.values;
  if (!v) return {};
  if (Array.isArray(v)) return Object.fromEntries(v.map((x) => [x.field_key, x.value]));
  return v;
}

export function createDeployment(ws, ctx, body) {
  checkNewUid(body);
  const d = validateDeployment(body);
  if (body.uid && ws.get('deployment', body.uid)) {
    const ex = ws.get('deployment', body.uid);
    const same = DEPLOYMENT_FIELDS.every((f) => asText(ex[f]) === asText(d[f]));
    if (!same) throw new ApiError(409, 'uid_conflict', 'Diese Kennung ist schon mit anderem Inhalt vergeben.');
    return { status: 200, body: deploymentView(ws, ex) };
  }
  // G3, G4: Startwerte aller Pflichtfelder
  const input = valuesInput(body);
  const fields = listSiteFields(ws).filter((f) => f.active);
  const values = [];
  for (const f of fields) {
    if (!(f.field_key in input)) {
      if (f.required) throw bad(`${f.label}: bitte einen Wert wählen („unbekannt“ ist erlaubt).`);
      continue;
    }
    values.push({ field_key: f.field_key, value: normalizeSiteValue(f, input[f.field_key]) });
  }
  for (const k of Object.keys(input)) {
    if (!fields.some((f) => f.field_key === k)) throw bad(`Unbekanntes Einsatzfeld: ${k}.`);
  }
  const setUid = ctx.uuid();
  // G2, G2a
  for (const o of activeDeployments(ws)) {
    if (!overlaps(d.start_utc, d.end_utc, o.start_utc, o.end_utc)) continue;
    if (o.end_utc === null && o.start_utc < d.start_utc) {
      if (!truthy(body.end_running)) {
        throw new ApiError(409, 'deployment_running',
          `Der Einsatz „${o.location_name}“ läuft noch. Soll er zum ${formatLogbookTime(d.start_utc)} beendet werden?`,
          { running: { uid: o.uid, location_name: o.location_name, start_utc: o.start_utc } });
      }
      const late = activeValuesOf(ws, o.uid).filter((v) => v.valid_from_utc >= d.start_utc);
      if (late.length) {
        throw new ApiError(409, 'site_value_outside_deployment',
          `Der laufende Einsatz „${o.location_name}“ hat Werte, die erst ab dem neuen Beginn gelten. Bitte diese Werte zuerst stornieren.`);
      }
      const ended = { ...o, end_utc: d.start_utc, row_version: o.row_version + 1 };
      logChanges(ws, ctx, setUid, 'deployment', o.uid, o, ended, ['end_utc']);
      ws.put('deployment', ended);
      continue;
    }
    throw new ApiError(409, 'deployment_overlap', `Der Zeitraum überschneidet sich mit dem Einsatz ${deploymentLabel(o)}.`);
  }
  const row = {
    uid: body.uid || ctx.uuid(), ...d, recorded_utc: ctx.now, cancelled_utc: null, cancel_reason: null, row_version: 1,
  };
  for (const k of DEPLOYMENT_FIELDS) if (!(k in row)) row[k] = null;
  ws.put('deployment', row);
  for (const v of values) {
    ws.put('site_value', {
      uid: ctx.uuid(), deployment_uid: row.uid, field_key: v.field_key, field_value: v.value,
      valid_from_utc: row.start_utc, remark: null, recorded_utc: ctx.now, cancelled_utc: null,
    });
  }
  return { status: 201, body: deploymentView(ws, row) };
}

export function patchDeployment(ws, ctx, uid, body) {
  const row = ws.get('deployment', uid);
  if (!row) throw notFound('Einsatz');
  if (row.cancelled_utc) throw cancelledErr('Der Einsatz');
  checkRowVersion(row, body);
  for (const k of ['uid', 'recorded_utc', 'cancelled_utc', 'cancel_reason']) {
    if (k in body) throw bad('Dieses Feld kann nicht geändert werden. Zum Stornieren bitte „Stornieren“ verwenden.');
  }
  const next = validateDeployment(body, row);
  for (const o of activeDeployments(ws)) {
    if (o.uid === uid) continue;
    if (overlaps(next.start_utc, next.end_utc, o.start_utc, o.end_utc)) {
      throw new ApiError(409, 'deployment_overlap', `Der Zeitraum überschneidet sich mit dem Einsatz ${deploymentLabel(o)}.`);
    }
  }
  const setUid = ctx.uuid();
  // G13: Startwerte mit dem Beginn verschieben
  if (next.start_utc !== row.start_utc) {
    for (const v of activeValuesOf(ws, uid).filter((x) => x.valid_from_utc === row.start_utc)) {
      const cancelled = { ...v, cancelled_utc: ctx.now };
      logChanges(ws, ctx, setUid, 'site_value', v.uid, v, cancelled, ['cancelled_utc']);
      ws.put('site_value', cancelled);
      ws.put('site_value', { ...v, uid: ctx.uuid(), valid_from_utc: next.start_utc, recorded_utc: ctx.now, cancelled_utc: null });
    }
  }
  // G5
  const outside = activeValuesOf(ws, uid).filter((v) => v.valid_from_utc < next.start_utc || v.valid_from_utc >= endOf(next));
  if (outside.length) {
    throw new ApiError(409, 'site_value_outside_deployment',
      'Einige Werte der Einsatzfelder lägen außerhalb des neuen Zeitraums. Bitte diese Werte zuerst stornieren.');
  }
  const n = logChanges(ws, ctx, setUid, 'deployment', uid, row, next, DEPLOYMENT_FIELDS);
  if (n === 0) return { status: 200, body: deploymentView(ws, row) };
  next.row_version = row.row_version + 1;
  ws.put('deployment', next);
  return { status: 200, body: deploymentView(ws, next) };
}

export function cancelDeployment(ws, ctx, uid, body = {}) {
  const row = ws.get('deployment', uid);
  if (!row) throw notFound('Einsatz');
  if (row.cancelled_utc) throw cancelledErr('Der Einsatz');
  const setUid = ctx.uuid();
  const vals = activeValuesOf(ws, uid);
  if (vals.length && !truthy(body.with_values)) {
    throw bad('Der Einsatz hat noch aktive Werte. Bitte zuerst die Werte stornieren (G9).');
  }
  for (const v of vals) {
    const c = { ...v, cancelled_utc: ctx.now };
    logChanges(ws, ctx, setUid, 'site_value', v.uid, v, c, ['cancelled_utc']);
    ws.put('site_value', c);
  }
  const next = { ...row, cancelled_utc: ctx.now, cancel_reason: validateReason(body.reason), row_version: row.row_version + 1 };
  logChanges(ws, ctx, setUid, 'deployment', uid, row, next, ['cancelled_utc', 'cancel_reason']);
  ws.put('deployment', next);
  return { status: 200, body: deploymentView(ws, next) };
}

// R13 (Anhang A.4: Prozedur delete_deployment_interventions)
export function deleteDeploymentInterventions(ws, ctx, uid, body = {}) {
  const d = ws.get('deployment', uid);
  if (!d) throw notFound('Einsatz');
  if (d.cancelled_utc) throw cancelledErr('Der Einsatz');
  const victims = interventionsInDeployment(ws, d);
  if (victims.length === 0) return { status: 200, body: { deleted: 0 } };
  if (Number(body.expected_count) !== victims.length) {
    throw new ApiError(409, 'count_mismatch',
      `Inzwischen sind es ${victims.length} Eingriffe. Bitte die Anzahl prüfen und erneut bestätigen.`,
      { current_count: victims.length });
  }
  const setUid = ctx.uuid();
  const ids = new Set(victims.map((i) => i.uid));
  for (const c of ws.all('change_log')) {
    if (c.table_name === 'intervention' && ids.has(c.record_uid)) ws.remove('change_log', c.uid);
  }
  for (const i of victims) {
    logRow(ws, ctx, setUid, 'intervention', i.uid, 'deleted', null, null);
    ws.remove('intervention', i.uid);
  }
  logRow(ws, ctx, setUid, 'deployment', uid, 'interventions_deleted', victims.length, null);
  return { status: 200, body: { deleted: victims.length } };
}

export function deletedInterventionUids(ws) {
  return new Set(ws.all('change_log')
    .filter((c) => c.table_name === 'intervention' && c.field_name === 'deleted')
    .map((c) => c.record_uid));
}

// ---------- Werte der Einsatzfelder ----------

export function createSiteValue(ws, ctx, body) {
  checkNewUid(body);
  const d = ws.get('deployment', body.deployment_uid);
  if (!d) throw notFound('Einsatz');
  if (d.cancelled_utc) throw cancelledErr('Der Einsatz');
  const f = ws.get('site_field', body.field_key);
  if (!f || !f.active) throw bad('Unbekanntes Einsatzfeld.');
  const value = normalizeSiteValue(f, body.value);
  if (!isUtc(body.valid_from_utc)) throw bad('„Gültig ab“ fehlt oder ist ungültig.');
  const remark = body.remark ? String(body.remark).trim() || null : null;
  if (body.uid && ws.get('site_value', body.uid)) {
    const ex = ws.get('site_value', body.uid);
    const same = ex.deployment_uid === d.uid && ex.field_key === f.field_key && ex.field_value === value
      && ex.valid_from_utc === body.valid_from_utc && ex.remark === remark;
    if (!same) throw new ApiError(409, 'uid_conflict', 'Diese Kennung ist schon mit anderem Inhalt vergeben.');
    return { status: 200, body: ex };
  }
  if (body.valid_from_utc < d.start_utc || body.valid_from_utc >= endOf(d)) {
    throw new ApiError(409, 'site_value_outside_deployment', '„Gültig ab“ liegt außerhalb des Einsatzzeitraums.');
  }
  if (activeValuesOf(ws, d.uid).some((v) => v.field_key === f.field_key && v.valid_from_utc === body.valid_from_utc)) {
    throw bad(`${f.label}: ab diesem Zeitpunkt gibt es schon einen Wert. Bitte den alten zuerst stornieren.`);
  }
  const row = {
    uid: body.uid || ctx.uuid(), deployment_uid: d.uid, field_key: f.field_key, field_value: value,
    valid_from_utc: body.valid_from_utc, remark, recorded_utc: ctx.now, cancelled_utc: null,
  };
  ws.put('site_value', row);
  return { status: 201, body: row };
}

export function cancelSiteValue(ws, ctx, uid) {
  const v = ws.get('site_value', uid);
  if (!v) throw notFound('Wert');
  if (v.cancelled_utc) throw cancelledErr('Der Wert');
  const next = { ...v, cancelled_utc: ctx.now };
  logChanges(ws, ctx, ctx.uuid(), 'site_value', uid, v, next, ['cancelled_utc']);
  ws.put('site_value', next);
  return { status: 200, body: next };
}

// G10: gültiger Wert zu Zeitpunkt t
export function valueAt(ws, depUid, fieldKey, t) {
  let best = null;
  for (const v of activeValuesOf(ws, depUid)) {
    if (v.field_key !== fieldKey || v.valid_from_utc > t) continue;
    if (!best || v.valid_from_utc > best.valid_from_utc) best = v;
  }
  return best;
}
