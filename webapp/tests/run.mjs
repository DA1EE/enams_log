// Läufer für die gemeinsamen Testfälle (Architektur 8.14, Anhang D.0) gegen die
// lokale API der Browser-Version, in Node mit MemoryStore.
//   node tests/run.mjs [Filter]
//
// Format eines Testfalls (tests/cases/*.json, je Datei eine Liste):
//   {"id": "D.1-01", "applies": "both|browser|pi", "title": "...", "now": "UTC",
//    "fixture": "station332", "steps": [Schritt, ...]}
// Schritte:
//   {"req": "POST /api/interventions", "body": {...}, "status": 201, "code": "...",
//    "expect": <Teilmuster>, "save": {"name": "pfad.im.body"}, "schema": "interventions|logbook|full"}
//   {"now": "UTC"}                        Uhr stellen
//   {"backend": "B"}                      auf eine zweite, eigene Installation umschalten
//   {"set": "name", "from": "name", "edit": [{"path": "a.0.b", "value": ...}]}
//   {"set": "name", "value": ...}
// Muster: "${name}" ersetzt durch gespeicherte Werte. Teilmuster vergleichen nur die
// genannten Felder; Listen elementweise bei gleicher Länge; {"$length": n},
// {"$some": muster}, {"$none": muster}, {"$count": [muster, n]}, "$uuid", "$any", "$absent".

import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LocalBackend, MemoryRegistry } from '../js/api-local.js';
import { MemoryStore } from '../js/store.js';
import { validate } from '../js/jsonschema.js';
import { isUuid } from '../js/uuid.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const catalog = readJson(join(root, 'site_fields.json'));
const schemas = {
  full: readJson(join(root, 'schemas/enams-full-1.schema.json')),
  interventions: readJson(join(root, 'schemas/enams-interventions-1.schema.json')),
  logbook: readJson(join(root, 'schemas/enams-logbook-1.schema.json')),
};
const fixtures = readJson(join(here, 'cases/_fixtures.json'));

function makeBackend(clock) {
  return new LocalBackend({
    registry: new MemoryRegistry(), openStore: async () => new MemoryStore(), dropStore: async () => {},
    catalog, schemas, now: () => clock.now,
  });
}

function subst(v, vars) {
  if (typeof v === 'string') {
    const whole = /^\$\{([\w.]+)\}$/.exec(v);
    if (whole) return getPath(vars, whole[1]);
    return v.replace(/\$\{([\w.]+)\}/g, (_, k) => String(getPath(vars, k)));
  }
  if (Array.isArray(v)) return v.map((x) => subst(x, vars));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, subst(x, vars)]));
  return v;
}

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), obj);
}

function setPath(obj, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  const target = keys.reduce((o, k) => o[k], obj);
  if (value === '$delete') { if (Array.isArray(target)) target.splice(Number(last), 1); else delete target[last]; } else target[last] = value;
}

function match(exp, act, path = '') {
  if (exp === '$any') return act === undefined ? [`${path}: fehlt`] : [];
  if (exp === '$absent') return act === undefined ? [] : [`${path}: sollte fehlen, ist ${JSON.stringify(act)}`];
  if (exp === '$uuid') return isUuid(act) ? [] : [`${path}: keine uid: ${JSON.stringify(act)}`];
  if (Array.isArray(exp)) {
    if (!Array.isArray(act)) return [`${path}: keine Liste`];
    if (exp.length !== act.length) return [`${path}: Länge ${act.length}, erwartet ${exp.length}`];
    return exp.flatMap((e, i) => match(e, act[i], `${path}/${i}`));
  }
  if (exp && typeof exp === 'object') {
    if ('$length' in exp) return Array.isArray(act) && act.length === exp.$length ? [] : [`${path}: Länge ${act && act.length}, erwartet ${exp.$length}`];
    if ('$some' in exp) return Array.isArray(act) && act.some((a) => match(exp.$some, a).length === 0) ? [] : [`${path}: kein Element passt zu ${JSON.stringify(exp.$some)}`];
    if ('$none' in exp) return Array.isArray(act) && !act.some((a) => match(exp.$none, a).length === 0) ? [] : [`${path}: ein Element passt zu ${JSON.stringify(exp.$none)}`];
    if ('$count' in exp) {
      const n = Array.isArray(act) ? act.filter((a) => match(exp.$count[0], a).length === 0).length : -1;
      return n === exp.$count[1] ? [] : [`${path}: ${n} passende, erwartet ${exp.$count[1]}`];
    }
    if ('$not' in exp) return JSON.stringify(act) !== JSON.stringify(exp.$not) ? [] : [`${path}: darf nicht ${JSON.stringify(exp.$not)} sein`];
    if ('$contains' in exp) return typeof act === 'string' && act.includes(exp.$contains) ? [] : [`${path}: enthält nicht ${JSON.stringify(exp.$contains)}`];
    if ('$notContains' in exp) return !JSON.stringify(act).includes(exp.$notContains) ? [] : [`${path}: enthält ${JSON.stringify(exp.$notContains)}`];
    if (!act || typeof act !== 'object') return [`${path}: kein Objekt, sondern ${JSON.stringify(act)}`];
    return Object.entries(exp).flatMap(([k, e]) => match(e, act[k], `${path}/${k}`));
  }
  return JSON.stringify(exp) === JSON.stringify(act) ? [] : [`${path}: ${JSON.stringify(act)}, erwartet ${JSON.stringify(exp)}`];
}

