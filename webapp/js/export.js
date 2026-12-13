// Exporte (Anhang C.3–C.5, C.7), Übernahme in einen leeren Datenbestand (C.5)
// und Zusammenführen (C.8, Architektur 8.12.1).

import { parseBound, MAX_UTC } from './time.js';
import { isUuid } from './uuid.js';
import { validate } from './jsonschema.js';
import {
  ApiError, bad, APP_VERSION, SCHEMA_VERSION, activeDeployments, endOf, overlaps, interventionView,
  getDevice, listSiteFields, deletedInterventionUids, changesFor, findCategoryByName, syncSiteFields,
} from './domain.js';

const truthy = (v) => v === true || v === 1 || v === '1' || v === 'true';

function stationOf(ws) {
  const d = getDevice(ws);
  return d ? d.enams_id : null;
}

// Zeitraum aus from/to oder deployment_uid (C.3 „Export je Einsatz“).
function resolvePeriod(ws, ctx, query, fallbackFrom) {
  const hasRange = (query.from ?? '') !== '' || (query.to ?? '') !== '';
  if (query.deployment_uid) {
    if (hasRange) throw bad('Bitte entweder einen Zeitraum oder einen Einsatz angeben, nicht beides.');
    const d = ws.get('deployment', query.deployment_uid);
    if (!d) throw new ApiError(404, 'not_found', 'Einsatz nicht gefunden.');
    if (d.cancelled_utc) throw new ApiError(409, 'cancelled', 'Der Einsatz ist storniert.');
    return { deployment: d, from: d.start_utc, to: d.end_utc || ctx.now };
  }
  const from = parseBound(query.from, 'start');
  const to = parseBound(query.to, 'end');
  if (from === undefined || to === undefined) throw bad('Zeitraum ungültig.');
  if (from && to && to < from) throw bad('Das Ende des Zeitraums liegt vor dem Beginn.');
  return { deployment: null, from: from || fallbackFrom || ctx.now, to: to || ctx.now, open: !from || !to };
}

// ---------- Export Eingriffe (C.3) ----------

export function exportInterventions(ws, ctx, query = {}) {
  const format = query.format || 'json';
  if (!['json', 'csv'].includes(format)) throw bad('Format: json oder csv.');
  const incl = truthy(query.include_cancelled);
  const history = truthy(query.include_history);
  const deps = activeDeployments(ws);
  const all = ws.all('intervention').filter((i) => incl || !i.cancelled_utc);
  const earliest = all.reduce((m, i) => (!m || i.occurred_utc < m ? i.occurred_utc : m), null);
  const p = resolvePeriod(ws, ctx, query, earliest);
  let rows = all.map((i) => interventionView(ws, i, deps));
  if (p.deployment) rows = rows.filter((i) => i.deployment_uid === p.deployment.uid);
  else rows = rows.filter((i) => i.occurred_utc >= p.from && i.occurred_utc <= p.to);
  rows.sort((a, b) => a.occurred_utc.localeCompare(b.occurred_utc) || a.recorded_utc.localeCompare(b.recorded_utc));

  const out = rows.map((i) => {
    const o = {
      uid: i.uid, occurred_utc: i.occurred_utc, uncertainty_min: i.uncertainty_min, switching: i.switching,
      description: i.description, category: i.category, category_uid: i.category_uid, recorded_utc: i.recorded_utc,
      cancelled_utc: i.cancelled_utc, deployment_uid: i.deployment_uid, central_transfer_allowed: i.central_transfer_allowed,
    };
    if (history && format === 'json') {
      o.changes = changesFor(ws, 'intervention', i.uid).map((c) => ({
        change_set_uid: c.change_set_uid, field_name: c.field_name, old_value: c.old_value,
        new_value: c.new_value, changed_utc: c.changed_utc,
      }));
    }
    return o;
  });
  const station = stationOf(ws);
  const name = `enams-interventions_${station ?? 'ohne-station'}_${p.from.slice(0, 10)}_${p.to.slice(0, 10)}`;
  if (format === 'csv') {
    return { status: 200, filename: `${name}.csv`, contentType: 'text/csv; charset=utf-8', body: toCsv(out) };
  }
  const doc = {
    format: 'enams-interventions/1', station, app_version: APP_VERSION, schema_version: SCHEMA_VERSION,
    created_utc: ctx.now, deployment_uid: p.deployment ? p.deployment.uid : null,
    period: { from: p.from, to: p.to }, interventions: out,
  };
  return { status: 200, filename: `${name}.json`, contentType: 'application/json', body: doc };
}

