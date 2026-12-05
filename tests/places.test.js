import { describe, it, expect } from 'vitest';
import { distanceKm, searchComuni, filterSchools, sortByDistance, loadIndex, loadRegion, clearPlacesCache } from '../src/lib/places.js';

const comuni = [
  { istat: '058091', name: 'Roma', prov: 'RM', lat: 41.89, lon: 12.51 },
  { istat: '048017', name: 'Empoli', prov: 'FI', lat: 43.72, lon: 10.95 },
  { istat: '048041', name: 'Vinci', prov: 'FI', lat: 43.78, lon: 10.92 },
  { istat: '015146', name: 'Milano', prov: 'MI', lat: 45.47, lon: 9.19 },
  { istat: '099014', name: 'Santarcangelo di Romagna', prov: 'RN', lat: null, lon: null },
];
const schools = [
  { id: 'FIAA1', name: 'Rodari', level: 'infanzia', gestione: 'statale', istat: '048017', comune: 'Empoli', address: 'Via Roma 1', lat: 43.72, lon: 10.95 },
  { id: 'FIAA2', name: 'Sacro Cuore', level: 'infanzia', gestione: 'paritaria', istat: '048017', comune: 'Empoli', address: 'Piazza Farinata', lat: 43.73, lon: 10.94 },
  { id: 'FIAA3', name: 'Leonardo', level: 'infanzia', gestione: 'statale', istat: '048041', comune: 'Vinci', address: null, lat: 43.78, lon: 10.92 },
  { id: 'RMAA1', name: 'Montessori', level: 'infanzia', gestione: 'paritaria', istat: '058091', comune: 'Roma', address: 'Via Nomentana', lat: null, lon: null },
];

describe('places: distanza e ricerca', () => {
  it('haversine: Roma-Milano circa 477 km, stesso punto 0', () => {
    expect(distanceKm({ lat: 41.89, lon: 12.51 }, { lat: 45.47, lon: 9.19 })).toBeGreaterThan(470);
    expect(distanceKm({ lat: 41.89, lon: 12.51 }, { lat: 45.47, lon: 9.19 })).toBeLessThan(485);
    expect(distanceKm(comuni[0], comuni[0])).toBe(0);
  });
  it('cerca comuni ignorando accenti e maiuscole, prima chi inizia', () => {
    expect(searchComuni(comuni, 'EMP').map((c) => c.name)).toEqual(['Empoli']);
    expect(searchComuni(comuni, 'romagna').map((c) => c.name)).toEqual(['Santarcangelo di Romagna']);
    expect(searchComuni(comuni, 'roma').map((c) => c.name)).toEqual(['Roma', 'Santarcangelo di Romagna']);
    expect(searchComuni(comuni, 'fi').map((c) => c.name).sort()).toEqual(['Empoli', 'Vinci']);
    expect(searchComuni(comuni, '')).toEqual([]);
  });
  it('filtra scuole per gestione, livello, comune e testo', () => {
    expect(filterSchools(schools, { gestione: 'paritaria' }).map((s) => s.id)).toEqual(['FIAA2', 'RMAA1']);
    expect(filterSchools(schools, { istat: '048017' })).toHaveLength(2);
    expect(filterSchools(schools, { text: 'empoli roma' }).map((s) => s.id)).toEqual(['FIAA1']);
    expect(filterSchools(schools, { level: 'primaria' })).toHaveLength(0);
    expect(filterSchools(schools, { text: 'fiaa3' })).toHaveLength(1);
  });
  it('ordina per distanza, senza coordinate in fondo', () => {
    const r = sortByDistance(schools, { lat: 43.78, lon: 10.92 });
    expect(r.map((s) => s.id)).toEqual(['FIAA3', 'FIAA2', 'FIAA1', 'RMAA1']);
    expect(r[0].km).toBeCloseTo(0, 3);
    expect(r[3].km).toBeNull();
    expect(sortByDistance(schools, null).every((s) => s.km === null)).toBe(true);
  });
});

