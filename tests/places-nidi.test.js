import { describe, it, expect } from 'vitest';
import { pickPdfLink, parseLazioPages, splitMunicipio, buildLazioNidi, region as lazRegion, nidiNote as lazNote } from '../scripts/places/nidi/lazio.mjs';
import { parseMilanoCsv, pickCkanCsv, titleCase, region as milRegion, nidiNote as milNote } from '../scripts/places/nidi/milano.mjs';
import { nameKey } from '../scripts/places/lib.mjs';

const comuni = [
  { istat: '058091', name: 'Roma', prov: 'RM', regCode: '12', lat: 41.89, lon: 12.49 },
  { istat: '058032', name: 'Civitavecchia', prov: 'RM', regCode: '12', lat: 42.09, lon: 11.79 },
  { istat: '056059', name: 'Viterbo', prov: 'VT', regCode: '12', lat: 42.42, lon: 12.1 },
  { istat: '015146', name: 'Milano', prov: 'MI', regCode: '03', lat: 45.46, lon: 9.19 },
];
const ctx = { comuni, comuneByIstat: new Map(comuni.map((c) => [c.istat, c])), nameKey, log: { log() {}, warn() {} } };

// una riga della tabella del PDF: [testo, x] per colonna, ordinata y
const X = [40, 72, 110, 167, 192, 215, 255, 311, 351, 529, 634, 651, 768, 790];
const row = (y, cells) => cells.flatMap((t, i) => (t === null ? [] : [{ s: t, x: X[i], y }]));
const header = [{ s: 'Numero', x: 29, y: 549 }, { s: 'Denominazione', x: 414, y: 544 }, { s: 'Elenco Servizi Educativi per l\'Infanzia Accreditati', x: 310, y: 573 }];

describe('nidi Lazio', () => {
  it('sceglie il PDF più recente tra i link della pagina', () => {
    const html = `<a href="/sites/default/files/2024-08/opuscolo-link-utili-ets.pdf">x</a>
      <a href="/sites/default/files/2026-10/Elenco-Servizi-Educativi-Accreditati-12-10-26.pdf">vecchio</a>
      <a href="/sites/default/files/2026-11/Elenco-Servizi-Educativi-Accreditati-16-11-26.pdf">nuovo</a>
      <a href="https://regione.lazio.it/sites/default/files/2026-04/A-Comune-new.pdf ">altro</a>`;
    const l = pickPdfLink(html);
    expect(l.url).toBe('https://regione.lazio.it/sites/default/files/2026-11/Elenco-Servizi-Educativi-Accreditati-16-11-26.pdf');
    expect(l.iso).toBe('2026-11-16');
    expect(pickPdfLink('<a href="/a.pdf">x</a>')).toBeNull();
  });
  it('ricostruisce le colonne dalla posizione del testo (anche celle su più righe e colonne fuse)', () => {
    const page = [
      ...header,
      ...row(527, ['AR0001', '03/07/28', '17794', 'Nido', '45', 'Pubblica', 'Comunale', 'Diretta', 'IL GIARDINO DI GINEVRA', 'CIVITAVECCHIA', 'RM', 'Via Lombardia snc', '73', '12/09/23']),
      // scadenza e codice nello stesso blocco di testo, due codici, nome su due righe centrate attorno alla riga del codice
      ...row(507, ['AR0124', '27/02/29 16823', null, 'Sezione', '28', 'Privata', 'Privata', null, 'LE PRIMULE', 'MUNICIPIO ROMA X', 'RM', 'VIA ROVOLON,17', '79', '03/01/23']),
      { s: 'primavera', x: 167, y: 502 }, { s: 'SRL L¿ISOLA', x: 351, y: 502 },
      ...row(487, ['ARMN14083', '31/07/28', '16692 16631', 'Micronido', '12', 'Privata Az.le privato', 'Privata', null, 'Piccoli', 'VITERBO', 'VT', 'via Roma 1', '80', '03/01/23']),
      { s: 'NB: dati provvisori estrapolati dal SIRSE.', x: 29, y: 20 }, { s: 'AR9999', x: 40, y: 10 },
    ];
    const rows = parseLazioPages([page, page]);
    expect(rows).toHaveLength(6); // piè di pagina escluso
    expect(rows[0]).toMatchObject({ accred: 'AR0001', scadenza: '2028-07-03', codStrut: '17794', tipo: 'Nido', posti: 45, natura: 'pubblico', gestione: 'Diretta', name: 'IL GIARDINO DI GINEVRA', comune: 'CIVITAVECCHIA', prov: 'RM', address: 'Via Lombardia snc' });
    expect(rows[1]).toMatchObject({ accred: 'AR0124', scadenza: '2029-02-27', codStrut: '16823', tipo: 'Sezione primavera', natura: 'privato', name: 'LE PRIMULE SRL L\'ISOLA' });
    expect(rows[2]).toMatchObject({ accred: 'ARMN14083', codStrut: '16692', natura: 'privato', tipo: 'Micronido' });
  });
  it('Municipi di Roma → Roma 058091 con campo municipio; id e centroide del comune', () => {
    expect(splitMunicipio('MUNICIPIO ROMA XIV')).toEqual({ name: 'Roma', municipio: 'XIV' });
    expect(splitMunicipio('VITERBO')).toEqual({ name: 'VITERBO', municipio: null });
    const rows = [
      { accred: 'AR0001', scadenza: null, codStrut: '17794', tipo: 'Nido', posti: 45, natura: 'pubblico', name: 'A', comune: 'CIVITAVECCHIA', prov: 'RM', address: 'Via X' },
      { accred: 'AR0124', scadenza: null, codStrut: '100', tipo: 'Nido', posti: 28, natura: 'privato', name: 'B', comune: 'MUNICIPIO ROMA X', prov: 'RM', address: 'Via Y' },
      { accred: 'AR0125', scadenza: null, codStrut: '100', tipo: 'Nido', posti: 20, natura: 'privato', name: 'C', comune: 'Viterbo', prov: 'VT', address: 'Via Z' }, // codice duplicato → usa il numero di accreditamento
      { accred: 'AR0126', scadenza: null, codStrut: null, tipo: 'Nido', posti: 20, natura: 'privato', name: 'D', comune: 'Sconosciuto', prov: 'RM', address: 'Via W' },
    ];
    const { nidi, unmatched } = buildLazioNidi(rows, ctx);
    expect(unmatched).toEqual(['Sconosciuto']);
    expect(nidi.map((n) => n.id)).toEqual(['LAZ-17794', 'LAZ-100', 'LAZ-AR0125']);
    expect(nidi[1]).toMatchObject({ istat: '058091', comune: 'Roma', municipio: 'X', lat: 41.89, lon: 12.49, geo: 'comune', src: 'LAZIO-ACCR', note: 'solo servizi accreditati' });
  });
  it('regione e nota in tre lingue', () => {
    expect(lazRegion).toBe('12');
    expect(Object.keys(lazNote)).toEqual(['it', 'ru', 'en']);
    expect(milRegion).toBe('03');
    expect(Object.keys(milNote)).toEqual(['it', 'ru', 'en']);
  });
});

