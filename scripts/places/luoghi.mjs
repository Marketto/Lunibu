// «Luoghi» per bambini da OpenStreetMap (Overpass), © OpenStreetMap contributors, ODbL 1.0.
// Una query per regione, sequenziali con pausa, cache su disco (25 giorni, anche scaduta se Overpass fallisce),
// budget di tempo complessivo. Il comune di ogni luogo si ricava dai confini ISTAT già calcolati (point-in-polygon).
import { mkdirSync, existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { REGION_ISO, fetchRegion } from './osm.mjs';
// 25 giorni: il giro mensile (giorno 7) trova sempre la cache scaduta e aggiorna i luoghi una volta al mese.
const CACHE_MAX_AGE_MS = 25 * 86400e3;

export const LUOGHI_SOURCE = { id: 'OSM-LUOGHI', ente: 'OpenStreetMap contributors', titolo: 'Luoghi per bambini da OpenStreetMap (Overpass)', url: 'https://www.openstreetmap.org/copyright', licenza: 'ODbL 1.0' };
export const LUOGHI_LICENSE_NOTE = 'I luoghi sono © OpenStreetMap contributors, licenza ODbL 1.0 (https://www.openstreetmap.org/copyright).';

// [tag, valore, categoria, tipo]; in caso di più tag sullo stesso elemento vince il primo dell'elenco.
export const KINDS = [
  ['leisure', 'playground', 'giochi', 'playground'],
  ['leisure', 'water_park', 'sport', 'water_park'],
  ['leisure', 'swimming_pool', 'sport', 'swimming_pool'],
  ['leisure', 'sports_centre', 'sport', 'sports_centre'],
  ['amenity', 'toy_library', 'cultura', 'toy_library'],
  ['amenity', 'library', 'cultura', 'library'],
  ['tourism', 'museum', 'cultura', 'museum'],
  ['tourism', 'zoo', 'cultura', 'zoo'],
  ['tourism', 'aquarium', 'cultura', 'aquarium'],
];
export const CATS = ['giochi', 'sport', 'cultura'];
const USEFUL = ['name', 'name:it', 'min_age', 'max_age', 'access', 'opening_hours', 'website', 'contact:website', 'wheelchair',
  ...KINDS.map((k) => k[0]).filter((v, i, a) => a.indexOf(v) === i)];
const PRIVATE = /^(private|no)$/i;

export function luoghiQuery(iso, timeout = 240) {
  return `[out:json][timeout:${timeout}];\narea["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="${iso}"]->.r;\n(\n`
    + '  nwr["leisure"="playground"](area.r);\n  nwr["leisure"="sports_centre"](area.r);\n'
    + '  nwr["leisure"="swimming_pool"]["access"!~"^(private|no)$"](area.r);\n  nwr["leisure"="water_park"](area.r);\n'
    + '  nwr["amenity"="library"](area.r);\n  nwr["tourism"="museum"](area.r);\n  nwr["amenity"="toy_library"](area.r);\n'
    + '  nwr["tourism"="zoo"](area.r);\n  nwr["tourism"="aquarium"](area.r);\n);\nout center tags;';
}

/** Solo i tag utili (la cache su disco resta piccola). */
export function slimElements(elements) {
  const out = [];
  for (const e of elements || []) {
    const tags = {};
    for (const k of USEFUL) if (e.tags?.[k] != null) tags[k] = e.tags[k];
    const o = { type: e.type, id: e.id, tags };
    if (Number.isFinite(e.lat) && Number.isFinite(e.lon)) { o.lat = e.lat; o.lon = e.lon; } else if (e.center) o.center = { lat: e.center.lat, lon: e.center.lon };
    out.push(o);
  }
  return out;
}

/** Età in anni solo se il tag è un numero valido (0–18, anche decimale con punto); altrimenti null. */
export function parseAge(v) {
  const s = String(v ?? '').trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0 && n <= 18 ? n : null;
}
/** Solo http/https. */
export const cleanWeb = (u) => { const s = String(u ?? '').trim(); return /^https?:\/\/\S+$/i.test(s) && s.length <= 300 ? s : null; };
const r5 = (x) => +x.toFixed(5);

/** Elementi Overpass → [{ id, cat, kind, name, lat, lon, minAge?, maxAge?, web?, hours?, wheelchair? }] (senza comune). */
export function parseLuoghi(json) {
  const out = [];
  for (const e of json?.elements || []) {
    const tags = e.tags || {};
    const k = KINDS.find(([t, v]) => tags[t] === v);
    if (!k) continue;
    // Piscine: molte sono private senza tag access (giardini, condomìni). Si tengono solo quelle con nome
    // o con accesso pubblico/clienti dichiarato, mai private.
    if (k[3] === 'swimming_pool' && (PRIVATE.test(tags.access || '') || !(tags.name || /^(yes|public|customers|permissive)$/i.test(tags.access || '')))) continue;
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !['node', 'way', 'relation'].includes(e.type)) continue;
    const it = { id: `${e.type[0]}${e.id}`, cat: k[2], kind: k[3], name: (tags.name || tags['name:it'] || '').trim() || null, lat: r5(lat), lon: r5(lon) };
    let a = parseAge(tags.min_age), b = parseAge(tags.max_age);
    if (a != null && b != null && a > b) { a = null; b = null; }
    if (a != null) it.minAge = a;
    if (b != null) it.maxAge = b;
    const web = cleanWeb(tags.website) || cleanWeb(tags['contact:website']);
    if (web) it.web = web;
    const hours = String(tags.opening_hours || '').trim().slice(0, 200);
    if (hours) it.hours = hours;
    if (/^(yes|limited|no)$/.test(tags.wheelchair || '')) it.wheelchair = tags.wheelchair;
    out.push(it);
  }
  return out;
}

