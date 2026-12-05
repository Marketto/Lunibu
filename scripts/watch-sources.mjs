// Sorveglianza delle fonti: scarica gli URL citati dai contenuti, confronta con lo snapshot precedente
// e scrive un report Markdown (.cache/sources/report.md) + JSON. Non modifica i contenuti, nessun commit.
// Exit code sempre 0: decide il workflow (.github/workflows/sources-watch.yml).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const USER_AGENT = 'LunibuSourceWatch/1.0 (+https://github.com/Marketto/Lunibu)';
export const THRESHOLD_PCT = 3;
export const MAX_TEXT = 200 * 1024;
export const GROUPS = [
  ['vaccini', 'Vaccini'],
  ['farmaci', 'Farmaci'],
  ['pratiche', 'Pratiche'],
  ['schede', 'Schede e giochi'],
];

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- raccolta URL ----------

// Cerca stringhe uguali agli id di fonte; restituisce Map id -> Set di etichette "file:voce".
export function citations(node, ids, label, out = new Map(), owner = null) {
  if (Array.isArray(node)) { for (const n of node) citations(n, ids, label, out, owner); return out; }
  if (node && typeof node === 'object') {
    const own = typeof node.id === 'string' ? node.id : owner;
    for (const v of Object.values(node)) citations(v, ids, label, out, own);
    return out;
  }
  if (typeof node === 'string' && ids.has(node)) {
    if (!out.has(node)) out.set(node, new Set());
    out.get(node).add(owner ? `${label}:${owner}` : label);
  }
  return out;
}

export function collectSources(root = ROOT) {
  const sources = readJson(path.join(root, 'content/sources.json'));
  const ids = new Set(Object.keys(sources));
  const cite = new Map();
  const merge = (m) => { for (const [k, v] of m) { if (!cite.has(k)) cite.set(k, new Set()); for (const x of v) cite.get(k).add(x); } };
  const cardsDir = path.join(root, 'content/cards');
  if (fs.existsSync(cardsDir)) {
    for (const f of fs.readdirSync(cardsDir).filter((x) => x.endsWith('.json')).sort()) {
      merge(citations(readJson(path.join(cardsDir, f)), ids, 'schede/' + f.replace(/\.json$/, '')));
    }
  }
  for (const [file, label] of [['games.json', 'giochi'], ['milestones.json', 'tappe']]) {
    const p = path.join(root, 'content', file);
    if (fs.existsSync(p)) merge(citations(readJson(p), ids, label));
  }
  const checklistIds = new Set();
  const cl = path.join(root, 'content/checklist.json');
  if (fs.existsSync(cl)) {
    const m = citations(readJson(cl), ids, 'pratiche');
    merge(m);
    for (const k of m.keys()) checklistIds.add(k);
  }
  const vaccIds = new Set();
  const extra = []; // url senza id in sources.json
  const vdir = path.join(root, 'src/data/vaccines');
  if (fs.existsSync(vdir)) {
    for (const f of fs.readdirSync(vdir).filter((x) => x.endsWith('.json')).sort()) {
      const j = readJson(path.join(vdir, f));
      const label = 'vaccini/' + f.replace(/\.json$/, '');
      const list = [j.source?.id, ...(j.sources || [])].filter(Boolean);
      for (const id of list) {
        vaccIds.add(id);
        if (!cite.has(id)) cite.set(id, new Set());
        cite.get(id).add(label);
      }
      if (j.source?.url && !(j.source.id && sources[j.source.id]?.url === j.source.url)) {
        extra.push({ id: j.source.id || label, url: j.source.url, group: 'vaccini', cited: label });
      }
    }
  }
  const medIds = new Set();
  const mp = path.join(root, 'src/data/meds.json');
  if (fs.existsSync(mp)) {
    const meds = readJson(mp);
    for (const id of meds.sources || []) {
      medIds.add(id);
      if (!cite.has(id)) cite.set(id, new Set());
      cite.get(id).add('farmaci');
    }
  }
  const groupOf = (id) => (vaccIds.has(id) ? 'vaccini' : medIds.has(id) ? 'farmaci' : checklistIds.has(id) ? 'pratiche' : 'schede');
  const rank = Object.fromEntries(GROUPS.map(([g], i) => [g, i]));
  const byUrl = new Map();
  const add = (url, id, group, cited) => {
    if (!/^https?:\/\//i.test(url || '')) return;
    if (!byUrl.has(url)) byUrl.set(url, { url, ids: [], group, cited: new Set() });
    const e = byUrl.get(url);
    if (!e.ids.includes(id)) e.ids.push(id);
    if (rank[group] < rank[e.group]) e.group = group;
    for (const c of cited) e.cited.add(c);
  };
  for (const [id, s] of Object.entries(sources)) add(s.url, id, groupOf(id), cite.get(id) || []);
  for (const x of extra) add(x.url, x.id, x.group, [x.cited]);
  return [...byUrl.values()].map((e) => ({ url: e.url, ids: e.ids, group: e.group, cited: [...e.cited].sort() }));
}

// ---------- estrazione testo ----------

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', egrave: 'è', eacute: 'é', agrave: 'à', ograve: 'ò', ugrave: 'ù', igrave: 'ì' };
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return String.fromCodePoint(n); } catch { return ' '; }
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}
export const normalizeSpaces = (s) => s.replace(/\s+/g, ' ').trim();

