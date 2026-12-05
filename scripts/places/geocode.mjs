// Geocodifica degli indirizzi di scuole e nidi con Nominatim (OpenStreetMap), © OpenStreetMap contributors, ODbL 1.0.
// Policy d'uso di Nominatim (https://operations.osmfoundation.org/policies/nominatim/), rispettata qui:
//  - massimo 1 richiesta al secondo, un solo thread e una sola macchina (le richieste sono sequenziali, in un solo job);
//  - script ricorrenti: massimo 4 richieste al minuto (build normale: 15 s tra le richieste);
//  - User-Agent identificativo (OSM_UA);
//  - cache obbligatoria: ogni indirizzo è chiesto una sola volta (esito positivo per sempre, mancato per 180 giorni);
//  - attribuzione ODbL (NOMINATIM_SOURCE nell'index dei dati e nota di licenza).
// Errori HTTP 429/5xx o di rete: la geocodifica si ferma per quel run, nessun nuovo tentativo.
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { OSM_UA, distKm, stripAccents } from './osm.mjs';

export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
export const NOMINATIM_UA = OSM_UA;
export const NOMINATIM_SOURCE = { id: 'NOMINATIM', ente: 'OpenStreetMap contributors (Nominatim)', titolo: 'Geocodifica degli indirizzi con Nominatim', url: 'https://nominatim.org', licenza: 'ODbL 1.0' };
export const NOMINATIM_LICENSE_NOTE = "Le coordinate con geo:'indirizzo' e geo:'via' sono ottenute con Nominatim, © OpenStreetMap contributors, licenza ODbL 1.0 (https://www.openstreetmap.org/copyright).";
export const MISS_RETRY_DAYS = 180;
export const MAX_CENTROID_KM = 8;

const norm = (s) => stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const todayStr = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

/** Chiave di cache: comune|cap|indirizzo normalizzato (minuscole, senza accenti né punteggiatura). */
export const addrKey = ({ address, cap, istat }) => `${istat || ''}|${cap || ''}|${norm(address)}`;

/** "VIA G. MAZZINI, 12/A" → { street: 'VIA G. MAZZINI', number: '12/A' }; senza civico → { street: <tutto>, number: null }. */
export function splitAddress(s) {
  const ABBR = { v: 'Via', 'p.zza': 'Piazza', 'p.za': 'Piazza', 'c.so': 'Corso', 'v.le': 'Viale', 'str': 'Strada' };
  let t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  t = t.replace(/^([A-Za-z]{1,4}(?:\.[A-Za-z]{1,2})?)\.\s*(?=[A-Za-z])/, (m, a) => (ABBR[a.toLowerCase()] ? ABBR[a.toLowerCase()] + ' ' : m)); // "V.ROMA" → "Via ROMA"
  t = t.replace(/([A-Za-z])(\d)/g, '$1 $2'); // "TETTO9" → "TETTO 9"
  const m = t.match(/^(.*?)[\s,]+(\d{1,4}\s*(?:\/\s*)?[A-Za-z]?)(?![A-Za-z0-9])/);
  if (!m || !m[1].replace(/[^A-Za-z]/g, '')) return { street: t.replace(/[,\s]+$/, ''), number: null };
  return { street: m[1].trim(), number: m[2].replace(/\s+/g, '') };
}