async function runCase(tc) {
  const clock = { now: tc.now || '2026-12-13T10:00:00Z' };
  const backends = { A: makeBackend(clock) };
  let api = backends.A;
  const vars = {};
  const steps = [...(tc.fixture ? tc.fixture.split(',').flatMap((f) => fixtures[f.trim()]) : []), ...tc.steps];
  for (let n = 0; n < steps.length; n++) {
    const raw = steps[n];
    const where = `Schritt ${n + 1}${raw.req ? ` (${raw.req})` : ''}`;
    if (raw.now) { clock.now = raw.now; if (!raw.req) continue; }
    if (raw.backend) { backends[raw.backend] ||= makeBackend(clock); api = backends[raw.backend]; continue; }
    if (raw.set) {
      vars[raw.set] = raw.from ? structuredClone(getPath(vars, raw.from)) : subst(structuredClone(raw.value), vars);
      for (const e of raw.edit || []) setPath(vars[raw.set], subst(e.path, vars), subst(e.value, vars));
      continue;
    }
    const step = subst(raw, vars);
    const [method, path] = step.req.split(' ');
    let status; let body; let code;
    try {
      const res = await api.request(method, path, step.body);
      status = res.status; body = res.body;
    } catch (e) {
      if (!e.status) throw e;
      status = e.status; code = e.code; body = e.toBody();
    }
    const errs = [];
    const wantStatus = step.status ?? (step.code ? undefined : (method === 'GET' ? 200 : undefined));
    if (wantStatus !== undefined && status !== wantStatus) errs.push(`Status ${status}, erwartet ${wantStatus}${code ? ` (${code}: ${body.error})` : ''}`);
    if (wantStatus === undefined && !step.code && status >= 400) errs.push(`Fehler ${status} ${code}: ${body.error}`);
    if (step.code && code !== step.code) errs.push(`Code ${code ?? '–'}, erwartet ${step.code}${body && body.error ? ` („${body.error}“)` : ''}`);
    if (step.expect !== undefined) errs.push(...match(step.expect, body));
    if (step.schema) errs.push(...validate(schemas[step.schema], body).map((x) => `Schema ${step.schema}: ${x}`));
    if (errs.length) return { ok: false, msg: `${where}: ${errs.join('; ')}` };
    for (const [name, p] of Object.entries(step.save || {})) vars[name] = p === '' ? body : getPath(body, p);
  }
  return { ok: true };
}

const filter = process.argv[2] || '';
let pass = 0; let fail = 0; let skipped = 0;
for (const f of readdirSync(join(here, 'cases')).filter((x) => x.endsWith('.json') && !x.startsWith('_')).sort()) {
  for (const tc of readJson(join(here, 'cases', f))) {
    if (filter && !tc.id.includes(filter) && !f.includes(filter)) continue;
    if (tc.applies === 'pi') { skipped++; continue; }
    let r;
    try { r = await runCase(tc); } catch (e) { r = { ok: false, msg: `Ausnahme: ${e.stack}` }; }
    if (r.ok) { pass++; console.log(`  ok    ${tc.id}  ${tc.title}`); } else { fail++; console.log(`  FEHLER ${tc.id}  ${tc.title}\n         ${r.msg}`); }
  }
}
console.log(`\n${pass} bestanden, ${fail} fehlgeschlagen, ${skipped} nur Pi (übersprungen)`);
process.exit(fail ? 1 : 0);
