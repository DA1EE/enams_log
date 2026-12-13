// Verzeichnis der Datenbestände im Browser (8.15, ADR-73): eine eigene
// IndexedDB-Datenbank „enams-registry“; der aktive Datenbestand steht in localStorage.

const DB = 'enams-registry';
const STORE = 'datasets';
const ACTIVE_KEY = 'enams.activeDataset';

function req(r) {
  return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
}

function open() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export class IdbRegistry {
  constructor(db) { this.db = db; }
  static async open() { return new IdbRegistry(await open()); }
  async tx(mode, fn) {
    const tx = this.db.transaction(STORE, mode);
    const result = await fn(tx.objectStore(STORE));
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
    return result;
  }
  async list() {
    const rows = await this.tx('readonly', (s) => req(s.getAll()));
    return rows.sort((a, b) => a.created_utc.localeCompare(b.created_utc));
  }
  add(e) { return this.tx('readwrite', (s) => req(s.put(e))); }
  remove(id) { return this.tx('readwrite', (s) => req(s.delete(id))); }
  async update(id, patch) {
    const tx = this.db.transaction(STORE, 'readwrite');
    const s = tx.objectStore(STORE);
    const row = await req(s.get(id));
    if (row) s.put({ ...row, ...patch });
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  }
  async getActive() { try { return localStorage.getItem(ACTIVE_KEY); } catch { return null; } }
  async setActive(id) {
    try { if (id) localStorage.setItem(ACTIVE_KEY, id); else localStorage.removeItem(ACTIVE_KEY); } catch { /* privat */ }
  }
}

export function dropDatabase(name) {
  return new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase(name);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
    r.onblocked = () => resolve();
  });
}