// Versione della strategia di ricerca: i "non trovati" con versione precedente si ritentano.
export const STRATEGY = 2;
const STREET_ABBR = [
  [/^(?:l\.?\s?go|lgo)\b\.?/i, 'Largo'], [/^(?:p\.?\s?zz?a|pzz?a|p\.?\s?za)\b\.?/i, 'Piazza'], [/^(?:v\.?\s?le|vle)\b\.?/i, 'Viale'],
  [/^(?:c\.?\s?so|cso)\b\.?/i, 'Corso'], [/^(?:v\.?\s?lo|vlo)\b\.?/i, 'Vicolo'], [/^(?:loc|loc\.)\b\.?/i, 'Località'], [/^(?:fraz|fraz\.)\b\.?/i, 'Frazione'],
  [/^str\b\.?/i, 'Strada'], [/^v\b\.?(?=\s)/i, 'Via'],
];
/** Strada ripulita per Nominatim: abbreviazioni sciolte, "snc"/"s.n.c."/"km …"/"n." tolti. noInitials: senza iniziali puntate ("G. Mazzini" → "Mazzini"). */
export function cleanStreet(street, { noInitials = false } = {}) {
  let t = String(street || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^Via LE\b/i, 'Viale').replace(/^Via LO\b/i, 'Vicolo'); // "V.LE" già letto come "Via LE" da splitAddress
  for (const [re, full] of STREET_ABBR) if (re.test(t)) { t = t.replace(re, full + ' '); break; }
  t = t.replace(/\b(?:s\.?\s?n\.?\s?c\.?|snc|sn)\b\.?/gi, ' ').replace(/\bkm\b\.?\s*[\d.,]*/gi, ' ').replace(/\bn\.?\s*$/i, ' ').replace(/\bc\/o\b.*$/i, ' ');
  if (noInitials) {
    const words = t.split(' ');
    t = [words[0], ...words.slice(1).filter((w) => !/^[A-RT-Za-rt-z]\.?$/.test(w))].join(' '); // "S." (San/Santa) resta
  }
  return t.replace(/\s+/g, ' ').replace(/[,\s]+$/, '').trim();
}

// ---------- limiter sequenziale ----------
const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Un solo "thread": take() va atteso prima di ogni richiesta. Ritorna false se il budget (richieste o tempo) è finito. */
export function createLimiter({ minIntervalMs, maxRequests = Infinity, maxMs = Infinity, now = Date.now, sleep = defaultSleep }) {
  const start = now();
  let n = 0, last = null, stopped = null;
  return {
    get count() { return n; },
    get stopped() { return stopped; },
    stop(reason) { stopped = reason || 'stop'; },
    async take() {
      if (stopped || n >= maxRequests) return false;
      if (last != null) {
        const wait = last + minIntervalMs - now();
        if (wait > 0) { if (now() + wait - start >= maxMs) return false; await sleep(wait); }
      }
      if (now() - start >= maxMs) return false;
      last = now(); n++;
      return true;
    },
  };
}

// ---------- accettazione dei risultati ----------
const cityOf = (a) => a?.city || a?.town || a?.village || a?.municipality || null;
const comuneNames = (name) => String(name ?? '').split('/').map(norm).filter(Boolean);

/** Livello di un risultato Nominatim: 'indirizzo' | 'via' | null. */
export function resultLevel(r) {
  const a = r.address || {};
  if (a.house_number) return 'indirizzo';
  if (r.category === 'building' || r.category === 'amenity' || (r.category === 'place' && r.type === 'house')) return 'indirizzo';
  if (r.category === 'highway') return 'via';
  return null;
}

/** Accetta solo risultati nello stesso comune (nome) o con CAP uguale e a ≤ 8 km dal centroide. Ritorna { lat, lon, level, osm } o null. */
export function pickResult(results, { comune, cap, maxKm = MAX_CENTROID_KM }) {
  const names = comuneNames(comune.name);
  for (const r of results || []) {
    const lat = +r.lat, lon = +r.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const level = resultLevel(r);
    if (!level) continue;
    const c = cityOf(r.address);
    const sameCity = !!c && names.includes(norm(c));
    const pcs = String(r.address?.postcode || '').split(/[;,]/).map((x) => x.trim());
    const near = !!cap && pcs.includes(String(cap)) && Number.isFinite(comune.lat) && Number.isFinite(comune.lon) && distKm(comune.lat, comune.lon, lat, lon) <= maxKm;
    if (!sameCity && !near) continue;
    return { lat: +lat.toFixed(6), lon: +lon.toFixed(6), level, osm: r.osm_type && r.osm_id ? `${r.osm_type}/${r.osm_id}` : undefined };
  }
  return null;
}

export function buildUrl({ street, number, city, cap }) {
  const p = new URLSearchParams();
  p.set('street', number ? `${number} ${street}` : street);
  p.set('city', city);
  if (cap) p.set('postalcode', cap);
  p.set('countrycodes', 'it');
  p.set('addressdetails', '1');
  p.set('format', 'jsonv2');
  p.set('limit', '3');
  return `${NOMINATIM_URL}?${p}`;
}