export function extractText(html) {
  let h = String(html).replace(/<!--[\s\S]*?-->/g, ' ');
  for (const t of ['script', 'style', 'noscript', 'svg', 'template', 'nav', 'footer', 'header']) {
    h = h.replace(new RegExp(`<${t}\\b[^>]*>[\\s\\S]*?</${t}\\s*>`, 'gi'), ' ');
  }
  let part = null;
  const main = h.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i);
  if (main) part = main[1];
  else {
    const arts = [...h.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article\s*>/gi)].map((m) => m[1]);
    if (arts.length) part = arts.join(' ');
  }
  if (part == null) {
    const body = h.match(/<body\b[^>]*>([\s\S]*?)(?:<\/body\s*>|$)/i);
    part = body ? body[1] : h;
  }
  return normalizeSpaces(decodeEntities(part.replace(/<[^>]*>/g, ' ')));
}

export async function extractPdfText(buf, maxPages = 30) {
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, disableFontFace: true, verbosity: 0 }).promise;
    const parts = [];
    for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      parts.push(tc.items.map((it) => it.str).join(' '));
    }
    await doc.destroy();
    return normalizeSpaces(parts.join(' '));
  } catch {
    return '';
  }
}

// ---------- confronto ----------

export const wordsOf = (t) => (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
export const numbersOf = (t) => new Set((t.match(/(?<![\p{L}\d])\d+(?:[.,]\d+)*/gu) || []).map((n) => n.replace(/,/g, '.')));

function bag(ws) { const m = new Map(); for (const w of ws) m.set(w, (m.get(w) || 0) + 1); return m; }
// Differenza percentuale tra insiemi di parole (bag of words): 0 = uguali, 100 = disgiunti.
export function diffPct(a, b) {
  const wa = wordsOf(a), wb = wordsOf(b);
  if (!wa.length && !wb.length) return 0;
  const ba = bag(wa), bb = bag(wb);
  let d = 0;
  for (const k of new Set([...ba.keys(), ...bb.keys()])) d += Math.abs((ba.get(k) || 0) - (bb.get(k) || 0));
  return (d / (wa.length + wb.length)) * 100;
}
export function newSentences(prev, cur, max = 3, maxLen = 200) {
  const split = (t) => t.split(/(?<=[.!?;])\s+/).map((s) => s.trim()).filter((s) => s.length >= 25);
  const old = new Set(split(prev));
  const out = [];
  for (const s of split(cur)) {
    if (old.has(s)) continue;
    out.push(s.length > maxLen ? s.slice(0, maxLen - 1).trimEnd() + '…' : s);
    if (out.length >= max) break;
  }
  return out;
}
const cap = (t) => (t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) : t);

