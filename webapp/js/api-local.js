// Lokale API der Browser-Version (Architektur 5.4): dieselben Pfade, Datenformate
// und Fehlercodes wie die HTTP-API der Pi-Version (Anhang C), ohne HTTP.
// Zusätzlich /local/datasets für die Datenbestände (8.15).
// Läuft im Browser mit IndexedDB und in Node (Tests) mit MemoryStore.

import { nowUtc } from './time.js';
import { uuid as makeUuid } from './uuid.js';
import * as D from './domain.js';
import * as X from './export.js';

export class LocalBackend {
  /**
   * @param {object} o
   * @param {object} o.registry   Verzeichnis der Datenbestände (list, add, remove, update, getActive, setActive)
   * @param {Function} o.openStore  (dbName) => Promise<Store>
   * @param {Function} o.dropStore  (dbName) => Promise<void>
   * @param {Array} o.catalog     Feldkatalog (site_fields.json)
   * @param {object} [o.schemas]  {full, interventions, logbook}
   * @param {Function} [o.now]    () => UTC-Text
   * @param {Function} [o.uuid]
   */
  constructor(o) {
    this.registry = o.registry;
    this.openStore = o.openStore;
    this.dropStore = o.dropStore || (async () => {});
    this.catalog = o.catalog;
    this.schemas = o.schemas || null;
    this.now = o.now || nowUtc;
    this.uuid = o.uuid || makeUuid;
    this.stores = new Map();
    this.kind = 'local';
  }

  ctx() { return { now: this.now(), uuid: this.uuid, catalog: this.catalog, appVersion: D.APP_VERSION }; }

  async store(id) {
    if (!this.stores.has(id)) {
      const entry = (await this.registry.list()).find((e) => e.id === id);
      if (!entry) throw new D.ApiError(404, 'not_found', 'Datenbestand nicht gefunden.');
      const st = await this.openStore(entry.db_name);
      await st.run((ws) => {
        const flag = ws.countsAsChange;
        D.syncSiteFields(ws, this.catalog);
        ws.countsAsChange = flag;
      });
      this.stores.set(id, st);
    }
    return this.stores.get(id);
  }

  async activeId() {
    let id = await this.registry.getActive();
    const list = await this.registry.list();
    if (!id || !list.some((e) => e.id === id)) {
      id = list.length ? list[0].id : (await this.createDataset()).id;
      await this.registry.setActive(id);
    }
    return id;
  }

  async createDataset() {
    const id = this.uuid();
    const entry = { id, db_name: `enams-data-${id}`, created_utc: this.now(), enams_id: null, device_name: null };
    await this.registry.add(entry);
    return entry;
  }

  async read(fn) {
    const st = await this.store(await this.activeId());
    return fn(await st.read(), this.ctx());
  }

  async write(fn) {
    const id = await this.activeId();
    const st = await this.store(id);
    const ctx = this.ctx();
    const res = await st.run((ws) => fn(ws, ctx));
    await this.refreshEntry(id);
    return res;
  }

  async refreshEntry(id) {
    const st = await this.store(id);
    const ws = await st.read();
    const dev = D.getDevice(ws);
    await this.registry.update(id, {
      enams_id: dev ? dev.enams_id : null,
      device_name: dev ? dev.device_name : null,
      last_export_utc: ws.meta.last_export_utc || null,
      changes_since_export: ws.meta.changes_since_export || 0,
      has_data: !ws.isEmpty(),
    });
  }

  // Einheitlicher Einstieg: liefert {status, body, filename?, contentType?} oder wirft ApiError.
  async request(method, path, body) {
    try {
      return await this.route(method.toUpperCase(), path, body ?? {});
    } catch (e) {
      if (e instanceof D.ApiError) throw e;
      if (e && e.name === 'QuotaExceededError') {
        throw new D.ApiError(507, 'storage_full', 'Der Speicher des Browsers ist voll. Bitte exportieren und alte Datenbestände entfernen.');
      }
      throw new D.ApiError(503, 'database_unavailable', `Speicher nicht verfügbar: ${e && e.message ? e.message : e}`);
    }
  }