describe('places: caricamento', () => {
  it('legge index e regione da data/places e riusa la cache', async () => {
    const calls = [];
    globalThis.fetch = async (url) => { calls.push(String(url)); return { ok: true, json: async () => ({ url: String(url) }) }; };
    clearPlacesCache();
    const a = await loadIndex(); await loadIndex();
    const r = await loadRegion('9'); await loadRegion('09');
    expect(a.url).toMatch(/data\/places\/index\.json$/);
    expect(r.url).toMatch(/data\/places\/09\.json$/);
    expect(calls).toHaveLength(2);
  });
  it('errore HTTP: rifiuta e non memorizza il fallimento', async () => {
    let ok = false;
    globalThis.fetch = async () => (ok ? { ok: true, json: async () => ({ fine: 1 }) } : { ok: false, status: 404 });
    clearPlacesCache();
    await expect(loadRegion('01')).rejects.toThrow(/404/);
    ok = true;
    expect(await loadRegion('01')).toEqual({ fine: 1 });
  });
});

import { regionsNear, nearestComune, mergeRegions } from '../src/lib/places.js';
describe('posizione: regioni vicine e comune più vicino', () => {
  const index = { regions: [{ code: '09', bbox: [42.3, 9.7, 44.4, 12.3] }, { code: '12', bbox: [40.8, 11.5, 42.8, 14.0] }, { code: '03', bbox: [44.7, 8.5, 46.6, 11.4] }] };
  it('trova le regioni attorno al punto', () => {
    expect(regionsNear(index, { lat: 41.9, lon: 12.5 })).toEqual(['12']);
    expect(regionsNear(index, { lat: 42.6, lon: 11.8 }).sort()).toEqual(['09', '12']);
    expect(regionsNear(index, null)).toEqual([]);
  });
  it('comune più vicino e unione dei file', () => {
    const comuni = [{ istat: 'a', name: 'A', lat: 41.9, lon: 12.5 }, { istat: 'b', name: 'B', lat: 43.7, lon: 11.2 }];
    expect(nearestComune(comuni, { lat: 43.6, lon: 11.1 }).istat).toBe('b');
    const m = mergeRegions([{ region: { code: '09' }, comuni: [1], schools: [1], nidi: [] }, { region: { code: '12' }, comuni: [2], schools: [2, 3], nidi: [4] }]);
    expect(m.schools).toHaveLength(3); expect(m.regions).toHaveLength(2);
  });
});

import { decodeRing, inShape, comuneAt } from '../src/lib/places.js';
import { encodeRings, simplifyRing } from '../scripts/places/lib.mjs';
describe('confini: comune dalla posizione', () => {
  const sq = (a, b, c, d) => [[a, b], [a, d], [c, d], [c, b], [a, b]];
  it('codifica, decodifica e punto nel poligono (con buco)', () => {
    const enc = encodeRings([sq(41.8, 12.4, 42.0, 12.6), sq(41.85, 12.45, 41.9, 12.5)]);
    expect(decodeRing(enc[0])[2]).toEqual([42, 12.6]);
    expect(inShape(enc, { lat: 41.95, lon: 12.55 })).toBe(true);
    expect(inShape(enc, { lat: 41.87, lon: 12.47 })).toBe(false); // nel buco
    expect(inShape(enc, { lat: 42.1, lon: 12.5 })).toBe(false);
  });
  it('trova il comune giusto anche se il centro di un altro è più vicino', () => {
    const files = [{ shapes: { roma: encodeRings([sq(41.6, 12.2, 42.1, 12.9)]), piccolo: encodeRings([sq(42.1, 12.9, 42.2, 13.0)]) } }];
    expect(comuneAt(files, { lat: 42.09, lon: 12.88 })).toBe('roma');
    expect(comuneAt(files, { lat: 42.15, lon: 12.95 })).toBe('piccolo');
    expect(comuneAt(files, { lat: 45, lon: 9 })).toBe(null);
  });
  it('semplificazione: tiene gli estremi e la forma', () => {
    const pts = [[0, 0], [1, 0.001], [2, 0], [2, 2], [0, 2], [0, 0]];
    expect(simplifyRing(pts, 0.01).length).toBeLessThan(pts.length);
  });
});
