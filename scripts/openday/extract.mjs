// Estrazione a regole (nessuna AI) degli open day da pagine HTML/PDF di scuole e Comuni.
// Funzioni pure, testate in tests/openday.test.js. Usate da scripts/openday/crawl.mjs.
import { nameKey } from '../places/lib.mjs';

export const USER_AGENT = 'LunibuOpenDay/1.0 (+https://github.com/Marketto/Lunibu)';
export const KEYWORD_RE = /open[\s-]?day|scuol[ae]\s+apert[ae]|porte\s+apert[ae]|giornat[ae]\s+di\s+(?:scuola\s+)?apert(?:ura|a|e)|incontr[io]\s+di\s+presentazione/i;
export const INFANZIA_RE = /infanzia|\bnidi?\b|asil[oi]|materna|sezione\s+primavera|0\s*[-–]\s*[36]\b|zerosei/i;
// Eventi che non riguardano le iscrizioni dei piccoli (orientamento in uscita, progetti, fiere): esclusi.
export const NOT_RE = /erasmus|salone\s+dello\s+studente|universit|orientamento\s+in\s+uscita|istituti?\s+superior|scuol[ae]\s+superior|secondaria\s+di\s+(?:ii|secondo)\s+grado|campus\s+orienta|pon\b|pnrr/i;
const WIN_BEFORE = 30, WIN_AFTER = 300; // giorni

// ---------- date ----------
const MONTHS = { gen: 1, gennaio: 1, feb: 2, febbraio: 2, mar: 3, marzo: 3, apr: 4, aprile: 4, mag: 5, maggio: 5, giu: 6, giugno: 6, lug: 7, luglio: 7, ago: 8, agosto: 8, set: 9, sett: 9, settembre: 9, ott: 10, ottobre: 10, nov: 11, novembre: 11, dic: 12, dicembre: 12 };
const MONTH_ALT = 'gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|sett|gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic';
const WD = '(?:(?:lun|mar|mer|gio|ven)ed[iì]|sabato|domenica)\\s+';
const RE_TEXT = new RegExp(`(?<![\\d/.])((?:\\d{1,2}\\s*[°º]?\\s*(?:,|\\be\\b|\\bed\\b|-|–|—|\\bal\\b|\\/)\\s*(?:${WD})?)*\\d{1,2})\\s*[°º]?\\s+(${MONTH_ALT})\\b\\.?(?:\\s*,?\\s*(20\\d{2})\\b)?`, 'gi');
const RE_NUM = /(?<![\d./-])(\d{1,2})([/.-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?!\d)(?!\s*(?:anni|ann\b|mesi))/g;
const RE_TIME = /(?<![\d:.,/-])([01]?\d|2[0-3])\s*[:.]\s*([0-5]\d)(?![\d]|[./-]\d)/g;

const pad = (n) => String(n).padStart(2, '0');
export const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const validDate = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
export const dayDiff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5); // a - b in giorni

/** Anno scolastico di «oggi»: settembre-dicembre → anno X, gennaio-agosto → X-1 (l'anno X+1 vale per gennaio-agosto). */
export function yearFor(month, today) {
  const [y, m] = today.split('-').map(Number);
  const startYear = m >= 9 ? y : y - 1;
  return month >= 9 ? startYear : startYear + 1;
}

/** Date (YYYY-MM-DD) citate in un testo, in ordine di comparsa e senza duplicati. Senza anno: anno scolastico corrente. */
export function parseDates(text, today) { return [...new Set(scanDates(text, today).map((f) => f.iso))]; }

// Date di pubblicazione/revisione («Pubblicato: 04.12.2026») non sono date di eventi: si ignorano nella ricerca delle date.
const RE_META_DATE = /(?:pubblicat[oa]|revisione|aggiornat[oa]|modificat[oa]|inserit[oa]|ultimo aggiornamento|data di pubblicazione)\s*(?:il|del|:)?\s*:?\s*(?:\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|\d{1,2}\s+[a-zì]+\s+\d{4})/gi;
const maskMeta = (t) => t.replace(RE_META_DATE, (m) => ' '.repeat(m.length));

