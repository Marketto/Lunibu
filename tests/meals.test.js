import { describe, it, expect } from 'vitest';
import DATA from '../content/meals.json';
import TEXT from '../content/pappa.json';
import SOURCES from '../content/sources.json';
import { bandFor, itemStatus, evaluatePlate, foodsFor, mealsFor, barScale } from '../src/lib/meals.js';

const LANGS = ['it', 'ru', 'en'];
const walk = (x, fn) => { if (Array.isArray(x)) x.forEach((y) => walk(y, fn)); else if (x && typeof x === 'object') { if ('it' in x && typeof x.it === 'string') fn(x); else Object.values(x).forEach((y) => walk(y, fn)); } };

describe('dati pappa', () => {
  it('ogni testo ha fonti esistenti e tre lingue', () => {
    walk(TEXT, (x) => {
      for (const l of LANGS) expect(typeof x[l], `${x.it} ${l}`).toBe('string');
      if (x.src) for (const s of x.src) expect(SOURCES[s], s).toBeTruthy();
    });
  });
  it('alimenti: nomi in tre lingue, porzioni coerenti, fonti delle soglie', () => {
    for (const f of DATA.foods) {
      for (const l of LANGS) expect(f.name[l]).toBeTruthy();
      for (const [m, bands] of Object.entries(f.q)) for (const [b, r] of Object.entries(bands)) {
        expect(DATA.meals[m].bands.some((x) => x.id === b), `${f.id} ${m} ${b}`).toBe(true);
        expect(r.min).toBeGreaterThan(0);
        if (r.max != null) expect(r.max).toBeGreaterThanOrEqual(r.min);
      }
      for (const s of f.notBeforeSrc || []) expect(SOURCES[s], s).toBeTruthy();
    }
    for (const m of Object.values(DATA.meals)) for (const b of m.bands) for (const s of b.src) expect(SOURCES[s]).toBeTruthy();
  });
  it('soglie strict senza tolleranza: miele < 12 mesi, latte vaccino < 12 mesi; frutta secca: avviso «mai intera» sotto i 5 anni', () => {
    const f = Object.fromEntries(DATA.foods.map((x) => [x.id, x]));
    expect(itemStatus(f.miele, 5, 11, 'merenda', 'e0')).toBe('no');
    expect(itemStatus(f.miele, 5, 12, 'merenda', 'e1')).toBe('nodata');
    expect(itemStatus(f.latte, 100, 11, 'merenda', 'e0')).toBe('no');
    expect(f['frutta-secca'].caution).toBe('nuts');
    expect(TEXT.nuts.to).toBe(60);
  });
});

describe('piatto', () => {
  it('fasce: 24 mesi → pranzo 12–36, colazione 24–47', () => {
    expect(bandFor(DATA.meals.pranzo, 24).id).toBe('p3');
    expect(bandFor(DATA.meals.colazione, 24).id).toBe('e2');
    expect(bandFor(DATA.meals.colazione, 8)).toBe(null);
    expect(mealsFor(DATA, 8)).toEqual(['pranzo', 'merenda']);
  });
  it('pranzo 2 anni: suggerisce prima di completare i cereali, poi i gruppi mancanti; completo con tutti i gruppi', () => {
    let r = evaluatePlate([{ id: 'pasta', g: 25 }], DATA, 'pranzo', 24);
    expect(r.rows[0].status).toBe('low');
    expect(r.suggest[0]).toMatchObject({ kind: 'more', food: 'pasta', add: 10 });
    expect(r.suggest.filter((s) => s.kind === 'add').map((s) => s.group)).toEqual(['proteine', 'verdura', 'pane', 'frutta']);
    expect(r.complete).toBe(false);
    r = evaluatePlate([{ id: 'pasta', g: 40 }, { id: 'legumi-secchi', g: 15 }, { id: 'verdura', g: 60 }, { id: 'pane', g: 20 }, { id: 'frutta', g: 90 }], DATA, 'pranzo', 24);
    expect(r.complete).toBe(true);
    r = evaluatePlate([{ id: 'pasta', g: 40 }, { id: 'legumi-secchi', g: 15 }, { id: 'verdura', g: 60 }, { id: 'pane', g: 20 }, { id: 'frutta', g: 90 }, { id: 'olio', g: 10 }], DATA, 'pranzo', 24);
    expect(r.rows.at(-1).status).toBe('high');
    expect(r.suggest.some((s) => s.kind === 'less' && s.food === 'olio')).toBe(true);
  });
  it('6–12 mesi: una porzione di cereali, verdura e frutta a pasto', () => {
    let r = evaluatePlate([{ id: 'verdura', g: 40 }, { id: 'carne', g: 25 }], DATA, 'pranzo', 7);
    expect(r.complete).toBe(false);
    r = evaluatePlate([{ id: 'pasta', g: 25 }, { id: 'verdura', g: 40 }, { id: 'frutta', g: 80 }], DATA, 'pranzo', 10);
    expect(r.complete).toBe(true);
  });
  it('colazione 2 anni: nessuna composizione di fonte, solo porzioni', () => {
    const r = evaluatePlate([{ id: 'latte', g: 200 }, { id: 'biscotti', g: 2 }], DATA, 'colazione', 24);
    expect(r.groups).toEqual([]);
    expect(r.complete).toBe(false);
    expect(r.portionsOk).toBe(true);
    expect(foodsFor(DATA, 'colazione', 24).map((f) => f.id)).toContain('miele');
  });
  it('frutta «almeno»: senza massimo non è mai troppa', () => {
    const f = DATA.foods.find((x) => x.id === 'frutta');
    expect(itemStatus(f, 500, 48, 'pranzo', 'p4')).toBe('ok');
    expect(barScale({ min: 100, max: null })).toEqual({ top: 200, from: 0.5, to: 1 });
  });
  it('il peso non entra nel calcolo', () => {
    expect(evaluatePlate.length).toBe(4);
  });
});
