import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addrKey, splitAddress, pickResult, geocodeAddress, createLimiter, openCache, mergeOverlay, serializeCache, buildUrl, NOMINATIM_SOURCE, MISS_RETRY_DAYS } from '../scripts/places/geocode.mjs';

import { mkdtempSync as _mkdtemp, rmSync as _rm } from 'node:fs';

// Cartelle temporanee dei test: si cancellano alla fine, anche se un test fallisce (chi le crea le toglie).
const tmpDirs = [];
afterAll(() => { for (const d of tmpDirs) _rm(d, { recursive: true, force: true }); });
const tmpDir = (prefix) => { const d = _mkdtemp(prefix); tmpDirs.push(d); return d; };

const comune = { istat: '048017', name: 'Empoli', lat: 43.72, lon: 10.95 };
const item = { address: 'VIA G. Verdi, 12/A', cap: '50053', comune };
const silent = { warn() {}, log() {} };
const res = (arr, status = 200) => ({ ok: status < 400, status, json: async () => arr });
const r = (o = {}) => ({ lat: '43.721', lon: '10.951', category: 'building', type: 'yes', osm_type: 'way', osm_id: 123, address: { city: 'Empoli', house_number: '12' }, ...o });
const fast = (o = {}) => createLimiter({ minIntervalMs: 0, ...o });
const fake = (...responses) => { const calls = []; const f = async (url, opts) => { calls.push({ url, opts }); const x = responses[Math.min(calls.length - 1, responses.length - 1)]; return typeof x === 'function' ? x() : x; }; f.calls = calls; return f; };

describe('geocode: chiavi e query', () => {
  it('chiave normalizzata', () => {
    expect(addrKey({ address: "Via dell'Orto, 5", cap: '50053', istat: '048017' })).toBe('048017|50053|via dell orto 5');
    expect(addrKey({ address: 'VIA Dell’Orto 5', cap: '50053', istat: '048017' })).toBe('048017|50053|via dell orto 5');
  });
  it('civico e via', () => {
    expect(splitAddress('VIA G. MAZZINI, 12/A')).toEqual({ street: 'VIA G. MAZZINI', number: '12/A' });
    expect(splitAddress('Piazza Dante')).toEqual({ street: 'Piazza Dante', number: null });
    expect(splitAddress('V.BALUARDI 1')).toEqual({ street: 'Via BALUARDI', number: '1' });
    expect(splitAddress('VIA PIAN DEL TETTO9')).toEqual({ street: 'VIA PIAN DEL TETTO', number: '9' });
  });
  it('parametri richiesti e policy', async () => {
    const u = new URL(buildUrl({ street: 'Via Verdi', number: '12', city: 'Empoli', cap: '50053' }));
    expect(Object.fromEntries(u.searchParams)).toEqual({ street: '12 Via Verdi', city: 'Empoli', postalcode: '50053', countrycodes: 'it', addressdetails: '1', format: 'jsonv2', limit: '3' });
    const f = fake(res([r()]));
    await geocodeAddress(item, { fetchImpl: f, limiter: fast(), log: silent });
    expect(f.calls[0].opts.headers['user-agent']).toMatch(/Lunibu/);
    expect(NOMINATIM_SOURCE.id).toBe('NOMINATIM');
  });
});

describe('geocode: accettazione', () => {
  it('accetta lo stesso comune, livello indirizzo', async () => {
    const out = await geocodeAddress(item, { fetchImpl: fake(res([r()])), limiter: fast(), log: silent });
    expect(out).toEqual({ lat: 43.721, lon: 10.951, level: 'indirizzo', osm: 'way/123' });
  });
  it('scarta un altro comune', async () => {
    const f = fake(res([r({ address: { city: 'Vinci', postcode: '50059' } })]));
    expect(await geocodeAddress(item, { fetchImpl: f, limiter: fast(), log: silent })).toEqual({ miss: true, v: 2 });
    expect(f.calls.length).toBe(3); // con CAP, senza CAP, poi solo la via senza iniziali
    expect(new URL(f.calls[1].url).searchParams.has('postalcode')).toBe(false);
  });
  it('livello via per highway, scarta altre categorie', () => {
    expect(pickResult([r({ category: 'highway', address: { town: 'Empoli' } })], { comune }).level).toBe('via');
    expect(pickResult([r({ category: 'boundary', address: { city: 'Empoli' } })], { comune })).toBeNull();
    expect(pickResult([r({ category: 'shop', address: { city: 'Empoli', house_number: '3' } })], { comune }).level).toBe('indirizzo');
  });
  it('CAP uguale e ≤ 8 km dal centroide anche se il comune differisce', () => {
    const near = r({ address: { hamlet: 'X', postcode: '50053' } });
    expect(pickResult([near], { comune, cap: '50053' }).level).toBe('indirizzo');
    expect(pickResult([{ ...near, lat: '44.5' }], { comune, cap: '50053' })).toBeNull();
    expect(pickResult([near], { comune, cap: '50000' })).toBeNull();
  });
  it('seconda query senza CAP trova il risultato', async () => {
    const f = fake(res([]), res([r()]));
    expect((await geocodeAddress(item, { fetchImpl: f, limiter: fast(), log: silent })).level).toBe('indirizzo');
    expect(f.calls.length).toBe(2);
  });
});

