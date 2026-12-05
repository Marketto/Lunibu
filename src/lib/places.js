// Luoghi (comuni, scuole dell'infanzia): dati pubblici statici generati in CI (scripts/build-places.mjs).
// Nessun servizio esterno: si legge solo public/data/places/ dell'app, poi disponibile offline (runtime cache del SW).
const base = () => `${import.meta.env?.BASE_URL ?? './'}data/places/`;
const cache = { index: null, regions: new Map() };

async function getJson(name) {
  const res = await fetch(base() + name);
  if (!res.ok) throw new Error(`places: ${name} HTTP ${res.status}`);
  return res.json();
}

export async function loadIndex() {
  if (!cache.index) cache.index = getJson('index.json').catch((e) => { cache.index = null; throw e; });
  return cache.index;
}
export async function loadRegion(code) {
  const key = String(code).padStart(2, '0');
  if (!cache.regions.has(key)) cache.regions.set(key, getJson(`${key}.json`).catch((e) => { cache.regions.delete(key); throw e; }));
  return cache.regions.get(key);
}
/** Confini semplificati dei comuni di una regione (caricati solo quando si usa la posizione). */
export async function loadShapes(code) {
  const key = `${String(code).padStart(2, '0')}-confini`;
  if (!cache.regions.has(key)) cache.regions.set(key, getJson(`${key}.json`).catch((e) => { cache.regions.delete(key); throw e; }));
  return cache.regions.get(key);
}
/** Luoghi per bambini (OpenStreetMap) di una regione: file `<regione>-luoghi.json`, o null se non generato/non raggiungibile. */
export async function loadLuoghi(code) {
  const key = String(code).padStart(2, '0');
  const ck = `${key}-luoghi`;
  if (!cache.regions.has(ck)) {
    cache.regions.set(ck, loadIndex().then((i) => {
      const f = i.regions?.find((r) => r.code === key)?.luoghi;
      return f ? getJson(f) : null;
    }).catch(() => { cache.regions.delete(ck); return null; }));
  }
  return cache.regions.get(ck);
}
/** Open day trovati automaticamente (file `<regione>-openday.json`, scripts/openday/crawl.mjs), o null se non generato/non raggiungibile. */
export async function loadOpenday(code) {
  const key = String(code).padStart(2, '0');
  const ck = `${key}-openday`;
  if (!cache.regions.has(ck)) {
    cache.regions.set(ck, loadIndex().then((i) => {
      const f = i.regions?.find((r) => r.code === key)?.openday;
      return f ? getJson(f) : null;
    }).catch(() => { cache.regions.delete(ck); return null; }));
  }
  return cache.regions.get(ck);
}
export const clearPlacesCache = () => { cache.index = null; cache.regions.clear(); };

