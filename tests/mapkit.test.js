import { describe, it, expect } from 'vitest';
import { ICONS, LUOGHI_KINDS, iconKeyFor, iconSvg, nominatimUrl, parseNominatim, waitMs, MAX_RESULTS, LUNA_MINI_SVG } from '../src/lib/mapkit.js';
import { MAP_TEXT } from '../src/components/mapText.js';
import { PLACES_TEXT } from '../src/components/placesText.js';

const shape = (o) => JSON.stringify(Object.entries(o).map(([k, v]) => [k, typeof v === 'object' ? shape(v) : typeof v]));

describe('icone per tipologia', () => {
  it('ogni tipo di luogo e ogni livello di scuola ha la sua icona', () => {
    for (const k of LUOGHI_KINDS) { expect(iconKeyFor({ kind: k })).toBe(k); expect(PLACES_TEXT.it.kinds[k]).toBeTruthy(); }
    expect(iconKeyFor({ level: 'nido' })).toBe('nido');
    expect(iconKeyFor({ level: 'infanzia' })).toBe('infanzia');
    expect(iconKeyFor({ kind: 'boh' })).toBe('generic');
    expect(iconKeyFor(null)).toBe('generic');
  });
  it('SVG inline autonomo con bordo bianco, senza immagini esterne', () => {
    for (const k of Object.keys(ICONS)) {
      const s = iconSvg(k, 30);
      expect(s).toContain('width="30"'); expect(s).toContain('stroke="#fff"');
      expect(s).not.toMatch(/<image|href=|url\(http/);
    }
    expect(LUNA_MINI_SVG).not.toMatch(/<image|href=/);
  });
});

describe('ricerca indirizzi (Nominatim)', () => {
  it('URL con i parametri richiesti; testo troppo corto → null', () => {
    const u = new URL(nominatimUrl('  via Roma 1,   Torino '));
    expect(u.origin + u.pathname).toBe('https://nominatim.openstreetmap.org/search');
    expect(Object.fromEntries(u.searchParams)).toEqual({ format: 'jsonv2', countrycodes: 'it', limit: '5', addressdetails: '1', q: 'via Roma 1, Torino' });
    expect(nominatimUrl('ab')).toBeNull();
    expect(nominatimUrl(null)).toBeNull();
  });
  it('parse: coordinate numeriche, max 5, scarta non valide e duplicati', () => {
    const row = (i, extra = {}) => ({ place_id: i, lat: '41.89', lon: '12.49', display_name: `Via ${i}, Roma, Lazio, Italia`, address: { road: `Via ${i}`, house_number: '1', city: 'Roma' }, ...extra });
    const out = parseNominatim([row(1), row(1), row(2, { lat: 'x' }), row(3, { display_name: '' }), row(4), row(5), row(6), row(7), row(8)]);
    expect(out.map((r) => r.id)).toEqual(['1', '4', '5', '6', '7']);
    expect(out.length).toBeLessThanOrEqual(MAX_RESULTS);
    expect(out[0]).toMatchObject({ lat: 41.89, lon: 12.49, short: 'Via 1 1, Roma' });
    expect(parseNominatim(null)).toEqual([]);
    expect(parseNominatim([{ lat: '95', lon: '1', display_name: 'x', place_id: 1 }])).toEqual([]);
  });
  it('limite di 1 richiesta al secondo', () => {
    expect(waitMs(null, 5000)).toBe(0);
    expect(waitMs(5000, 5000)).toBe(1000);
    expect(waitMs(5000, 5400)).toBe(600);
    expect(waitMs(5000, 6000)).toBe(0);
    expect(waitMs(5000, 9000)).toBe(0);
  });
  it('testi IT/RU/EN con la stessa struttura e la frase sulla privacy', () => {
    expect(shape(MAP_TEXT.ru)).toBe(shape(MAP_TEXT.it)); expect(shape(MAP_TEXT.en)).toBe(shape(MAP_TEXT.it));
    expect(MAP_TEXT.it.addrPriv).toBe("L'indirizzo che scrivi viene inviato a OpenStreetMap (Nominatim) per trovarlo sulla mappa; la tua posizione GPS no.");
    expect(MAP_TEXT.it.addrAttr).toBe('Ricerca indirizzi: © OpenStreetMap contributors (Nominatim)');
  });
});
