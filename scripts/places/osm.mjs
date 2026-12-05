// Coordinate più precise da OpenStreetMap (Overpass API), © OpenStreetMap contributors, ODbL 1.0.
// Una query per regione, sequenziali con pausa, cache su disco (30 giorni). Se Overpass fallisce → nessun errore fatale.
import { mkdirSync, existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
// Istanze pubbliche alternative (stessa API e stessi dati OSM), usate solo se la principale risponde con errore.
export const OVERPASS_MIRRORS = [OVERPASS_URL, 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
export const OSM_UA = 'Lunibu-build/1.0 (+https://github.com/Marketto/Lunibu)';
export const OSM_SOURCE = { id: 'OSM', ente: 'OpenStreetMap contributors', titolo: 'Coordinate da OpenStreetMap via Overpass API', url: 'https://www.openstreetmap.org/copyright', licenza: 'ODbL 1.0' };
export const OSM_LICENSE_NOTE = "Le coordinate con geo:'osm' sono © OpenStreetMap contributors, licenza ODbL 1.0 (https://www.openstreetmap.org/copyright).";
export const MAX_KM = 15;
export const THRESHOLD = 0.6;
export const AMBIGUITY_GAP = 0.1;
export const CACHE_MAX_AGE_MS = 30 * 86400e3;

// codice ISTAT regione → ISO 3166-2 (tag del confine amministrativo admin_level=4 in OSM)
export const REGION_ISO = { '01': 'IT-21', '02': 'IT-23', '03': 'IT-25', '04': 'IT-32', '05': 'IT-34', '06': 'IT-36', '07': 'IT-42', '08': 'IT-45', '09': 'IT-52', '10': 'IT-55', '11': 'IT-57', '12': 'IT-62', '13': 'IT-65', '14': 'IT-67', '15': 'IT-72', '16': 'IT-75', '17': 'IT-77', '18': 'IT-78', '19': 'IT-82', '20': 'IT-88' };

export function overpassQuery(iso, timeout = 180) {
  return `[out:json][timeout:${timeout}];\narea["boundary"="administrative"]["admin_level"="4"]["ISO3166-2"="${iso}"]->.r;\n(\n  nwr["amenity"~"^(kindergarten|childcare)$"](area.r);\n);\nout center tags;`;
}

// ---------- normalizzazione e similarità ----------
const STOP = new Set(['scuola', 'scuole', 'dell', 'della', 'delle', 'dello', 'dei', 'degli', 'di', 'del', 'd', 'l', 'il', 'la', 'lo', 'le', 'i', 'e', 'ed', 'a', 'al', 'alla', 'infanzia', 'materna', 'asilo', 'nido', 'sm', 'statale', 'paritaria', 'privata', 'comunale', 'parrocchiale', 'sezione', 'primavera', 'plesso', 'ic', 'istituto', 'comprensivo', 'direzione', 'didattica', 'kindergarten', 'childcare']);
const STREET = new Set(['via', 'viale', 'vicolo', 'piazza', 'piazzale', 'corso', 'largo', 'strada', 'str', 'loc', 'localita', 'v', 'vle', 'p', 'pza', 'c', 'so']);

export const stripAccents = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const rawTokens = (s) => stripAccents(s).toLowerCase().replace(/s\.\s?m\./g, ' sm ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

/** Token distintivi del nome: minuscole, senza accenti/punteggiatura, parole generiche e token di una lettera rimossi. */
export function nameTokens(s) {
  return [...new Set(rawTokens(s).filter((t) => t.length > 1 && !STOP.has(t)))];
}

export function dice(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const t of A) if (B.has(t)) n++;
  return (2 * n) / (A.size + B.size);
}
export function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let n = 0; for (const t of A) if (B.has(t)) n++;
  return n / (A.size + B.size - n);
}
export const nameSimilarity = (a, b) => dice(nameTokens(a), nameTokens(b));

/** "VIA G. MAZZINI, 12/A" → { street: 'mazzini', civ: '12a' } (null se manca via o civico). */
export function parseAddress(s) {
  if (!s) return null;
  const m = stripAccents(s).toLowerCase().match(/^(.*?)[\s,]+(\d{1,4})\s*(?:\/\s*)?([a-z])?(?![a-z0-9])/);
  if (!m) return null;
  const street = m[1].replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => w.length > 1 && !STREET.has(w)).join(' ');
  return street ? { street, civ: m[2] + (m[3] || '') } : null;
}
export function osmAddress(tags) {
  if (!tags?.['addr:street'] || !tags['addr:housenumber']) return null;
  return parseAddress(`${tags['addr:street']} ${tags['addr:housenumber']}`);
}
export const sameAddress = (a, b) => !!a && !!b && a.civ === b.civ && (a.street === b.street || dice(a.street.split(' '), b.street.split(' ')) >= 0.8);

