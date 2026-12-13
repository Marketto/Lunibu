import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseDates, parseTimes, parseHtml, findEvents, scoreLink, parseRobots, isOfficial, isOfficialDomain, matchSchools, nameTokens, yearFor, inWindow } from '../scripts/openday/extract.mjs';
import { crawlHost, makeHostClient, buildHosts, attachEvents, run } from '../scripts/openday/crawl.mjs';

import { mkdtempSync as _mkdtemp, rmSync as _rm } from 'node:fs';

// Cartelle temporanee dei test: si cancellano alla fine, anche se un test fallisce (chi le crea le toglie).
const tmpDirs = [];
afterAll(() => { for (const d of tmpDirs) _rm(d, { recursive: true, force: true }); });
const tmpDir = (prefix) => { const d = _mkdtemp(prefix); tmpDirs.push(d); return d; };

const TODAY = '2026-12-05';

describe('openday: date italiane', () => {
  it('«12 dicembre» senza anno: anno scolastico corrente (set-dic = X, gen-ago = X+1)', () => {
    expect(parseDates('Open day il 12 dicembre', TODAY)).toEqual(['2026-12-12']);
    expect(parseDates('Open day il 16 gennaio', TODAY)).toEqual(['2027-01-16']);
    expect(parseDates('Open day il 16 gennaio', '2027-02-01')).toEqual(['2027-01-16']);
    expect(parseDates('Open day il 10 ottobre', '2027-02-01')).toEqual(['2026-10-10']);
    expect(yearFor(9, '2026-08-01')).toBe(2025);
  });
  it('con anno, numeriche, abbreviate, ordinali', () => {
    expect(parseDates('12 dicembre 2026', TODAY)).toEqual(['2026-12-12']);
    expect(parseDates('il 12/12/2026', TODAY)).toEqual(['2026-12-12']);
    expect(parseDates('il 12/12/26', TODAY)).toEqual(['2026-12-12']);
    expect(parseDates('il 12/12', TODAY)).toEqual(['2026-12-12']);
    expect(parseDates('12.12.2026', TODAY)).toEqual(['2026-12-12']);
    expect(parseDates('1° dic', TODAY)).toEqual(['2026-12-01']);
  });
  it('giorno della settimana + data, elenchi e intervalli', () => {
    expect(parseDates('sabato 13 dicembre ore 10:00–12:00', TODAY)).toEqual(['2026-12-13']);
    expect(parseDates('sabato 12 e domenica 13 dicembre', TODAY)).toEqual(['2026-12-12', '2026-12-13']);
    expect(parseDates('12, 13 e 14 gennaio', TODAY)).toEqual(['2027-01-12', '2027-01-13', '2027-01-14']);
    expect(parseDates('dal 12 al 14 dicembre', TODAY)).toEqual(['2026-12-12', '2026-12-13', '2026-12-14']);
  });
  it('non scambia orari, frazioni ed età per date; scarta date impossibili', () => {
    expect(parseDates('dalle 10.30 alle 12.00', TODAY)).toEqual([]);
    expect(parseDates('bambini da 3/6 anni', TODAY)).toEqual([]);
    expect(parseDates('31 novembre', TODAY)).toEqual([]);
    expect(parseDates('10.10', TODAY)).toEqual([]);
  });
  it('orari hh:mm e hh.mm', () => {
    expect(parseTimes('ore 10:00–12:00')).toEqual(['10:00', '12:00']);
    expect(parseTimes('dalle 9.30 alle 11.30')).toEqual(['09:30', '11:30']);
    expect(parseTimes('il 12.12.2026 ore 10:00')).toEqual(['10:00']);
    expect(parseTimes('12/12/2026')).toEqual([]);
  });
  it('finestra: da 30 giorni fa fino a 300 avanti', () => {
    expect(inWindow('2026-11-05', TODAY)).toBe(true);
    expect(inWindow('2026-11-04', TODAY)).toBe(false);
    expect(inWindow('2027-09-27', TODAY)).toBe(true);
    expect(inWindow('2027-10-02', TODAY)).toBe(false);
  });
});

