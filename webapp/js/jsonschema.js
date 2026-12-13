// Kleiner Prüfer für die Teilmenge von JSON Schema (Draft 2020-12), die die
// Schemata in schemas/ verwenden: type, required, properties, items, enum, const,
// pattern, minimum, maximum, minLength, maxLength, anyOf, $ref auf #/$defs.
// Gibt eine Liste von Fehlern zurück (leer = gültig), höchstens `limit`.

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  return typeof v;
}

function typeMatches(v, t) {
  const actual = typeOf(v);
  if (t === 'number') return actual === 'number' || actual === 'integer';
  return actual === t;
}

export function validate(schema, value, limit = 20) {
  const errors = [];
  const root = schema;

  function resolve(ref) {
    if (!ref.startsWith('#/')) throw new Error(`Nicht unterstützter Verweis: ${ref}`);
    return ref.slice(2).split('/').reduce((o, k) => o[k], root);
  }

  function check(s, v, path) {
    if (errors.length >= limit) return false;
    if (s.$ref) return check(resolve(s.$ref), v, path);
    let ok = true;
    const fail = (msg) => { ok = false; if (errors.length < limit) errors.push(`${path || '/'}: ${msg}`); };

    if (s.anyOf) {
      const any = s.anyOf.some((sub) => {
        const saved = errors.length;
        const r = check(sub, v, path);
        errors.length = saved;
        return r;
      });
      if (!any) fail('passt zu keiner erlaubten Form');
    }
    if (s.type !== undefined) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      if (!types.some((t) => typeMatches(v, t))) { fail(`Typ ${typeOf(v)}, erwartet ${types.join('|')}`); return false; }
    }
    if ('const' in s && v !== s.const) fail(`erwartet ${JSON.stringify(s.const)}`);
    if (s.enum && !s.enum.includes(v)) fail(`nicht erlaubt: ${JSON.stringify(v)}`);
    if (typeof v === 'string') {
      if (s.pattern && !new RegExp(s.pattern, 'u').test(v)) fail(`Format ungültig: ${JSON.stringify(v)}`);
      if (s.minLength !== undefined && [...v].length < s.minLength) fail('zu kurz');
      if (s.maxLength !== undefined && [...v].length > s.maxLength) fail('zu lang');
    }
    if (typeof v === 'number') {
      if (s.minimum !== undefined && v < s.minimum) fail(`kleiner als ${s.minimum}`);
      if (s.maximum !== undefined && v > s.maximum) fail(`größer als ${s.maximum}`);
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const k of s.required || []) if (!(k in v)) fail(`Feld „${k}“ fehlt`);
      for (const [k, sub] of Object.entries(s.properties || {})) {
        if (k in v && !check(sub, v[k], `${path}/${k}`)) ok = false;
      }
    }
    if (Array.isArray(v) && s.items) {
      v.forEach((item, i) => { if (!check(s.items, item, `${path}/${i}`)) ok = false; });
    }
    return ok;
  }

  check(schema, value, '');
  return errors;
}
