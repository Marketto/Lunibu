import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseLuoghi, parseAge, cleanWeb, luoghiQuery, slimElements, buildShapeIndex, comuneOf, assignComuni, finalize, loadLuoghi } from '../scripts/places/luoghi.mjs';
import { encodeRings } from '../scripts/places/lib.mjs';

import { mkdtempSync as _mkdtemp, rmSync as _rm } from 'node:fs';

// Cartelle temporanee dei test: si cancellano alla fine, anche se un test fallisce (chi le crea le toglie).
const tmpDirs = [];
afterAll(() => { for (const d of tmpDirs) _rm(d, { recursive: true, force: true }); });
const tmpDir = (prefix) => { const d = _mkdtemp(prefix); tmpDirs.push(d); return d; };

const quiet = { log() {}, warn() {} };
const node = (id, tags, o = {}) => ({ type: 'node', id, lat: 41.2, lon: 13.5, tags, ...o });

describe('luoghi: parse Overpass', () => {
  it('categorie, tipi, id e coordinate a 5 decimali', () => {
    const r = parseLuoghi({ elements: [
      node(1, { leisure: 'playground' }, { lat: 41.123456789, lon: 13.5 }),
      { type: 'way', id: 2, center: { lat: 41.3, lon: 13.6 }, tags: { leisure: 'sports_centre', name: 'Palazzetto' } },
      node(3, { leisure: 'swimming_pool', name: 'Piscina' }),
      node(4, { leisure: 'water_park' }), node(5, { amenity: 'library', name: 'Biblioteca' }), node(6, { tourism: 'museum' }),
      node(7, { amenity: 'toy_library' }), node(8, { tourism: 'zoo' }), node(9, { tourism: 'aquarium' }),
      node(10, { shop: 'bakery' }),
    ] });
    expect(r.map((x) => [x.id, x.cat, x.kind])).toEqual([
      ['n1', 'giochi', 'playground'], ['w2', 'sport', 'sports_centre'], ['n3', 'sport', 'swimming_pool'], ['n4', 'sport', 'water_park'],
      ['n5', 'cultura', 'library'], ['n6', 'cultura', 'museum'], ['n7', 'cultura', 'toy_library'], ['n8', 'cultura', 'zoo'], ['n9', 'cultura', 'aquarium'],
    ]);
    expect(r[0].lat).toBe(41.12346); expect(r[0].name).toBeNull(); expect(r[1].lat).toBe(41.3); expect(r[1].name).toBe('Palazzetto');
  });
  it('senza coordinate valide: scartato', () => {
    expect(parseLuoghi({ elements: [{ type: 'way', id: 1, tags: { leisure: 'playground' } }] })).toEqual([]);
    expect(parseLuoghi({})).toEqual([]);
  });
  it('età: solo numeri validi', () => {
    expect(parseAge('3')).toBe(3); expect(parseAge('5.5')).toBe(5.5); expect(parseAge(' 12 ')).toBe(12);
    for (const v of ['', 'adult', '12+', '3-6', '-1', '40', '1,5', undefined, null]) expect(parseAge(v), String(v)).toBeNull();
    const [a, b, c] = parseLuoghi({ elements: [
      node(1, { leisure: 'playground', min_age: '3', max_age: '12' }),
      node(2, { leisure: 'playground', min_age: 'x', max_age: '8' }),
      node(3, { leisure: 'playground', min_age: '10', max_age: '4' }),
    ] });
    expect([a.minAge, a.maxAge]).toEqual([3, 12]);
    expect(b.minAge).toBeUndefined(); expect(b.maxAge).toBe(8);
    expect(c.minAge).toBeUndefined(); expect(c.maxAge).toBeUndefined(); // incoerenti: né l'uno né l'altro
  });
  it('filtri access sulle piscine (private|no); parchi giochi invariati', () => {
    const r = parseLuoghi({ elements: [
      node(1, { leisure: 'swimming_pool', access: 'private' }), node(2, { leisure: 'swimming_pool', access: 'no' }),
      node(3, { leisure: 'swimming_pool', access: 'yes' }), node(4, { leisure: 'swimming_pool', access: 'customers' }), node(5, { leisure: 'swimming_pool' }), node(7, { leisure: 'swimming_pool', name: 'Piscina comunale' }),
      node(6, { leisure: 'playground', access: 'private' }),
    ] });
    expect(r.map((x) => x.id).sort()).toEqual(['n3', 'n4', 'n6', 'n7']); // senza nome né accesso dichiarato: esclusa
    expect(luoghiQuery('IT-62')).toContain('"swimming_pool"]["access"!~"^(private|no)$"]');
    expect(luoghiQuery('IT-62')).toContain('"ISO3166-2"="IT-62"');
  });
  it('sito solo http/https, orari, accessibilità', () => {
    expect(cleanWeb('https://a.it/x')).toBe('https://a.it/x');
    expect(cleanWeb('javascript:alert(1)')).toBeNull(); expect(cleanWeb('ftp://a.it')).toBeNull(); expect(cleanWeb('www.a.it')).toBeNull();
    const [p] = parseLuoghi({ elements: [node(1, { amenity: 'library', website: 'javascript:x', 'contact:website': 'http://b.it', opening_hours: 'Mo-Fr 09:00-18:00', wheelchair: 'yes' })] });
    expect(p.web).toBe('http://b.it'); expect(p.hours).toBe('Mo-Fr 09:00-18:00'); expect(p.wheelchair).toBe('yes');
    const [q] = parseLuoghi({ elements: [node(1, { amenity: 'library', wheelchair: 'boh' })] });
    expect(q.wheelchair).toBeUndefined(); expect(q.web).toBeUndefined();
  });
  it('slimElements tiene solo i tag utili', () => {
    const [e] = slimElements([node(1, { leisure: 'playground', name: 'A', surface: 'sand', 'playground:slide': 'yes', note: 'x' })]);
    expect(e.tags).toEqual({ leisure: 'playground', name: 'A' });
  });
});