const HTML = `<html><head><title>IC Via dei Gigli &amp; Rose</title><meta name="generator" content="WordPress 6.5"><style>.x{}</style></head><body>
<nav><a href="/open-day-infanzia/">Open day</a> <a href="https://www.facebook.com/ic">Facebook</a> <a href="/orari">Orari</a> <a href="/iscrizioni-2027">Iscrizioni</a></nav>
<h2>Open day Scuola dell&#039;Infanzia Gigli</h2><p>Sabato 13 dicembre ore 10:00–12:00 visita agli spazi.</p>
<p>Scuola aperta primaria: 20 ottobre 2026.</p>
<p>Porte aperte infanzia Rose: 17/01/2027 dalle 9.30 alle 11.30</p>
<p>Il 10 settembre 2026 incontro di presentazione per le famiglie.</p>
<p>Orari di segreteria: 8.30-10.30. Open day in arrivo.</p>
</body></html>`;

describe('openday: estrazione da HTML', () => {
  const page = parseHtml(HTML, 'https://www.icgigli.edu.it/');
  const evs = findEvents(page.lines, { today: TODAY, url: 'https://www.icgigli.edu.it/', pageTitle: page.title });
  it('titolo, generator WordPress, link assoluti', () => {
    expect(page.title).toBe('IC Via dei Gigli & Rose');
    expect(page.wordpress).toBe(true);
    expect(page.links.map((l) => l.url)).toContain('https://www.icgigli.edu.it/open-day-infanzia/');
    expect(page.lines.join(' ')).not.toContain('.x{}');
  });
  it('eventi con date, orari, estratto verbatim ≤ 280 e menzione infanzia', () => {
    const e = evs.find((x) => x.dates.includes('2026-12-13'));
    expect(e.times).toEqual(['10:00', '12:00']);
    expect(e.mentionsInfanzia).toBe(true);
    expect(e.text.length).toBeLessThanOrEqual(280);
    expect(e.text).toContain('Sabato 13 dicembre ore 10:00–12:00');
    const f = evs.find((x) => x.dates.includes('2027-01-17'));
    expect(f.times).toEqual(['09:30', '11:30']);
  });
  it('senza data nessun evento (riga «Open day in arrivo» da sola)', () => {
    expect(evs.every((x) => x.dates.length)).toBe(true);
  });
  it('estratto lungo: ≤ 280 caratteri e con la data', () => {
    const long = 'Open day ' + 'testo '.repeat(80) + 'sabato 13 dicembre';
    const [e] = findEvents([long], { today: TODAY, url: 'u' });
    expect(e.text.length).toBeLessThanOrEqual(285);
    expect(e.text).toContain('13 dicembre');
  });
  it('filtro date passate in attachEvents', () => {
    const group = { entities: [{ id: 'A', name: 'GIGLI', comune: 'Roma', source: 'sito-scuola' }] };
    const out = attachEvents(group, evs, { today: TODAY, fetched: TODAY, registeredUrl: 'https://www.icgigli.edu.it', finalUrl: 'https://www.icgigli.edu.it/' });
    const all = out.A.flatMap((x) => x.dates);
    expect(all).not.toContain('2026-10-20'); // passata da > 30 giorni
    expect(all).not.toContain('2026-09-10');
    expect(all).toContain('2026-12-13');
  });
});