/** Anello delta-codificato (×1e4) → [[lat, lon], ...]. */
export function decodeRing(enc) {
  const out = []; let L = 0, O = 0;
  for (let i = 0; i + 1 < enc.length; i += 2) { L += enc[i]; O += enc[i + 1]; out.push([L / 1e4, O / 1e4]); }
  return out;
}
/** Punto dentro una forma (più anelli, regola pari/dispari: i buchi sono esclusi). */
export function inShape(rings, pos) {
  let inside = false;
  for (const enc of rings) {
    const r = decodeRing(enc);
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [yi, xi] = r[i], [yj, xj] = r[j];
      if ((yi > pos.lat) !== (yj > pos.lat) && pos.lon < ((xj - xi) * (pos.lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
/** Codice ISTAT del comune che contiene il punto, cercando in uno o più file di confini (o null). */
export function comuneAt(shapeFiles, pos) {
  if (!hasPos(pos)) return null;
  for (const f of shapeFiles || []) for (const [istat, rings] of Object.entries(f?.shapes || {})) if (inShape(rings, pos)) return istat;
  return null;
}

const R = 6371.0088;
const rad = (d) => (d * Math.PI) / 180;
/** Distanza in km tra due punti {lat,lon} (haversine). */
export function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Regioni il cui riquadro (centri dei comuni, allargato di `margin` gradi) contiene il punto. */
export function regionsNear(index, pos, margin = 0.25) {
  if (!hasPos(pos)) return [];
  return (index?.regions || []).filter((r) => Array.isArray(r.bbox) && pos.lat >= r.bbox[0] - margin && pos.lat <= r.bbox[2] + margin
    && pos.lon >= r.bbox[1] - margin && pos.lon <= r.bbox[3] + margin).map((r) => r.code);
}
/** Comune con il centro più vicino al punto (o null). */
export function nearestComune(comuni, pos) {
  if (!hasPos(pos)) return null;
  let best = null, bd = Infinity;
  for (const c of comuni || []) { if (!hasPos(c)) continue; const d = distanceKm(pos, c); if (d < bd) { bd = d; best = c; } }
  return best;
}
/** Unisce più file regionali in uno (comuni, scuole, nidi). */
export function mergeRegions(list) {
  const ok = list.filter(Boolean);
  if (ok.length === 1) return ok[0];
  return { comuni: ok.flatMap((r) => r.comuni || []), schools: ok.flatMap((r) => r.schools || []), nidi: ok.flatMap((r) => r.nidi || []),
    asl: ok.flatMap((r) => r.asl || []), nidiNote: null, regions: ok.map((r) => r.region) };
}

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const hasPos = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon);

/** Comuni il cui nome (o sigla provincia) corrisponde: prima chi inizia con il testo, poi chi lo contiene. */
export function searchComuni(comuni, text, limit = 20) {
  const q = fold(text);
  if (!q) return [];
  const out = [];
  for (const c of comuni) {
    const n = fold(c.name);
    const rank = n === q ? 0 : n.startsWith(q) ? 1 : n.split(' ').some((w) => w.startsWith(q)) ? 2 : n.includes(q) ? 3 : fold(c.prov) === q ? 4 : -1;
    if (rank >= 0) out.push({ c, rank });
  }
  return out.sort((a, b) => a.rank - b.rank || a.c.name.localeCompare(b.c.name, 'it')).slice(0, limit).map((x) => x.c);
}

/**
 * Filtra le scuole. opts: { text, istat, gestione, level }. Il testo cerca in nome, comune, indirizzo e codice;
 * tutte le parole devono comparire.
 */
export function filterSchools(schools, opts = {}) {
  const words = fold(opts.text).split(' ').filter(Boolean);
  return schools.filter((s) => {
    if (opts.gestione && ownership(s) !== opts.gestione) return false;
    if (opts.level && s.level !== opts.level) return false;
    if (opts.istat && s.istat !== opts.istat) return false;
    if (!words.length) return true;
    const hay = fold(`${s.name} ${s.comune} ${s.address ?? ''} ${s.id}`);
    return words.every((w) => hay.includes(w));
  });
}

/** Gestione unificata per il filtro: 'pubblica' (statale, comunale, nido pubblico), 'paritaria' (scuola paritaria
 * non comunale o nido privato convenzionato/accreditato), 'privata' (nido privato), null se non nota. */
export function ownership(p) {
  if (p.level === 'nido' || p.natura !== undefined) {
    return p.natura === 'pubblico' ? 'pubblica' : p.natura === 'convenzionato' ? 'paritaria' : p.natura === 'privato' ? 'privata' : null;
  }
  return p.gestione === 'statale' || p.gestione === 'comunale' ? 'pubblica' : p.gestione === 'paritaria' ? 'paritaria' : null;
}

/** Ordina per distanza (km) da un punto; senza coordinate in fondo. Ritorna nuovi oggetti con `km`. */
export function sortByDistance(items, point, opts = {}) {
  if (!hasPos(point)) return items.map((x) => ({ ...x, km: null }));
  const precise = opts.preciseFirst !== false;
  // preciseFirst: posizione propria prima (dalla più vicina), poi quelle al centro del comune (geo 'comune' o senza geo ma con coordinate)
  const rank = (x) => (!hasPos(x) ? 2 : precise && x.geo === 'comune' ? 1 : 0);
  return items
    .map((x) => ({ ...x, km: hasPos(x) ? distanceKm(point, x) : null }))
    .sort((a, b) => (rank(a) - rank(b)) || ((a.km ?? Infinity) - (b.km ?? Infinity)));
}
