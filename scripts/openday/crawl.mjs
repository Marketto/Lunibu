// Raccolta automatica degli open day dai siti ufficiali di scuole e Comuni (estrazione a regole, nessuna AI).
// Eseguito in GitHub Actions (.github/workflows/openday.yml): nessun commit. Regole di buona educazione:
// robots.txt rispettato, User-Agent dichiarato, max 1 richiesta/s per host, max 8 host in parallelo, max 6 pagine per host.
// Input: public/data/places/<regione>.json (PLACES_DIR). Output: <OPENDAY_OUT>/<regione>-openday.json + report.json.
// Env: OPENDAY_BUDGET_MIN (300), OPENDAY_REGIONS (es. 12,03), OPENDAY_FIRST (12), OPENDAY_CACHE (.cache/openday),
//      OPENDAY_OUT (.cache/openday-out), OPENDAY_SCHOOLS (solo prove: lista di id), OPENDAY_TODAY (solo prove), OPENDAY_LIMIT_SCHOOLS (solo prove).
import { PUBLIC_SOURCES, crawlPublic } from './public.mjs';
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { decodeText } from '../places/lib.mjs';
import {
  USER_AGENT, parseHtml, findEvents, scoreLink, hostOf, sameSite, isOfficial, isSocial, parseRobots, ALLOW_ALL,
  matchSchools, inWindow, dayDiff,
} from './extract.mjs';

export const MAX_PAGES = 6, MAX_PDF_PAGES = 5, TIMEOUT_MS = 20000, TTL_DAYS = 7, MAX_BYTES = 6e6;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FREEMAIL = /(^|\.)(gmail|googlemail|hotmail|outlook|live|yahoo|libero|tiscali|virgilio|alice|icloud|pec)\.[a-z.]+$/;
/** URL http(s) valido, senza credenziali, con un nome di host plausibile (nell'anagrafe ci sono indirizzi email o testi scritti male). */
export const safeHttp = (u) => {
  if (!/^https?:\/\/[^\s]+$/i.test(u || '')) return null;
  try { const x = new URL(u.trim()); return !x.username && !x.password && /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(x.hostname) && !FREEMAIL.test(x.hostname.toLowerCase()) ? x.href : null; } catch { return null; }
};

/** Un host alla volta ≤ 1 richiesta/s (e crawl-delay del robots.txt, fino a 10 s). */
export function makeHostClient({ fetchImpl = fetch, minIntervalMs = 1000, timeoutMs = TIMEOUT_MS, sleepImpl = sleep } = {}) {
  let last = 0, interval = minIntervalMs;
  return {
    setDelay(sec) { if (Number.isFinite(sec) && sec > 0) interval = Math.max(minIntervalMs, Math.min(sec, 10) * 1000); },
    async get(url, { accept = 'text/html,application/xhtml+xml,application/pdf;q=0.8,*/*;q=0.1' } = {}) {
      const wait = last + interval - Date.now();
      if (wait > 0) await sleepImpl(wait);
      last = Date.now();
      const res = await fetchImpl(url, { headers: { 'user-agent': USER_AGENT, accept }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
      const buf = Buffer.from(await res.arrayBuffer()).subarray(0, MAX_BYTES);
      return { status: res.status, ok: res.ok, url: res.url || url, type: String(res.headers.get('content-type') || '').toLowerCase(), buf };
    },
  };
}

async function pdfLines(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true, disableFontFace: true, verbosity: 0 }).promise;
  const out = [];
  for (let p = 1; p <= Math.min(doc.numPages, MAX_PDF_PAGES); p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    let line = '';
    for (const it of tc.items) { line += it.str; if (it.hasEOL) { out.push(line); line = ''; } else line += ' '; }
    if (line.trim()) out.push(line);
  }
  return out;
}

/**
 * Visita un host (max 6 pagine) e restituisce { ok, error?, pages, pdfs, blocked, events }.
 * Gli eventi hanno le date non ancora filtrate e il campo interno `_win` (usato per l'abbinamento al plesso).
 */
/** Varianti da provare se il sito non risponde: molte scuole sono passate da .gov.it a .edu.it nel 2021,
 * e alcuni siti funzionano solo in http o senza «www». */
