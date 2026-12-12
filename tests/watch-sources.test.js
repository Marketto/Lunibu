import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { extractText, diffPct, numbersOf, evaluate, collectSources, newSentences, renderReport, fetchUrl, run, USER_AGENT } from '../scripts/watch-sources.mjs';

import { mkdtempSync as _mkdtemp, rmSync as _rm } from 'node:fs';

// Cartelle temporanee dei test: si cancellano alla fine, anche se un test fallisce (chi le crea le toglie).
const tmpDirs = [];
afterAll(() => { for (const d of tmpDirs) _rm(d, { recursive: true, force: true }); });
const tmpDir = (prefix) => { const d = _mkdtemp(prefix); tmpDirs.push(d); return d; };

const entry = { url: 'https://example.org/a', ids: ['A1'], group: 'schede', cited: ['schede/x:y'] };
const ok = (text) => ({ ok: true, httpStatus: 200, text, hash: crypto.createHash('sha256').update(text).digest('hex') });
const LONG = Array.from({ length: 40 }, (_, i) => `parola${i}`).join(' ') + '.';

describe('watch-sources: estrazione testo', () => {
  it('prende main, toglie script/style/nav/footer/header e normalizza gli spazi', () => {
    const html = `<html><head><style>x{}</style></head><body><header>Menu</header><nav>Link</nav>
      <main><h1>Titolo &amp; più</h1><script>var a=1</script><p>Il   bambino
      dorme 12 ore.</p></main><footer>Copyright</footer></body></html>`;
    expect(extractText(html)).toBe('Titolo & più Il bambino dorme 12 ore.');
  });
  it('usa article se manca main, altrimenti body', () => {
    expect(extractText('<body><div>no</div><article>Sì uno</article><article>due</article></body>')).toBe('Sì uno due');
    expect(extractText('<body><nav>x</nav><p>Solo body</p><footer>y</footer></body>')).toBe('Solo body');
  });
});

describe('watch-sources: confronto', () => {
  it('diffPct: uguali 0, soglia 3%', () => {
    expect(diffPct('a b c', 'a b c')).toBe(0);
    const a = Array.from({ length: 100 }, (_, i) => 'w' + i).join(' ');
    const small = a.replace('w5 ', 'zz '); // 1 parola su 100: ~1%
    expect(diffPct(a, small)).toBeLessThan(3);
    const big = a.split(' ').map((w, i) => (i < 10 ? 'n' + i : w)).join(' '); // 10%
    expect(diffPct(a, big)).toBeGreaterThan(3);
  });
  it('prima volta: nuova, senza avviso', () => {
    const { snap, event } = evaluate(entry, null, ok(LONG));
    expect(event).toMatchObject({ status: 'nuova', report: false });
    expect(snap.hash).toBeTruthy();
  });
  it('invariata e piccola differenza senza numeri: non segnala', () => {
    const base = evaluate(entry, null, ok(LONG)).snap;
    expect(evaluate(entry, base, ok(LONG)).event.status).toBe('invariata');
    const bigText = Array.from({ length: 200 }, (_, i) => 'p' + i).join(' ');
    const b2 = evaluate(entry, null, ok(bigText)).snap;
    const e = evaluate(entry, b2, ok(bigText.replace('p7 ', 'qq '))).event;
    expect(e.status).toBe('invariata');
  });
  it('cambiano i numeri: cambiata anche sotto soglia, con numeri comparsi e scomparsi', () => {
    const t1 = LONG + ' Fino a 12 mesi sono 3 dosi.';
    const t2 = LONG + ' Fino a 24 mesi sono 3 dosi.';
    const base = evaluate(entry, null, ok(t1)).snap;
    const { event } = evaluate(entry, base, ok(t2));
    expect(event.status).toBe('cambiata');
    expect(event.report).toBe(true);
    expect(event.numAdded).toEqual(['24']);
    expect(event.numRemoved).toEqual(['12']);
    expect(event.pct).toBeLessThan(3);
  });
  it('differenza oltre il 3%: cambiata con frasi nuove (max 3, ≤200 caratteri)', () => {
    const base = evaluate(entry, null, ok('Vecchia frase molto lunga e completa per il test. ' + LONG)).snap;
    const nuova = 'Questa è una frase completamente nuova inserita nella pagina. '.repeat(1) + 'x'.repeat(300) + '. Seconda frase nuova abbastanza lunga qui. Terza frase nuova abbastanza lunga qui. Quarta frase nuova abbastanza lunga qui.';
    const { event } = evaluate(entry, base, ok(nuova + ' ' + LONG));
    expect(event.status).toBe('cambiata');
    expect(event.sentences.length).toBeLessThanOrEqual(3);
    expect(event.sentences.every((s) => s.length <= 200)).toBe(true);
  });
  it('numeri: confronto per insieme, virgola e punto decimali equivalenti', () => {
    expect([...numbersOf('1,5 mg e 2.5 e 10')].sort()).toEqual(['1.5', '10', '2.5']);
  });
  it('newSentences ignora le frasi già presenti', () => {
    const prev = 'Questa frase esisteva già nella pagina. ';
    expect(newSentences(prev, prev + 'Questa invece è una frase nuova di zecca.')).toEqual(['Questa invece è una frase nuova di zecca.']);
  });
});

