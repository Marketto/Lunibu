// Nidi e scuole dell'infanzia: logica pura (fasce d'età, elenco, confronto, link). Dati in public/data/places/ (places.js).
import { filterSchools, sortByDistance } from './places.js';

/** Livelli utili in base all'età in mesi: nidi 0-3 anni, infanzia 3-6 anni. Entrambi se il bimbo è vicino al passaggio (fino a 3 anni e mezzo). */
export function levelsForAge(months) {
  if (!Number.isFinite(months)) return ['nido', 'infanzia'];
  const out = [];
  if (months < 42) out.push('nido');
  if (months >= 24 && months < 84) out.push('infanzia');
  return out.length ? out : ['infanzia'];
}

/**
 * Fascia proposta per le iscrizioni. Ci si informa 6–8 mesi prima, quindi si guarda il prossimo anno scolastico
 * (da settembre): fino ad aprile quello che parte a settembre dello stesso anno, da maggio quello dell'anno dopo.
 * Regole della circolare MIM sulle iscrizioni: infanzia se compie 3 anni entro il 31 dicembre dell'anno scolastico;
 * anticipatari se li compie entro il 30 aprile dell'anno dopo (nido o infanzia); altrimenti nido.
 * Oltre i 5 anni compiuti entro il 31 dicembre: nessuna proposta ('over'). I nidi non sono nella circolare: proporli è una scelta dell'app.
 * Ritorna { year, levels, reason: 'expecting'|'nido'|'early'|'infanzia'|'over'|'unknown' }.
 */
export function enrollmentLevels(kid = {}, today = new Date()) {
  const t = typeof today === 'string' ? new Date(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)) : today;
  const year = t.getMonth() >= 4 ? t.getFullYear() + 1 : t.getFullYear();
  if (kid.expecting && !kid.birth) return { year, levels: ['nido'], reason: 'expecting' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(kid.birth || '')) return { year, levels: ['nido', 'infanzia'], reason: 'unknown' };
  const turns3 = String(+kid.birth.slice(0, 4) + 3) + kid.birth.slice(4);
  const turns6 = String(+kid.birth.slice(0, 4) + 6) + kid.birth.slice(4);
  if (turns6 <= `${year}-12-31`) return { year, levels: ['nido', 'infanzia'], reason: 'over' };
  if (turns3 <= `${year}-12-31`) return { year, levels: ['infanzia'], reason: 'infanzia' };
  if (turns3 <= `${year + 1}-04-30`) return { year, levels: ['nido', 'infanzia'], reason: 'early' };
  return { year, levels: ['nido'], reason: 'nido' };
}

/**
 * Elenco finale: livello/gestione/comune/testo, poi ordine per distanza da `origin` ({lat,lon}).
 * opts: { levels: ['nido','infanzia'], gestione, istat, text, origin, max }
 */
export function listPlaces({ nidi = [], schools = [] }, opts = {}) {
  const levels = opts.levels || ['nido', 'infanzia'];
  const all = [...nidi.map((n) => ({ level: 'nido', ...n })), ...schools].filter((x) => levels.includes(x.level));
  const f = filterSchools(all, { text: opts.text, istat: opts.istat, gestione: opts.gestione });
  const sorted = sortByDistance(f, opts.origin, { preciseFirst: opts.preciseFirst });
  return opts.max ? sorted.slice(0, opts.max) : sorted;
}

/** Posizione propria (edificio, OSM, indirizzo, via) e non il centro del comune: solo queste vanno sulla mappa. */
export const hasOwnPos = (p) => p.geo !== 'comune' && Number.isFinite(p.lat) && Number.isFinite(p.lon);