export function hostVariants(startUrl) {
  const out = [startUrl];
  try {
    const u = new URL(startUrl);
    const add = (h, proto = u.protocol) => { const v = `${proto}//${h}${u.pathname}${u.search}`; if (!out.includes(v)) out.push(v); };
    if (/\.gov\.it$/i.test(u.hostname)) add(u.hostname.replace(/\.gov\.it$/i, '.edu.it'));
    if (/^www\./i.test(u.hostname)) add(u.hostname.replace(/^www\./i, '')); else add('www.' + u.hostname);
    if (u.protocol === 'https:') add(u.hostname, 'http:');
  } catch { /* url non valido */ }
  return out.slice(0, 4);
}

export async function crawlHost(startUrl, opts) {
  let last;
  for (const v of hostVariants(startUrl)) {
    last = await crawlHostOnce(v, opts);
    // si passa alla variante successiva solo se il sito non risponde affatto (rete/DNS/TLS), non se il robots.txt vieta
    if (last.ok || last.blocked || !/fetch failed|timeout|ENOTFOUND|certificate/i.test(last.error || '')) { if (v !== startUrl) last.via = v; return last; }
  }
  return last;
}

async function crawlHostOnce(startUrl, { client, today, log = () => {} }) {
  const res = { ok: false, pages: 0, pdfs: 0, blocked: 0, events: [], urls: [] };
  const origin = new URL(startUrl).origin;
  let robots = ALLOW_ALL;
  try {
    const r = await client.get(origin + '/robots.txt', { accept: 'text/plain,*/*;q=0.1' });
    if (r.status >= 500) { res.error = `robots.txt HTTP ${r.status}`; return res; }
    if (r.ok) { robots = parseRobots(decodeText(r.buf)); client.setDelay(robots.delay); }
  } catch (e) { res.error = `robots.txt: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`; return res; }
  const allowed = (u) => { const x = new URL(u); return robots.allowed(x.pathname + x.search); };
  const visited = new Set();
  let home = null;

  const visit = async (url) => {
    if (res.pages >= MAX_PAGES || visited.has(url)) return null;
    visited.add(url);
    if (!allowed(url)) { res.blocked++; return null; }
    let r;
    try { r = await client.get(url); } catch (e) { if (!res.error) res.error = e.name === 'TimeoutError' ? 'timeout' : e.message; return null; }
    res.pages++;
    if (!r.ok) { if (!res.error) res.error = `HTTP ${r.status}`; return null; }
    if (!sameSite(startUrl, r.url) && url === startUrl) { const h = hostOf(r.url); if (!h || isSocial(h)) return null; }
    res.urls.push(r.url);
    const isPdf = /pdf/.test(r.type) || /\.pdf(\?|$)/i.test(r.url);
    if (isPdf) {
      res.pdfs++;
      try {
        const lines = (await pdfLines(r.buf)).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
        res.events.push(...findEvents(lines, { today, url: r.url, pageTitle: decodeURIComponent(r.url.split('/').pop().replace(/\.pdf.*$/i, '')).replace(/[-_+]+/g, ' ') }));
      } catch (e) { log(`  PDF non leggibile ${r.url}: ${e.message}`); }
      return null;
    }
    if (!/html|xml|text/.test(r.type) && r.type) return null;
    const page = parseHtml(decodeText(r.buf), r.url);
    res.events.push(...findEvents(page.lines, { today, url: r.url, pageTitle: page.title }));
    return { ...page, finalUrl: r.url };
  };

  home = await visit(startUrl);
  if (!home) { res.ok = res.pages > 0 && !res.error; return res; }
  res.ok = true;
  res.finalUrl = home.finalUrl;
  const pool = [...home.links];
  if (home.wordpress) { const s = await visit(origin + '/?s=open+day'); if (s) pool.push(...s.links); }
  const seen = new Set([...visited]);
  const cands = [];
  for (const l of pool) {
    if (seen.has(l.url) || !sameSite(startUrl, l.url) || isSocial(hostOf(l.url))) continue;
    const sc = scoreLink(l);
    if (!sc) continue;
    if (/\.(jpe?g|png|gif|webp|docx?|xlsx?|zip|mp4)(\?|$)/i.test(l.url)) continue;
    seen.add(l.url); cands.push({ ...l, sc });
  }
  cands.sort((a, b) => b.sc - a.sc); // a parità resta l'ordine di comparsa
  for (const c of cands) { if (res.pages >= MAX_PAGES) break; await visit(c.url); }
  return res;
}

