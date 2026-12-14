// Speicher eines Datenbestands (8.15): ein Objektspeicher je Tabelle aus 5.3.
// Jede Operation liest einen Schnappschuss, ändert ihn synchron und schreibt die
// Änderungen in einer Transaktion. Ein Zähler in `meta` erkennt, ob ein anderes
// Fenster dazwischen geschrieben hat; dann wird die Operation wiederholt.

import { siteFieldsFromLegacyValues } from './domain.js';

export const TABLES = ['device', 'category', 'deployment', 'intervention', 'change_log'];
export const keyOf = () => 'uid';

export class WorkingSet {
  constructor(snapshot) {
    this.tables = {};
    for (const t of TABLES) {
      const m = new Map();
      for (const row of snapshot.tables[t] || []) m.set(row[keyOf(t)], row);
      this.tables[t] = m;
    }
    this.meta = { ...(snapshot.meta || {}) };
    this.changes = new Map();
    this.metaChanged = false;
    this.countsAsChange = false;
  }
  all(table) { return Array.from(this.tables[table].values()); }
  get(table, key) { return this.tables[table].get(key); }
  has(table, key) { return this.tables[table].has(key); }
  put(table, row) {
    const key = row[keyOf(table)];
    this.tables[table].set(key, row);
    if (!this.changes.has(table)) this.changes.set(table, new Map());
    this.changes.get(table).set(key, row);
    this.countsAsChange = true;
  }
  remove(table, key) {
    this.tables[table].delete(key);
    if (!this.changes.has(table)) this.changes.set(table, new Map());
    this.changes.get(table).set(key, null);
    this.countsAsChange = true;
  }
  setMeta(key, value) { this.meta[key] = value; this.metaChanged = true; }
  get hasChanges() { return this.changes.size > 0 || this.metaChanged; }
  isEmpty() {
    return this.tables.device.size === 0 && this.tables.deployment.size === 0 && this.tables.intervention.size === 0;
  }
}

export class RetryError extends Error {}

async function runWithRetry(store, fn) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const ws = await store.read();
    const result = fn(ws);
    if (!ws.hasChanges) return result;
    if (ws.countsAsChange) ws.setMeta('changes_since_export', (ws.meta.changes_since_export || 0) + 1);
    try {
      await store.commit(ws);
      return result;
    } catch (e) {
      if (!(e instanceof RetryError)) throw e;
    }
  }
  throw new Error('Speichern nicht möglich: Daten wurden gleichzeitig in einem anderen Fenster geändert.');
}

// Für Tests und als Rückfall, wenn IndexedDB fehlt.
export class MemoryStore {
  constructor() {
    this.data = { tables: Object.fromEntries(TABLES.map((t) => [t, []])), meta: { version: 0 } };
  }
  async read() { return new WorkingSet(structuredClone(this.data)); }
  async commit(ws) {
    if ((this.data.meta.version || 0) !== (ws.meta.version || 0)) throw new RetryError();
    for (const t of TABLES) this.data.tables[t] = ws.all(t);
    this.data.meta = { ...ws.meta, version: (ws.meta.version || 0) + 1 };
  }
  run(fn) { return runWithRetry(this, fn); }
}

// 1: bis App 0.2.1, Umfeld mit Verlauf in site_field/site_value
// 2: ab App 0.3.0, Umfeld als feste Angaben des Einsatzes (Schemaversion 2)
const DB_VERSION = 2;

function req(r) {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

// Schritt für die Startüberwachung (boot.js, 6.14)
const step = (text) => { globalThis.enamsStep = text; };

export function openDatabase(name) {
  return new Promise((resolve, reject) => {
    step('Datenbank öffnen');
    const r = indexedDB.open(name, DB_VERSION);
    r.onupgradeneeded = (ev) => {
      step(`Datenbank umbauen (Version ${ev.oldVersion} → ${DB_VERSION})`);
      const db = r.result;
      for (const t of TABLES) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: keyOf(t) });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (ev.oldVersion === 1) upgradeFrom1(r.transaction);
    };
    r.onsuccess = () => {
      const db = r.result;
      // Will eine neuere Version der App umbauen, diese Verbindung freigeben und neu laden (7.5).
      db.onversionchange = () => { db.close(); if (typeof location !== 'undefined') location.reload(); };
      step('Datenbank geöffnet');
      resolve(db);
    };
    r.onerror = () => reject(r.error);
    // Eine ältere Version hält die Datenbank in einem anderen Fenster offen: warten, bis sie dort
    // geschlossen ist; danach läuft der Umbau von selbst weiter.
    r.onblocked = () => step('wartet: Die Datenbank ist in einem anderen Fenster oder Tab der App geöffnet');
  });
}

// Umbau 1 → 2 in der Versionswechsel-Transaktion (Architektur 7.5): Werte zu Beginn
// in den Einsatz übernehmen, Protokollzeilen der Werte und beide Tabellen entfernen.
// Nur Rückrufe, keine Promises, damit die Transaktion aktiv bleibt.
function upgradeFrom1(tx) {
  const db = tx.db;
  if (!db.objectStoreNames.contains('site_value')) return;
  tx.objectStore('site_value').getAll().onsuccess = (e1) => {
    const values = e1.target.result;
    const deps = tx.objectStore('deployment');
    deps.getAll().onsuccess = (e2) => {
      for (const d of e2.target.result) {
        if (d.classification !== undefined) continue;
        deps.put({ ...d, ...siteFieldsFromLegacyValues(d, values).fields });
      }
      tx.objectStore('change_log').openCursor().onsuccess = (e3) => {
        const cur = e3.target.result;
        if (!cur) {
          db.deleteObjectStore('site_value');
          if (db.objectStoreNames.contains('site_field')) db.deleteObjectStore('site_field');
          return;
        }
        if (cur.value.table_name === 'site_value') cur.delete();
        cur.continue();
      };
    };
  };
}

export class IdbStore {
  constructor(db) { this.db = db; }
  static async open(name) { return new IdbStore(await openDatabase(name)); }
  close() { this.db.close(); }
  async read() {
    const tx = this.db.transaction([...TABLES, 'meta'], 'readonly');
    const tables = {};
    const jobs = TABLES.map(async (t) => { tables[t] = await req(tx.objectStore(t).getAll()); });
    const metaRows = await req(tx.objectStore('meta').getAll());
    await Promise.all(jobs);
    const meta = Object.fromEntries(metaRows.map((r) => [r.key, r.value]));
    return new WorkingSet({ tables, meta });
  }
  commit(ws) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction([...TABLES, 'meta'], 'readwrite');
      let retry = false;
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(retry ? new RetryError() : (tx.error || new Error('Speichern abgebrochen')));
      tx.onerror = () => {};
      const metaStore = tx.objectStore('meta');
      const vr = metaStore.get('version');
      vr.onsuccess = () => {
        const current = vr.result ? vr.result.value : 0;
        if (current !== (ws.meta.version || 0)) { retry = true; tx.abort(); return; }
        for (const [table, rows] of ws.changes) {
          const os = tx.objectStore(table);
          for (const [key, row] of rows) { if (row === null) os.delete(key); else os.put(row); }
        }
        for (const [key, value] of Object.entries(ws.meta)) if (key !== 'version') metaStore.put({ key, value });
        metaStore.put({ key: 'version', value: current + 1 });
      };
    });
  }
  run(fn) { return runWithRetry(this, fn); }
}
