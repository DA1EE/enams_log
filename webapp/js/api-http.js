// HTTP-Anbindung an die Pi-Version (Anhang C). Schreibende Anfragen sind JSON und
// tragen den Kopf X-ENAMS-Request: 1 (Architektur 8.7).

import { ApiError } from './domain.js';

export class HttpBackend {
  constructor(base = '') { this.base = base.replace(/\/$/, ''); this.kind = 'http'; }

  async request(method, path, body) {
    const opts = { method, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
    if (method !== 'GET') {
      opts.headers['Content-Type'] = 'application/json';
      opts.headers['X-ENAMS-Request'] = '1';
      opts.body = JSON.stringify(body ?? {});
    }
    let res;
    try {
      res = await fetch(this.base + path, opts);
    } catch (e) {
      throw new ApiError(503, 'database_unavailable', 'Die App auf dem ENAMS-Gerät ist nicht erreichbar.');
    }
    const type = res.headers.get('Content-Type') || '';
    const cd = res.headers.get('Content-Disposition') || '';
    const m = /filename="?([^";]+)"?/.exec(cd);
    const data = type.includes('json') ? await res.json() : await res.text();
    if (!res.ok) {
      const err = data && typeof data === 'object' ? data : { error: String(data), code: 'error' };
      const { error, code, ...extra } = err;
      throw new ApiError(res.status, code || 'error', error || `Fehler ${res.status}`, extra);
    }
    return { status: res.status, body: data, filename: m ? m[1] : undefined, contentType: type };
  }
}