describe('luoghi: comune (point-in-polygon)', () => {
  const sq = (la, lo, d) => [[la, lo], [la, lo + d], [la + d, lo + d], [la + d, lo], [la, lo]];
  const comuni = [
    { istat: '000001', shape: encodeRings([sq(41, 13, 0.1)]) },
    { istat: '000002', shape: encodeRings([sq(41, 13.1, 0.1)]) },
    { istat: '000003', shape: encodeRings([sq(42, 13, 0.3), sq(42.1, 13.1, 0.1)]) }, // con buco
    { istat: '000004' },                                                          // senza confini
  ];
  const idx = buildShapeIndex(comuni);
  it('trova il comune, buchi esclusi, fuori → null', () => {
    expect(idx).toHaveLength(3);
    expect(comuneOf(idx, 41.05, 13.05)).toBe('000001');
    expect(comuneOf(idx, 41.05, 13.15)).toBe('000002');
    expect(comuneOf(idx, 42.05, 13.05)).toBe('000003');
    expect(comuneOf(idx, 42.15, 13.15)).toBeNull();
    expect(comuneOf(idx, 45, 9)).toBeNull();
  });
  it('assignComuni aggiunge istat e scarta i luoghi fuori da ogni comune', () => {
    const items = [{ id: 'n1', cat: 'giochi', kind: 'playground', name: null, lat: 41.05, lon: 13.05 }, { id: 'n2', cat: 'giochi', kind: 'playground', name: null, lat: 50, lon: 5 }];
    const r = assignComuni(items, idx);
    expect(r.dropped).toBe(1); expect(r.items).toEqual([{ ...items[0], istat: '000001' }]);
  });
  it('finalize: id unici, ordine stabile per comune e categoria', () => {
    const a = { id: 'n2', istat: '000002', cat: 'giochi' }, b = { id: 'n1', istat: '000001', cat: 'cultura' }, c = { id: 'n3', istat: '000001', cat: 'giochi' };
    expect(finalize([a, b, c, { ...c }]).map((x) => x.id)).toEqual(['n3', 'n1', 'n2']);
  });
});

describe('luoghi: rete, cache e budget', () => {
  const ok = (elements) => async () => ({ ok: true, status: 200, json: async () => ({ elements }) });
  it('cache valida: nessuna seconda richiesta; scaduta: nuova richiesta', async () => {
    const dir = tmpDir(join(tmpdir(), 'lg-'));
    let calls = 0;
    const f = async () => { calls++; return { ok: true, status: 200, json: async () => ({ elements: [node(9, { leisure: 'playground' })] }) }; };
    const a = await loadLuoghi({ cacheDir: dir, regions: ['12'], fetchImpl: f, pauseMs: 0, log: quiet });
    const b = await loadLuoghi({ cacheDir: dir, regions: ['12'], fetchImpl: f, pauseMs: 0, log: quiet });
    expect(calls).toBe(1); expect(a.get('12')).toHaveLength(1); expect(b.get('12')[0].id).toBe('n9');
    await loadLuoghi({ cacheDir: dir, regions: ['12'], fetchImpl: f, pauseMs: 0, now: Date.now() + 31 * 86400e3, log: quiet });
    expect(calls).toBe(2);
  });
  it('Overpass giù: cache scaduta usata, senza cache nessuna voce', async () => {
    const dir = tmpDir(join(tmpdir(), 'lg-'));
    await loadLuoghi({ cacheDir: dir, regions: ['12'], fetchImpl: ok([node(9, { leisure: 'playground' })]), pauseMs: 0, log: quiet });
    const bad = async () => { throw new Error('rete'); };
    const out = await loadLuoghi({ cacheDir: dir, regions: ['12', '03'], fetchImpl: bad, pauseMs: 0, now: Date.now() + 31 * 86400e3, log: quiet });
    expect(out.get('12')).toHaveLength(1); expect(out.has('03')).toBe(false);
  });
  it('budget esaurito: nessuna richiesta, solo cache (anche scaduta)', async () => {
    const dir = tmpDir(join(tmpdir(), 'lg-'));
    let calls = 0;
    await loadLuoghi({ cacheDir: dir, regions: ['12'], fetchImpl: ok([node(9, { leisure: 'playground' })]), pauseMs: 0, log: quiet });
    const f = async () => { calls++; return ok([])(); };
    const out = await loadLuoghi({ cacheDir: dir, regions: ['12', '03'], fetchImpl: f, pauseMs: 0, budgetMs: 0, now: Date.now() + 31 * 86400e3, log: quiet });
    expect(calls).toBe(0); expect(out.get('12')).toHaveLength(1); expect(out.has('03')).toBe(false);
  });
  it('una query per regione, sequenziali', async () => {
    const dir = tmpDir(join(tmpdir(), 'lg-'));
    const bodies = [];
    const f = async (url, o) => { bodies.push(decodeURIComponent(o.body)); return ok([])(); };
    await loadLuoghi({ cacheDir: dir, regions: ['03', '12'], fetchImpl: f, pauseMs: 0, log: quiet });
    expect(bodies).toHaveLength(2); expect(bodies[0]).toContain('IT-25'); expect(bodies[1]).toContain('IT-62');
  });
});