describe('nidi Milano', () => {
  const H = 'CODANNOSCOLASTICO;NOMINATIVO;CLASSEETA;GRADO;TIPO_STRUTTURA;FLAGPARITARIA;TIPO_VIA;INDIRIZZO;NUMEROCIVICO;NOME_LUNGO;DS_DESCRIZIONEBREVE;TIPOSEDE;EMAIL;FAX;TELEFONO;CODUNITAEDUCATIVA;CAP;ID_NIL;NIL;MUNICIPIO;LONG_WGS84;LAT_WGS84;Location';
  const line = (anno, nome, grado, tipo, via, civ, email, tel, mun, lon, lat) =>
    [anno, nome, 'Lattanti', grado, tipo, '', 'VIA', via, civ, '', '', '', email, '', tel, '1', '20137', '1', 'X', mun, lon, lat, ''].join(';');
  const csv = [H,
    line('1718', 'Rainbow', 'Nido d\'infanzia', 'Comunale', 'DEL TURCHINO', '6', '', '', '4', '9.2253', '45.4512'),
    line('1819', 'Rainbow', 'Nido d\'infanzia', 'Privato convenzionato', 'DEL TURCHINO', '6', 'a@Example.it', 'Tel. 02/1', '4', '9.2253', '45.4512'),
    line('1819', 'Rainbow Due', 'Nido d\'infanzia', 'Privato', 'DEL TURCHINO', '6', '', '', '4', '9,2254', '45,4513'),
    line('1819', 'Senza coordinate', 'Nido d\'infanzia', 'Comunale accreditato', 'ROMA', '1', '', '', '1', '', ''),
    line('1819', 'Coordinate sbagliate', 'Nido d\'infanzia', 'Comunale', 'PO', '2', '', '', '1', '0', '0'),
    line('1819', 'Scuola', 'Scuola dell\'infanzia', 'Comunale', 'PO', '3', '', '', '1', '9.2', '45.4'),
  ].join('\n');
  it('filtra i nidi, unisce gli anni (più recente per indirizzo), converte coordinate e campi', () => {
    const n = parseMilanoCsv(csv, ctx);
    expect(n.map((x) => x.name)).toEqual(['Rainbow', 'Rainbow Due', 'Senza coordinate', 'Coordinate sbagliate']);
    expect(n[0]).toMatchObject({ gestione: 'Privato convenzionato', natura: 'privato', address: 'Via del Turchino 6', istat: '015146', comune: 'Milano', municipio: '4', email: 'a@example.it', tel: 'Tel. 02/1', lat: 45.4512, lon: 9.2253, geo: 'edificio', src: 'MILANO-DS47', cap: '20137' });
    expect(n[1]).toMatchObject({ lat: 45.4513, lon: 9.2254, geo: 'edificio' });
    expect(n[2]).toMatchObject({ natura: 'pubblico', lat: 45.46, lon: 9.19, geo: 'comune' }); // centroide del comune
    expect(n[3].geo).toBe('comune');
    expect(new Set(n.map((x) => x.id)).size).toBe(n.length);
  });
  it('errore se mancano le colonne attese', () => {
    expect(() => parseMilanoCsv('A;B\n1;2', ctx)).toThrow(/colonne/);
  });
  it('titleCase e scelta della risorsa CKAN più recente', () => {
    expect(titleCase('VIA SAN MAMETE 13')).toBe('Via San Mamete 13');
    expect(titleCase('DEL TURCHINO')).toBe('Del Turchino');
    const json = { result: { results: [{ title: 'T', name: 'n', resources: [
      { format: 'CSV', name: 'ds47_nidi_infanzia.csv', url: 'https://x/old.csv', last_modified: '2021-04-12' },
      { format: 'CSV', name: 'ds47_nidi_infanzia_2026.csv', url: 'https://x/new.csv', last_modified: '2026-05-08' },
      { format: 'JSON', name: 'ds47_nidi.json', url: 'https://x/a.json', last_modified: '2027-01-01' },
      { format: 'CSV', name: 'altro.csv', url: 'https://x/altro.csv', last_modified: '2027-01-01' }] }] } };
    expect(pickCkanCsv(json).url).toBe('https://x/new.csv');
    expect(pickCkanCsv({ result: { results: [] } })).toBeNull();
  });
});
