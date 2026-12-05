import { describe, it, expect } from 'vitest';
import { listLuoghi, outOfAge, kidYears, luogoMapsUrl, hasAge, noteKey, CATS } from '../src/lib/luoghi.js';
import { noteId } from '../src/lib/schools.js';
import { PLACES_TEXT } from '../src/components/placesText.js';
import { STRINGS } from '../src/lib/i18n.js';

const it_ = (id, o = {}) => ({ id, cat: 'giochi', kind: 'playground', name: null, lat: 41.9, lon: 12.5, istat: '058091', ...o });
const origin = { lat: 41.9, lon: 12.5 };

describe('luoghi: età', () => {
  it('kidYears: anni compiuti; in arrivo o senza data → null', () => {
    const today = new Date(2026, 11, 5);
    expect(kidYears({ birth: '2022-06-01' }, today)).toBe(4);
    expect(kidYears({ birth: '2026-11-01' }, today)).toBe(0);
    expect(kidYears({ expecting: true }, today)).toBeNull();
    expect(kidYears(null, today)).toBeNull();
  });
  it('outOfAge: solo con dati d\'età; senza età resta', () => {
    expect(outOfAge(it_('n1', { minAge: 6 }), 4)).toBe(true);
    expect(outOfAge(it_('n1', { minAge: 3, maxAge: 12 }), 4)).toBe(false);
    expect(outOfAge(it_('n1', { maxAge: 3 }), 4)).toBe(true);
    expect(outOfAge(it_('n1'), 4)).toBe(false);
    expect(outOfAge(it_('n1', { minAge: 6 }), null)).toBe(false);
    expect(hasAge(it_('n1'))).toBe(false); expect(hasAge(it_('n1', { maxAge: 0 }))).toBe(true);
  });
});

describe('luoghi: elenco', () => {
  const items = [
    it_('n1', { name: 'Vicino', lat: 41.901 }), it_('n2', { name: 'Lontano', lat: 42.5 }),
    it_('n3', { cat: 'cultura', kind: 'museum', name: 'Museo X', lat: 41.91, minAge: 8 }),
    it_('n4', { istat: '012345', name: 'Altrove', lat: 41.9005 }),
    it_('n5', { cat: 'sport', kind: 'swimming_pool', lat: 41.902, minAge: 2, maxAge: 10 }),
  ];
  it('ordine per distanza, filtri categoria e comune', () => {
    expect(listLuoghi(items, { origin, showAll: true }).list.map((x) => x.id)).toEqual(['n4', 'n1', 'n5', 'n3', 'n2']);
    expect(listLuoghi(items, { origin, cat: 'sport', showAll: true }).list.map((x) => x.id)).toEqual(['n5']);
    expect(listLuoghi(items, { origin, istat: '058091', showAll: true }).list.map((x) => x.id)).toEqual(['n1', 'n5', 'n3', 'n2']);
    expect(listLuoghi(items, { origin, showAll: true }).list[0].km).toBeLessThan(0.1);
  });
  it('età del bimbo: nasconde i fuori età e li conta; interruttore li mostra', () => {
    const r = listLuoghi(items, { origin, years: 4, istat: '058091' });
    expect(r.list.map((x) => x.id)).toEqual(['n1', 'n5', 'n2']); expect(r.hiddenByAge).toBe(1);
    expect(listLuoghi(items, { origin, years: 4, istat: '058091', showAll: true }).list).toHaveLength(4);
    expect(listLuoghi(items, { origin, years: null, istat: '058091' }).hiddenByAge).toBe(0);
  });
  it('testo: nome, tipo localizzato e comune', () => {
    const label = (x) => `${x.name || ''} ${x.kind === 'museum' ? 'Museo' : 'Parco giochi'}`;
    const comuneName = (i) => (i === '012345' ? 'Frascati' : 'Roma');
    expect(listLuoghi(items, { origin, text: 'museo', label, comuneName, showAll: true }).list.map((x) => x.id)).toEqual(['n3']);
    expect(listLuoghi(items, { origin, text: 'frascati', label, comuneName, showAll: true }).list.map((x) => x.id)).toEqual(['n4']);
    expect(listLuoghi(items, { origin, text: 'parco giochi vicino', label, comuneName, showAll: true }).list.map((x) => x.id)).toEqual(['n1']);
  });
  it('senza origine: nessuna distanza', () => { expect(listLuoghi(items, { showAll: true }).list.every((x) => x.km === null)).toBe(true); });
});

describe('luoghi: link e note', () => {
  it('Google Maps: nome + comune, senza nome le coordinate', () => {
    expect(luogoMapsUrl({ name: 'Villa Ada', lat: 1, lon: 2 }, 'Roma')).toBe('https://www.google.com/maps/search/?api=1&query=Villa+Ada+Roma');
    expect(luogoMapsUrl({ name: null, lat: 41.90123, lon: 12.5 }, 'Roma')).toBe('https://www.google.com/maps/search/?api=1&query=41.90123,12.5');
  });
  it('nota privata con id pl:<id> (collezione placeNotes esistente)', () => {
    expect(noteKey('n123')).toBe('pl:n123'); expect(noteId(noteKey('w9'))).toBe('pn:pl:w9');
  });
});

describe('luoghi: testi IT/RU/EN', () => {
  it('stesse chiavi nelle tre lingue, nessun testo vuoto', () => {
    const shape = (o) => Object.keys(o).sort().map((k) => (o[k] && typeof o[k] === 'object' ? `${k}{${shape(o[k])}}` : k)).join(',');
    expect(shape(PLACES_TEXT.ru)).toBe(shape(PLACES_TEXT.it)); expect(shape(PLACES_TEXT.en)).toBe(shape(PLACES_TEXT.it));
    for (const l of ['it', 'ru', 'en']) {
      for (const c of ['all', ...CATS]) expect(PLACES_TEXT[l].cats[c], `${l} ${c}`).toBeTruthy();
      expect(PLACES_TEXT[l].ageFrom(3)).toContain('3'); expect(PLACES_TEXT[l].ageTo(12)).toContain('12');
      expect(STRINGS[l].navPlaces).toBeTruthy();
    }
    expect(STRINGS.it.navPlaces).toBe('Luoghi'); expect(STRINGS.ru.navPlaces).toBe('Места'); expect(STRINGS.en.navPlaces).toBe('Places');
    expect(PLACES_TEXT.it.ageFrom(5.5)).toBe('dai 5,5 anni');
  });
});
