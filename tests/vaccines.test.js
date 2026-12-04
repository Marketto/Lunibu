import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { addMonths, dueWindow, plan, upcoming, reminderAt, defaultReminderDate, daysUntil, cleanRecord } from '../src/lib/vaccines.js';
import { COLLECTIONS, removeKidsCascade, mergeData, buildQuickPayload } from '../src/lib/sync.js';
import { buildIcs } from '../src/lib/fever.js';
import { REMINDER_TITLE } from '../src/lib/vaccines.js';

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const SOURCES = read('../content/sources.json');

// calendario FINTO, solo per i test: non contiene dati reali
const FAKE = {
  country: 'IT', source: { id: 'TEST', title: 't', url: 'u', version: '0', date: '2000-01-01' },
  items: [
    { id: 'c', antigen: 'X', label: { it: 'C', ru: 'C', en: 'C' }, dose: 1, fromMonths: 12, toMonths: null, status: null, note: null },
    { id: 'a', antigen: 'X', label: { it: 'A', ru: 'A', en: 'A' }, dose: 1, fromMonths: 2, toMonths: 4, status: null, note: null },
    { id: 'b', antigen: 'X', label: { it: 'B', ru: 'B', en: 'B' }, dose: 2, fromMonths: 6, toMonths: 8, status: null, note: null }
  ]
};
const kid = { id: 'k', birth: '2026-01-31', country: 'IT' };

describe('calendari: schema e fonti', () => {
  for (const [f, c] of [['it', 'IT'], ['ru', 'RU'], ['us', 'US']]) {
    const cal = read(`../src/data/vaccines/${f}.json`);
    it(`${f}: schema`, () => {
      expect(cal.country).toBe(c);
      expect(Object.keys(cal.source).sort()).toEqual(['date', 'id', 'title', 'url', 'version']);
      expect(Array.isArray(cal.items)).toBe(true);
    });
    it(`${f}: se ci sono voci, source.id esiste in content/sources.json e le voci sono complete`, () => {
      if (!cal.items.length) return;
      expect(SOURCES[cal.source.id], `source ${cal.source.id}`).toBeTruthy();
      for (const id of cal.sources || []) expect(SOURCES[id], `sources ${id}`).toBeTruthy();
      expect(cal.source.url && cal.source.version && cal.source.date).toBeTruthy();
      const ids = new Set();
      for (const i of cal.items) {
        expect(ids.has(i.id)).toBe(false); ids.add(i.id);
        expect(i.antigen).toBeTruthy();
        for (const l of ['it', 'ru', 'en']) expect(i.label?.[l], `${i.id} ${l}`).toBeTruthy();
        expect(Number.isInteger(i.dose) && i.dose > 0).toBe(true);
        expect(typeof i.fromMonths === 'number' && i.fromMonths >= 0).toBe(true);
        expect(i.toMonths === null || (typeof i.toMonths === 'number' && i.toMonths >= i.fromMonths)).toBe(true);
        for (const k of ['status', 'note']) if (i[k] !== null) for (const l of ['it', 'ru', 'en']) expect(i[k][l], `${i.id} ${k} ${l}`).toBeTruthy();
      }
    });
  }
});

describe('date', () => {
  it('età frazionarie e in giorni', () => {
    expect(addMonths('2026-01-10', 4.5)).toBe('2026-05-25');
    expect(dueWindow('2026-01-10', { fromMonths: 0, toMonths: 0, fromDays: 3, toDays: 7 })).toEqual({ from: '2026-01-13', to: '2026-01-17' });
    expect(dueWindow('2026-01-10', { fromMonths: 1.4, toMonths: null, fromDays: 42, toDays: 224 }).from).toBe('2026-02-21');
  });
  it('addMonths: fine mese e anno bisestile', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-11-15', 3)).toBe('2027-02-15');
    expect(addMonths('2026-05-10', 0)).toBe('2026-05-10');
    expect(addMonths('x', 1)).toBeNull();
  });
  it('dueWindow: da/a locali, finestra aperta', () => {
    expect(dueWindow(kid.birth, FAKE.items[1])).toEqual({ from: '2026-03-31', to: '2026-05-31' });
    expect(dueWindow(kid.birth, FAKE.items[0])).toEqual({ from: '2027-01-31', to: null });
    expect(dueWindow('', FAKE.items[0])).toBeNull();
  });
});

