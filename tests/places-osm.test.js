import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nameTokens, nameSimilarity, dice, jaccard, parseAddress, osmAddress, distKm, parseOverpass, pairScore, matchUnique, overpassQuery, loadOsm, REGION_ISO } from '../scripts/places/osm.mjs';

import { mkdtempSync as _mkdtemp, rmSync as _rm } from 'node:fs';

// Cartelle temporanee dei test: si cancellano alla fine, anche se un test fallisce (chi le crea le toglie).
const tmpDirs = [];
afterAll(() => { for (const d of tmpDirs) _rm(d, { recursive: true, force: true }); });
const tmpDir = (prefix) => { const d = _mkdtemp(prefix); tmpDirs.push(d); return d; };

const comune = { istat: '015146', name: 'Milano', lat: 45.4642, lon: 9.19 };
const el = (id, name, o = {}) => ({ osmId: 'node/' + id, name, lat: 45.47, lon: 9.2, city: null, addr: null, amenity: 'kindergarten', ...o });
const sc = (key, name, o = {}) => ({ key, name, address: null, comune, kind: 'scuola', ...o });

describe('osm: normalizzazione e similarità', () => {
  it('rimuove maiuscole, accenti, punteggiatura e parole generiche', () => {
    expect(nameTokens("SCUOLA DELL'INFANZIA STATALE S.M. Gianni Rodarì")).toEqual(['gianni', 'rodari']);
    expect(nameTokens('Infanzia Paritaria "Sacro Cuore"')).toEqual(['sacro', 'cuore']);
    expect(nameTokens('SCUOLA DELL’INFANZIA')).toEqual([]);
  });
  it('Dice e Jaccard', () => {
    expect(dice(['a', 'b'], ['a', 'c'])).toBeCloseTo(0.5);
    expect(jaccard(['a', 'b'], ['a', 'c'])).toBeCloseTo(1 / 3);
    expect(dice([], ['a'])).toBe(0);
    expect(nameSimilarity('SCUOLA INFANZIA GIANNI RODARI', 'Scuola dell\'infanzia Rodari')).toBeCloseTo(2 / 3);
    expect(nameSimilarity('Rodari', 'Montessori')).toBe(0);
  });
  it('indirizzi via + civico', () => {
    expect(parseAddress('VIA G. MAZZINI, 12/A')).toEqual({ street: 'mazzini', civ: '12a' });
    expect(parseAddress('Piazza Dante 3')).toEqual({ street: 'dante', civ: '3' });
    expect(parseAddress('VIA ROMA')).toBeNull();
    expect(osmAddress({ 'addr:street': 'Via Giuseppe Mazzini', 'addr:housenumber': '12a' })).toEqual({ street: 'giuseppe mazzini', civ: '12a' });
    expect(osmAddress({ 'addr:street': 'Via Roma' })).toBeNull();
  });
  it('distanza e parsing Overpass', () => {
    expect(distKm(45.4642, 9.19, 45.4642, 9.19)).toBe(0);
    expect(distKm(45.4642, 9.19, 41.9, 12.5)).toBeGreaterThan(450);
    const p = parseOverpass({ elements: [
      { type: 'node', id: 1, lat: 45.1, lon: 9.1, tags: { name: 'A', amenity: 'kindergarten', 'addr:city': 'Milano' } },
      { type: 'way', id: 2, center: { lat: 45.2, lon: 9.2 }, tags: { name: 'B', amenity: 'childcare' } },
      { type: 'node', id: 3, lat: 45, lon: 9, tags: { amenity: 'kindergarten' } },
      { type: 'relation', id: 4, tags: { name: 'C' } },
    ] });
    expect(p.map((x) => x.osmId)).toEqual(['node/1', 'way/2']);
    expect(p[0].city).toBe('Milano');
  });
  it('query per regione con confine admin_level=4', () => {
    const q = overpassQuery(REGION_ISO['03']);
    expect(q).toContain('"admin_level"="4"'); expect(q).toContain('IT-25'); expect(q).toContain('kindergarten|childcare'); expect(q).toContain('out center tags');
  });
});