/** Date con la posizione nel testo ({ at, iso }), in ordine di comparsa. */
export function scanDates(text, today) {
  const found = [];
  const spans = [];
  const t = maskMeta(String(text || ''));
  for (const m of t.matchAll(RE_TEXT)) {
    const month = MONTHS[m[2].toLowerCase()];
    if (!month) continue;
    const year = m[3] ? +m[3] : yearFor(month, today);
    const parts = [...m[1].matchAll(/(\d{1,2})\s*[°º]?\s*(,|\be\b|\bed\b|-|–|—|\bal\b|\/)?/gi)].map((x) => ({ n: +x[1], sep: (x[2] || '').toLowerCase() }));
    const days = [];
    parts.forEach((p, i) => {
      days.push(p.n);
      const next = parts[i + 1];
      if (next && /^(al|-|–|—)$/.test(p.sep) && next.n > p.n && next.n - p.n <= 7) for (let d = p.n + 1; d < next.n; d++) days.push(d);
    });
    for (const d of days) if (validDate(year, month, d)) found.push({ at: m.index, iso: iso(year, month, d) });
    spans.push([m.index, m.index + m[0].length]);
  }
  for (const m of t.matchAll(RE_NUM)) {
    if (spans.some(([a, b]) => m.index >= a && m.index < b)) continue;
    const d = +m[1], mo = +m[3];
    let y = m[4] ? +m[4] : null;
    if (y == null && m[2] !== '/') continue; // «10.30» o «12-12» senza anno possono essere orari o intervalli
    if (y != null && y < 100) y += 2000;
    if (y == null) y = yearFor(mo, today);
    if (mo >= 1 && mo <= 12 && validDate(y, mo, d)) found.push({ at: m.index, iso: iso(y, mo, d) });
  }
  return found.sort((a, b) => a.at - b.at);
}

/** Orari hh:mm / hh.mm normalizzati «HH:MM», senza duplicati. */
export function parseTimes(text) {
  const out = [];
  for (const m of String(text || '').matchAll(RE_TIME)) out.push(`${pad(+m[1])}:${m[2]}`);
  return [...new Set(out)];
}

export const inWindow = (d, today) => { const k = dayDiff(d, today); return k >= -WIN_BEFORE && k <= WIN_AFTER; };

// ---------- HTML ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', egrave: 'è', eacute: 'é', agrave: 'à', igrave: 'ì', ograve: 'ò', ugrave: 'ù', Egrave: 'È', Eacute: 'É', Agrave: 'À', ndash: '–', mdash: '—', laquo: '«', raquo: '»', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', deg: '°', ordm: 'º', hellip: '…' };
export function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1); try { return String.fromCodePoint(n); } catch { return ' '; } }
    return ENT[e] ?? ENT[e.toLowerCase()] ?? m;
  });
}
export const cleanText = (s) => decodeEntities(s).replace(/[\u0000-\u001f\u007f­​-‏﻿]/g, ' ').replace(/\s+/g, ' ').trim();