export const CSV_COLUMNS = ['uid', 'occurred_utc', 'uncertainty_min', 'switching', 'description', 'category',
  'category_uid', 'recorded_utc', 'cancelled_utc', 'deployment_uid', 'central_transfer_allowed'];

function csvCell(v) {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'boolean' ? (v ? 'true' : 'false') : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows) {
  const lines = [CSV_COLUMNS.join(';'), ...rows.map((r) => CSV_COLUMNS.map((c) => csvCell(r[c])).join(';'))];
  return '﻿' + lines.join('\r\n') + '\r\n';
}

// ---------- Export Gerätebuch (C.4) ----------

export function valuesWithValidity(ws, d) {
  const vals = ws.all('site_value').filter((v) => v.deployment_uid === d.uid && !v.cancelled_utc)
    .sort((a, b) => a.field_key.localeCompare(b.field_key) || a.valid_from_utc.localeCompare(b.valid_from_utc));
  return vals.map((v, idx) => {
    const next = vals[idx + 1];
    const to = next && next.field_key === v.field_key ? next.valid_from_utc : d.end_utc;
    return { uid: v.uid, field_key: v.field_key, value: v.field_value, valid_from_utc: v.valid_from_utc, valid_to_utc: to ?? null };
  });
}

export function exportLogbook(ws, ctx, query = {}) {
  const deps = activeDeployments(ws);
  const p = resolvePeriod(ws, ctx, query, deps[0] ? deps[0].start_utc : null);
  const chosen = p.deployment ? [p.deployment] : deps.filter((d) => overlaps(d.start_utc, d.end_utc, p.from, addOne(p.to)));
  const device = getDevice(ws);
  const doc = {
    format: 'enams-logbook/1', station: device ? device.enams_id : null, app_version: APP_VERSION,
    schema_version: SCHEMA_VERSION, created_utc: ctx.now, deployment_uid: p.deployment ? p.deployment.uid : null,
    period: { from: p.from, to: p.to },
    device: device ? { enams_id: device.enams_id, device_name: device.device_name, serial_number: device.serial_number } : null,
    site_fields: listSiteFields(ws).map((f) => ({
      field_key: f.field_key, label: f.label, value_type: f.value_type, unit: f.unit, options: f.options,
    })),
    deployments: chosen.map((d) => ({
      uid: d.uid, start_utc: d.start_utc, end_utc: d.end_utc, location_name: d.location_name,
      latitude_deg: d.latitude_deg, longitude_deg: d.longitude_deg, country: d.country,
      central_transfer_allowed: d.central_transfer_allowed,
      values: valuesWithValidity(ws, d).filter((v) => p.deployment
        || overlaps(v.valid_from_utc, v.valid_to_utc, p.from, addOne(p.to))),
    })),
  };
  const name = `enams-logbook_${doc.station ?? 'ohne-station'}_${p.from.slice(0, 10)}_${p.to.slice(0, 10)}.json`;
  return { status: 200, filename: name, contentType: 'application/json', body: doc };
}

// `to` ist einschließlich gemeint; für den Überschneidungstest eine Sekunde dazu.
function addOne(utc) {
  if (utc >= MAX_UTC) return MAX_UTC;
  return new Date(new Date(utc).getTime() + 1000).toISOString().slice(0, 19) + 'Z';
}