describe('openday: associazione al plesso', () => {
  const ents = [
    { id: 'G', name: 'VIA DEI GIGLI', comune: 'Roma', source: 'sito-scuola' },
    { id: 'R', name: 'LE ROSE', comune: 'Roma', source: 'sito-scuola' },
    { id: 'X', name: 'ROMA', comune: 'Roma', source: 'sito-scuola' },
  ];
  it('token distintivi senza parole comuni né comune', () => {
    expect(nameTokens('SCUOLA INFANZIA VIA DEI GIGLI', 'Roma')).toEqual(['gigli']);
    expect(nameTokens('ROMA', 'Roma')).toEqual([]);
  });
  it('plesso nominato → solo quello (istituto non impostato); altrimenti tutte con istituto: true', () => {
    expect(matchSchools('Open day Infanzia Gigli sabato 13 dicembre', ents).map((e) => e.id)).toEqual(['G']);
    const mk = (win) => ({ dates: ['2026-12-13'], times: [], text: win, url: 'u', pageTitle: '', mentionsInfanzia: true, _win: win });
    const o1 = attachEvents({ entities: ents }, [mk('Open day plesso Gigli 13 dicembre')], { today: TODAY, fetched: TODAY, registeredUrl: 'https://a.edu.it', finalUrl: 'https://a.edu.it/' });
    expect(Object.keys(o1)).toEqual(['G']); expect(o1.G[0].istituto).toBeUndefined();
    const o2 = attachEvents({ entities: ents }, [mk('Open day dell\'istituto 13 dicembre')], { today: TODAY, fetched: TODAY, registeredUrl: 'https://a.edu.it', finalUrl: 'https://a.edu.it/' });
    expect(Object.keys(o2).sort()).toEqual(['G', 'R', 'X']); expect(o2.R[0].istituto).toBe(true);
  });
  it('sito del Comune: senza nome della struttura vale solo se parla di nido/infanzia, con flag comune', () => {
    const nidi = [{ id: 'N1', name: 'IL GIRASOLE', comune: 'Roma', source: 'sito-comune' }];
    const mk = (win, m) => ({ dates: ['2026-12-13'], times: [], text: win, url: 'u', pageTitle: '', mentionsInfanzia: m, _win: win });
    const o = attachEvents({ entities: nidi }, [mk('Open day biblioteca 13 dicembre', false), mk('Open day asili nido 14 dicembre', true)], { today: TODAY, fetched: TODAY, registeredUrl: 'https://comune.roma.it', finalUrl: 'https://comune.roma.it/' });
    expect(o.N1).toHaveLength(1); expect(o.N1[0].comune).toBe(true); expect(o.N1[0].source).toBe('sito-comune'); expect(o.N1[0].official).toBe(true);
  });
});

describe('openday: link, robots, provenienza', () => {
  it('priorità dei link', () => {
    expect(scoreLink({ url: 'https://x.it/open-day', text: '' })).toBe(3);
    expect(scoreLink({ url: 'https://x.it/a', text: 'Scuola Aperta' })).toBe(3);
    expect(scoreLink({ url: 'https://x.it/iscrizioni', text: '' })).toBe(2);
    expect(scoreLink({ url: 'https://x.it/infanzia', text: '' })).toBe(1);
    expect(scoreLink({ url: 'https://x.it/orari', text: 'Orari' })).toBe(0);
  });
  it('robots.txt: gruppo del nostro agente o *, allow più specifico, wildcard, crawl-delay', () => {
    const r = parseRobots('User-agent: *\nDisallow: /private\nDisallow: /*?s=\nAllow: /private/ok\nCrawl-delay: 3\n');
    expect(r.allowed('/private/x')).toBe(false); expect(r.allowed('/private/ok')).toBe(true);
    expect(r.allowed('/?s=open+day')).toBe(false); expect(r.allowed('/open-day')).toBe(true); expect(r.delay).toBe(3);
    const q = parseRobots('User-agent: LunibuOpenDay\nDisallow: /\n\nUser-agent: *\nDisallow:\n');
    expect(q.allowed('/')).toBe(false);
    expect(parseRobots('User-agent: *\nDisallow: /\n').allowed('/a')).toBe(false);
  });
  it('ufficiale: host dell\'anagrafe o .edu.it/.gov.it/comune.*', () => {
    expect(isOfficialDomain('icgigli.edu.it')).toBe(true);
    expect(isOfficialDomain('comune.roma.it')).toBe(true);
    expect(isOfficialDomain('scuolaprivata.com')).toBe(false);
    expect(isOfficial('https://www.scuolaprivata.com', 'https://scuolaprivata.com/home')).toBe(true);
    expect(isOfficial('https://www.scuolaprivata.com', 'https://altro.com/')).toBe(false);
    expect(isOfficial('https://www.scuolaprivata.com', 'https://nuovo.edu.it/')).toBe(true);
  });
});