/** URL "opinioni" su Google Maps (ricerca per nome + indirizzo + comune; nessuna chiave, nessun server). */
export function mapsUrl(p) {
  const q = [p.name, p.address, p.comune].filter(Boolean).join(' ').replace(/["]/g, ' ').replace(/\s+/g, ' ').trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q).replace(/%20/g, '+')}`;
}

/** Solo http/https: i siti arrivano da open data. */
export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : null);

/** Scuola in chiaro: l'indirizzo della scheda richiede un percorso con il nome dell'istituto, non ricavabile dal solo codice → nessun link. */
export const schoolInChiaroUrl = () => null;

/** Id nota privata per struttura (collezione placeNotes). */
export const noteId = (code) => `pn:${code}`;
export const noteEmpty = (n) => !n || !(n.text?.trim() || n.hours?.trim() || n.cost?.trim() || n.visited);
/** Dati della nota ripuliti (testi tagliati). */
export function cleanNote(code, n, now) {
  return { id: noteId(code), code, text: (n.text || '').slice(0, 1000), hours: (n.hours || '').slice(0, 120), cost: (n.cost || '').slice(0, 120), ...(n.visited ? { visited: true } : {}), ...(now ? { updatedAt: now } : {}) };
}

/** Fonte della posizione: 'comune' → confini ISTAT, 'osm' → OpenStreetMap, 'indirizzo'/'via' → Nominatim, 'edificio' → fonte del record. */
export const POS_SRC = { comune: 'istat-confini', osm: 'OSM', indirizzo: 'NOMINATIM', via: 'NOMINATIM' };
export const posSrcInfo = (p, sources = []) => (POS_SRC[p.geo] ? srcInfo(POS_SRC[p.geo], sources) : srcInfo(p.src, sources));
/** Chiave del testo della posizione in birthText (scPosComune, scPosOsm, scPosAddr, scPosStreet, scPosBuilding). */
export const POS_TEXT = { comune: 'scPosComune', osm: 'scPosOsm', indirizzo: 'scPosAddr', via: 'scPosStreet' };
export const posTextKey = (geo) => POS_TEXT[geo] || 'scPosBuilding';

/** Etichetta breve della fonte di un record (da `src` e dall'elenco `sources` di index.json). */
export function srcInfo(src, sources = []) {
  const s = sources.find((x) => x.id === src);
  return { label: s?.ente ? (s.ente.startsWith('Ministero') ? 'MIM' : s.ente) : src || '', title: s?.titolo || '', url: s?.url || null, date: s?.scaricato || null };
}

/** Righe del confronto: una per campo, con fonte per campo. rows: [{key, values:[{v, src}]}] */
export function compareRows(places, sources = []) {
  const field = (key, get, srcFn) => ({ key, values: places.map((p) => { const v = get(p); return { v: v ?? null, src: v != null && v !== '' ? srcFn(p) : null }; }) });
  const ist = (p) => srcInfo(p.src, sources);
  return [
    field('level', (p) => p.level, ist),
    field('gestione', (p) => (p.level === 'nido' ? p.natura : p.gestione), ist),
    field('address', (p) => [p.address, p.cap, p.comune].filter(Boolean).join(', '), ist),
    field('position', (p) => p.geo || null, (p) => posSrcInfo(p, sources)),
    field('distance', (p) => (p.km != null && p.geo !== 'comune' ? p.km : null), () => ({ label: 'app', title: '', url: null, date: null })),
    field('web', (p) => safeUrl(p.web), ist),
    field('email', (p) => p.email, ist),
    field('pec', (p) => p.pec, ist),
    field('code', (p) => p.id, ist),
    ...['hours', 'cost', 'approach', 'services', 'courses'].map((k) => ({ key: k, values: places.map(() => ({ v: null, src: null })) }))
  ];
}

// ---------- open day trovati automaticamente (file <regione>-openday.json) ----------
/** Unisce i file di più regioni: { items: { id: [evento] }, checked: { id: 'YYYY-MM-DD' } }. */
export function mergeOpenday(files) {
  const out = { items: {}, checked: {} };
  for (const f of files) if (f) { Object.assign(out.items, f.items || {}); Object.assign(out.checked, f.checked || {}); }
  return out;
}
/** Prossima data (YYYY-MM-DD) di un open day da oggi (incluso) in poi, o null. */
export function nextOpenDate(events, today) {
  let best = null;
  for (const e of events || []) for (const d of e.dates || []) if (d >= today && (!best || d < best)) best = d;
  return best;
}
export const isPastEvent = (e, today) => !(e.dates || []).some((d) => d >= today);
