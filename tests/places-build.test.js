import { describe, it, expect } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { parseCsv, readZipEntries, extractZipEntry, parseDbf, shpCentroids, utmToLatLon, latLonToUtm, normUrl } from '../scripts/places/lib.mjs';
import { parseIstatComuni, parseIpa, parseMim, parseEdilizia, pickLatestCsv } from '../scripts/places/parsers.mjs';

describe('build-places: CSV e geodesia', () => {
  it('CSV: delimitatore rilevato, virgolette, BOM, righe vuote', () => {
    const rows = parseCsv('﻿A;B;C\n"x;1";"di ""Roma""";z\n\n1;2;3\r\n');
    expect(rows).toEqual([['A', 'B', 'C'], ['x;1', 'di "Roma"', 'z'], ['1', '2', '3']]);
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('UTM32N: punti noti e andata/ritorno', () => {
    const o = utmToLatLon(500000, 0);
    expect(o.lat).toBeCloseTo(0, 6); expect(o.lon).toBeCloseTo(9, 6);
    expect(latLonToUtm(45, 9).N).toBeCloseTo(4982950.4, 0); // arco di meridiano a 45°, k0=0.9996
    for (const [lat, lon] of [[41.8902, 12.4922], [45.4642, 9.19], [37.5, 15.08], [46.5, 11.35], [39.2, 9.1]]) {
      const { E, N } = latLonToUtm(lat, lon);
      const b = utmToLatLon(E, N);
      expect(b.lat).toBeCloseTo(lat, 8); expect(b.lon).toBeCloseTo(lon, 8);
    }
    expect(latLonToUtm(41.8902, 12.4922).E).toBeGreaterThan(780000); // Roma: ~289 km a est del meridiano centrale
    expect(latLonToUtm(41.8902, 12.4922).E).toBeLessThan(800000);
  });
  it('ZIP + DBF + SHP minimi: centroide di un quadrato con buco', () => {
    // un poligono: anello esterno orario (0,0)-(0,10)-(10,10)-(10,0), buco antiorario nell'angolo (0,0)-(4,0)-(4,4)-(0,4)... centro atteso spostato
    const outer = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]];
    const hole = [[1, 1], [4, 1], [4, 4], [1, 4], [1, 1]];
    const pts = [...outer, ...hole];
    const content = Buffer.alloc(44 + 8 + 16 * pts.length);
    content.writeInt32LE(5, 0); content.writeInt32LE(2, 36); content.writeInt32LE(pts.length, 40);
    content.writeInt32LE(0, 44); content.writeInt32LE(outer.length, 48);
    pts.forEach(([x, y], i) => { content.writeDoubleLE(x, 52 + 16 * i); content.writeDoubleLE(y, 60 + 16 * i); });
    const shp = Buffer.alloc(100 + 8 + content.length);
    shp.writeUInt32BE(1, 100); shp.writeUInt32BE(content.length / 2, 104); content.copy(shp, 108);
    const c = shpCentroids(shp)[0];
    // area 100 - 9 = 91; momento x = 100*5 - 9*2.5 = 477.5
    expect(c.x).toBeCloseTo(477.5 / 91, 6); expect(c.y).toBeCloseTo(477.5 / 91, 6);

    const hdr = Buffer.alloc(32 + 2 * 32 + 1 + 0);
    const fields = [['PRO_COM_T', 6], ['COMUNE', 10]];
    const recLen = 1 + 16;
    hdr.writeUInt32LE(1, 4); hdr.writeUInt16LE(hdr.length, 8); hdr.writeUInt16LE(recLen, 10);
    fields.forEach(([n, l], i) => { hdr.write(n, 32 + 32 * i, 'latin1'); hdr[32 + 32 * i + 11] = 67; hdr[32 + 32 * i + 16] = l; });
    hdr[32 + 64] = 0x0d;
    const dbf = Buffer.concat([hdr, Buffer.from(' ' + '048017' + 'Empoli    ', 'latin1')]);
    expect(parseDbf(dbf).rows[0]).toEqual({ PRO_COM_T: '048017', COMUNE: 'Empoli' });

    // zip con un file deflate
    const name = Buffer.from('a/b.txt'), data = Buffer.from('ciao ciao ciao'), comp = deflateRawSync(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(0, 42);
    const eo = Buffer.alloc(22); eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(1, 10); eo.writeUInt32LE(46 + name.length, 12); eo.writeUInt32LE(30 + name.length + comp.length, 16);
    const zip = Buffer.concat([lh, name, comp, ch, name, eo]);
    const es = readZipEntries(zip);
    expect(es[0].name).toBe('a/b.txt');
    expect(extractZipEntry(zip, es[0]).toString()).toBe('ciao ciao ciao');
  });
  it('normUrl', () => {
    expect(normUrl('www.comune.empoli.fi.it')).toBe('https://www.comune.empoli.fi.it');
    expect(normUrl('Non Disponibile')).toBeNull();
    expect(normUrl('http://x.it/a')).toBe('http://x.it/a');
  });
});

describe('build-places: parser con header inventati simili ai reali', () => {
  it('ISTAT: header non in prima riga, ordine colonne diverso, codici senza zero', () => {
    const rows = [
      ['Elenco comuni al 1 gennaio'],
      ['Sigla automobilistica', 'Denominazione Regione', 'Codice Regione', 'Denominazione in italiano', 'Codice Comune formato alfanumerico', 'Codice Catastale del comune'],
      ['FI', 'Toscana', '9', 'Empoli', '048017', 'D403'],
      ['AO', "Valle d'Aosta/Vallée d'Aoste", '2', 'Aosta', '7003', 'A326'],
    ];
    const { comuni } = parseIstatComuni(rows);
    expect(comuni).toEqual([
      { istat: '048017', name: 'Empoli', prov: 'FI', regCode: '09', regName: 'Toscana', cat: 'D403' },
      { istat: '007003', name: 'Aosta', prov: 'AO', regCode: '02', regName: "Valle d'Aosta/Vallée d'Aoste", cat: 'A326' },
    ]);
    expect(() => parseIstatComuni([['x']])).toThrow();
  });
  it('IPA: sito del comune (non delle unioni), ASL con regione', () => {
    const csv = [
      'Codice_IPA,Denominazione_ente,Tipologia,Codice_Categoria,Codice_Comune_ISTAT,Regione,Sito_istituzionale',
      'c_d403,Comune di Empoli,Pubbliche Amministrazioni,L6,048017,Toscana,www.comune.empoli.fi.it',
      'x_1,Unione dei Comuni Circondario Empolese,Pubbliche Amministrazioni,L6,048017,Toscana,www.circondario.it',
      'asl_1,Azienda USL Toscana centro,Pubbliche Amministrazioni,L7,048017,Toscana,www.uslcentro.toscana.it',
      'asl_2,ASL Roma 1,Pubbliche Amministrazioni,L7,,Lazio,www.aslroma1.it',
      'o_1,Ordine dei medici,Pubbliche Amministrazioni,L9,048017,Toscana,www.ordine.it',
    ].join('\n');
    const byIstat = new Map([['048017', { regCode: '09' }]]);
    const p = parseIpa(csv, byIstat, new Map([['lazio', '12']]));
    expect(p.comuni.get('048017').site).toBe('https://www.comune.empoli.fi.it');
    expect(p.asl.map((a) => [a.name, a.regCode])).toEqual([['Azienda USL Toscana centro', '09'], ['ASL Roma 1', '12']]);
  });
  it('MIM: solo infanzia, colonne per nome, placeholder vuoti', () => {
    const csv = [
      'ANNOSCOLASTICO,REGIONE,PROVINCIA,CODICESCUOLA,DENOMINAZIONESCUOLA,INDIRIZZOSCUOLA,CAPSCUOLA,CODICECOMUNESCUOLA,DESCRIZIONECOMUNE,DESCRIZIONETIPOLOGIAGRADOISTRUZIONESCUOLA,INDIRIZZOEMAILSCUOLA,INDIRIZZOPECSCUOLA,SITOWEBSCUOLA',
      '202526,TOSCANA,FIRENZE,fiaa83701a,RODARI,"VIA ROMA, 1",50053,D403,EMPOLI,SCUOLA INFANZIA,fiaa@istruzione.it,Non Disponibile,www.rodari.edu.it',
      '202526,TOSCANA,FIRENZE,FIEE01,PRIMARIA X,VIA A,50053,D403,EMPOLI,SCUOLA PRIMARIA,a@b.it,,',
    ].join('\n');
    const p = parseMim(csv, 'statale', 'mim-statali');
    expect(p.schools).toHaveLength(1);
    expect(p.schools[0]).toMatchObject({ id: 'FIAA83701A', cat: 'D403', address: 'VIA ROMA, 1', pec: null, web: 'https://www.rodari.edu.it', gestione: 'statale' });
    expect(p.tipi[0][0]).toBeTruthy();
  });
  it('Edilizia: coordinate valide soltanto (virgola decimale, fuori Italia scartate)', () => {
    const csv = 'CODICEEDIFICIO;CODICESCUOLA;LATITUDINE;LONGITUDINE\nE1;FIAA83701A;43,7219;10,9456\nE2;FIAA2;0;0\nE3;X;;\n';
    const e = parseEdilizia(csv);
    expect(e.usable).toBe(true);
    expect([...e.coords]).toEqual([['FIAA83701A', { lat: 43.7219, lon: 10.9456 }]]);
    expect(parseEdilizia('CODICESCUOLA;NOME\nA;b').usable).toBe(false);
  });
  it('catalogo: sceglie il file più recente', () => {
    const html = '<a href="/opendata/x/SCUANAGRAFESTAT20232420230901.csv">a</a><a href="/opendata/x/SCUANAGRAFESTAT20252620250901.csv">b</a><a href="SCUANAGRAFEPAR20252620250901.csv">c</a>';
    expect(pickLatestCsv(html, 'https://dati.istruzione.it/opendata/c/', 'SCUANAGRAFESTAT')).toBe('https://dati.istruzione.it/opendata/x/SCUANAGRAFESTAT20252620250901.csv');
    expect(pickLatestCsv(html, 'https://h/', 'EDIANAGRAFESTA')).toBeNull();
  });
});