/**
 * Geocodifica un indirizzo (max 2 richieste: con CAP, poi senza).
 * item: { address, cap, comune: {name, lat, lon} }. Ritorna { lat, lon, level, osm } | { miss: true } | null (budget finito o errore: nulla da salvare).
 */
export async function geocodeAddress(item, { fetchImpl = fetch, limiter, timeoutMs = 30000, log = console }) {
  const sp = splitAddress(item.address);
  if (!sp) return { miss: true, v: STRATEGY };
  const city = String(item.comune.name).split('/')[0].trim();
  const street = cleanStreet(sp.street), bare = cleanStreet(sp.street, { noInitials: true });
  const number = sp.number ? sp.number.match(/^\d+[A-Za-z]?/)?.[0] || null : null;
  // Max 3 richieste: via e civico con CAP, poi senza CAP; infine solo la via senza iniziali (risultato a livello via).
  const variants = [
    ...(item.cap ? [{ street, number, cap: item.cap }] : []),
    { street, number, cap: null },
    ...(bare !== street || number ? [{ street: bare, number: null, cap: null }] : []),
  ].slice(0, 3);
  for (const v of variants) {
    const cap = v.cap;
    if (!(await limiter.take())) return null;
    let results;
    try {
      const res = await fetchImpl(buildUrl({ street: v.street, number: v.number, city, cap }), { headers: { 'user-agent': NOMINATIM_UA, accept: 'application/json', 'accept-language': 'it' }, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) { limiter.stop(`HTTP ${res.status}`); log.warn?.(`[geocode] HTTP ${res.status}: geocodifica interrotta per questo run`); return null; }
      results = await res.json();
    } catch (e) { limiter.stop(e.message); log.warn?.(`[geocode] ${e.message}: geocodifica interrotta per questo run`); return null; }
    const hit = pickResult(Array.isArray(results) ? results : [], { comune: item.comune, cap: item.cap });
    if (hit) return hit;
  }
  return { miss: true, v: STRATEGY };
}

// ---------- cache ----------
/** Formato committato: una voce per riga, chiavi ordinate (diff leggibili). */
export function serializeCache(obj) {
  const keys = Object.keys(obj).sort();
  if (!keys.length) return '{}\n';
  return '{\n' + keys.map((k) => `${JSON.stringify(k)}: ${JSON.stringify(obj[k])}`).join(',\n') + '\n}\n';
}
const readJson = (f) => { try { return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}; } catch { return {}; } };
const writeFile = (f, s) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, s); };

/** Cache a due livelli: file committato (sola lettura nel build) + overlay scritto dal build. */
export function openCache({ committedFile, overlayFile, now = Date.now }) {
  const committed = readJson(committedFile), overlay = readJson(overlayFile);
  const current = (k) => overlay[k] ?? committed[k];
  return {
    committed, overlay,
    /** 'hit' | 'miss' (ancora valido) | null (da chiedere) */
    status(k) {
      const e = current(k);
      if (!e) return null;
      if (!e.miss) return 'hit';
      if ((e.v || 1) < STRATEGY) return null; // non trovato con una strategia precedente: si ritenta
      const age = (now() - Date.parse(e.t)) / 86400e3;
      return Number.isFinite(age) && age < MISS_RETRY_DAYS ? 'miss' : null;
    },
    get: current,
    set(k, v) { overlay[k] = { ...v, t: todayStr(now()) }; },
    saveOverlay() { writeFile(overlayFile, serializeCache(overlay)); },
  };
}

/** Fonde l'overlay nella cache committata (vince la voce più recente). Ritorna il numero di voci cambiate. */
export function mergeOverlay({ committedFile, overlayFile }) {
  const committed = readJson(committedFile), overlay = readJson(overlayFile);
  let n = 0;
  for (const [k, v] of Object.entries(overlay)) {
    const c = committed[k];
    if (!c || String(v.t) >= String(c.t)) { if (JSON.stringify(c) !== JSON.stringify(v)) n++; committed[k] = v; }
  }
  writeFile(committedFile, serializeCache(committed));
  return n;
}