describe('geocode: limiter, errori, cache', () => {
  it('budget di richieste', async () => {
    const lim = fast({ maxRequests: 3 });
    const f = fake(res([]));
    expect(await geocodeAddress(item, { fetchImpl: f, limiter: lim, log: silent })).toEqual({ miss: true, v: 2 });
    expect(await geocodeAddress(item, { fetchImpl: f, limiter: lim, log: silent })).toBeNull();
    expect(f.calls.length).toBe(3);
  });
  it('intervallo minimo e budget di tempo', async () => {
    let t = 0; const waits = [];
    const lim = createLimiter({ minIntervalMs: 1100, maxMs: 3000, now: () => t, sleep: async (ms) => { waits.push(ms); t += ms; } });
    expect(await lim.take()).toBe(true);
    expect(await lim.take()).toBe(true);
    expect(await lim.take()).toBe(true);
    expect(waits).toEqual([1100, 1100]);
    expect(await lim.take()).toBe(false);
  });
  it('stop su 429 e su 5xx, nessun retry', async () => {
    for (const code of [429, 503]) {
      const lim = fast(); const f = fake(res([], code));
      expect(await geocodeAddress(item, { fetchImpl: f, limiter: lim, log: silent })).toBeNull();
      expect(lim.stopped).toBe(`HTTP ${code}`);
      expect(await geocodeAddress(item, { fetchImpl: f, limiter: lim, log: silent })).toBeNull();
      expect(f.calls.length).toBe(1);
    }
  });
  it('cache: hit riusato, miss valido 180 giorni, poi da richiedere', () => {
    const dir = tmpDir(join(tmpdir(), 'geo-'));
    const committedFile = join(dir, 'c.json'), overlayFile = join(dir, 'o.json');
    const day = 86400e3, base = Date.parse('2026-06-01T00:00:00Z');
    writeFileSync(committedFile, serializeCache({ b: { miss: true, v: 2, t: '2026-06-01' }, a: { lat: 1, lon: 2, level: 'via', osm: 'way/1', t: '2026-06-01' } }));
    const at = (days) => openCache({ committedFile, overlayFile, now: () => base + days * day });
    expect(at(1).status('a')).toBe('hit');
    expect(at(1000).status('a')).toBe('hit');
    expect(at(MISS_RETRY_DAYS - 1).status('b')).toBe('miss');
    expect(at(MISS_RETRY_DAYS + 1).status('b')).toBeNull();
    expect(at(1).status('zz')).toBeNull();
  });
  it('overlay fuso nella cache committata, una voce per riga e chiavi ordinate', () => {
    const dir = tmpDir(join(tmpdir(), 'geo-'));
    const committedFile = join(dir, 'c.json'), overlayFile = join(dir, 'o.json');
    writeFileSync(committedFile, serializeCache({ z: { miss: true, v: 2, t: '2026-01-01' } }));
    const c = openCache({ committedFile, overlayFile, now: () => Date.parse('2026-12-05T00:00:00Z') });
    c.set('z', { lat: 1, lon: 2, level: 'indirizzo' }); c.set('a', { miss: true }); c.saveOverlay();
    expect(mergeOverlay({ committedFile, overlayFile })).toBe(2);
    const txt = readFileSync(committedFile, 'utf8');
    expect(txt.split('\n')).toEqual(['{', '"a": {"miss":true,"t":"2026-12-05"},', '"z": {"lat":1,"lon":2,"level":"indirizzo","t":"2026-12-05"}', '}', '']);
    expect(JSON.parse(txt).z.level).toBe('indirizzo');
  });
});

import { cleanStreet, STRATEGY } from '../scripts/places/geocode.mjs';
describe('geocode: strategia 2', () => {
  it('scioglie abbreviazioni e toglie snc, km, iniziali', () => {
    expect(cleanStreet('LGO COCCONI')).toBe('Largo COCCONI');
    expect(cleanStreet('Via LE DEI PROMONTORI')).toBe('Viale DEI PROMONTORI');
    expect(cleanStreet('VIA BUSTER KEATON S.N.C.')).toBe('VIA BUSTER KEATON');
    expect(cleanStreet('VIA CASSIA KM')).toBe('VIA CASSIA');
    expect(cleanStreet('VIA A. MORAVIA', { noInitials: true })).toBe('VIA MORAVIA');
    expect(cleanStreet('PIAZZA S. MARIA', { noInitials: true })).toBe('PIAZZA S. MARIA');
  });
  it('i non trovati con la strategia precedente si ritentano', () => {
    const dir = tmpDir(join(tmpdir(), 'gc-'));
    const committedFile = join(dir, 'c.json');
    writeFileSync(committedFile, serializeCache({ old: { miss: true, t: '2026-12-01' }, cur: { miss: true, v: STRATEGY, t: '2026-12-01' } }));
    const c = openCache({ committedFile, overlayFile: join(dir, 'o.json'), now: () => Date.parse('2026-12-05') });
    expect(c.status('old')).toBeNull(); expect(c.status('cur')).toBe('miss');
  });
});