export function distKm(lat1, lon1, lat2, lon2) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Elementi Overpass → [{ osmId, name, lat, lon, city, addr, amenity }] (solo con nome e coordinate). */
export function parseOverpass(json) {
  const out = [];
  for (const e of json?.elements || []) {
    const tags = e.tags || {};
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    const name = tags.name || tags['name:it'] || tags.official_name;
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({ osmId: `${e.type}/${e.id}`, name, lat, lon, city: tags['addr:city'] || null, addr: osmAddress(tags), amenity: tags.amenity });
  }
  return out;
}

// Tipo dichiarato nel nome: evita di abbinare una scuola dell'infanzia a un nido omonimo (e viceversa).
const NIDO_RE = /\b(asilo nido|nido|micronido|micro nido)\b/;
const INFANZIA_RE = /\b(infanzia|materna)\b/;
export function kindConflict(item, el) {
  const n = stripAccents(el.name).toLowerCase();
  const isNido = NIDO_RE.test(n), isInf = INFANZIA_RE.test(n);
  if (item.kind === 'scuola') return isNido && !isInf;
  if (item.kind === 'nido') return isInf && !isNido;
  return false;
}

/** Punteggio 0..1 tra una scuola/nido e un elemento OSM (stesso comune già verificato). */
export function pairScore(item, el) {
  if (kindConflict(item, el)) return 0;
  const a = nameTokens(item.name), b = nameTokens(el.name);
  const ns = dice(a, b);
  const addrOk = sameAddress(item.addr ?? parseAddress(item.address), el.addr);
  if (addrOk && ns >= 0.2) return Math.max(ns, 0.75); // stesso indirizzo + un po' di nome in comune
  if (!a.length || !b.length) return 0;
  return ns;
}

/**
 * Abbinamento univoco.
 * items: [{ key, name, address, comune: {istat,name,lat,lon}, kind: 'scuola'|'nido' }]
 * els: elementi OSM parseOverpass. Ritorna Map key → { el, score }.
 * Regole: stesso comune (addr:city uguale, oppure assente e punto < MAX_KM dal centroide), nome simile ≥ THRESHOLD,
 * i nidi possono usare kindergarten e childcare, le scuole solo kindergarten; la coppia deve essere la migliore per entrambi
 * e senza concorrenti entro AMBIGUITY_GAP (altrimenti nessun abbinamento).
 */