describe('watch-sources: non raggiungibili', () => {
  const fail = { ok: false, httpStatus: 404, error: 'HTTP 404' };
  it('segnala dal secondo errore consecutivo, azzera con un successo, conserva il testo', () => {
    let s = evaluate(entry, null, ok(LONG)).snap;
    let r = evaluate(entry, s, fail);
    expect(r.event).toMatchObject({ status: 'errore', report: false, fails: 1 });
    expect(r.snap.text).toBe(s.text);
    r = evaluate(entry, r.snap, fail);
    expect(r.event).toMatchObject({ status: 'non raggiungibile', report: true, fails: 2 });
    r = evaluate(entry, r.snap, fail);
    expect(r.event).toMatchObject({ status: 'non raggiungibile', report: false, fails: 3 });
    r = evaluate(entry, r.snap, ok(LONG));
    expect(r.event.status).toBe('invariata');
    expect(r.snap.fails).toBe(0);
  });
  it('fetchUrl: HTTP >= 400 riprova 2 volte e usa lo User-Agent previsto', async () => {
    const calls = [];
    const fetchImpl = async (url, opt) => { calls.push(opt.headers['User-Agent']); return { status: 503, headers: new Headers() }; };
    const r = await fetchUrl('https://x.test/', { fetchImpl, delay: 0 });
    expect(r).toMatchObject({ ok: false, httpStatus: 503 });
    expect(calls).toEqual([USER_AGENT, USER_AGENT]);
    expect(USER_AGENT).toBe('LunibuSourceWatch/1.0 (+https://github.com/Marketto/Lunibu)');
  });
  it('fetchUrl: errore di rete poi successo', async () => {
    let n = 0;
    const fetchImpl = async () => {
      if (n++ === 0) throw new Error('boom');
      return { status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => Buffer.from('<main>Ciao 5</main>') };
    };
    const r = await fetchUrl('https://x.test/', { fetchImpl, delay: 0 });
    expect(r).toMatchObject({ ok: true, text: 'Ciao 5' });
  });
});

describe('watch-sources: pagine volatili', () => {
  it('cambia a ogni run senza numeri diversi: volatile, segnalata una sola volta, poi silenziosa', () => {
    const w = (k) => Array.from({ length: 60 }, (_, i) => (i < 20 ? `${k}x${i}` : `fisso${i}`)).join(' ');
    let s = evaluate(entry, null, ok(w('a'))).snap;
    let r = evaluate(entry, s, ok(w('b')));
    expect(r.event).toMatchObject({ status: 'cambiata', report: true });
    r = evaluate(entry, r.snap, ok(w('c')));
    expect(r.event).toMatchObject({ status: 'volatile', volatileNew: true, report: false });
    r = evaluate(entry, r.snap, ok(w('d')));
    expect(r.event).toMatchObject({ status: 'volatile', report: false });
    expect(r.event.volatileNew).toBeFalsy();
  });
  it('una pagina volatile con numeri diversi torna a essere segnalata', () => {
    const w = (k) => Array.from({ length: 60 }, (_, i) => (i < 20 ? `${k}x${i}` : `fisso${i}`)).join(' ');
    let s = evaluate(entry, null, ok(w('a'))).snap;
    s = evaluate(entry, s, ok(w('b'))).snap;
    s = evaluate(entry, s, ok(w('c'))).snap;
    const r = evaluate(entry, s, ok(w('d') + ' dose 99'));
    expect(r.event.status).toBe('cambiata');
  });
});

