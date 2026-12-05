import { describe, it, expect } from 'vitest';
import { pickPdfLink, parseLazioPages, splitMunicipio, buildLazioNidi, region as lazRegion, nidiNote as lazNote } from '../scripts/places/nidi/lazio.mjs';
import { parseMilanoCsv, pickCkanCsv, titleCase, region as milRegion, nidiNote as milNote } from '../scripts/places/nidi/milano.mjs';
import { pickPiemonteLink, parsePiemontePages, buildPiemonteNidi, mapTipo, region as pieRegion, nidiNote as pieNote, source as pieSource } from '../scripts/places/nidi/piemonte.mjs';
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
    expect(rows[1]).toMatchObject({ accred: 'AR0124', scadenza: '2029-02-27', codStrut: '16823', tipo: 'Sezione primavera', natura: 'convenzionato', name: 'LE PRIMULE SRL L\'ISOLA' });
    expect(rows[2]).toMatchObject({ accred: 'ARMN14083', codStrut: '16692', natura: 'convenzionato', tipo: 'Micronido' });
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
    expect(n[0]).toMatchObject({ gestione: 'Privato convenzionato', natura: 'convenzionato', address: 'Via del Turchino 6', istat: '015146', comune: 'Milano', municipio: '4', email: 'a@example.it', tel: 'Tel. 02/1', lat: 45.4512, lon: 9.2253, geo: 'edificio', src: 'MILANO-DS47', cap: '20137' });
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

describe('nidi Piemonte', () => {
  const pc = [
    { istat: '006001', name: 'Acqui Terme', prov: 'AL', regCode: '01', lat: 44.68, lon: 8.47 },
    { istat: '001272', name: 'Torino', prov: 'TO', regCode: '01', lat: 45.07, lon: 7.69 },
    { istat: '058091', name: 'Roma', prov: 'RM', regCode: '12', lat: 41.89, lon: 12.49 },
  ];
  const pctx = { comuni: pc, comuneByIstat: new Map(pc.map((c) => [c.istat, c])), nameKey, log: { log() {}, warn() {} } };
  const PX = [82, 110, 192, 224, 351, 406, 508, 622, 685, 755, 858, 927, 1028];
  const prow = (y, cells) => cells.flatMap((t, i) => (t === null ? [] : [{ s: t, x: PX[i], y }]));
  const page = [
    { s: 'REGIONE PIEMONTE - SERVIZI PRIMA INFANZIA AL 31/12/2025', x: 468, y: 777 },
    { s: 'PROVINCIA', x: 69, y: 737 }, { s: 'ISTAT', x: 194, y: 734 }, { s: 'CAP', x: 624, y: 737 }, { s: 'Pagina 1 di 2', x: 570, y: 58 },
    ...prow(722, ['AL', 'ACQUI TERME', '006001', 'NIDO D\'INFANZIA -EX ASILO NIDO-', 'COMUNALE', 'IL GIARDINO DI PETER PAN', 'VIA ALDO MORO 7', '15011', '24', 'Z0060011000', 'AL1N001001', null, 'COMUNE DI ACQUI TERME']),
    // celle su più righe, centrate attorno alla riga dell'ISTAT
    ...prow(700, ['AL', 'ACQUI TERME', '006001', 'SPAZIO GIOCO -EX BABY PARKING', 'PRIVATO', 'FANTASIA', 'VIA ROMA 18/A', '15011', '25', 'Z006001Z555', null, 'D.D.1830 del 21.12.2015', 'FANTASIA S.N.C. DI COSTAMAGNA']),
    { s: '- C.C.O.-', x: 224, y: 693 }, { s: 'MARIA TERESA & C.', x: 1028, y: 693 },
    ...prow(670, ['TO', 'TORINO', '001272', 'SP c/o SC. INF. PARIT.', 'PRIVATO', 'Piccoli Passi', 'via Po 1', '10100', '20', 'Z001272Z001', null, null, null]),
    ...prow(650, ['TO', 'TORINO', '001272', 'MICRO NIDO', 'PUBBLICO', 'DUE', null, '10100', '12', 'Z001272Z001', null, null, null]), // geoloc duplicato
    ...prow(630, ['RM', 'ROMA', '058091', 'NIDO IN FAMIGLIA', 'PRIVATO', 'X', 'Via Y', '00100', '4', 'Z058091Z001', null, null, null]), // fuori regione
  ];
  it('sceglie dalla pagina l\'allegato più recente "Servizi prima infanzia al 31 dicembre"', () => {
    const html = `<a href="https://www.regione.piemonte.it/web/media/59443/download" target="_blank">Allegato A BIS</a>
      <a href="/web/media/11111/download">Servizi prima infanzia al 31 dicembre 2024</a>
      <a href="/web/media/24892/download">Servizi prima infanzia al 31 dicembre 2025</a>`;
    expect(pickPiemonteLink(html)).toEqual({ url: 'https://www.regione.piemonte.it/web/media/24892/download', iso: '2025-12-31' });
    expect(pickPiemonteLink('<a href="/web/media/1/download">Altro</a>')).toBeNull();
  });
  it('ricostruisce le colonne dalla posizione del testo', () => {
    const rows = parsePiemontePages([page]);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ prov: 'AL', comune: 'ACQUI TERME', istat: '006001', tipo: 'Nido d\'infanzia', natura: 'pubblico', gestione: 'Comunale', name: 'Il Giardino di Peter Pan', address: 'Via Aldo Moro 7', cap: '15011', posti: 24, geoloc: 'Z0060011000', rcerp: 'AL1N001001', titolare: 'COMUNE DI ACQUI TERME' });
    expect(rows[1]).toMatchObject({ tipo: 'Spazio gioco', natura: 'privato', titolare: 'FANTASIA S.N.C. DI COSTAMAGNA MARIA TERESA & C.', autorizzazione: 'D.D.1830 del 21.12.2015' });
    expect(rows[2]).toMatchObject({ tipo: 'Sezione primavera', name: 'Piccoli Passi', address: 'via Po 1' });
  });
  it('mappa le tipologie', () => {
    expect(mapTipo('MICRO NIDO')).toBe('Micro nido');
    expect(mapTipo('NIDO IN FAMIGLIA')).toBe('Nido in famiglia');
    expect(mapTipo('SP c/o NIDO COM.')).toBe('Sezione primavera');
    expect(mapTipo('')).toBeNull();
  });
  it('nidi con id PIE-, centroide del comune, id unici, comuni fuori regione scartati', () => {
    const { nidi, unmatched } = buildPiemonteNidi(parsePiemontePages([page]), pctx);
    expect(unmatched).toEqual(['ROMA (058091)']);
    expect(nidi).toHaveLength(4);
    expect(new Set(nidi.map((n) => n.id)).size).toBe(4);
    expect(nidi[0]).toMatchObject({ id: 'PIE-Z0060011000', name: 'Il Giardino di Peter Pan', tipo: 'Nido d\'infanzia', natura: 'pubblico', posti: 24, istat: '006001', comune: 'Acqui Terme', address: 'Via Aldo Moro 7', cap: '15011', lat: 44.68, lon: 8.47, geo: 'comune', src: 'PIEMONTE-SPI' });
  });
  it('regione, fonte e nota in tre lingue', () => {
    expect(pieRegion).toBe('01');
    expect(pieSource).toMatchObject({ id: 'PIEMONTE-SPI', ente: 'Regione Piemonte', aggiornamento: '2025-12-31' });
    expect(Object.keys(pieNote)).toEqual(['it', 'ru', 'en']);
  });
});