export function matchUnique(items, els, { threshold = THRESHOLD, gap = AMBIGUITY_GAP, maxKm = MAX_KM, nameKey } = {}) {
  const nk = nameKey || ((s) => stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
  const byComune = new Map();
  for (const it of items) { const k = it.comune.istat; (byComune.get(k) || byComune.set(k, []).get(k)).push(it); }
  const cands = new Map(); // it.key → [{ el, score }]
  const byEl = new Map();  // el.osmId → [{ it, score }]
  for (const [, group] of byComune) {
    const c = group[0].comune;
    if (!Number.isFinite(c.lat) || !Number.isFinite(c.lon)) continue;
    const near = els.filter((el) => {
      if (distKm(c.lat, c.lon, el.lat, el.lon) >= maxKm) return false;
      return !el.city || nk(el.city) === nk(c.name);
    });
    for (const it of group) {
      for (const el of near) {
        if (it.kind === 'scuola' && el.amenity !== 'kindergarten') continue;
        const score = pairScore(it, el);
        if (score < threshold) continue;
        (cands.get(it.key) || cands.set(it.key, []).get(it.key)).push({ el, score });
        (byEl.get(el.osmId) || byEl.set(el.osmId, []).get(el.osmId)).push({ it, score });
      }
    }
  }
  const sorted = (arr) => [...arr].sort((x, y) => y.score - x.score);
  const result = new Map();
  for (const [key, list] of cands) {
    const s = sorted(list), best = s[0];
    if (s[1] && s[1].score >= best.score - gap) continue;           // più elementi OSM plausibili per la scuola
    const back = sorted(byEl.get(best.el.osmId));
    if (back[0].it.key !== key) continue;                           // l'elemento preferisce un'altra scuola
    if (back[1] && back[1].score >= back[0].score - gap) continue;  // due scuole plausibili per l'elemento
    result.set(key, best);
  }
  return result;
}

// ---------- rete + cache ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Prova le istanze in ordine (2 giri, pausa crescente); errore solo se falliscono tutte. */
export async function fetchRegion(iso, { fetchImpl, timeoutMs, pauseMs, log, code, deadline = Infinity, query, tag = 'osm' }) {
  let last;
  for (let round = 0; round < 2; round++) {
    for (const url of OVERPASS_MIRRORS) {
      if (Date.now() >= deadline) throw last || new Error('tempo massimo OSM raggiunto');
      try {
        const res = await fetchImpl(url, {
          method: 'POST',
          headers: { 'user-agent': OSM_UA, 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
          body: 'data=' + encodeURIComponent(query || overpassQuery(iso)),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!Array.isArray(json?.elements)) throw new Error('risposta senza elements');
        if (json.remark && /runtime error|timed out/i.test(json.remark)) throw new Error(json.remark.slice(0, 80));
        return json;
      } catch (e) {
        last = e;
        log.warn(`[${tag}] ${code}: ${new URL(url).host} → ${e.message}`);
        await sleep(pauseMs * (round + 1));
      }
    }
  }
  throw last;
}

/** Una query per regione. Ritorna Map regCode → elementi OSM (vuoto se la regione non è disponibile). */
// budgetMs: tempo massimo totale per le richieste Overpass del run (le regioni rimaste usano la cache, anche scaduta).
export async function loadOsm({ cacheDir, regions, fetchImpl = fetch, pauseMs = 5000, timeoutMs = 180000, budgetMs = 25 * 60e3, now = Date.now(), log = console }) {
  const deadline = Date.now() + budgetMs;
  const dir = join(cacheDir, 'osm');
  mkdirSync(dir, { recursive: true });
  const out = new Map();
  let needPause = false;
  for (const code of regions) {
    const iso = REGION_ISO[code];
    if (!iso) continue;
    const file = join(dir, `${code}.json`);
    if (existsSync(file) && now - statSync(file).mtimeMs < CACHE_MAX_AGE_MS) {
      try { out.set(code, parseOverpass(JSON.parse(readFileSync(file, 'utf8')))); log.log(`[osm] ${code}: cache`); continue; } catch { /* rifare */ }
    }
    if (needPause) await sleep(pauseMs);
    needPause = true;
    try {
      const json = await fetchRegion(iso, { fetchImpl, timeoutMs, pauseMs, log, code, deadline });
      writeFileSync(file, JSON.stringify({ elements: json.elements }));
      out.set(code, parseOverpass(json));
      log.log(`[osm] ${code}: ${json.elements.length} elementi`);
    } catch (e) {
      log.warn(`[osm] ${code}: Overpass non disponibile (${e.message}); regione senza coordinate OSM`);
      if (existsSync(file)) { try { out.set(code, parseOverpass(JSON.parse(readFileSync(file, 'utf8')))); log.warn(`[osm] ${code}: uso la cache scaduta`); } catch { /* niente */ } }
    }
  }
  return out;
}
