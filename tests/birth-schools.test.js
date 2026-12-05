import { describe, it, expect } from 'vitest';
import CK from '../content/checklist.json';
import { addDays, addMonths, dueDates, itemVisible, itemNotes, visiblePhases, setDone, isDone, mergeChecklist, progress, kidMonths } from '../src/lib/checklist.js';
import { levelsForAge, enrollmentLevels, listPlaces, mapsUrl, noteId, noteEmpty, cleanNote, compareRows, schoolInChiaroUrl } from '../src/lib/schools.js';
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
    const kid = { ...empoli, expecting: true, checklist: setDone({}, 'spid', true, '2026-12-04') };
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
    expect(listPlaces({ nidi, schools }, { origin: o, levels: ['infanzia'], gestione: 'pubblica' }).map((x) => x.id)).toEqual(['S1', 'S3']);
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

describe('pratiche per età (months)', () => {
  const ids = (kid, today) => visiblePhases(CK.phases, kid, { today }).flatMap((p) => p.items.map((i) => i.id));
  const T = '2026-12-05';
  const bornAgo = (days) => { const d = new Date(2026, 11, 5 - days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  it('in arrivo: fase prima e nascita, non casa/inps', () => {
    const v = ids({ expecting: true }, T);
    expect(v).toContain('antiabbandono'); expect(v).toContain('attestazione'); expect(v).toContain('maternita');
    expect(v).not.toContain('isee'); expect(v).not.toContain('cf-ae');
    expect(kidMonths({ expecting: true }, T)).toBe(-1);
  });
  it('0,5 mesi: nascita e casa; della fase prima restano le voci ancora utili', () => {
    const v = ids({ birth: bornAgo(15) }, T);
    expect(v).toContain('attestazione'); expect(v).toContain('cf-ae'); expect(v).toContain('paternita-uso'); expect(v).toContain('bonus-nati');
    expect(v).toContain('antiabbandono'); expect(v).toContain('maternita'); expect(v).toContain('spid'); expect(v).toContain('vrs');
  });
  it('2 mesi: casa sì, nascita no (>1 mese)', () => {
    const v = ids({ birth: bornAgo(61) }, T);
    expect(v).toContain('cf-ae'); expect(v).not.toContain('attestazione'); expect(v).toContain('rette-nido');
  });
  it('24 mesi: solo le voci adatte', () => {
    const v = ids({ birth: '2024-12-05' }, T);
    expect(v.sort()).toEqual(['antiabbandono', 'assegno', 'bonus-nido', 'cie', 'isee', 'parentale', 'rette-nido', 'stato-famiglia', 'spid', 'pediatra'].sort());
    const emp = ids({ birth: '2024-12-05', region: '09', istat: '048014' }, T);
    expect(emp).toContain('domanda-nido-empoli'); expect(emp).toContain('nidi-gratis'); expect(emp).not.toContain('cf-ae');
  });
  it('senza data e non in arrivo: nessuna voce; progress conta solo le visibili', () => {
    expect(ids({}, T)).toEqual([]);
    expect(progress(CK.phases, {}, T).total).toBe(0);
    const k = { birth: '2024-12-05', checklist: setDone({}, 'isee', true, T) };
    const pr = progress(CK.phases, k, T);
    expect(pr).toEqual({ done: 1, total: 10 });
    expect(progress(CK.phases, { checklist: setDone({}, 'spid', true, T) }, T).done).toBe(0);
  });
  it('months validi in checklist.json', () => {
    for (const p of CK.phases) {
      expect(p.months).toHaveLength(2); expect(p.months[0]).toBeLessThanOrEqual(p.months[1]);
      for (const i of p.items) if (i.months) expect(i.months[0]).toBeLessThanOrEqual(i.months[1]);
    }
  });
});

describe('fascia proposta per le iscrizioni', () => {
  it('anno scolastico di riferimento e fasce', () => {
    expect(enrollmentLevels({ birth: '2024-12-05' }, '2026-12-05')).toEqual({ year: 2027, levels: ['infanzia'], reason: 'infanzia' });
    expect(enrollmentLevels({ birth: '2025-03-10' }, '2026-12-05')).toEqual({ year: 2027, levels: ['nido', 'infanzia'], reason: 'early' });
    expect(enrollmentLevels({ birth: '2025-06-01' }, '2026-12-05').levels).toEqual(['nido']);
    expect(enrollmentLevels({ expecting: true }, '2026-12-05').levels).toEqual(['nido']);
    expect(enrollmentLevels({ birth: '2024-12-05' }, '2027-05-02').year).toBe(2028);
    expect(enrollmentLevels({}, '2026-12-05').reason).toBe('unknown');
    expect(enrollmentLevels({ birth: '2021-06-01' }, '2026-12-05').reason).toBe('over');
  });
});

describe('ordine: posizione propria prima', () => {
  const items = [
    { id: 'c', level: 'nido', geo: 'comune', lat: 43.0, lon: 11.0 },
    { id: 'far', level: 'nido', geo: 'osm', lat: 43.5, lon: 11.0 },
    { id: 'near', level: 'nido', geo: 'edificio', lat: 43.1, lon: 11.0 },
    { id: 'none', level: 'nido', lat: null, lon: null }
  ];
  const o = { lat: 43.0, lon: 11.0 };
  it('default: precise per distanza, poi centro comune, poi senza coordinate', () => {
    expect(listPlaces({ nidi: items }, { origin: o }).map((x) => x.id)).toEqual(['near', 'far', 'c', 'none']);
  });
  it('preciseFirst false: solo distanza', () => {
    expect(listPlaces({ nidi: items }, { origin: o, preciseFirst: false }).map((x) => x.id)).toEqual(['c', 'near', 'far', 'none']);
  });
});

import { ownership } from '../src/lib/places.js';
describe('gestione unificata', () => {
  it('pubblica, paritaria/convenzionata, privata', () => {
    expect(ownership({ level: 'infanzia', gestione: 'statale' })).toBe('pubblica');
    expect(ownership({ level: 'infanzia', gestione: 'comunale' })).toBe('pubblica');
    expect(ownership({ level: 'infanzia', gestione: 'paritaria' })).toBe('paritaria');
    expect(ownership({ level: 'nido', natura: 'pubblico' })).toBe('pubblica');
    expect(ownership({ level: 'nido', natura: 'convenzionato' })).toBe('paritaria');
    expect(ownership({ level: 'nido', natura: 'privato' })).toBe('privata');
    expect(ownership({ level: 'nido', natura: null })).toBe(null);
  });
});