  async route(method, path, body) {
    const url = new URL(path, 'http://local');
    const q = Object.fromEntries(url.searchParams.entries());
    const p = url.pathname.replace(/\/+$/, '');
    const seg = p.split('/').filter(Boolean);
    const ok = (b, status = 200) => ({ status, body: b });
    const R = (fn) => this.read(fn);
    const W = (fn) => this.write(fn);

    if (seg[0] === 'local') return this.routeLocal(method, seg.slice(1), body);
    if (seg[0] !== 'api') throw new D.ApiError(404, 'not_found', 'Unbekannter Pfad.');
    const [, a, b, c] = seg;

    switch (a) {
      case 'status':
        if (method === 'GET') return ok(await this.status());
        break;
      case 'categories':
        if (method === 'GET' && !b) return R((ws) => ok(D.listCategories(ws)));
        break;
      case 'interventions':
        if (!b && method === 'GET') return R((ws) => ok(D.listInterventions(ws, q)));
        if (!b && method === 'POST') return W((ws, ctx) => D.createIntervention(ws, ctx, body));
        if (b === 'import' && method === 'POST') return W((ws, ctx) => D.importInterventions(ws, ctx, body));
        if (b && !c && method === 'GET') return R((ws) => ok(D.getIntervention(ws, b)));
        if (b && !c && method === 'PATCH') return W((ws, ctx) => D.patchIntervention(ws, ctx, b, body));
        if (b && c === 'cancel' && method === 'POST') return W((ws, ctx) => D.cancelIntervention(ws, ctx, b, body));
        break;
      case 'device':
        if (method === 'GET') return R((ws) => ok(D.getDevice(ws)));
        if (method === 'PUT') return W((ws, ctx) => D.putDevice(ws, ctx, body));
        break;
      case 'deployments':
        if (!b && method === 'GET') return R((ws) => ok(D.listDeployments(ws, q)));
        if (!b && method === 'POST') return W((ws, ctx) => D.createDeployment(ws, ctx, body));
        if (b && !c && method === 'GET') return R((ws) => ok(D.getDeployment(ws, b)));
        if (b && !c && method === 'PATCH') return W((ws, ctx) => D.patchDeployment(ws, ctx, b, body));
        if (b && c === 'cancel' && method === 'POST') return W((ws, ctx) => D.cancelDeployment(ws, ctx, b, body));
        if (b && c === 'delete-interventions' && method === 'POST') {
          return W((ws, ctx) => D.deleteDeploymentInterventions(ws, ctx, b, body));
        }
        break;
      case 'site-fields':
        if (method === 'GET') return R((ws) => ok(D.listSiteFields(ws)));
        break;
      case 'site-values':
        if (!b && method === 'POST') return W((ws, ctx) => D.createSiteValue(ws, ctx, body));
        if (b && c === 'cancel' && method === 'POST') return W((ws, ctx) => D.cancelSiteValue(ws, ctx, b));
        break;
      case 'export':
        if (method !== 'GET') break;
        if (b === 'interventions') return R((ws, ctx) => X.exportInterventions(ws, ctx, q));
        if (b === 'logbook') return R((ws, ctx) => X.exportLogbook(ws, ctx, q));
        if (b === 'full') {
          // Browser-Version: Zeitpunkt des Gesamtexports für den Hinweis merken (8.15)
          return W((ws, ctx) => {
            const res = X.exportFull(ws, ctx);
            ws.setMeta('last_export_utc', ctx.now);
            ws.setMeta('changes_since_export', 0);
            return res;
          });
        }
        break;
      case 'import':
        if (method !== 'POST') break;
        if (b === 'full') return W((ws, ctx) => X.importFull(ws, ctx, body.file ?? body, this.schemas));
        if (b === 'merge') {
          if (body.mode === 'check') return R((ws, ctx) => X.mergeFull(ws, ctx, body, this.schemas));
          return W((ws, ctx) => X.mergeFull(ws, ctx, body, this.schemas));
        }
        break;
      default:
        break;
    }
    throw new D.ApiError(404, 'not_found', 'Unbekannter Pfad.');
  }