describe('plan', () => {
  const st = (today, records = []) => Object.fromEntries(plan(kid, records, FAKE, today).map((r) => [r.item.id, r.status]));
  it('ordine per età e stati', () => {
    expect(plan(kid, [], FAKE, '2026-01-31').map((r) => r.item.id)).toEqual(['a', 'b', 'c']);
    expect(st('2026-02-01')).toEqual({ a: 'prossima', b: 'prossima', c: 'prossima' });
    expect(st('2026-03-31')).toMatchObject({ a: 'in finestra', b: 'prossima' });
    expect(st('2026-05-31').a).toBe('in finestra'); // ultimo giorno incluso
    expect(st('2026-06-01')).toMatchObject({ a: 'scaduta', b: 'prossima' });
    expect(st('2026-07-31').b).toBe('in finestra');
    expect(st('2030-01-01')).toMatchObject({ a: 'scaduta', b: 'scaduta', c: 'in finestra' }); // finestra aperta: mai scaduta
  });
  it('fatta se esiste un record del bimbo con scheduleId, anche fuori finestra', () => {
    const recs = [{ id: 'r1', kidId: 'k', scheduleId: 'a', date: '2026-06-10' }, { id: 'r2', kidId: 'altro', scheduleId: 'b', date: '2026-06-10' }, { id: 'r3', kidId: 'k', name: 'libero', date: '2026-06-10' }];
    expect(st('2026-06-15', recs)).toMatchObject({ a: 'fatta', b: 'prossima' });
    expect(plan(kid, recs, FAKE, '2026-06-15')[0].record.id).toBe('r1');
  });
  it('senza paese, senza nascita, calendario vuoto o di altro paese: nessuna pianificazione', () => {
    expect(plan({ ...kid, country: undefined }, [], FAKE, '2026-02-01')).toEqual([]);
    expect(plan({ ...kid, birth: '' }, [], FAKE, '2026-02-01')).toEqual([]);
    expect(plan(kid, [], { ...FAKE, items: [] }, '2026-02-01')).toEqual([]);
    expect(plan({ ...kid, country: 'US' }, [], FAKE, '2026-02-01')).toEqual([]);
  });
  it('upcoming: prime N non registrate in finestra o future, senza le scadute', () => {
    const rows = plan(kid, [], FAKE, '2026-06-15');
    expect(upcoming(rows, 5).map((r) => r.item.id)).toEqual(['b', 'c']);
    expect(upcoming(rows, 1).map((r) => r.item.id)).toEqual(['b']);
  });
});