describe('osm: abbinamento univoco', () => {
  it('abbina per nome simile nello stesso comune', () => {
    const r = matchUnique([sc('s1', 'SCUOLA INFANZIA GIANNI RODARI')], [el(1, "Scuola dell'infanzia Rodari")]);
    expect(r.get('s1').el.osmId).toBe('node/1');
  });
  it('nomi diversi o sotto soglia: nessun abbinamento', () => {
    expect(matchUnique([sc('s1', 'MONTESSORI')], [el(1, 'Rodari')]).size).toBe(0);
    expect(matchUnique([sc('s1', 'Maria Montessori Bianchi')], [el(1, 'Montessori Rossi Verdi')]).size).toBe(0);
  });
  it('nome solo generico: nessun abbinamento', () => {
    expect(matchUnique([sc('s1', 'SCUOLA DELL\'INFANZIA')], [el(1, 'Scuola dell\'infanzia')]).size).toBe(0);
  });
  it('rifiuta punti lontani (>=15 km) o con addr:city diverso', () => {
    expect(matchUnique([sc('s1', 'Rodari')], [el(1, 'Rodari', { lat: 45.9, lon: 9.5 })]).size).toBe(0);
    expect(matchUnique([sc('s1', 'Rodari')], [el(1, 'Rodari', { city: 'Monza' })]).size).toBe(0);
    expect(matchUnique([sc('s1', 'Rodari')], [el(1, 'Rodari', { city: 'MILANO' })]).size).toBe(1);
  });
  it('le scuole usano solo kindergarten, i nidi anche childcare', () => {
    const e = el(1, 'Il Girasole', { amenity: 'childcare' });
    expect(matchUnique([sc('s1', 'Girasole')], [e]).size).toBe(0);
    expect(matchUnique([sc('n1', 'Girasole', { kind: 'nido' })], [e]).size).toBe(1);
  });
  it('un elemento OSM non va a due scuole se i punteggi sono simili', () => {
    const r = matchUnique([sc('s1', 'Rodari'), sc('s2', 'Rodari')], [el(1, 'Rodari')]);
    expect(r.size).toBe(0);
  });
  it('due candidati OSM con punteggi simili per una scuola: nessun abbinamento', () => {
    const r = matchUnique([sc('s1', 'Rodari')], [el(1, 'Rodari', { lat: 45.46 }), el(2, 'Rodari', { lat: 45.48 })]);
    expect(r.size).toBe(0);
  });
  it('più scuole e più elementi: abbina i migliori in modo univoco', () => {
    const r = matchUnique(
      [sc('s1', 'Gianni Rodari'), sc('s2', 'Maria Montessori')],
      [el(1, 'Infanzia Rodari'), el(2, 'Montessori'), el(3, 'Altra scuola')]);
    expect(r.get('s1').el.osmId).toBe('node/1');
    expect(r.get('s2').el.osmId).toBe('node/2');
  });
  it('indirizzo uguale + nome parzialmente in comune', () => {
    const a = { street: 'mazzini', civ: '12' };
    expect(pairScore(sc('s1', 'Sacro Cuore Milano', { address: 'VIA MAZZINI 12' }), el(1, 'Cuore Immacolato', { addr: a }))).toBeCloseTo(0.75);
    // stesso indirizzo ma nome senza relazione: niente
    expect(pairScore(sc('s1', 'Rodari', { address: 'VIA MAZZINI 12' }), el(1, 'Montessori', { addr: a }))).toBe(0);
    const r = matchUnique([sc('s1', 'Sacro Cuore Milano', { address: 'VIA MAZZINI 12' })], [el(1, 'Cuore Immacolato', { addr: a })]);
    expect(r.size).toBe(1);
  });
  it('comune senza centroide: ignorato', () => {
    expect(matchUnique([sc('s1', 'Rodari', { comune: { ...comune, lat: null } })], [el(1, 'Rodari')]).size).toBe(0);
  });
});