  async status() {
    const id = await this.activeId();
    const ws = await (await this.store(id)).read();
    return {
      backend: 'local', app_version: D.APP_VERSION, schema_version: D.SCHEMA_VERSION, database_ok: true,
      dataset: id, has_data: !ws.isEmpty(),
      last_export_utc: ws.meta.last_export_utc || null, changes_since_export: ws.meta.changes_since_export || 0,
      datasets: (await this.registry.list()).length,
    };
  }

  async listDatasets() {
    const active = await this.activeId();
    const list = await this.registry.list();
    return { active, datasets: list.map((e) => ({ ...e, active: e.id === active })) };
  }

  async routeLocal(method, seg, body) {
    const [a, id, action] = seg;
    if (a !== 'datasets') throw new D.ApiError(404, 'not_found', 'Unbekannter Pfad.');
    if (!id && method === 'GET') return { status: 200, body: await this.listDatasets() };
    if (!id && method === 'POST') {
      const entry = await this.createDataset();
      await this.store(entry.id);
      if (body.activate !== false) await this.registry.setActive(entry.id);
      return { status: 201, body: entry };
    }
    if (id === 'import-new' && method === 'POST') {
      // Datei einer anderen Station als eigenen Datenbestand anlegen (ADR-73)
      X.checkFullFile(body.file, this.schemas);
      const entry = await this.createDataset();
      try {
        const st = await this.store(entry.id);
        const res = await st.run((ws) => X.importFull(ws, this.ctx(), body.file, this.schemas));
        await this.refreshEntry(entry.id);
        await this.registry.setActive(entry.id);
        return { status: 201, body: { dataset: entry.id, ...res.body } };
      } catch (e) {
        await this.removeDataset(entry.id);
        throw e;
      }
    }
    const list = await this.registry.list();
    if (!list.some((e) => e.id === id)) throw new D.ApiError(404, 'not_found', 'Datenbestand nicht gefunden.');
    if (action === 'activate' && method === 'POST') {
      await this.registry.setActive(id);
      await this.store(id);
      return { status: 200, body: await this.listDatasets() };
    }
    if (!action && method === 'DELETE') {
      const st = await this.store(id);
      const ws = await st.read();
      const exported = ws.meta.last_export_utc && !ws.meta.changes_since_export;
      if (!ws.isEmpty() && !exported) {
        throw new D.ApiError(409, 'export_required', 'Bitte zuerst einen Gesamtexport dieses Datenbestands herunterladen.');
      }
      if (body.confirm !== true) throw D.bad('Bitte das Entfernen ausdrücklich bestätigen.');
      await this.removeDataset(id);
      return { status: 200, body: await this.listDatasets() };
    }
    throw new D.ApiError(404, 'not_found', 'Unbekannter Pfad.');
  }

  async removeDataset(id) {
    const entry = (await this.registry.list()).find((e) => e.id === id);
    const st = this.stores.get(id);
    if (st && st.close) st.close();
    this.stores.delete(id);
    await this.registry.remove(id);
    if (entry) await this.dropStore(entry.db_name);
    if ((await this.registry.getActive()) === id) await this.registry.setActive(null);
  }

  // Für den Gesamtexport eines bestimmten Datenbestands (vor dem Entfernen)
  async exportFullOf(id) {
    const st = await this.store(id);
    const res = await st.run((ws) => {
      const ctx = this.ctx();
      const r = X.exportFull(ws, ctx);
      ws.setMeta('last_export_utc', ctx.now);
      ws.setMeta('changes_since_export', 0);
      return r;
    });
    await this.refreshEntry(id);
    return res;
  }
}

export class MemoryRegistry {
  constructor() { this.entries = []; this.active = null; }
  async list() { return this.entries.map((e) => ({ ...e })); }
  async add(e) { this.entries.push({ ...e }); }
  async remove(id) { this.entries = this.entries.filter((e) => e.id !== id); }
  async update(id, patch) { const e = this.entries.find((x) => x.id === id); if (e) Object.assign(e, patch); }
  async getActive() { return this.active; }
  async setActive(id) { this.active = id; }
}