// ---------- cache per host ----------
const cachePath = (dir, host) => join(dir, createHash('sha1').update(host).digest('hex').slice(0, 16) + '.json');
function readCache(dir, host) { try { return JSON.parse(readFileSync(cachePath(dir, host), 'utf8')); } catch { return null; } }
function writeCache(dir, host, v) { mkdirSync(dir, { recursive: true }); writeFileSync(cachePath(dir, host), JSON.stringify({ host, ...v })); }
// I siti che non rispondevano (rete/DNS/TLS) si ritentano sempre: ora ci sono le varianti .edu.it/www/http.
const fresh = (c, today) => c && (c.ok || !/fetch failed|timeout|ENOTFOUND|certificate/i.test(c.error || '')) && dayDiff(today, c.fetched) < (c.ok ? TTL_DAYS : 1);

// ---------- elenco delle strutture da cercare ----------
/** Per ogni regione: gruppi per host. Scuole con web; nidi con web, altrimenti sito del Comune (IndicePA). */
export function buildHosts(region) {
  const comuni = new Map((region.comuni || []).map((c) => [c.istat, c]));
  const groups = new Map();
  const add = (kind, p, url, source) => {
    const u = safeHttp(url); const host = u && hostOf(u);
    if (!host || isSocial(host)) return;
    const g = groups.get(host) || { host, url: u, source, entities: [] };
    if (u.length < g.url.length && g.source === source) g.url = u;
    g.entities.push({ id: p.id, name: p.name, comune: p.comune, istat: p.istat, kind, source });
    groups.set(host, g);
  };
  for (const s of region.schools || []) add('scuola', s, s.web, 'sito-scuola');
  for (const n of region.nidi || []) {
    if (safeHttp(n.web)) add('nido', n, n.web, 'sito-scuola');
    else add('nido', n, comuni.get(n.istat)?.site, 'sito-comune');
  }
  // lo stesso host può servire strutture con fonte diversa (sito di un Comune citato anche da una scuola): la fonte è per struttura
  return [...groups.values()];
}

/** Associa gli eventi grezzi di un host alle strutture; restituisce { id: [evento] }. Funzione pura. */
export function attachEvents(group, rawEvents, { today, fetched, registeredUrl, finalUrl }) {
  const out = {};
  const official = isOfficial(registeredUrl, finalUrl || registeredUrl);
  // stesso evento (date e testo uguali) ripetuto su più pagine, p.es. home e articolo: se ne tiene uno (l'URL più corto)
  const push = (id, ev) => {
    (out[id] ||= []);
    const i = out[id].findIndex((x) => x.dates.join() === ev.dates.join() && (x.url === ev.url || x.text === ev.text));
    if (i < 0) out[id].push(ev); else if (ev.url.length < out[id][i].url.length) out[id][i] = ev;
  };
  for (const raw of rawEvents) {
    const dates = raw.dates.filter((d) => inWindow(d, today));
    if (!dates.length) continue;
    const base = { dates, ...(raw.times.length ? { times: raw.times } : {}), text: raw.text, url: raw.url, pageTitle: raw.pageTitle, mentionsInfanzia: raw.mentionsInfanzia };
    const specific = matchSchools(raw._win, group.entities);
    for (const e of specific.length ? specific : group.entities) {
      const comuneWide = e.source === 'sito-comune';
      // sul sito del Comune un open day senza il nome della struttura vale solo se parla di nido/infanzia
      if (!specific.length && comuneWide && !raw.mentionsInfanzia) continue;
      const scope = specific.length ? {} : comuneWide ? { comune: true } : { istituto: true };
      push(e.id, { ...base, ...scope, source: e.source, official, fetched });
    }
  }
  for (const id of Object.keys(out)) out[id].sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.url.localeCompare(b.url));
  return out;
}