describe('osm: caricamento con cache e tolleranza ai guasti', () => {
  const quiet = { log() {}, warn() {} };
  it('errore di rete o 429: regione senza coordinate, nessuna eccezione', async () => {
    const dir = tmpDir(join(tmpdir(), 'osm-'));
    let calls = 0;
    const f = async () => { calls++; if (calls === 1) return { ok: false, status: 429 }; throw new Error('rete'); };
    const out = await loadOsm({ cacheDir: dir, regions: ['03', '05'], fetchImpl: f, pauseMs: 0, log: quiet });
    expect(out.size).toBe(0); expect(calls).toBe(2 * 2 * OVERPASS_MIRRORS.length); // 2 regioni × 2 giri × istanze
  });
  it('istanza principale giù: usa la successiva', async () => {
    const dir = tmpDir(join(tmpdir(), 'osm-'));
    const seen = [];
    const f = async (url) => { seen.push(url); if (seen.length === 1) return { ok: false, status: 502 }; return { ok: true, status: 200, json: async () => ({ elements: [] }) }; };
    const out = await loadOsm({ cacheDir: dir, regions: ['03'], fetchImpl: f, pauseMs: 0, log: quiet });
    expect(out.get('03')).toEqual([]); expect(seen).toEqual(OVERPASS_MIRRORS.slice(0, 2));
  });
  it('risposta valida: cache su disco riusata (nessuna seconda richiesta)', async () => {
    const dir = tmpDir(join(tmpdir(), 'osm-'));
    let calls = 0;
    const f = async () => { calls++; return { ok: true, status: 200, json: async () => ({ elements: [{ type: 'node', id: 9, lat: 1, lon: 2, tags: { name: 'X', amenity: 'kindergarten' } }] }) }; };
    const a = await loadOsm({ cacheDir: dir, regions: ['03'], fetchImpl: f, pauseMs: 0, log: quiet });
    const b = await loadOsm({ cacheDir: dir, regions: ['03'], fetchImpl: f, pauseMs: 0, log: quiet });
    expect(calls).toBe(1); expect(a.get('03')).toHaveLength(1); expect(b.get('03')[0].osmId).toBe('node/9');
    // cache più vecchia di 30 giorni: nuova richiesta
    await loadOsm({ cacheDir: dir, regions: ['03'], fetchImpl: f, pauseMs: 0, now: Date.now() + 31 * 86400e3, log: quiet });
    expect(calls).toBe(2);
  });
});

import { kindConflict, OVERPASS_MIRRORS } from '../scripts/places/osm.mjs';
describe('kindConflict', () => {
  it('una scuola dell\'infanzia non si abbina a un nido omonimo', () => {
    expect(kindConflict({ kind: 'scuola' }, { name: 'Asilo nido Girotondo ROC' })).toBe(true);
    expect(kindConflict({ kind: 'scuola' }, { name: 'Scuola dell\'infanzia Girotondo' })).toBe(false);
    expect(kindConflict({ kind: 'scuola' }, { name: 'Nido e scuola dell\'infanzia Girotondo' })).toBe(false);
    expect(kindConflict({ kind: 'nido' }, { name: 'Scuola materna Girotondo' })).toBe(true);
    expect(kindConflict({ kind: 'nido' }, { name: 'Micronido Girotondo' })).toBe(false);
  });
});

describe('osm: tempo massimo', () => {
  it('oltre il budget non fa altre richieste', async () => {
    const dir = tmpDir(join(tmpdir(), 'osm-'));
    let calls = 0;
    const f = async () => { calls++; return { ok: false, status: 504 }; };
    const out = await loadOsm({ cacheDir: dir, regions: ['03', '05', '07'], fetchImpl: f, pauseMs: 0, budgetMs: 0, log: { log() {}, warn() {} } });
    expect(out.size).toBe(0); expect(calls).toBe(0);
  });
});