// ---------- comune di ogni luogo (point-in-polygon sui confini ISTAT) ----------
function decodeRing(enc) {
  const out = []; let L = 0, O = 0;
  for (let i = 0; i + 1 < enc.length; i += 2) { L += enc[i]; O += enc[i + 1]; out.push([L / 1e4, O / 1e4]); }
  return out;
}
/** comuni: [{ istat, shape }] (shape = anelli delta-codificati come in build-places) → indice con riquadri. */
export function buildShapeIndex(comuni) {
  const idx = [];
  for (const c of comuni) {
    if (!c.shape?.length) continue;
    const rings = c.shape.map(decodeRing).filter((r) => r.length >= 4);
    if (!rings.length) continue;
    let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity;
    for (const r of rings) for (const [la, lo] of r) { if (la < s) s = la; if (la > n) n = la; if (lo < w) w = lo; if (lo > e) e = lo; }
    idx.push({ istat: c.istat, rings, bbox: [s, w, n, e] });
  }
  return idx;
}
function inRings(rings, lat, lon) {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [yi, xi] = r[i], [yj, xj] = r[j];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
/** Codice ISTAT del comune che contiene il punto (o null). */
export function comuneOf(index, lat, lon) {
  for (const c of index) {
    if (lat < c.bbox[0] || lat > c.bbox[2] || lon < c.bbox[1] || lon > c.bbox[3]) continue;
    if (inRings(c.rings, lat, lon)) return c.istat;
  }
  return null;
}
/** Aggiunge istat a ogni luogo; quelli fuori da ogni comune sono scartati. Ritorna { items, dropped }. */
export function assignComuni(items, index) {
  const out = []; let dropped = 0;
  for (const it of items) {
    const istat = comuneOf(index, it.lat, it.lon);
    if (!istat) { dropped++; continue; }
    out.push({ ...it, istat });
  }
  return { items: out, dropped };
}
/** Ordine stabile e id unici (un elemento può comparire una sola volta). */
export function finalize(items) {
  const seen = new Set();
  return items.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)))
    .sort((a, b) => (a.istat < b.istat ? -1 : a.istat > b.istat ? 1 : CATS.indexOf(a.cat) - CATS.indexOf(b.cat) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)));
}

// ---------- rete + cache ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Una query per regione, sequenziali con pausa. Ritorna Map regCode → luoghi (senza comune); le regioni non disponibili
 * (Overpass giù e nessuna cache) mancano. budgetMs: tempo massimo totale; oltre si usa solo la cache, anche scaduta.
 */
export async function loadLuoghi({ cacheDir, regions, fetchImpl = fetch, pauseMs = 10000, timeoutMs = 250000, budgetMs = 20 * 60e3, now = Date.now(), log = console }) {
  const deadline = Date.now() + budgetMs;
  const dir = join(cacheDir, 'luoghi');
  mkdirSync(dir, { recursive: true });
  const out = new Map();
  let needPause = false;
  for (const code of regions) {
    const iso = REGION_ISO[code];
    if (!iso) continue;
    const file = join(dir, `${code}.json`);
    const read = () => parseLuoghi(JSON.parse(readFileSync(file, 'utf8')));
    if (existsSync(file) && now - statSync(file).mtimeMs < CACHE_MAX_AGE_MS) {
      try { out.set(code, read()); log.log(`[luoghi] ${code}: cache`); continue; } catch { /* rifare */ }
    }
    if (Date.now() >= deadline) {
      log.warn(`[luoghi] ${code}: tempo massimo raggiunto`);
    } else {
      if (needPause) await sleep(pauseMs);
      needPause = true;
      try {
        const json = await fetchRegion(iso, { fetchImpl, timeoutMs, pauseMs, log, code, deadline, query: luoghiQuery(iso), tag: 'luoghi' });
        const slim = slimElements(json.elements);
        writeFileSync(file, JSON.stringify({ elements: slim }));
        out.set(code, parseLuoghi({ elements: slim }));
        log.log(`[luoghi] ${code}: ${json.elements.length} elementi`);
        continue;
      } catch (e) {
        log.warn(`[luoghi] ${code}: Overpass non disponibile (${e.message})`);
      }
    }
    if (existsSync(file)) { try { out.set(code, read()); log.warn(`[luoghi] ${code}: uso la cache scaduta`); } catch { /* niente */ } }
  }
  return out;
}
