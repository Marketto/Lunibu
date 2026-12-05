import { describe, it, expect } from 'vitest';
import { parseCsv, parseDate, dateOrderState, guessMapping, buildRecords, xlsxCell } from '../src/lib/csv.js';
import { mergeData, exportEncrypted, importEncrypted, encodeQr, decodeQr, buildQuickPayload, removeKidsCascade, syncFromHash, QR_MAX_CHARS } from '../src/lib/sync.js';

describe('csv', () => {
  it('quotes, separators, BOM, CRLF', () => {
    const r = parseCsv('﻿date;note\r\n2025-01-02;"a; ""b"""\r\n');
    expect(r.sep).toBe(';');
    expect(r.rows).toEqual([['date', 'note'], ['2025-01-02', 'a; "b"']]);
    expect(parseCsv('a\tb\n1\t2').sep).toBe('\t');
    expect(parseCsv('"a,b",c\n1,2').rows[0]).toEqual(['a,b', 'c']);
  });
  it('dates', () => {
    expect(parseDate('2025-03-04T10:30:00Z').date).toBe('2025-03-04');
    expect(parseDate('2025-03-04 10:30').time).toBe('10:30');
    expect(parseDate('13/03/2025')).toMatchObject({ date: '2025-03-13', ambiguous: false });
    expect(parseDate('03/13/2025').date).toBe('2025-03-13');
    expect(parseDate('03/04/2025', 'dmy')).toMatchObject({ date: '2025-04-03', ambiguous: true });
    expect(parseDate('03/04/2025', 'mdy').date).toBe('2025-03-04');
    expect(parseDate('31/02/2025')).toBeNull();
    expect(parseDate('4/3/2025 2:05 PM').time).toBe('14:05');
    expect(dateOrderState(['03/04/2025']).ambiguous).toBe(true);
    expect(dateOrderState(['03/04/2025', '25/04/2025'])).toEqual({ ambiguous: false, order: 'dmy' });
  });
  it('auto-guess columns IT/EN/RU', () => {
    expect(guessMapping(['Date', 'Weight', 'Height', 'Head', 'Medication', 'Dose', 'Notes'])).toEqual({ date: 0, weight: 1, height: 2, head: 3, med: 4, dose: 5, note: 6 });
    expect(guessMapping(['Data', 'Peso', 'Lunghezza', 'Circonferenza', 'Farmaco', 'Dose', 'Nota'])).toMatchObject({ date: 0, weight: 1, height: 2, head: 3, med: 4, dose: 5, note: 6 });
    expect(guessMapping(['Дата', 'Вес', 'Рост', 'Голова', 'Лекарство', 'Доза'])).toMatchObject({ date: 0, weight: 1, height: 2, head: 3, med: 4, dose: 5 });
  });
  it('builds records, maps actives, skips duplicates', () => {
    const kid = { id: 'k1', birth: '2025-01-01' };
    const map = { date: 0, weight: 1, height: -1, head: -1, med: 2, dose: 3, note: -1 };
    const rows = [['2025-02-01', '4200', '', ''], ['2025-02-01', '4200', '', ''], ['2025-02-02', '', 'Paracetamolo sciroppo', '5'], ['x', '1', '', ''], ['2025-02-03', '', 'Foo', '']];
    const out = buildRecords(rows, map, { wUnit: 'g', doseUnit: 'ml', kid, names: { paracetamolo: 'Paracetamolo' }, existing: {}, now: '2025-06-01T00:00:00Z' });
    expect(out.growth).toHaveLength(1);
    expect(out.growth[0]).toMatchObject({ weight: 4.2, source: 'import' });
    expect(out.meds[0]).toMatchObject({ active: 'paracetamolo', amount: 5, unit: 'ml', source: 'import' });
    expect(out.meds[1]).toMatchObject({ active: null, name: 'Foo' });
    expect(out.ignored).toMatchObject({ duplicate: 1, noDate: 1 });
    const again = buildRecords(rows, map, { wUnit: 'g', doseUnit: 'ml', kid, existing: { growth: out.growth, meds: out.meds }, now: '2025-06-01T00:00:00Z' });
    expect(again.growth).toHaveLength(0);
  });
});