// ---------- Gesamtexport (C.5) ----------

const sortBy = (k) => (a, b) => String(a[k]).localeCompare(String(b[k]));

export function exportFull(ws, ctx) {
  const station = stationOf(ws);
  const doc = {
    format: 'enams-full/1', app_version: APP_VERSION, schema_version: SCHEMA_VERSION, created_utc: ctx.now,
    device: getDevice(ws),
    site_fields: listSiteFields(ws),
    categories: ws.all('category').sort(sortBy('created_utc')),
    deployments: ws.all('deployment').sort(sortBy('start_utc')),
    site_values: ws.all('site_value').sort(sortBy('valid_from_utc')),
    interventions: ws.all('intervention').sort(sortBy('occurred_utc')),
    change_log: ws.all('change_log').sort(sortBy('changed_utc')),
  };
  const stamp = ctx.now.replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
  return { status: 200, filename: `enams-full_${station ?? 'ohne-station'}_${stamp}.json`, contentType: 'application/json', body: doc };
}

// ---------- Datei prüfen ----------

export function checkFullFile(file, schemas) {
  if (!file || typeof file !== 'object' || Array.isArray(file)) throw bad('Die Datei ist kein Gesamtexport.');
  if (file.format !== 'enams-full/1') {
    throw bad(`Die Datei hat das Format „${file.format ?? 'unbekannt'}“; erwartet ist ein Gesamtexport (enams-full/1).`);
  }
  if (file.schema_version > SCHEMA_VERSION) {
    throw bad(`Die Datei stammt aus einer neueren App (Schemaversion ${file.schema_version}). Bitte die App aktualisieren.`);
  }
  if (schemas && schemas.full) {
    const errors = validate(schemas.full, file, 5);
    if (errors.length) throw bad(`Die Datei verletzt das Schema enams-full/1: ${errors.join('; ')}`, { details: errors });
  }
}

// ---------- Übernahme in einen leeren Datenbestand ----------

export function importFull(ws, ctx, file, schemas) {
  checkFullFile(file, schemas);
  if (!ws.isEmpty() || ws.all('category').length) {
    throw new ApiError(409, 'not_empty', 'Übernahme nur in einen leeren Datenbestand. Zum Ergänzen bitte „Daten zusammenführen“ verwenden.');
  }
  syncSiteFields(ws, ctx.catalog);
  if (file.device) ws.put('device', { ...file.device });
  importFileFields(ws, file);
  for (const c of file.categories) {
    if (findCategoryByName(ws, c.name)) throw bad(`Kategorie „${c.name}“ ist doppelt.`);
    ws.put('category', { ...c });
  }
  for (const d of file.deployments) {
    if (d.end_utc && d.end_utc <= d.start_utc) throw bad(`Einsatz „${d.location_name}“: Ende vor Beginn.`);
    if (!d.cancelled_utc) {
      const o = activeDeployments(ws).find((x) => overlaps(d.start_utc, d.end_utc, x.start_utc, x.end_utc));
      if (o) throw new ApiError(409, 'deployment_overlap', `Einsätze „${d.location_name}“ und „${o.location_name}“ überschneiden sich.`);
    }
    ws.put('deployment', { ...d });
  }
  for (const v of file.site_values) {
    const d = ws.get('deployment', v.deployment_uid);
    if (!d) throw bad('Ein Wert verweist auf einen unbekannten Einsatz.');
    if (!v.cancelled_utc && !d.cancelled_utc && (v.valid_from_utc < d.start_utc || v.valid_from_utc >= endOf(d))) {
      throw new ApiError(409, 'site_value_outside_deployment', `Ein Wert liegt außerhalb des Einsatzes „${d.location_name}“.`);
    }
    ws.put('site_value', { ...v });
  }
  for (const i of file.interventions) {
    if (!ws.get('category', i.category_uid)) throw bad('Ein Eingriff verweist auf eine unbekannte Kategorie.');
    ws.put('intervention', { ...i });
  }
  for (const c of file.change_log) ws.put('change_log', { ...c });
  return {
    status: 201,
    body: {
      imported: {
        device: file.device ? 1 : 0, categories: file.categories.length, deployments: file.deployments.length,
        site_values: file.site_values.length, interventions: file.interventions.length, change_log: file.change_log.length,
      },
    },
  };
}

