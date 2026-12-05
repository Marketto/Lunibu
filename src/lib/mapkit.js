// Parti pure della mappa: icone per tipologia (SVG inline), mascotte Luna in miniatura, ricerca indirizzi (Nominatim).
// Nessun dato di ricerca: solo grafica e utilità. Test in tests/mapkit.test.js.

/** Glifi 24×24 (tratto bianco) e colore di fondo per tipologia. Nessuna immagine esterna. */
export const ICONS = {
  playground: { color: '#c2410c', glyph: '<path d="M4 20 8 4M20 20 16 4M6 4h12M10 4v10M14 4v10M8.5 14h3M12.5 14h3"/>' },
  sports_centre: { color: '#1d4ed8', glyph: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17M6 6c3 3 3 9 0 12M18 6c-3 3-3 9 0 12"/>' },
  swimming_pool: { color: '#0369a1', glyph: '<path d="M3 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0M3 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0M9 3v6M15 3v6"/>' },
  water_park: { color: '#0e7490', glyph: '<path d="M5 3c0 8 4 9 8 9h6M3 19c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>' },
  library: { color: '#7e22ce', glyph: '<path d="M12 6c-2-2-5-2.5-8-2v14c3-.5 6 0 8 2 2-2 5-2.5 8-2V4c-3-.5-6 0-8 2zM12 6v14"/>' },
  museum: { color: '#a21caf', glyph: '<path d="M3 9 12 4l9 5M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18"/>' },
  toy_library: { color: '#be185d', glyph: '<rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/><rect x="8.5" y="5" width="7" height="7"/>' },
  zoo: { color: '#15803d', glyph: '<g fill="#fff" stroke="none"><circle cx="6.5" cy="10" r="2"/><circle cx="10.5" cy="6" r="2"/><circle cx="15.5" cy="6" r="2"/><circle cx="19" cy="10.5" r="2"/><path d="M12.5 11.5c3 0 6 3.5 5 6.5-.8 2-3 1-5 1s-4.2 1-5-1c-1-3 2-6.5 5-6.5z"/></g>' },
  aquarium: { color: '#155e75', glyph: '<path d="M3 12c3-5 9-6 13-2l5-3v10l-5-3c-4 4-10 3-13-2z"/><path d="M8 11h.01"/>' },
  nido: { color: '#c2410c', glyph: '<path d="M4 6v14M20 6v14M4 10h16M4 15h16M8 10v5M12 10v5M16 10v5M3 20h18"/>' },
  infanzia: { color: '#1d4ed8', glyph: '<path d="M3 11 12 5l9 6M5 11v9h14v-9M10 20v-5h4v5"/>' },
  generic: { color: '#555555', glyph: '<circle cx="12" cy="12" r="4"/>' }
};
export const LUOGHI_KINDS = ['playground', 'sports_centre', 'swimming_pool', 'water_park', 'library', 'museum', 'toy_library', 'zoo', 'aquarium'];
export const SCHOOL_KINDS = ['nido', 'infanzia'];

/** Chiave dell'icona: tipo del luogo (kind) oppure livello della scuola (level); altrimenti 'generic'. */
export function iconKeyFor(p) {
  if (p && ICONS[p.kind] && p.kind !== 'generic') return p.kind;
  if (p && (p.level === 'nido' || p.level === 'infanzia')) return p.level;
  return 'generic';
}

/** SVG del cerchio-icona (stringa statica: nessun dato dell'utente). */
export function iconSvg(key, size = 30) {
  const ic = ICONS[key] || ICONS.generic;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 30 30" aria-hidden="true" focusable="false">`
    + `<circle cx="15" cy="15" r="13.5" fill="${ic.color}" stroke="#fff" stroke-width="2"/>`
    + `<g transform="translate(6 6)" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ic.glyph}</g></svg>`;
}

/** Luna in miniatura (versione semplificata del disegno di Luna.jsx, viewBox 0 0 160 170). */
export const LUNA_MINI_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 170" width="30" height="32" aria-hidden="true" focusable="false">'
  + '<path d="M96 22a62 62 0 1 0 34 104A50 50 0 0 1 96 22z" fill="#f9dc93" stroke="#d9a548" stroke-width="4"/>'
  + '<path d="M44 40c6-22 34-30 52-18 6 4 2 10-4 10-14-2-30 4-36 14z" fill="#a79ee3" stroke="#7d74c7" stroke-width="3"/>'
  + '<path transform="translate(113 56) scale(1.1)" d="M0-10 2.9-3.1 10.3-3.1 4.3 1.6 6.6 9 0 4.6-6.6 9-4.3 1.6-10.3-3.1-2.9-3.1Z" fill="#fff6c8" stroke="#e0ad45" stroke-width="1.6" stroke-linejoin="round"/>'
  + '<ellipse cx="56" cy="84" rx="6" ry="7.5" fill="#2e2f57"/><ellipse cx="80" cy="84" rx="6" ry="7.5" fill="#2e2f57"/>'
  + '<path d="M62 98q6 6 12 0" stroke="#2e2f57" stroke-width="4" fill="none" stroke-linecap="round"/></svg>';

// ---- ricerca indirizzi (Nominatim) ----
export const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
export const MIN_QUERY = 3;
export const MAX_RESULTS = 5;
export const MIN_GAP_MS = 1000; // policy Nominatim: al massimo 1 richiesta al secondo

/** URL di ricerca (null se il testo è troppo corto). Nessun completamento mentre si scrive: si chiama solo dal pulsante «Cerca». */
export function nominatimUrl(q) {
  const t = String(q ?? '').replace(/\s+/g, ' ').trim();
  if (t.length < MIN_QUERY) return null;
  return `${NOMINATIM}?format=jsonv2&countrycodes=it&limit=${MAX_RESULTS}&addressdetails=1&q=${encodeURIComponent(t)}`;
}

/** Millisecondi da attendere prima della prossima richiesta (0 = subito). last = istante dell'ultima richiesta (ms) o null. */
export function waitMs(last, now, gap = MIN_GAP_MS) {
  if (last == null || !Number.isFinite(last)) return 0;
  return Math.max(0, gap - (now - last));
}

/** Risposta Nominatim → fino a 5 punti { id, lat, lon, label, short } (scarta coordinate non valide e duplicati). */
export function parseNominatim(json) {
  if (!Array.isArray(json)) return [];
  const out = [], seen = new Set();
  for (const r of json) {
    const lat = Number(r?.lat), lon = Number(r?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const label = String(r.display_name || r.name || '').trim();
    if (!label) continue;
    const id = r.place_id != null ? String(r.place_id) : `${r.osm_type || ''}${r.osm_id || ''}` || `${lat},${lon}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const a = r.address || {};
    const street = [a.road || a.pedestrian || a.square, a.house_number].filter(Boolean).join(' ');
    const town = a.city || a.town || a.village || a.municipality || '';
    const nm = r.name && !street.toLowerCase().includes(String(r.name).toLowerCase()) ? r.name : '';
    const short = [nm, street, town].filter(Boolean).join(', ') || label.split(',').slice(0, 2).join(',').trim();
    out.push({ id, lat, lon, label, short });
    if (out.length >= MAX_RESULTS) break;
  }
  return out;
}