/** HTML → { title, lines, links, wordpress }. */
export function parseHtml(html, baseUrl) {
  const h = String(html || '');
  const title = cleanText((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const wordpress = /<meta[^>]+name=["']generator["'][^>]+content=["'][^"']*wordpress/i.test(h) || /<meta[^>]+content=["'][^"']*wordpress[^"']*["'][^>]+name=["']generator["']/i.test(h);
  const links = [];
  for (const m of h.matchAll(/<a\b[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = decodeEntities(m[1] ?? m[2]).trim();
    if (!href || /^(mailto:|tel:|javascript:|#)/i.test(href)) continue;
    let u; try { u = new URL(href, baseUrl); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    u.hash = '';
    links.push({ url: u.href, text: cleanText(m[3].replace(/<[^>]+>/g, ' ')) });
  }
  const body = h.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|ul|ol|h[1-6]|tr|td|th|table|section|article|header|footer|blockquote|dt|dd|figcaption)>|<(p|div|li|h[1-6]|tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return { title, lines: toUnits(body.split('\n')), links, wordpress };
}

/** Righe pulite; quelle molto lunghe si spezzano per frase. */
export function toUnits(rawLines) {
  const out = [];
  for (const r of rawLines) {
    const l = cleanText(r);
    if (!l) continue;
    if (l.length <= 500) out.push(l);
    else for (const p of l.split(/(?<=[.!?])\s+(?=[A-ZÀÈÉÌÒÙ0-9«"“])/)) { const q = p.trim(); if (q) out.push(q); }
  }
  return out;
}

// ---------- eventi ----------
function excerpt(text, from) {
  if (text.length <= 280) return text;
  let a = Math.max(0, from - 40);
  if (a > 0) { const sp = text.indexOf(' ', a); a = sp > 0 && sp - a < 20 ? sp + 1 : a; }
  let b = a + 280;
  if (b < text.length) { const sp = text.lastIndexOf(' ', b); b = sp > a + 200 ? sp : b; }
  return (a > 0 ? '… ' : '') + text.slice(a, b).trim() + (b < text.length ? ' …' : '');
}

/** Eventi (parola chiave + data) in un elenco di righe. Date NON ancora filtrate per finestra. */
export function findEvents(lines, { today, url, pageTitle = '' }) {
  const evs = [], seen = new Set();
  lines.forEach((line, i) => {
    const km = line.match(KEYWORD_RE);
    if (!km) return;
    // Finestra minima: la riga con la parola chiave; senza data si aggiungono fino a 2 righe seguenti (se non hanno altre parole chiave),
    // poi la riga precedente se breve. Trovata la data, solo una riga seguente breve che contiene un orario (non unisce altri eventi).
    let parts = [line], kwOffset = km.index;
    let dates = scanDates(parts.join(' '), today);
    for (let k = 1; !dates.length && k <= 2 && i + k < lines.length && !KEYWORD_RE.test(lines[i + k]); k++) { parts.push(lines[i + k]); dates = scanDates(parts.join(' '), today); }
    if (!dates.length && i > 0 && lines[i - 1].length <= 80 && !KEYWORD_RE.test(lines[i - 1])) {
      parts = [lines[i - 1], line]; kwOffset = lines[i - 1].length + 1 + km.index; dates = scanDates(parts.join(' '), today);
    }
    if (!dates.length) return;
    const nxt = lines[i + parts.length - (parts[0] === line ? 0 : 1)];
    if (nxt && nxt.length <= 120 && !KEYWORD_RE.test(nxt) && !scanDates(nxt, today).length && parseTimes(nxt).length && !parseTimes(parts.join(' ')).length) parts.push(nxt);
    let win = parts.join(' ');
    if (win.length > 600) win = win.slice(0, 600);
    const iso = [...new Set(scanDates(win, today).map((f) => f.iso))];
    if (!iso.length) return;
    const key = iso.join(',') + '|' + url;
    if (seen.has(key)) return;
    seen.add(key);
    const dAt = scanDates(win, today)[0].at;
    if (NOT_RE.test(win) && !INFANZIA_RE.test(win)) return;
    evs.push({ dates: iso, times: parseTimes(win), text: excerpt(win, dAt - kwOffset > 140 ? dAt - 140 : Math.min(kwOffset, dAt)), url, pageTitle, mentionsInfanzia: INFANZIA_RE.test(win), _win: win });
  });
  return evs;
}

// ---------- link ----------
/** Punteggio di un link: open day/scuola aperta/porte aperte 3; iscrizioni/orientamento 2; infanzia/nido 1; 0 = non interessa. */
export function scoreLink({ url, text }) {
  const s = `${text} ${decodeURIComponentSafe(url)}`.toLowerCase().replace(/[_+]/g, ' ');
  let best = 0;
  if (/open[\s-]?day|scuol[ae][\s-]+apert[ae]|porte[\s-]+apert[ae]/.test(s)) best = 3;
  else if (/iscrizion|orientament/.test(s)) best = 2;
  else if (/infanzia|\bnidi?\b|asil[oi]/.test(s)) best = 1;
  return best;
}
const decodeURIComponentSafe = (u) => { try { return decodeURIComponent(u); } catch { return u; } };

// ---------- domini ----------
export const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; } };
export function baseDomain(host) {
  const p = String(host).split('.');
  return /\.(edu|gov|org|com|net|eu)\.it$/.test(host) && p.length >= 3 ? p.slice(-3).join('.') : p.slice(-2).join('.');
}
export const sameSite = (a, b) => baseDomain(hostOf(a) || '') === baseDomain(hostOf(b) || '');
export const isOfficialDomain = (host) => /(^|\.)(edu|gov)\.it$/.test(host) || /^comune\./.test(host) || /\.comune\./.test(host) || /(^|\.)comune\.[a-z-]+\.[a-z]{2}\.it$/.test(host);
const SOCIAL = /(^|\.)(facebook|instagram|twitter|x|youtube|youtu|tiktok|linkedin|google|wa|whatsapp|t)\.(com|be|me|it)$|^(bit\.ly|goo\.gl)$/;
export const isSocial = (host) => SOCIAL.test(host);
/** Un host dichiarato nell'anagrafe ufficiale è ufficiale; se la home rimanda ad altro dominio conta solo il dominio (.edu.it, .gov.it, comune.*). */
export function isOfficial(registeredUrl, finalUrl) {
  const f = hostOf(finalUrl);
  return hostOf(registeredUrl) === f || sameSite(registeredUrl, finalUrl) || (!!f && isOfficialDomain(f));
}

// ---------- robots.txt ----------
export function parseRobots(txt, agent = 'lunibuopenday') {
  const groups = []; let cur = null, lastWasAgent = false;
  for (const raw of String(txt || '').split(/\r?\n/)) {
    const l = raw.replace(/#.*/, '').trim();
    const m = l.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) { if (!l) lastWasAgent = false; continue; }
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [], delay: null }; groups.push(cur); }
      cur.agents.push(v.toLowerCase()); lastWasAgent = true;
    } else if (cur) {
      lastWasAgent = false;
      if (k === 'allow' || k === 'disallow') cur.rules.push({ allow: k === 'allow', path: v });
      else if (k === 'crawl-delay' && Number.isFinite(+v)) cur.delay = +v;
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a && agent.includes(a) && a !== '*'));
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  const rules = use.flatMap((g) => g.rules).filter((r) => r.path);
  const rx = (p) => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'));
  const compiled = rules.map((r) => ({ ...r, re: rx(r.path), len: r.path.length }));
  return {
    delay: use.find((g) => g.delay != null)?.delay ?? null,
    allowed(pathAndQuery) {
      let best = null;
      for (const r of compiled) if (r.re.test(pathAndQuery) && (!best || r.len > best.len || (r.len === best.len && r.allow))) best = r;
      return !best || best.allow;
    },
  };
}
export const ALLOW_ALL = { delay: null, allowed: () => true };

// ---------- plesso ----------
const STOP = new Set('scuola scuole infanzia materna statale paritaria plesso istituto comprensivo primaria nido asilo via viale piazza corso largo di del della dei delle degli dello dell al alla il la le lo gli ic sc inf sezione primavera'.split(' '));
/** Parole distintive del nome (senza parole comuni né il nome del comune). */
export function nameTokens(name, comune = '') {
  const skip = new Set(nameKey(comune).split(' '));
  return nameKey(name).split(' ').filter((t) => (t.length >= 3 || /^\d+$/.test(t)) && !STOP.has(t) && !skip.has(t));
}
/** Scuole dell'elenco (con { id, name, comune }) il cui nome distintivo compare per intero nel testo. */
export function matchSchools(text, entities) {
  const have = new Set(nameKey(text).split(' '));
  return entities.filter((e) => { const t = nameTokens(e.name, e.comune); return t.length > 0 && t.every((x) => have.has(x)); });
}