describe('merge', () => {
  const L = { kids: [{ id: 'a', birth: '2025-01-01', name: 'Mia' }], growth: [{ id: 'g1', kidId: 'a', date: '2025-02-01', weight: 4, updatedAt: '2025-02-01T10:00:00Z' }], meds: [], deleted: {} };
  it('matches by id and takes newer updatedAt', () => {
    const R = { kids: L.kids, growth: [{ id: 'g1', kidId: 'a', date: '2025-02-01', weight: 4.1, updatedAt: '2025-02-02T00:00:00Z' }, { id: 'g2', kidId: 'a', date: '2025-03-01', weight: 5, updatedAt: '2025-03-01T00:00:00Z' }], meds: [] };
    const m = mergeData(L, R);
    expect(m.growth.find((g) => g.id === 'g1').weight).toBe(4.1);
    expect(m.stats).toMatchObject({ addedGrowth: 1, updated: 1 });
    const older = mergeData(L, { kids: L.kids, growth: [{ ...L.growth[0], weight: 9, updatedAt: '2025-01-01T00:00:00Z' }], meds: [] });
    expect(older.growth[0].weight).toBe(4);
    const noStamp = mergeData(L, { kids: L.kids, growth: [{ ...L.growth[0], weight: 9, updatedAt: undefined }], meds: [] });
    expect(noStamp.growth[0].weight).toBe(4);
  });
  it('remaps kid with same birth date, adds unknown kids, never deletes local', () => {
    const R = { kids: [{ id: 'z', birth: '2025-01-01' }, { id: 'n', birth: '2024-05-05', name: 'Leo' }], growth: [{ id: 'g9', kidId: 'z', date: '2025-02-10', weight: 4.5 }], meds: [] };
    const m = mergeData(L, R);
    expect(m.kids.map((k) => k.id)).toEqual(['a', 'n']);
    expect(m.growth.find((g) => g.id === 'g9').kidId).toBe('a');
    expect(mergeData(L, { kids: [], growth: [], meds: [] }).kids).toHaveLength(1);
  });
  it('tombstones drop records and are unioned', () => {
    const R = { kids: L.kids, growth: [], meds: [], deleted: { g1: '2025-02-05T00:00:00Z' } };
    const m = mergeData(L, R);
    expect(m.growth).toHaveLength(0);
    expect(m.deleted.g1).toBeTruthy();
    // tombstone older than the record: record survives
    expect(mergeData(L, { ...R, deleted: { g1: '2025-01-01T00:00:00Z' } }).growth).toHaveLength(1);
    // remote record deleted locally stays deleted
    const m2 = mergeData({ ...L, growth: [], deleted: { g5: '2025-04-01T00:00:00Z' } }, { kids: L.kids, growth: [{ id: 'g5', kidId: 'a', date: '2025-03-01', updatedAt: '2025-03-01T00:00:00Z' }], meds: [] });
    expect(m2.growth).toHaveLength(0);
  });
  it('lists remote doses of the last 24h', () => {
    const now = Date.parse('2025-06-01T12:00:00Z');
    const R = { kids: L.kids, growth: [], meds: [{ id: 'm1', kidId: 'a', at: '2025-06-01T08:00:00Z', name: 'Ibuprofene', active: 'ibuprofene' }, { id: 'm2', kidId: 'a', at: '2025-05-20T08:00:00Z', name: 'X' }] };
    const m = mergeData(L, R, { now });
    expect(m.stats.addedMeds).toBe(2);
    expect(m.stats.recentDoses.map((d) => d.id)).toEqual(['m1']);
  });
});

describe('crypto', () => {
  const state = { kids: [{ id: 'a', birth: '2025-01-01' }], growth: [{ id: 'g1', kidId: 'a', date: '2025-02-01', weight: 4 }], meds: [], deleted: {} };
  it('file round trip and wrong passphrase', async () => {
    const blob = await exportEncrypted(state, 'correct horse', '1.0');
    const env = JSON.parse(await blob.text());
    expect(env).toMatchObject({ format: 'lunibu-sync-enc', v: 1 });
    expect(await blob.text()).not.toContain('2025-02-01');
    const back = await importEncrypted(blob, 'correct horse');
    expect(back).toMatchObject({ format: 'lunibu-sync', v: 1, appVersion: '1.0' });
    expect(back.growth).toEqual(state.growth);
    await expect(importEncrypted(blob, 'wrong pass!!')).rejects.toThrow('bad-pass');
    await expect(importEncrypted('nope', 'x')).rejects.toThrow('bad-file');
  });
  it('QR payload round trip, hash parsing', async () => {
    const now = Date.now();
    const st = { ...state, growth: [{ ...state.growth[0], updatedAt: new Date(now).toISOString() }], meds: [{ id: 'm', kidId: 'a', at: new Date(now).toISOString(), name: 'X', updatedAt: new Date(now).toISOString() }], deleted: { old: '2000-01-01T00:00:00Z', fresh: new Date(now).toISOString() } };
    const p = buildQuickPayload(st, { now });
    expect(Object.keys(p.deleted)).toEqual(['fresh']);
    const { data, tooLarge } = await encodeQr(p, 'passphrase1');
    expect(tooLarge).toBe(false);
    expect(syncFromHash('#sync=' + data)).toBe(data);
    expect(syncFromHash('#card--x')).toBeNull();
    const back = await decodeQr(data, 'passphrase1');
    expect(back.meds[0].id).toBe('m');
    await expect(decodeQr(data, 'badbadbad')).rejects.toThrow('bad-pass');
  });
  it('QR size limit and meds-only fallback', async () => {
    const now = Date.now(), at = new Date(now).toISOString();
    const big = { kids: state.kids, deleted: {}, meds: [], growth: Array.from({ length: 400 }, (_, i) => ({ id: 'gg' + i + Math.random().toString(36).slice(2), kidId: 'a', date: '2025-02-01', weight: 4 + Math.random(), updatedAt: at })) };
    const full = await encodeQr(buildQuickPayload(big, { now }), 'passphrase1');
    expect(full.tooLarge).toBe(true);
    expect(full.length).toBeGreaterThan(QR_MAX_CHARS);
    const medsOnly = await encodeQr(buildQuickPayload(big, { now, medsOnly: true }), 'passphrase1');
    expect(medsOnly.tooLarge).toBe(false);
  });
});

