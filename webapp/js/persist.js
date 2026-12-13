// Dauerhafte Speicherung und Bedingungen für den Hinweis (8.15, ADR-62).

export async function requestPersistence() {
  const s = navigator.storage;
  if (!s || !s.persisted) return { supported: false, persisted: false };
  try {
    let persisted = await s.persisted();
    // bei jedem Aufruf erneut anfragen, solange nicht gewährt (Festlegung 13.12.2026)
    if (!persisted && s.persist) persisted = await s.persist();
    return { supported: true, persisted };
  } catch {
    return { supported: true, persisted: false };
  }
}

export async function storageEstimate() {
  try {
    const e = await navigator.storage.estimate();
    return { usage: e.usage ?? null, quota: e.quota ?? null };
  } catch { return { usage: null, quota: null }; }
}

export function isIos() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
}

const DAY = 86400000;

// Liefert die Texte des Hinweisbands; `datasets` aus /local/datasets, `persist` aus requestPersistence().
export function bannerMessages({ datasets, persist, now = Date.now(), ios = isIos(), standalone = isStandalone() }) {
  const msgs = [];
  const many = datasets.length > 1;
  const name = (d) => (d.enams_id !== null && d.enams_id !== undefined ? `ENAMS ${d.enams_id}${d.device_name ? ` ${d.device_name}` : ''}` : 'ohne Geräteangaben');
  for (const d of datasets) {
    if (!d.has_data) continue;
    const prefix = many ? `${name(d)}: ` : '';
    if (!d.last_export_utc) {
      msgs.push(`${prefix}Deine Daten liegen nur in diesem Browser. Noch nie exportiert.`);
      continue;
    }
    const days = Math.floor((now - Date.parse(d.last_export_utc)) / DAY);
    if (days > 7 && d.changes_since_export > 0) {
      msgs.push(`${prefix}Letzter Export vor ${days} Tagen. Seitdem ${d.changes_since_export} ${d.changes_since_export === 1 ? 'Änderung' : 'Änderungen'}.`);
    }
  }
  const anyData = datasets.some((d) => d.has_data);
  if (anyData && !persist.persisted) msgs.push('Der Browser kann diese Daten löschen. Bitte regelmäßig exportieren.');
  if (ios && !standalone) msgs.push('Bitte zum Home-Bildschirm hinzufügen. Sonst löscht Safari die Daten nach 7 Tagen ohne Nutzung.');
  return msgs;
}