function importFileFields(ws, file) {
  for (const f of file.site_fields || []) {
    if (!ws.get('site_field', f.field_key)) ws.put('site_field', { ...f, active: false });
  }
}

// ---------- Zusammenführen (C.8) ----------

const COMPARE = {
  device: ['enams_id', 'device_name', 'serial_number'],
  category: ['name'],
  deployment: ['start_utc', 'end_utc', 'location_name', 'latitude_deg', 'longitude_deg', 'country',
    'central_transfer_allowed', 'remark', 'recorded_utc', 'cancelled_utc', 'cancel_reason'],
  site_value: ['deployment_uid', 'field_key', 'field_value', 'valid_from_utc', 'remark', 'recorded_utc', 'cancelled_utc'],
  intervention: ['occurred_utc', 'uncertainty_min', 'switching', 'description', 'category_uid', 'recorded_utc',
    'cancelled_utc', 'cancel_reason'],
};

function diffFields(table, a, b) {
  return COMPARE[table].filter((f) => JSON.stringify(a[f] ?? null) !== JSON.stringify(b[f] ?? null));
}

const COUNTED = ['device', 'category', 'deployment', 'site_value', 'intervention'];

// Führt das Zusammenführen auf ws aus. Im Modus „check“ verwirft der Aufrufer ws.
export function mergeFull(ws, ctx, body, schemas) {
  const mode = body.mode;
  if (!['check', 'apply'].includes(mode)) throw bad('mode: check oder apply.');
  const file = body.file;
  checkFullFile(file, schemas);
  const here = getDevice(ws);
  const stationFile = file.device ? file.device.enams_id : null;
  const stationHere = here ? here.enams_id : null;
  if (stationFile !== null && stationHere !== null && stationFile !== stationHere) {
    throw new ApiError(409, 'station_mismatch',
      `Die Datei stammt von Station ${stationFile}, dieser Datenbestand gehört zu Station ${stationHere}. Daten verschiedener Stationen werden nicht zusammengeführt.`,
      { station_file: stationFile, station_here: stationHere });
  }
  const recreateAll = body.recreate === 'all';
  const recreateSet = new Set(Array.isArray(body.recreate) ? body.recreate : []);
  if (!recreateAll && body.recreate !== undefined && body.recreate !== null && !Array.isArray(body.recreate)) {
    throw bad('recreate: Liste von Kennungen oder "all".');
  }
  for (const u of recreateSet) if (!isUuid(u)) throw bad('recreate enthält eine ungültige Kennung.');
  const wantRecreate = (uid) => mode === 'apply' && (recreateAll || recreateSet.has(uid));

  const counts = { new: 0, same: 0, different: 0, deleted_here: 0 };
  const different = [];
  const result = { inserted: 0, skipped_same: 0, discarded_different: 0, recreated: [], rejected: [] };
  const map = { category: new Map(), deployment: new Map(), site_value: new Map(), intervention: new Map(), device: new Map() };
  const rejected = new Set(); // uids aus der Datei, die nicht übernommen wurden (mit Abhängigen)
  const recreatedRows = []; // change_log-Zeilen recreated_from_uid, erst am Ende geschrieben
  const tombstones = deletedInterventionUids(ws);

  // Bereits früher neu angelegte Datensätze: alte uid -> [neue uids]
  const recreatedFrom = new Map();
  for (const c of ws.all('change_log')) {
    if (c.field_name !== 'recreated_from_uid') continue;
    if (!recreatedFrom.has(c.new_value)) recreatedFrom.set(c.new_value, []);
    recreatedFrom.get(c.new_value).push(c.record_uid);
  }

  const note = (table, cls) => { if (COUNTED.includes(table)) counts[cls]++; };
  const reject = (table, uid, code) => { rejected.add(uid); result.rejected.push({ table, uid, code }); };

  // Gemeinsamer Ablauf je Datensatz. `prepare` ersetzt Verweise, `check` prüft Regeln
  // beim Einfügen (wirft ApiError), `forceRecreate` erzwingt eine neue uid.
  function handle(table, rec, { forceRecreate = false } = {}) {
    const existing = ws.get(table, rec.uid);
    if (!existing) {
      note(table, 'new');
      if (mode === 'apply') insert(table, rec, rec.uid, null);
      return;
    }
    const diff = diffFields(table, existing, rec);
    if (diff.length === 0 && !forceRecreate) {
      note(table, 'same'); result.skipped_same++; map[table].set(rec.uid, rec.uid);
      return;
    }
    // schon früher neu angelegt und gleich?
    const earlier = (recreatedFrom.get(rec.uid) || []).map((u) => ws.get(table, u))
      .find((r) => r && diffFields(table, r, rec).length === 0);
    if (earlier) {
      note(table, 'same'); result.skipped_same++; map[table].set(rec.uid, earlier.uid);
      return;
    }
    note(table, 'different');
    different.push({ table, uid: rec.uid, fields: diff });
    if (mode !== 'apply') { map[table].set(rec.uid, rec.uid); return; }
    if (forceRecreate || wantRecreate(rec.uid)) {
      insert(table, rec, ctx.uuid(), rec.uid);
    } else {
      result.discarded_different++;
      map[table].set(rec.uid, rec.uid);
      rejected.add(`discarded:${rec.uid}`);
    }
  }

  function insert(table, rec, newUid, oldUid) {
    const row = { ...rec, uid: newUid };
    try {
      checkInsert(table, row);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      reject(table, rec.uid, e.code);
      return;
    }
    if (oldUid) row.row_version = 1;
    ws.put(table, row);
    map[table].set(rec.uid, newUid);
    result.inserted++;
    if (oldUid) {
      result.recreated.push({ table, old_uid: oldUid, new_uid: newUid });
      if (table !== 'category') recreatedRows.push({ table, newUid, oldUid });
    }
  }

  function checkInsert(table, row) {
    if (table === 'deployment' && !row.cancelled_utc) {
      const o = activeDeployments(ws).find((x) => x.uid !== row.uid && overlaps(row.start_utc, row.end_utc, x.start_utc, x.end_utc));
      if (o) throw new ApiError(409, 'deployment_overlap', '');
    }
    if (table === 'site_value') {
      const d = ws.get('deployment', row.deployment_uid);
      if (!d) throw new ApiError(409, 'parent_rejected', '');
      if (!row.cancelled_utc && !d.cancelled_utc) {
        if (row.valid_from_utc < d.start_utc || row.valid_from_utc >= endOf(d)) throw new ApiError(409, 'site_value_outside_deployment', '');
        const dup = ws.all('site_value').some((v) => v.uid !== row.uid && !v.cancelled_utc && v.deployment_uid === row.deployment_uid
          && v.field_key === row.field_key && v.valid_from_utc === row.valid_from_utc);
        if (dup) throw new ApiError(409, 'validation_failed', '');
      }
      if (!ws.get('site_field', row.field_key)) throw new ApiError(409, 'validation_failed', '');
    }
    if (table === 'intervention' && !ws.get('category', row.category_uid)) throw new ApiError(409, 'parent_rejected', '');
  }

  // 1. Geräteangaben
  if (file.device) {
    if (!here) {
      note('device', 'new');
      if (mode === 'apply') { ws.put('device', { ...file.device }); result.inserted++; }
    } else if (diffFields('device', here, file.device).length === 0) {
      note('device', 'same'); result.skipped_same++;
    } else {
      note('device', 'different');
      different.push({ table: 'device', uid: file.device.uid, fields: diffFields('device', here, file.device), recreatable: false });
      if (mode === 'apply') result.discarded_different++;
    }
  }

  // 2. Feldkatalog: vorhandene gewinnen, unbekannte inaktiv
  if (mode === 'apply') importFileFields(ws, file);

  // 3. Kategorien: gleiche uid oder gleicher Name (R3)
  for (const c of file.categories) {
    const byUid = ws.get('category', c.uid);
    if (byUid && diffFields('category', byUid, c).length === 0) {
      note('category', 'same'); result.skipped_same++; map.category.set(c.uid, c.uid); continue;
    }
    const byName = findCategoryByName(ws, c.name);
    if (byName) { note('category', 'same'); result.skipped_same++; map.category.set(c.uid, byName.uid); continue; }
    handle('category', c);
  }

  // 4. Einsätze
  for (const d of file.deployments) handle('deployment', { ...d });

  // 5. Werte der Einsatzfelder: Verweis auf den Einsatz ersetzen
  for (const v of file.site_values) {
    if (rejected.has(v.deployment_uid)) { reject('site_value', v.uid, 'parent_rejected'); continue; }
    const depUid = map.deployment.get(v.deployment_uid) ?? v.deployment_uid;
    const parentRecreated = depUid !== v.deployment_uid;
    handle('site_value', { ...v, deployment_uid: depUid }, { forceRecreate: parentRecreated && !!ws.get('site_value', v.uid) && ws.get('site_value', v.uid).deployment_uid !== depUid });
  }

  // 6. Eingriffe: gelöschte überspringen, Kategorie ersetzen
  for (const i of file.interventions) {
    if (tombstones.has(i.uid)) { counts.deleted_here++; continue; }
    if (rejected.has(i.category_uid)) { reject('intervention', i.uid, 'parent_rejected'); continue; }
    const catUid = map.category.get(i.category_uid) ?? i.category_uid;
    handle('intervention', { ...i, category_uid: catUid });
  }

  // 7. Änderungsprotokoll
  let changesInserted = 0;
  if (mode === 'apply') {
    const knownFileInterventions = new Set(file.interventions.map((i) => i.uid));
    for (const c of file.change_log) {
      if (ws.get('change_log', c.uid)) continue;
      if (tombstones.has(c.record_uid) && c.field_name !== 'deleted') continue;
      if (rejected.has(c.record_uid) || rejected.has(`discarded:${c.record_uid}`)) continue;
      if (c.table_name === 'intervention' && c.field_name === 'deleted') {
        if (ws.get('intervention', c.record_uid) || knownFileInterventions.has(c.record_uid)) continue;
      }
      const m = map[c.table_name];
      const recordUid = (m && m.get(c.record_uid)) || c.record_uid;
      if (c.table_name !== 'device' && c.field_name !== 'deleted' && c.field_name !== 'interventions_deleted'
        && !ws.get(c.table_name, recordUid)) continue;
      if (c.table_name === 'device') {
        const dev = getDevice(ws);
        if (!dev || dev.uid !== c.record_uid) continue;
      }
      ws.put('change_log', { ...c, record_uid: recordUid });
      changesInserted++;
    }
    if (recreatedRows.length) {
      const setUid = ctx.uuid();
      for (const r of recreatedRows) {
        ws.put('change_log', {
          uid: ctx.uuid(), change_set_uid: setUid, table_name: r.table, record_uid: r.newUid,
          field_name: 'recreated_from_uid', old_value: null, new_value: r.oldUid, changed_utc: ctx.now,
        });
      }
    }
  }

  if (mode === 'check') {
    return { status: 200, body: { station_file: stationFile, station_here: stationHere, counts, different } };
  }
  return { status: 200, body: { ...result, changes_inserted: changesInserted, counts } };
}

