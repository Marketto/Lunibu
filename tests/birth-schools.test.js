import { describe, it, expect } from 'vitest';
import CK from '../content/checklist.json';
import { addDays, addMonths, dueDates, itemVisible, itemNotes, visiblePhases, setDone, isDone, mergeChecklist, progress } from '../src/lib/checklist.js';
import { levelsForAge, listPlaces, mapsUrl, noteId, noteEmpty, cleanNote, compareRows, schoolInChiaroUrl } from '../src/lib/schools.js';
import { mergeData } from '../src/lib/sync.js';

const all = CK.phases.flatMap((p) => p.items);
const find = (id) => all.find((i) => i.id === id);

describe('checklist: scadenze', () => {
  it('giorni e mesi dalla data di nascita (date locali, fine mese, bisestile)', () => {
    expect(addDays('2026-02-26', 3)).toBe('2026-03-01');
    expect(addDays('2026-12-30', 10)).toBe('2027-01-09');
    expect(addMonths('2026-08-31', 5)).toBe('2027-01-31');
    expect(addMonths('2026-10-31', 4)).toBe('2027-02-28');
    expect(addMonths('2027-10-31', 4)).toBe('2028-02-29');
  });
  it('due: dichiarazione (3 e 10 giorni), vaccini (60), paternità (5 mesi)', () => {
    expect(dueDates(find('dichiarazione'), '2026-11-10')).toEqual([{ label: 'hospital', date: '2026-11-13' }, { label: 'comune', date: '2026-11-20' }]);
    expect(dueDates(find('vaccini'), '2026-11-10')).toEqual([{ label: 'firstDose', date: '2027-01-09' }]);
    expect(dueDates(find('paternita-uso'), '2026-11-10')).toEqual([{ label: 'by', date: '2027-04-10' }]);
    expect(dueDates(find('dichiarazione'), '')).toEqual([]);
    expect(dueDates(find('spid'), '2026-11-10')).toEqual([]);
  });
});

describe('checklist: regione e comune', () => {
  const empoli = { region: '09', istat: '048014' };
  it('voci regions/comuni solo dove valgono', () => {
    expect(itemVisible(find('domanda-nido-empoli'), empoli)).toBe(true);
    expect(itemVisible(find('domanda-nido-empoli'), { region: '09', istat: '058091' })).toBe(false);
    expect(itemVisible(find('domanda-nido-empoli'), {})).toBe(false);
    expect(itemVisible(find('nidi-gratis'), empoli)).toBe(true);
    expect(itemVisible(find('nidi-gratis'), { region: '12', istat: '058091' })).toBe(false);
    expect(itemVisible(find('spid'), {})).toBe(true);
  });
  it('note region/local in base al comune', () => {
    const n = itemNotes(find('dichiarazione'), empoli);
    expect(n.local.it.n).toContain('Empoli');
    expect(n.region).toBeNull();
    expect(itemNotes(find('vrs'), empoli).region).toBeTruthy();
    expect(itemNotes(find('vrs'), empoli).local).toBeNull();
    expect(itemNotes(find('dichiarazione'), {})).toEqual({ region: null, local: null });
  });
  it('filtro da fare e avanzamento', () => {
    const kid = { ...empoli, checklist: setDone({}, 'spid', true, '2026-12-04') };
    const all0 = visiblePhases(CK.phases, kid).flatMap((p) => p.items.map((i) => i.id));
    const todo = visiblePhases(CK.phases, kid, { todoOnly: true }).flatMap((p) => p.items.map((i) => i.id));
    expect(all0).toContain('spid');
    expect(todo).not.toContain('spid');
    expect(todo.length).toBe(all0.length - 1);
    expect(progress(CK.phases, kid)).toEqual({ done: 1, total: all0.length });
  });
});

