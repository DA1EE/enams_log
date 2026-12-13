// Wahl der Anbindung nach variant.json (ADR-69): {"backend":"http"} auf dem Pi,
// {"backend":"local"} in der Browser-Version.

import { LocalBackend } from './api-local.js';
import { HttpBackend } from './api-http.js';
import { IdbStore, MemoryStore } from './store.js';
import { IdbRegistry, dropDatabase } from './datasets.js';
import { MemoryRegistry } from './api-local.js';

async function json(url, fallback) {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) return fallback;
    return await r.json();
  } catch { return fallback; }
}

export async function createApi() {
  const variant = await json('variant.json', { backend: 'local' });
  if (variant.backend === 'http') return new HttpBackend(variant.base || '');
  const [catalog, full, interventions, logbook] = await Promise.all([
    json('site_fields.json', []),
    json('schemas/enams-full-1.schema.json', null),
    json('schemas/enams-interventions-1.schema.json', null),
    json('schemas/enams-logbook-1.schema.json', null),
  ]);
  let registry; let openStore; let dropStore;
  if (typeof indexedDB !== 'undefined') {
    try {
      registry = await IdbRegistry.open();
      openStore = (name) => IdbStore.open(name);
      dropStore = dropDatabase;
    } catch { registry = null; }
  }
  const memoryOnly = !registry;
  if (memoryOnly) {
    registry = new MemoryRegistry();
    openStore = async () => new MemoryStore();
    dropStore = async () => {};
  }
  const api = new LocalBackend({ registry, openStore, dropStore, catalog, schemas: { full, interventions, logbook } });
  api.memoryOnly = memoryOnly;
  return api;
}