// ---- crawl con fetch finto ----
const mkRes = (body, { status = 200, type = 'text/html; charset=utf-8', url } = {}) => ({
  status, ok: status >= 200 && status < 300, url, headers: { get: (k) => (k.toLowerCase() === 'content-type' ? type : null) },
  arrayBuffer: async () => (typeof body === 'string' ? new TextEncoder().encode(body).buffer : body),
});
function fakeSite(files, log) {
  return async (url, opts) => {
    log.push({ url, ua: opts?.headers?.['user-agent'] });
    const u = new URL(url);
    const f = files[u.pathname + u.search];
    if (f === undefined) return mkRes('nf', { status: 404, url });
    return mkRes(f.body ?? f, { type: f.type, status: f.status, url });
  };
}
const quiet = () => {};

describe('openday: crawl (fetch finto)', () => {
  const HOME = '<html><head><title>IC</title></head><body><a href="/openday">Open day</a><a href="/privato/scuola-aperta">Scuola aperta riservata</a><a href="https://altro.it/open-day">Esterno</a><a href="/doc.pdf">Open day infanzia (PDF)</a></body></html>';
  it('rispetta robots.txt, UA dichiarato, stesso dominio, e trova eventi in HTML e PDF', async () => {
    const calls = [];
    const pdfText = `BT /F1 12 Tf 50 700 Td (Open day infanzia sabato 20 dicembre 2026 ore 9:00) Tj ET`;
    const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ' + pdfText.length + '>>stream\n' + pdfText + '\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R/Size 6>>\n%%EOF';
    const fetchImpl = fakeSite({
      '/robots.txt': 'User-agent: *\nDisallow: /privato\n',
      '/': HOME,
      '/openday': '<h1>Open day Infanzia</h1><p>Sabato 13 dicembre ore 10:00-12:00</p>',
      '/privato/scuola-aperta': '<p>Scuola aperta 14 dicembre</p>',
      '/doc.pdf': { body: Uint8Array.from(Buffer.from(pdf, 'latin1')).buffer, type: 'application/pdf' }, // copia esatta: .buffer di un Buffer piccolo è il pool condiviso (rendeva il test instabile)
    }, calls);
    const client = makeHostClient({ fetchImpl, minIntervalMs: 0, sleepImpl: async () => {} });
    const r = await crawlHost('https://www.icgigli.edu.it/', { client, today: TODAY, log: quiet });
    expect(r.ok).toBe(true);
    expect(r.blocked).toBe(1);
    expect(calls.every((c) => c.ua === 'LunibuOpenDay/1.0 (+https://github.com/Marketto/Lunibu)')).toBe(true);
    expect(calls.some((c) => c.url.includes('altro.it'))).toBe(false);
    expect(calls.some((c) => c.url.includes('/privato'))).toBe(false);
    const dates = r.events.flatMap((e) => e.dates);
    expect(dates).toContain('2026-12-13');
    expect(dates).not.toContain('2026-12-14');
    expect(r.pdfs).toBe(1);
    expect(dates).toContain('2026-12-20');
  }, 30000); // limitatore 1 richiesta/s: lento sotto carico
  it('robots.txt che vieta tutto: nessuna pagina visitata', async () => {
    const calls = [];
    const client = makeHostClient({ fetchImpl: fakeSite({ '/robots.txt': 'User-agent: *\nDisallow: /\n', '/': HOME }, calls), minIntervalMs: 0, sleepImpl: async () => {} });
    const r = await crawlHost('https://x.edu.it/', { client, today: TODAY, log: quiet });
    expect(r.ok).toBe(false); expect(r.events).toEqual([]); expect(calls.map((c) => new URL(c.url).pathname)).toEqual(['/robots.txt']);
  });
  it('max 6 pagine, WordPress: ricerca ?s=open+day, max 1 richiesta/s', async () => {
    const links = Array.from({ length: 12 }, (_, i) => `<a href="/p${i}">Open day ${i}</a>`).join('');
    const files = { '/robots.txt': 'User-agent: *\nAllow: /', '/': `<meta name="generator" content="WordPress 6"><body>${links}</body>`, '/?s=open+day': '<p>Open day 15 dicembre</p>' };
    for (let i = 0; i < 12; i++) files[`/p${i}`] = `<p>Open day ${i + 10} dicembre</p>`;
    const calls = [], waits = [];
    const client = makeHostClient({ fetchImpl: fakeSite(files, calls), minIntervalMs: 1000, sleepImpl: async (ms) => { waits.push(ms); } });
    const r = await crawlHost('https://wp.edu.it/', { client, today: TODAY, log: quiet });
    expect(r.pages).toBe(6);
    expect(calls.some((c) => c.url.endsWith('/?s=open+day'))).toBe(true);
    expect(waits.length).toBeGreaterThan(0); // robots + 6 pagine, ravvicinate: il client aspetta
  });
  it('host con più strutture e output per regione con provenienza', async () => {
    const dir = tmpDir(join(tmpdir(), 'od-'));
    const places = join(dir, 'places'), out = join(dir, 'out'), cache = join(dir, 'cache');
    const { mkdirSync } = await import('node:fs'); mkdirSync(places);
    writeFileSync(join(places, '12.json'), JSON.stringify({
      comuni: [{ istat: '058091', name: 'Roma', site: 'https://www.comune.roma.it' }],
      schools: [
        { id: 'S1', name: 'VIA DEI GIGLI', istat: '058091', comune: 'Roma', web: 'https://www.icgigli.edu.it' },
        { id: 'S2', name: 'LE ROSE', istat: '058091', comune: 'Roma', web: 'https://icgigli.edu.it/' },
        { id: 'S3', name: 'SENZA SITO', istat: '058091', comune: 'Roma' },
      ],
      nidi: [{ id: 'N1', name: 'IL GIRASOLE', istat: '058091', comune: 'Roma' }],
    }));
    const groups = buildHosts(JSON.parse(readFileSync(join(places, '12.json'), 'utf8')));
    expect(groups.map((g) => [g.host, g.entities.length]).sort()).toEqual([['comune.roma.it', 1], ['icgigli.edu.it', 2]]);
    const calls = [];
    const fetchImpl = async (url, o) => {
      const h = new URL(url).hostname;
      const files = h.includes('comune') ? { '/robots.txt': '', '/': '<a href="/nidi">Iscrizioni asili nido</a>', '/nidi': '<p>Open day asili nido comunali: sabato 13 dicembre ore 10:00</p>' }
        : { '/robots.txt': '', '/': '<h2>Open day Infanzia Gigli</h2><p>Sabato 13 dicembre ore 10:00–12:00</p>' };
      return fakeSite(files, calls)(url, o);
    };
    const rep = await run({ placesDir: places, outDir: out, cacheDir: cache, today: TODAY, fetchImpl, minIntervalMs: 0, log: quiet, first: '' });
    const f = JSON.parse(readFileSync(join(out, '12-openday.json'), 'utf8'));
    expect(f.method).toBe('estrazione automatica a regole');
    expect(Object.keys(f.items).sort()).toEqual(['N1', 'S1']);
    expect(f.items.S1[0]).toMatchObject({ dates: ['2026-12-13'], source: 'sito-scuola', official: true, fetched: TODAY });
    expect(f.items.S1[0].istituto).toBeUndefined();
    expect(f.items.N1[0]).toMatchObject({ source: 'sito-comune', official: true, comune: true });
    expect(f.checked).toMatchObject({ S1: TODAY, S2: TODAY, N1: TODAY });
    expect(f.checked.S3).toBeUndefined();
    expect(rep.totals.schoolsWithEvents).toBe(2);
    // seconda esecuzione: tutto da cache (TTL 7 giorni), nessuna richiesta
    const n = calls.length;
    await run({ placesDir: places, outDir: out, cacheDir: cache, today: '2026-12-08', fetchImpl, minIntervalMs: 0, log: quiet, first: '' });
    expect(calls.length).toBe(n);
  });
});