// Fetched: {ok, httpStatus, error, text, hash}. Restituisce {snap, event}.
export function evaluate(entry, prev, fetched, now = new Date().toISOString()) {
  const base = { url: entry.url, ids: entry.ids, ...(prev || {}) };
  base.url = entry.url; base.ids = entry.ids;
  if (!fetched.ok) {
    const fails = (prev?.fails || 0) + 1;
    const status = fails >= 2 ? 'non raggiungibile' : 'errore';
    // 401/403/429: spesso il sito blocca i programmi automatici (editori via doi.org): segnalato una sola volta.
    const botBlocked = [401, 403, 429].includes(fetched.httpStatus);
    const report = fails >= 2 && (fails === 2 || (!botBlocked && (fails - 2) % 4 === 0));
    const snap = { ...base, status, fails, httpStatus: fetched.httpStatus ?? null, error: fetched.error || null, checked: now };
    return { snap, event: { status, report, fails, httpStatus: snap.httpStatus, error: snap.error } };
  }
  const text = cap(fetched.text || '');
  const words = wordsOf(fetched.text || '').length;
  const common = { url: entry.url, ids: entry.ids, hash: fetched.hash, words, text, checked: now, fails: 0, httpStatus: fetched.httpStatus ?? 200, error: null };
  if (!prev || !prev.hash) {
    const snap = { ...common, status: 'nuova', streak: 0, volatile: false, volatileReported: false };
    return { snap, event: { status: 'nuova', report: false } };
  }
  const identical = prev.hash === fetched.hash || prev.text === text;
  const pct = identical ? 0 : (text || prev.text) ? diffPct(prev.text || '', text) : null;
  const na = numbersOf(text), nb = numbersOf(prev.text || '');
  const added = [...na].filter((n) => !nb.has(n));
  const removed = [...nb].filter((n) => !na.has(n));
  const numChange = added.length > 0 || removed.length > 0;
  const textChange = pct == null ? !identical : pct > THRESHOLD_PCT;
  const changed = !identical && (numChange || textChange);
  let streak = changed ? (prev.streak || 0) + 1 : 0;
  let volatile = !!prev.volatile;
  let volatileReported = !!prev.volatileReported;
  let volatileNew = false;
  if (changed && !volatile && ((streak >= 2 && !numChange) || streak >= 3)) {
    volatile = true;
    if (!volatileReported) { volatileNew = true; volatileReported = true; }
  }
  const snap = { ...common, streak, volatile, volatileReported };
  let status = 'invariata';
  let report = false;
  if (volatileNew) status = 'volatile';
  else if (changed && volatile && !numChange) status = 'volatile';
  else if (changed) { status = 'cambiata'; report = true; }
  snap.status = status;
  const event = { status, report, volatileNew, pct: pct == null ? null : Math.round(pct * 10) / 10, numAdded: added.slice(0, 10), numRemoved: removed.slice(0, 10), numAddedTotal: added.length, numRemovedTotal: removed.length, sentences: changed ? newSentences(prev.text || '', text) : [] };
  return { snap, event };
}

// ---------- rete ----------