import { describe as describeFile, maskValue } from '../src/components/ImportCsv.jsx';
import { it as it2, expect as expect2 } from 'vitest';
it2('struttura del file senza dati', () => {
  expect2(maskValue('Maria 09/11/2026 8,5')).toBe('aaaaa 99/99/9999 9,9');
  const out = describeFile([{ name: 'Growth', rows: [['Date', 'Weight'], ['2026-11-09', '8.5'], ['2026-11-10', '']] }]);
  expect2(out).toContain('Foglio "Growth" (2 righe)');
  expect2(out).toContain('- Date: 9999-99-99');
  expect2(out).not.toContain('8.5');
});

describe('twins and xlsx dates', () => {
  it('twins created separately are not collapsed', () => {
    const local = { kids: [{ id: 'a', birth: '2025-01-01', name: 'Mia' }, { id: 'b', birth: '2025-01-01', name: 'Leo' }], growth: [], meds: [] };
    const remote = { kids: [{ id: 'x', birth: '2025-01-01', name: 'Sara' }, { id: 'y', birth: '2025-01-01' }], growth: [], meds: [] };
    const m = mergeData(local, remote);
    expect(m.kids).toHaveLength(4);
    expect(m.stats.addedKids).toBe(2);
  });
  it('names in conflict on a single birth match are added as new', () => {
    const m = mergeData({ kids: [{ id: 'a', birth: '2025-01-01', name: 'Mia' }] }, { kids: [{ id: 'x', birth: '2025-01-01', name: 'Leo' }] });
    expect(m.kids.map((k) => k.id)).toEqual(['a', 'x']);
  });
  it('single birth match with compatible names still merges', () => {
    const m = mergeData({ kids: [{ id: 'a', birth: '2025-01-01' }] }, { kids: [{ id: 'x', birth: '2025-01-01', name: 'Mia' }], growth: [{ id: 'g', kidId: 'x', date: '2025-02-01', weight: 4 }] });
    expect(m.kids).toEqual([{ id: 'a', birth: '2025-01-01', name: 'Mia' }]);
    expect(m.growth[0].kidId).toBe('a');
  });
  it('xlsxCell formats Dates with local getters', () => {
    expect(xlsxCell(new Date(2025, 2, 4))).toBe('2025-03-04');
    expect(xlsxCell(new Date(2025, 2, 4, 13, 5))).toBe('2025-03-04 13:05');
    expect(xlsxCell(null)).toBe('');
    expect(xlsxCell(7)).toBe('7');
  });
});

describe('mergeData gemelli', () => {
  const tw = (id, name) => ({ id, name, birth: '2025-01-01' });
  it('gemelli remoti senza nome su telefono vuoto -> 2 bimbi', () => {
    const m = mergeData({ kids: [] }, { kids: [tw('a', ''), tw('b', '')] });
    expect(m.kids).toHaveLength(2);
  });
  it('gemelli con nome, id diversi -> abbinati per nome', () => {
    const m = mergeData({ kids: [tw('x', 'Anna'), tw('y', 'Bruno')] }, { kids: [tw('b', ' bruno '), tw('a', 'ANNA')] });
    expect(m.kids).toHaveLength(2);
    expect(m.stats.addedKids).toBe(0);
  });
  it('id identico vince su remoto con id diverso e stessa data', () => {
    const m = mergeData({ kids: [tw('x', '')] }, { kids: [tw('z', ''), tw('x', '')] });
    expect(m.kids).toHaveLength(2);
    expect(m.stats.addedKids).toBe(1);
  });
});