describe('promemoria e record', () => {
  it('data predefinita e conto alla rovescia', () => {
    expect(defaultReminderDate('2026-09-01', '2026-08-01')).toBe('2026-09-01');
    expect(defaultReminderDate('2026-07-01', '2026-08-01')).toBe('2026-08-01');
    expect(daysUntil('2026-08-03', '2026-08-01')).toBe(2);
    expect(daysUntil('2026-07-30', '2026-08-01')).toBe(-2);
    const d = new Date(reminderAt('2026-08-03'));
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 7, 3, 9]);
  });
  it('.ics con titolo generico (nessun nome né dato)', () => {
    for (const l of ['it', 'ru', 'en']) {
      const ics = buildIcs({ at: Date.UTC(2026, 7, 3, 7), now: Date.UTC(2026, 7, 1), uid: 'abc', lang: l, titles: REMINDER_TITLE, prodId: 'Vaccine reminder' });
      expect(ics).toContain('BEGIN:VALARM');
      expect(ics).toContain('PRODID:-//Lunibu//Vaccine reminder//EN');
      expect(ics).toContain(`SUMMARY:${REMINDER_TITLE[l]}`);
      expect(ics).not.toMatch(/Mia|k1/);
    }
  });
  it('cleanRecord: valida data e nome, dose e campi facoltativi', () => {
    const k = { id: 'k', birth: '2026-01-01' };
    expect(cleanRecord({ id: 'x', name: ' V ', date: '2026-02-01', dose: '2', lot: ' L1 ', place: '' }, k, '2026-03-01')).toEqual({ id: 'x', kidId: 'k', date: '2026-02-01', name: 'V', dose: 2, lot: 'L1', source: 'manual' });
    expect(cleanRecord({ id: 'x', name: '', date: '2026-02-01' }, k, '2026-03-01')).toBeNull();
    expect(cleanRecord({ id: 'x', name: 'V', date: '2026-04-01' }, k, '2026-03-01')).toBeNull();
    expect(cleanRecord({ id: 'x', name: 'V', date: '2025-12-31' }, k, '2026-03-01')).toBeNull();
    expect(cleanRecord({ id: 'x', name: 'V', date: '2026-02-01', scheduleId: 's', source: 'import' }, k, '2026-03-01')).toMatchObject({ scheduleId: 's', source: 'import' });
  });
});

describe('sincronizzazione dei vaccini', () => {
  const T0 = '2025-02-01T10:00:00Z', DEL = '2025-03-01T10:00:00Z';
  const base = {
    kids: [{ id: 'a', birth: '2025-01-01', name: 'Mia', country: 'IT' }, { id: 'b', birth: '2023-01-01', name: 'Leo' }],
    vaccines: [{ id: 'v1', kidId: 'a', date: '2025-02-01', name: 'X', updatedAt: T0 }, { id: 'v2', kidId: 'b', date: '2025-02-01', name: 'Y', updatedAt: T0 }], deleted: {}
  };
  it('è una collezione sincronizzata', () => expect(COLLECTIONS).toContain('vaccines'));
  it('eliminazione bimbo: cascata con lapide per record, su entrambi i telefoni', () => {
    const A = { ...base, ...removeKidsCascade(base, [base.kids[1]], DEL) };
    expect(A.vaccines.map((v) => v.id)).toEqual(['v2']);
    expect(A.deleted.v1).toBe(DEL);
    expect(mergeData(A, base).vaccines.map((v) => v.id)).toEqual(['v2']);
    expect(mergeData(base, A).vaccines.map((v) => v.id)).toEqual(['v2']);
  });
  it('unione: record nuovi aggiunti, modifiche più recenti vincono, il country viene copiato se manca', () => {
    const remote = { kids: [{ id: 'a', birth: '2025-01-01', name: 'Mia', country: 'RU' }], vaccines: [{ id: 'v1', kidId: 'a', date: '2025-02-02', name: 'X', updatedAt: '2025-02-05T00:00:00Z' }, { id: 'v3', kidId: 'a', date: '2025-02-03', name: 'Z', updatedAt: T0 }] };
    const local = { kids: [{ id: 'a', birth: '2025-01-01', name: 'Mia' }], vaccines: [base.vaccines[0]] };
    const m = mergeData(local, remote);
    expect(m.vaccines.map((v) => v.id).sort()).toEqual(['v1', 'v3']);
    expect(m.vaccines.find((v) => v.id === 'v1').date).toBe('2025-02-02');
    expect(m.kids[0].country).toBe('RU');
    expect(m.stats.addedVaccines).toBe(1);
  });
  it('QR rapido: vaccini recenti e country; non con "solo medicine"', () => {
    const now = Date.parse('2025-02-02T00:00:00Z');
    const st = { ...base, growth: [], meds: [], medPlans: [], milestones: [], temps: [] };
    const q = buildQuickPayload(st, { now });
    expect(q.vaccines.map((v) => v.id).sort()).toEqual(['v1', 'v2']);
    expect(q.kids.find((k) => k.id === 'a').country).toBe('IT');
    expect(buildQuickPayload(st, { now, medsOnly: true }).vaccines).toEqual([]);
  });
});