describe('watch-sources: raccolta URL', () => {
  const tmp = tmpDir(path.join(os.tmpdir(), 'ws-'));
  const w = (f, o) => { fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), JSON.stringify(o)); };
  w('content/sources.json', {
    A1: { label: 'a', url: 'https://a.test/1', type: 'x' },
    A2: { label: 'a2', url: 'https://a.test/1', type: 'x' },
    CK1: { label: 'ck', url: 'https://ck.test/', type: 'x' },
    M1: { label: 'm', url: 'https://m.test/', type: 'x' },
    VXIT: { label: 'v', url: 'https://v.test/', type: 'x' },
    N1: { label: 'senza url', type: 'x' },
  });
  w('content/cards/salute.json', [{ id: 'febbre', sources: ['A1'], it: { t: 1 } }, { id: 'sonno', sources: ['A2', 'M1'] }]);
  w('content/games.json', [{ id: 'g1', sources: ['A1'] }]);
  w('content/milestones.json', { items: [{ id: 'm-x', src: ['A2'] }] });
  w('content/checklist.json', { phases: [{ items: [{ id: 'c1', sources: ['CK1'] }] }] });
  w('src/data/vaccines/it.json', { country: 'IT', source: { id: 'VXIT', url: 'https://v.test/' }, items: [] });
  w('src/data/vaccines/us.json', { country: 'US', source: { id: 'VXUS2', url: 'https://vus.test/' }, items: [] });
  w('src/data/meds.json', { sources: ['M1'] });
  const list = collectSources(tmp);
  const get = (u) => list.find((e) => e.url === u);
  it('unisce gli id con lo stesso URL e ignora le fonti senza URL', () => {
    expect(list.length).toBe(5);
    expect(get('https://a.test/1').ids).toEqual(['A1', 'A2']);
  });
  it('schede, giochi e tappe che citano la fonte', () => {
    expect(get('https://a.test/1').cited).toEqual(['giochi:g1', 'schede/salute:febbre', 'schede/salute:sonno', 'tappe:m-x']);
    expect(get('https://a.test/1').group).toBe('schede');
  });
  it('gruppi: pratiche, farmaci, vaccini (anche URL del calendario senza id in sources.json)', () => {
    expect(get('https://ck.test/').group).toBe('pratiche');
    expect(get('https://m.test/').group).toBe('farmaci');
    expect(get('https://m.test/').cited).toContain('schede/salute:sonno');
    expect(get('https://v.test/').group).toBe('vaccini');
    expect(get('https://vus.test/')).toMatchObject({ group: 'vaccini', ids: ['VXUS2'] });
  });
  it('sul progetto reale ogni URL ha almeno un id e un gruppo', () => {
    const real = collectSources();
    expect(real.length).toBeGreaterThan(100);
    expect(real.every((e) => e.ids.length && e.group && /^https?:/.test(e.url))).toBe(true);
  });
});

describe('watch-sources: run con fixture locali e report', () => {
  it('due run di fila senza cambi: nessun avviso; poi un cambio di numeri compare nel report', async () => {
    const root = tmpDir(path.join(os.tmpdir(), 'wr-'));
    const dir = path.join(root, 'snap');
    fs.mkdirSync(path.join(root, 'content/cards'), { recursive: true });
    fs.writeFileSync(path.join(root, 'content/sources.json'), JSON.stringify({ A1: { label: 'a', url: 'https://a.test/p', type: 'x' }, A2: { label: 'b', url: 'https://b.test/p', type: 'x' } }));
    fs.writeFileSync(path.join(root, 'content/cards/s.json'), JSON.stringify([{ id: 'c', sources: ['A1'] }]));
    let page = '<main>Dopo i 6 mesi si può iniziare.</main>';
    const fetchImpl = async (url) => (url.includes('b.test') ? { status: 404, headers: new Headers() } : { status: 200, headers: new Headers({ 'content-type': 'text/html' }), arrayBuffer: async () => Buffer.from(page) });
    const o = { root, dir, delay: 0, fetchImpl, log: () => {} };
    const r1 = await run(o);
    expect(r1.summary).toMatchObject({ new: 1, changed: 0, unreachable: 0, errors: 1 });
    const r2 = await run(o);
    expect(r2.summary).toMatchObject({ changed: 0, unreachable: 1 });
    page = '<main>Dopo i 4 mesi si può iniziare.</main>';
    const r3 = await run(o);
    expect(r3.summary.changed).toBe(1);
    const md = fs.readFileSync(path.join(dir, 'report.md'), 'utf8');
    expect(md).toContain('## Schede e giochi');
    expect(md).toContain('schede/s:c');
    expect(md).toContain('numeri comparsi: 4');
    expect(md).toContain('numeri scomparsi: 6');
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8')).changed).toBe(1);
  });
  it('report senza cambiamenti', () => {
    const { markdown } = renderReport([], { date: '2026-01-01' });
    expect(markdown).toContain('Nessuna fonte cambiata');
  });
});