/** Client per le fonti degli enti: rispetta robots.txt di ogni host (cache per host) e l'intervallo tra richieste. */
async function publicGetter(fetchImpl, minIntervalMs) {
  const hosts = new Map();
  return async (url) => {
    const origin = new URL(url).origin;
    let h = hosts.get(origin);
    if (!h) {
      const client = makeHostClient({ fetchImpl, minIntervalMs: Math.max(minIntervalMs, 2000) });
      let robots = ALLOW_ALL;
      try { const r = await client.get(origin + '/robots.txt', { accept: 'text/plain,*/*;q=0.1' }); if (r.ok) { robots = parseRobots(decodeText(r.buf)); client.setDelay(robots.delay); } } catch { /* senza robots.txt leggibile si procede con prudenza */ }
      h = { client, robots }; hosts.set(origin, h);
    }
    const u = new URL(url);
    if (!h.robots.allowed(u.pathname + u.search)) return { ok: false, status: 'robots', buf: Buffer.alloc(0), url };
    return h.client.get(url);
  };
}

/** Esegue i task con al massimo `n` in parallelo. */
export async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } }));
}

export async function run(opts = {}) {
  const env = process.env;
  const placesDir = resolve(opts.placesDir || env.PLACES_DIR || 'public/data/places');
  const cacheDir = resolve(opts.cacheDir || env.OPENDAY_CACHE || '.cache/openday');
  const outDir = resolve(opts.outDir || env.OPENDAY_OUT || '.cache/openday-out');
  const today = opts.today || env.OPENDAY_TODAY || new Date().toISOString().slice(0, 10);
  const budgetMs = (+(opts.budgetMin ?? env.OPENDAY_BUDGET_MIN) || 300) * 60e3;
  const only = String(opts.regions ?? env.OPENDAY_REGIONS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  const first = String(opts.first ?? env.OPENDAY_FIRST ?? '12').split(',').map((x) => x.trim()).filter(Boolean);
  const onlySchools = new Set(String(opts.schools ?? env.OPENDAY_SCHOOLS ?? '').split(',').map((x) => x.trim()).filter(Boolean));
  const limitSchools = +(opts.limitSchools ?? env.OPENDAY_LIMIT_SCHOOLS) || 0;
  const log = opts.log || console.log;
  const fetchImpl = opts.fetchImpl || fetch;
  const minIntervalMs = opts.minIntervalMs ?? 1000;
  const started = Date.now();
  mkdirSync(outDir, { recursive: true });
  const report = { today, started: new Date().toISOString(), regions: {}, totals: { hosts: 0, hostsFromCache: 0, hostsFailed: 0, hostsBlocked: 0, pages: 0, pdfs: 0, schoolsWithEvents: 0, events: 0 }, failures: [] };

  let codes = readdirSync(placesDir).filter((f) => /^\d\d\.json$/.test(f)).map((f) => f.slice(0, 2)).filter((c) => !only.length || only.includes(c)).sort();
  codes = [...first.filter((c) => codes.includes(c)), ...codes.filter((c) => !first.includes(c))];
  const samples = [];

  for (const code of codes) {
    const region = JSON.parse(readFileSync(join(placesDir, `${code}.json`), 'utf8'));
    let groups = buildHosts(region);
    if (onlySchools.size) groups = groups.map((g) => ({ ...g, entities: g.entities.filter((e) => onlySchools.has(e.id)) })).filter((g) => g.entities.length);
    if (limitSchools) { let n = 0; groups = groups.filter((g) => (n < limitSchools ? (n += g.entities.length, true) : false)); }
    const rep = report.regions[code] = { hosts: groups.length, visited: 0, fromCache: 0, failed: 0, blocked: 0, skippedBudget: 0, pages: 0, pdfs: 0, schoolsWithEvents: 0, events: 0 };
    const items = {}, checked = {};
    log(`[openday] regione ${code}: ${groups.length} host`);
    await pool(groups, 8, async (g) => {
      const over = Date.now() - started > budgetMs;
      let c = readCache(cacheDir, g.host);
      if (!fresh(c, today)) {
        if (over) { if (!c) { rep.skippedBudget++; return; } rep.fromCache++; } // fuori budget: copia vecchia se c'è
        else {
          const client = makeHostClient({ fetchImpl, minIntervalMs });
          let r;
          try { r = await crawlHost(g.url, { client, today, log }); } catch (e) { r = { ok: false, error: e.message, pages: 0, pdfs: 0, blocked: 0, events: [] }; }
          c = { fetched: today, ok: r.ok, error: r.error, pages: r.pages, pdfs: r.pdfs, blocked: r.blocked, finalUrl: r.finalUrl, events: r.events };
          writeCache(cacheDir, g.host, c);
          rep.visited++; rep.pages += r.pages; rep.pdfs += r.pdfs;
          if (r.blocked && !r.ok) rep.blocked++;
        }
      } else rep.fromCache++;
      if (!c.ok) { rep.failed++; report.failures.push(`${g.host}: ${c.error || 'nessuna pagina'}`); return; }
      for (const e of g.entities) checked[e.id] = c.fetched;
      Object.assign(items, attachEvents(g, c.events || [], { today, fetched: c.fetched, registeredUrl: g.url, finalUrl: c.finalUrl }));
    });
    // elenchi degli enti (Comuni, Municipi): si aggiungono agli eventi trovati sui siti delle strutture
    // (nei test con fetch finto si attivano solo se richiesto: opts.public)
    const usePublic = opts.public ?? (!opts.fetchImpl && env.OPENDAY_PUBLIC !== '0');
    if (usePublic && PUBLIC_SOURCES.some((x) => x.region === code) && Date.now() - started <= budgetMs) {
      try {
        const pub = await crawlPublic(region, { code, today, get: await publicGetter(fetchImpl, minIntervalMs), pdfLines, log });
        rep.public = pub.report;
        for (const [id, evs] of Object.entries(pub.items)) {
          checked[id] = today;
          for (const ev of evs) {
            (items[id] ||= []);
            if (!items[id].some((x) => x.dates.join() === ev.dates.join() && x.url === ev.url)) items[id].push(ev);
          }
          items[id].sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.url.localeCompare(b.url));
        }
      } catch (e) { rep.public = { error: e.message }; log(`[openday] fonti pubbliche ${code}: ${e.message}`); }
    }
    const ids = Object.keys(items);
    rep.schoolsWithEvents = ids.length; rep.events = ids.reduce((n, id) => n + items[id].length, 0);
    for (const id of ids.slice(0, 3)) samples.push({ region: code, id, ...items[id][0] });
    for (const k of Object.keys(report.totals)) if (k in rep) report.totals[k] += rep[k];
    report.totals.hosts += rep.hosts;
    report.totals.hostsFromCache += rep.fromCache; report.totals.hostsFailed += rep.failed; report.totals.hostsBlocked += rep.blocked;
    const sorted = Object.fromEntries(Object.keys(items).sort().map((k) => [k, items[k]]));
    writeFileSync(join(outDir, `${code}-openday.json`), JSON.stringify({ region: code, generated: new Date().toISOString(), method: 'estrazione automatica a regole', checked, items: sorted }));
    log(`[openday] ${code}: host visitati ${rep.visited}, da cache ${rep.fromCache}, falliti ${rep.failed}, pagine ${rep.pages}, PDF ${rep.pdfs}, strutture con eventi ${ids.length}`);
  }
  report.totals.hosts = Object.values(report.regions).reduce((n, r) => n + r.hosts, 0);
  report.totals.schoolsWithEvents = Object.values(report.regions).reduce((n, r) => n + r.schoolsWithEvents, 0);
  report.totals.events = Object.values(report.regions).reduce((n, r) => n + r.events, 0);
  report.samples = samples.slice(0, 10);
  report.failures = report.failures.slice(0, 200);
  report.elapsedMin = +((Date.now() - started) / 60e3).toFixed(1);
  writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  log(`[openday] totale: ${JSON.stringify(report.totals)}`);
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((e) => { console.error(e); process.exitCode = 0; }); // non fa mai fallire il workflow
}