describe('eliminazione bimbo: lapide + cascata', () => {
  const T0 = '2025-02-01T10:00:00Z', DEL = '2025-03-01T10:00:00Z';
  const base = {
    kids: [{ id: 'a', birth: '2025-01-01', name: 'Mia' }, { id: 'b', birth: '2023-01-01', name: 'Leo' }],
    growth: [{ id: 'g1', kidId: 'a', date: '2025-02-01', updatedAt: T0 }, { id: 'g2', kidId: 'b', date: '2025-02-01', updatedAt: T0 }],
    meds: [{ id: 'm1', kidId: 'a', at: T0, updatedAt: T0 }], medPlans: [{ id: 'a:p', kidId: 'a', updatedAt: T0 }],
    milestones: [{ id: 'a:x', kidId: 'a', updatedAt: T0 }], temps: [{ id: 't1', kidId: 'a', updatedAt: T0 }], deleted: {}
  };
  const A = { ...base, ...removeKidsCascade(base, [base.kids[1]], DEL) };
  it('cascade removes kid data and tombstones every record', () => {
    expect(A.kids.map((k) => k.id)).toEqual(['b']);
    expect(A.growth.map((g) => g.id)).toEqual(['g2']);
    expect([A.meds, A.medPlans, A.milestones, A.temps].every((l) => l.length === 0)).toBe(true);
    expect(Object.keys(A.deleted).sort()).toEqual(['a', 'a:p', 'a:x', 'g1', 'm1', 't1']);
  });
  it('both sides of the merge lose the kid and its data', () => {
    const onA = mergeData(A, base);
    expect(onA.kids.map((k) => k.id)).toEqual(['b']);
    expect(onA.growth.map((g) => g.id)).toEqual(['g2']);
    expect(onA.meds.length + onA.temps.length + onA.milestones.length + onA.medPlans.length).toBe(0);
    const onB = mergeData(base, A);
    expect(onB.kids.map((k) => k.id)).toEqual(['b']);
    expect(onB.growth.map((g) => g.id)).toEqual(['g2']);
    expect(onB.meds.length + onB.temps.length + onB.milestones.length + onB.medPlans.length).toBe(0);
  });
  it('remote kid matched by birth date to a locally deleted kid is dropped with its records', () => {
    const R = { kids: [{ id: 'zz', birth: '2025-01-01', name: 'Mia' }], growth: [{ id: 'g9', kidId: 'zz', date: '2025-02-10' }], meds: [] };
    const m = mergeData({ ...base, deleted: A.deleted }, R);
    expect(m.kids.map((k) => k.id)).toEqual(['b']);
    expect(m.growth.map((g) => g.id)).toEqual(['g2']);
  });
  it('tombstone travels in the quick payload', () => {
    const q = buildQuickPayload(A, { now: Date.parse('2025-03-01T12:00:00Z') });
    expect(q.deleted.a).toBe(DEL);
    expect(mergeData(base, q).kids.map((k) => k.id)).toEqual(['b']);
  });
  it('kid recreated with same birth date after deletion stays', () => {
    const re = { ...A, kids: [...A.kids, { id: 'new', birth: '2025-01-01', name: 'Mia' }], growth: [...A.growth, { id: 'g5', kidId: 'new', date: '2025-04-01', updatedAt: '2025-04-01T00:00:00Z' }] };
    const m = mergeData(re, base);
    expect(m.kids.map((k) => k.id).sort()).toEqual(['b', 'new']);
    expect(m.growth.map((g) => g.id).sort()).toEqual(['g2', 'g5']);
  });
});

describe('bimbo in arrivo nella sincronizzazione', () => {
  const EMPTY = { kids: [], growth: [], meds: [], medPlans: [], milestones: [], temps: [], vaccines: [] };
  it('due bimbi in arrivo non si uniscono; expecting viaggia; la nascita arriva dall\'altro telefono', () => {
    const local = { ...EMPTY, kids: [{ id: 'a', birth: '', expecting: true, name: '' }] };
    const r = mergeData(local, { ...EMPTY, kids: [{ id: 'b', birth: '', expecting: true, name: '' }] });
    expect(r.kids.map((k) => k.id).sort()).toEqual(['a', 'b']);
    expect(r.kids.every((k) => k.expecting)).toBe(true);
    const r2 = mergeData(local, { ...EMPTY, kids: [{ id: 'a', birth: '2026-12-01', name: '' }] });
    expect(r2.kids).toHaveLength(1);
    expect(r2.kids[0].birth).toBe('2026-12-01');
    expect(r2.kids[0].expecting).toBeUndefined();
  });
});