describe('spunte e sincronizzazione', () => {
  it('spunta, rimozione e unione per data più recente', () => {
    const a = setDone({}, 'x', true, '2026-12-01');
    expect(isDone(a, 'x')).toBe(true);
    const b = setDone(a, 'x', false, '2026-12-03');
    expect(isDone(b, 'x')).toBe(false);
    expect(isDone(mergeChecklist(a, b), 'x')).toBe(false);
    expect(isDone(mergeChecklist(b, a), 'x')).toBe(false);
    expect(isDone(mergeChecklist(b, setDone({}, 'x', true, '2026-12-05')), 'x')).toBe(true);
    expect(mergeChecklist({}, { y: 'spazzatura' })).toEqual({});
  });
  it('mergeData: spunte e comune del bimbo, note private con lapide', () => {
    const local = { kids: [{ id: 'a', birth: '2026-10-01', checklist: { x: '2026-12-01' } }], placeNotes: [{ id: 'pn:FIAA1', code: 'FIAA1', text: 'ok', updatedAt: '2026-12-01T10:00:00Z' }], deleted: {} };
    const remote = { kids: [{ id: 'a', birth: '2026-10-01', istat: '048014', region: '09', checklist: { x: 'x:2026-12-02', y: '2026-12-02' } }], placeNotes: [{ id: 'pn:FIAA2', code: 'FIAA2', text: 'b', updatedAt: '2026-12-02T10:00:00Z' }], deleted: {} };
    const m = mergeData(local, remote);
    expect(m.kids[0].istat).toBe('048014');
    expect(m.kids[0].checklist).toEqual({ x: 'x:2026-12-02', y: '2026-12-02' });
    expect(m.placeNotes.map((n) => n.id).sort()).toEqual(['pn:FIAA1', 'pn:FIAA2']);
    const m2 = mergeData(local, { kids: [], placeNotes: [], deleted: { 'pn:FIAA1': '2026-12-03T00:00:00Z' } });
    expect(m2.placeNotes).toEqual([]);
  });
});

describe('nidi e scuole', () => {
  const nidi = [{ id: 'N1', name: 'Nido A', gestione: 'statale', istat: '1', comune: 'A', lat: 43.7, lon: 10.9 }];
  const schools = [
    { id: 'S1', name: 'Rodari', level: 'infanzia', gestione: 'statale', istat: '1', comune: 'A', address: 'Via Roma 1', lat: 43.7, lon: 10.9 },
    { id: 'S2', name: 'Sacro Cuore', level: 'infanzia', gestione: 'paritaria', istat: '2', comune: 'B', lat: 43.9, lon: 11.0 },
    { id: 'S3', name: 'Senza coordinate', level: 'infanzia', gestione: 'statale', istat: '2', comune: 'B', lat: null, lon: null }
  ];
  it('fasce d\'età', () => {
    expect(levelsForAge(8)).toEqual(['nido']);
    expect(levelsForAge(30)).toEqual(['nido', 'infanzia']);
    expect(levelsForAge(48)).toEqual(['infanzia']);
    expect(levelsForAge(120)).toEqual(['infanzia']);
  });
  it('filtri e ordine per distanza', () => {
    const o = { lat: 43.95, lon: 11.0 };
    expect(listPlaces({ nidi, schools }, { origin: o }).map((x) => x.id)).toEqual(['S2', 'N1', 'S1', 'S3']);
    expect(listPlaces({ nidi, schools }, { origin: o, levels: ['infanzia'], gestione: 'statale' }).map((x) => x.id)).toEqual(['S1', 'S3']);
    expect(listPlaces({ nidi, schools }, { levels: ['infanzia'], istat: '2' })).toHaveLength(2);
    expect(listPlaces({ nidi, schools }, { text: 'rodari' }).map((x) => x.id)).toEqual(['S1']);
    expect(listPlaces({ nidi: [], schools }, { levels: ['nido'] })).toEqual([]);
  });
  it('link Google Maps, note e Scuola in chiaro', () => {
    expect(mapsUrl(schools[0])).toBe('https://www.google.com/maps/search/?api=1&query=Rodari+Via+Roma+1+A');
    expect(noteId('S1')).toBe('pn:S1');
    expect(noteEmpty({ text: ' ', visited: false })).toBe(true);
    expect(cleanNote('S1', { text: 'x', visited: true }).visited).toBe(true);
    expect(schoolInChiaroUrl('S1')).toBeNull();
  });
  it('confronto: una riga per campo, "non pubblicato" senza fonte', () => {
    const rows = compareRows([{ ...schools[0], src: 'mim-statali', geo: 'comune', km: 1 }, { ...schools[1], src: 'mim-paritarie', geo: 'comune' }], []);
    const hours = rows.find((r) => r.key === 'hours');
    expect(hours.values.every((v) => v.v === null && v.src === null)).toBe(true);
    expect(rows.find((r) => r.key === 'distance').values[1].v).toBeNull();
    expect(rows.find((r) => r.key === 'address').values[0].src).toBeTruthy();
  });
});
