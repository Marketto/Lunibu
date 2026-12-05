// Luoghi per bambini da OpenStreetMap: filtri, età, distanza e link. Funzioni pure (test in tests/luoghi-ui.test.js).
import { distanceKm, fold } from './places.js';
import { mapsUrl } from './schools.js';
import { isExpecting, ageInMonths } from './age.js';

export const CATS = ['giochi', 'sport', 'cultura'];
export const CAT_COLORS = { giochi: '#c2410c', sport: '#1d4ed8', cultura: '#7e22ce' };
export const noteKey = (id) => `pl:${id}`;

/** Anni compiuti del bimbo (null se in arrivo o senza data valida). */
export function kidYears(kid, today = new Date()) {
  if (!kid || isExpecting(kid) || !kid.birth) return null;
  const m = ageInMonths(kid.birth, today);
  return Number.isFinite(m) && m >= 0 ? Math.floor(m / 12) : null;
}
/** true se il luogo indica un'età e il bimbo (anni compiuti) è fuori. Senza dati d'età: mai fuori. */
export function outOfAge(item, years) {
  if (years == null) return false;
  if (Number.isFinite(item.minAge) && years < item.minAge) return true;
  if (Number.isFinite(item.maxAge) && years > item.maxAge) return true;
  return false;
}
export const hasAge = (item) => Number.isFinite(item.minAge) || Number.isFinite(item.maxAge);

/**
 * Filtra e ordina per distanza. opts: { cat ('all'|categoria), istat, text, origin {lat,lon}, years, showAll,
 * label (item → testo mostrato, usato dalla ricerca), comuneName (istat → nome) }.
 * Ritorna { list (con km), hiddenByAge }.
 */
export function listLuoghi(items, opts = {}) {
  const words = fold(opts.text).split(' ').filter(Boolean);
  let hiddenByAge = 0;
  const out = [];
  for (const it of items || []) {
    if (opts.cat && opts.cat !== 'all' && it.cat !== opts.cat) continue;
    if (opts.istat && it.istat !== opts.istat) continue;
    if (words.length) {
      const hay = fold(`${opts.label ? opts.label(it) : it.name || ''} ${opts.comuneName ? opts.comuneName(it.istat) || '' : ''}`);
      if (!words.every((w) => hay.includes(w))) continue;
    }
    if (!opts.showAll && outOfAge(it, opts.years)) { hiddenByAge++; continue; }
    out.push(opts.origin ? { ...it, km: distanceKm(opts.origin, it) } : { ...it, km: null });
  }
  out.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || (a.id < b.id ? -1 : 1));
  return { list: out, hiddenByAge };
}

/** «Apri su Google Maps»: con nome → ricerca per nome + comune; senza nome → coordinate. */
export function luogoMapsUrl(p, comune) {
  if (p.name) return mapsUrl({ name: p.name, comune });
  return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
}