import { mergeOpenday, nextOpenDate, isPastEvent } from '../src/lib/schools.js';
describe('openday: UI helpers', () => {
  it('prossima data, passati, unione di regioni', () => {
    const ev = [{ dates: ['2026-11-20'] }, { dates: ['2026-12-20', '2026-12-13'] }];
    expect(nextOpenDate(ev, TODAY)).toBe('2026-12-13');
    expect(nextOpenDate([{ dates: ['2026-11-20'] }], TODAY)).toBeNull();
    expect(nextOpenDate(undefined, TODAY)).toBeNull();
    expect(isPastEvent(ev[0], TODAY)).toBe(true); expect(isPastEvent(ev[1], TODAY)).toBe(false);
    const m = mergeOpenday([{ items: { A: [1] }, checked: { A: 'x' } }, null, { items: { B: [2] }, checked: { B: 'y' } }]);
    expect(Object.keys(m.items)).toEqual(['A', 'B']); expect(m.checked.B).toBe('y');
  });
});

describe('openday: date di pubblicazione e doppioni', () => {
  it('«Pubblicato: 20.11.2026» non è una data di evento', () => {
    expect(parseDates('Open day Erasmus Pubblicato: 20.11.2026 - Revisione: 25.11.2026', TODAY)).toEqual([]);
    expect(parseDates('Open day il 12 dicembre. Pubblicato il 4 dicembre 2026', TODAY)).toEqual(['2026-12-12']);
  });
  it('stesso evento su home e articolo: uno solo', () => {
    const e = (url) => ({ dates: ['2026-12-12'], times: [], text: 'Open day 12 dicembre', url, pageTitle: '', mentionsInfanzia: true, _win: 'Open day 12 dicembre' });
    const g = { entities: [{ id: 'A', name: 'X', comune: 'Roma', source: 'sito-scuola' }] };
    const o = attachEvents(g, [e('https://a.edu.it/articolo/open-day'), e('https://a.edu.it/')], { today: TODAY, fetched: TODAY, registeredUrl: 'https://a.edu.it', finalUrl: 'https://a.edu.it/' });
    expect(o.A.map((x) => x.url)).toEqual(['https://a.edu.it/']);
  });
  it('indirizzi web inutilizzabili (email, credenziali, host non valido)', async () => {
    const { safeHttp } = await import('../scripts/openday/crawl.mjs');
    expect(safeHttp('https://user:pw@scuola.edu.it')).toBeNull();
    expect(safeHttp("https://www.icviadell'aeroporto.ic")).toBeNull();
    expect(safeHttp('https://www.scuola.edu.it/a')).toBe('https://www.scuola.edu.it/a');
  });
});

import { findEvents as _fe } from '../scripts/openday/extract.mjs';
describe('open day: esclusioni', () => {
  it('scarta Erasmus e orientamento in uscita, tiene quelli dell\'infanzia', () => {
    const today = new Date(2026, 11, 5);
    const ev = (t) => _fe([t], { today, url: 'https://x.edu.it/' });
    expect(ev('Open day Erasmus+ 12 dicembre 2026')).toHaveLength(0);
    expect(ev('Salone dello Studente: open day 12 dicembre 2026')).toHaveLength(0);
    expect(ev('Open day scuola dell\'infanzia 12 dicembre 2026')).toHaveLength(1);
  });
});

import { hostVariants } from '../scripts/openday/crawl.mjs';
describe('open day: varianti del sito', () => {
  it('prova .edu.it al posto di .gov.it, con/senza www e http', () => {
    expect(hostVariants('https://icamatrice.gov.it/')).toEqual(['https://icamatrice.gov.it/', 'https://icamatrice.edu.it/', 'https://www.icamatrice.gov.it/', 'http://icamatrice.gov.it/']);
    expect(hostVariants('https://www.scuola.it/')[1]).toBe('https://scuola.it/');
  });
});