export async function fetchUrl(url, { timeout = 30000, attempts = 2, delay = 1000, fetchImpl = globalThis.fetch } = {}) {
  let last = { ok: false, error: 'nessun tentativo' };
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(delay);
    try {
      const res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/pdf;q=0.9,*/*;q=0.5' }, redirect: 'follow', signal: AbortSignal.timeout(timeout) });
      if (res.status >= 400) { last = { ok: false, httpStatus: res.status, error: 'HTTP ' + res.status }; continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const isPdf = ct.includes('pdf') || buf.subarray(0, 5).toString('latin1') === '%PDF-';
      if (isPdf) {
        const text = await extractPdfText(buf);
        return { ok: true, httpStatus: res.status, kind: 'pdf', text, hash: text ? sha(text) : sha(buf) };
      }
      const text = extractText(buf.toString('utf8'));
      return { ok: true, httpStatus: res.status, kind: 'html', text, hash: sha(text) };
    } catch (e) {
      last = { ok: false, error: String(e?.name === 'TimeoutError' ? 'timeout' : e?.cause?.code || e?.message || e).slice(0, 120) };
    }
  }
  return last;
}

// ---------- report ----------

export function renderReport(items, meta) {
  const L = [];
  const by = (s) => items.filter((i) => i.event.status === s);
  const changed = by('cambiata'), unreach = items.filter((i) => i.event.report && i.event.status === 'non raggiungibile');
  const vol = by('volatile').filter((i) => i.event.volatileNew);
  L.push('# Sorveglianza fonti', '');
  L.push(`Controllo del ${meta.date}: ${items.length} URL, ${changed.length} cambiate, ${unreach.length} non raggiungibili, ${vol.length} nuove pagine volatili, ${by('nuova').length} nuove (base), ${by('errore').length} errori al primo tentativo.`, '');
  const row = (i) => {
    const e = i.event;
    const out = [`- **${i.entry.ids.join(', ')}** — ${i.entry.url}`, `  - citata da: ${i.entry.cited.length ? i.entry.cited.join(', ') : '(nessuna scheda)'}`];
    if (e.status === 'cambiata') {
      out.push(`  - cambiata: ${e.pct == null ? 'contenuto binario diverso' : e.pct + '% di parole diverse'}`);
      if (e.numAddedTotal) out.push(`  - numeri comparsi: ${e.numAdded.join(', ')}${e.numAddedTotal > e.numAdded.length ? ' …' : ''}`);
      if (e.numRemovedTotal) out.push(`  - numeri scomparsi: ${e.numRemoved.join(', ')}${e.numRemovedTotal > e.numRemoved.length ? ' …' : ''}`);
      for (const s of e.sentences) out.push(`  - nuova frase: «${s}»`);
    } else if (e.status === 'non raggiungibile') {
      out.push(`  - non raggiungibile da ${e.fails} controlli consecutivi (${e.httpStatus ? 'HTTP ' + e.httpStatus : e.error || 'errore'})${[401, 403, 429].includes(e.httpStatus) ? ' — probabile blocco dei programmi automatici: controllare a mano una volta; non verrà più segnalata finché non cambia' : ''}`);
    } else if (e.status === 'volatile') {
      out.push('  - pagina volatile: cambia a ogni controllo senza numeri diversi; da ora non viene più segnalata come cambiata (solo se cambiano i numeri)');
    }
    return out.join('\n');
  };
  for (const [g, title] of GROUPS) {
    const rows = items.filter((i) => i.entry.group === g && (i.event.report || (i.event.status === 'volatile' && i.event.volatileNew)));
    if (!rows.length) continue;
    L.push(`## ${title}`, '');
    for (const status of ['cambiata', 'non raggiungibile', 'volatile']) {
      const r = rows.filter((i) => i.event.status === status);
      if (r.length) { L.push(`### ${status === 'volatile' ? 'Pagine volatili (segnalate una sola volta)' : status[0].toUpperCase() + status.slice(1)}`, ''); L.push(...r.map(row), ''); }
    }
  }
  if (!changed.length && !unreach.length && !vol.length) L.push('Nessuna fonte cambiata o non raggiungibile.', '');
  const summary = {
    date: meta.date, total: items.length, changed: changed.length, unreachable: unreach.length, volatileNew: vol.length,
    new: by('nuova').length, errors: by('errore').length,
    reached: items.filter((i) => i.fetchedOk).length,
    items: items.filter((i) => i.event.report || i.event.volatileNew).map((i) => ({ url: i.entry.url, ids: i.entry.ids, group: i.entry.group, status: i.event.status, pct: i.event.pct ?? null })),
  };
  L.push('## Riepilogo JSON', '', '```json', JSON.stringify(summary, null, 2), '```', '');
  return { markdown: L.join('\n'), summary };
}

// ---------- main ----------

export const snapFile = (dir, url) => path.join(dir, sha(url).slice(0, 16) + '.json');

export async function run({ root = ROOT, dir = process.env.SOURCES_DIR || path.join(root, '.cache/sources'), limit = Number(process.env.WATCH_LIMIT) || 0, pick = process.env.WATCH_PICK, delay = Number(process.env.WATCH_DELAY_MS ?? 1000), fetchImpl, log = console.log } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  let entries = collectSources(root);
  if (limit > 0 && limit < entries.length) {
    // campione deterministico (seed) per le prove: stesso insieme a ogni run
    const seed = pick || 'lunibu';
    entries = entries.map((e) => ({ e, k: sha(seed + e.url) })).sort((a, b) => (a.k < b.k ? -1 : 1)).slice(0, limit).map((x) => x.e);
  }
  const items = [];
  const date = new Date().toISOString().slice(0, 10);
  for (let n = 0; n < entries.length; n++) {
    const entry = entries[n];
    if (n > 0 && delay) await sleep(delay);
    const f = snapFile(dir, entry.url);
    let prev = null;
    try { prev = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* primo run */ }
    const fetched = await fetchUrl(entry.url, { fetchImpl, delay: delay ? 1000 : 0 });
    const { snap, event } = evaluate(entry, prev, fetched);
    fs.writeFileSync(f, JSON.stringify(snap));
    items.push({ entry, event, fetchedOk: fetched.ok });
    log(`${String(n + 1).padStart(3)}/${entries.length} ${event.status.padEnd(18)} ${entry.url}`);
  }
  const { markdown, summary } = renderReport(items, { date });
  fs.writeFileSync(path.join(dir, 'report.md'), markdown);
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(summary, null, 2));
  log(`Report: ${path.join(dir, 'report.md')} — ${summary.reached}/${summary.total} raggiunti, ${summary.changed} cambiate, ${summary.unreachable} non raggiungibili`);
  return { items, summary, markdown };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((e) => { console.error('watch-sources:', e?.message || e); }).finally(() => { process.exitCode = 0; });
}
