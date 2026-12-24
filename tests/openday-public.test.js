import { describe, it, expect } from 'vitest';
import { eventsByStructure, openDayLinks, documentLinks, crawlPublic, PUBLIC_SOURCES } from '../scripts/openday/public.mjs';

const TODAY = '2026-12-24';
const ents = [
  { id: 'S1', name: 'SCUOLA DELL\'INFANZIA GABBIANELLA AL PORTO', comune: 'Roma' },
  { id: 'S2', name: 'IL GIARDINO DI SARA', comune: 'Roma' },
  { id: 'N1', name: 'NIDO ARCOBALENO', comune: 'Roma' }
];

describe('open day dagli elenchi degli enti', () => {
  it('abbina ogni riga con data alla struttura nominata più vicina sopra', () => {
    const lines = [
      'MUNICIPIO X – OPEN DAY SCUOLE DELL\'INFANZIA CAPITOLINE A.S. 2027/2028',
      'Scuola dell\'Infanzia Gabbianella al Porto',
      'Via Domenico Baffico 159',
      '12 gennaio 2027 ore 16:30 - 18:00',
      'Il giardino di Sara – Via Carlo Del Greco',
      '14/01/2027 dalle 9:30 alle 11:00 e 20/01/2027',
      'Ufficio Scuola: per informazioni tel. 06 69610 – aggiornato il 10/12/2026'
    ];
    const r = eventsByStructure(lines, ents, { today: TODAY, url: 'https://x/a.pdf' });
    expect(r.S1[0].dates).toEqual(['2027-01-12']);
    expect(r.S1[0].times).toEqual(expect.arrayContaining(['16:30']));
    expect(r.S2[0].dates).toEqual(['2027-01-14', '2027-01-20']);
    expect(r.N1).toBeUndefined();
  });
  it('trova i link agli avvisi e i PDF allegati', () => {
    const html = '<a href="/web/it/informazione-di-servizio.page?contentId=IDS1&amp;x=1">Open Day Scuole dell&#39;Infanzia Capitoline - a.s. 2027/2028</a><a href="/altro">Graduatorie</a>';
    expect(openDayLinks(html, 'https://www.comune.roma.it/web/it/informazioni-di-servizio.page')).toEqual([{ url: 'https://www.comune.roma.it/web/it/informazione-di-servizio.page?contentId=IDS1&x=1', text: "Open Day Scuole dell'Infanzia Capitoline - a.s. 2027/2028" }]);
    expect(documentLinks('<a href="/web-resources/cms/documents/Open_Day_MunX.pdf">PDF</a><a href="/x.html">x</a>', 'https://www.comune.roma.it/a')).toEqual(['https://www.comune.roma.it/web-resources/cms/documents/Open_Day_MunX.pdf']);
  });
  it('Roma Capitale: 15 Municipi × infanzia e nidi; solo strutture comunali e nidi di Roma', () => {
    const roma = PUBLIC_SOURCES.find((x) => x.id === 'roma-capitale');
    expect(roma.lists).toHaveLength(30);
    expect(roma.lists.some((l) => l.url.includes('mun=municipio_x&tem=scuola_dellinfanzia'))).toBe(true);
    const region = { schools: [{ id: 'A', name: 'X', istat: '058091', gestione: 'comunale' }, { id: 'B', name: 'Y', istat: '058091', gestione: 'statale' }, { id: 'C', name: 'Z', istat: '058032', gestione: 'comunale' }], nidi: [{ id: 'N', name: 'W', istat: '058091' }] };
    expect(roma.entities(region).map((e) => e.id)).toEqual(['A', 'N']);
  });
  it('percorso completo con risposte simulate: evento ufficiale dell\'ente', async () => {
    const enc = (s) => Buffer.from(s);
    const get = async (url) => {
      if (url.includes('mun=municipio_x&tem=scuola_dellinfanzia')) return { ok: true, url, buf: enc('<a href="/web/it/informazione-di-servizio.page?contentId=IDS9">Open Day Scuole dell\'Infanzia Capitoline</a>') };
      if (url.includes('contentId=IDS9')) return { ok: true, url, buf: enc('<p>Calendario</p><a href="/web-resources/cms/documents/od.pdf">Calendario</a>') };
      if (url.endsWith('od.pdf')) return { ok: true, url, buf: enc('pdf') };
      return { ok: true, url, buf: enc('<p>niente</p>') };
    };
    const pdfLines = async () => ['GABBIANELLA AL PORTO', 'sabato 16 gennaio 2027 ore 10:00'];
    const region = { schools: [{ id: 'S1', name: 'GABBIANELLA AL PORTO', comune: 'Roma', istat: '058091', gestione: 'comunale' }], nidi: [] };
    const r = await crawlPublic(region, { code: '12', today: TODAY, get, pdfLines });
    expect(r.items.S1[0]).toMatchObject({ dates: ['2027-01-16'], source: 'ente', ente: 'Roma Capitale', official: true, url: 'https://www.comune.roma.it/web-resources/cms/documents/od.pdf' });
    expect(r.report.pdfs).toBe(1);
  });
  it('sito irraggiungibile: dopo 3 errori di fila la fonte si salta', async () => {
    let n = 0;
    const get = async () => { n++; throw Object.assign(new Error('fetch failed'), { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } }); };
    const region = { schools: [{ id: 'S1', name: 'GABBIANELLA', comune: 'Roma', istat: '058091', gestione: 'comunale' }], nidi: [] };
    const r = await crawlPublic(region, { code: '12', today: TODAY, get, pdfLines: async () => [] });
    expect(n).toBe(3);
    expect(r.report.errors.at(-1)).toMatch(/non raggiungibile/);
  });
});
