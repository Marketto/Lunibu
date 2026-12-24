// Open day pubblicati dagli enti (Comuni, Municipi) in elenchi che riguardano molte strutture: pagine di avvisi e PDF.
// Si usano insieme ai siti delle singole strutture (crawl.mjs). Ogni evento indica l'ente e la pagina da cui viene.
// Prima fonte: Roma Capitale, «Informazioni di servizio» di ogni Municipio per scuole dell'infanzia capitoline e nidi.
import { KEYWORD_RE, cleanText, inWindow, matchSchools, parseHtml, parseTimes, scanDates } from './extract.mjs';

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv'];
const ROMA_BASE = 'https://www.comune.roma.it/web/it/informazioni-di-servizio.page';

/** Fonti configurate. `lists`: pagine elenco da cui seguire gli avvisi di open day; `entities(region)`: strutture abbinabili. */
export const PUBLIC_SOURCES = [
  {
    id: 'roma-capitale', ente: 'Roma Capitale', region: '12', istat: '058091',
    lists: ROMAN.flatMap((r) => ['scuola_dellinfanzia', 'asili_nido'].map((t) => ({ url: `${ROMA_BASE}?mun=municipio_${r}&tem=${t}`, label: `Municipio ${r.toUpperCase()}` }))),
    // strutture del Comune: scuole dell'infanzia comunali e nidi (gli elenchi riguardano le strutture capitoline)
    entities: (region) => [
      ...(region.schools || []).filter((s) => s.istat === '058091' && s.gestione === 'comunale').map((s) => ({ id: s.id, name: s.name, comune: s.comune, kind: 'scuola' })),
      ...(region.nidi || []).filter((n) => n.istat === '058091').map((n) => ({ id: n.id, name: n.name, comune: n.comune, kind: 'nido' }))
    ],
    maxItemsPerList: 3
  }
];

/** Link agli avvisi di open day in una pagina elenco (testo del link con «open day» o simili). */
export function openDayLinks(html, baseUrl) {
  const out = [];
  for (const m of String(html).matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = cleanText(m[2].replace(/<[^>]+>/g, ' '));
    if (!KEYWORD_RE.test(text)) continue;
    let url; try { url = new URL(m[1].replace(/&amp;/g, '&'), baseUrl).href; } catch { continue; }
    if (!out.some((x) => x.url === url)) out.push({ url, text });
  }
  return out;
}

/** Link ai documenti (PDF) allegati a un avviso. */
export function documentLinks(html, baseUrl) {
  const out = [];
  for (const m of String(html).matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    const h = m[1].replace(/&amp;/g, '&');
    if (!/\.pdf(\?|$)|\/web-resources\/cms\/documents\//i.test(h)) continue;
    let url; try { url = new URL(h, baseUrl).href; } catch { continue; }
    if (!out.includes(url)) out.push(url);
  }
  return out.slice(0, 6);
}

/**
 * Eventi per struttura da un elenco con molte strutture (tabella di un PDF o testo di un avviso).
 * Ogni riga con una data si abbina alla struttura nominata nella stessa riga o nelle 3 precedenti (la più vicina);
 * le date di una struttura si raccolgono finché non compare il nome di un'altra.
 * Funzione pura: restituisce { id: [{ dates, times?, text, url, pageTitle }] }.
 */
export function eventsByStructure(lines, entities, { today, url, pageTitle = '' }) {
  const out = {};
  const named = lines.map((l) => matchSchools(l, entities));
  let current = null;
  lines.forEach((line, i) => {
    if (named[i].length === 1) current = { e: named[i][0], at: i };
    else if (named[i].length > 1) current = null; // riga ambigua (più strutture): non si abbina
    const dates = scanDates(line, today).map((f) => f.iso).filter((d) => inWindow(d, today));
    if (!dates.length || !current || i - current.at > 6) return;
    const win = lines.slice(current.at, i + 1).join(' ').slice(0, 400);
    const ev = { dates: [...new Set(dates)], times: parseTimes(line), text: win.slice(0, 280), url, pageTitle };
    const list = (out[current.e.id] ||= []);
    const same = list.find((x) => x.url === url && x.text === ev.text);
    if (same) same.dates = [...new Set([...same.dates, ...ev.dates])].sort();
    else list.push(ev);
  });
  for (const id of Object.keys(out)) for (const ev of out[id]) if (!ev.times.length) delete ev.times;
  return out;
}

/**
 * Visita le fonti pubbliche di una regione. `get(url)` → { ok, status, type, buf, url }; `pdfLines(buf)` → righe.
 * Restituisce { items: { id: [evento] }, report }.
 */
export async function crawlPublic(region, { code, today, get, pdfLines, log = () => {} }) {
  const items = {}, report = { sources: 0, lists: 0, notices: 0, pdfs: 0, structures: 0, errors: [] };
  const fetched = today;
  for (const src of PUBLIC_SOURCES.filter((x) => x.region === code)) {
    report.sources++;
    const entities = src.entities(region);
    if (!entities.length) continue;
    const seen = new Set();
    let fails = 0;
    for (const list of src.lists) {
      // sito irraggiungibile (p.es. connessioni rifiutate dal runner): dopo 3 errori di fila si lascia stare questa fonte
      if (fails >= 3) { report.errors.push(`${src.ente}: sito non raggiungibile, fonte saltata`); break; }
      let r;
      try { r = await get(list.url); fails = 0; } catch (e) { fails++; report.errors.push(`${list.url}: ${e.message}${e.cause?.code ? ` (${e.cause.code})` : ''}`); continue; }
      if (!r.ok) { report.errors.push(`${list.url}: HTTP ${r.status}`); continue; }
      report.lists++;
      const notices = openDayLinks(new TextDecoder().decode(r.buf), r.url || list.url).filter((x) => !seen.has(x.url)).slice(0, src.maxItemsPerList);
      for (const n of notices) {
        seen.add(n.url);
        let p;
        try { p = await get(n.url); } catch (e) { report.errors.push(`${n.url}: ${e.message}`); continue; }
        if (!p.ok) continue;
        report.notices++;
        const html = new TextDecoder().decode(p.buf);
        const parsed = parseHtml(html, p.url || n.url);
        const docs = [{ lines: parsed.lines || [], url: p.url || n.url, title: n.text }];
        for (const d of documentLinks(html, p.url || n.url)) {
          try {
            const q = await get(d);
            if (!q.ok) continue;
            report.pdfs++;
            docs.push({ lines: (await pdfLines(q.buf)).map((x) => cleanText(x)).filter(Boolean), url: q.url || d, title: n.text });
          } catch (e) { report.errors.push(`${d}: ${e.message}`); }
        }
        for (const doc of docs) {
          const found = eventsByStructure(doc.lines, entities, { today, url: doc.url, pageTitle: `${src.ente} – ${list.label}: ${doc.title}` });
          for (const [id, evs] of Object.entries(found)) {
            for (const ev of evs) {
              (items[id] ||= []);
              if (!items[id].some((x) => x.dates.join() === ev.dates.join() && x.text === ev.text)) {
                items[id].push({ ...ev, mentionsInfanzia: true, source: 'ente', ente: src.ente, official: true, fetched });
              }
            }
          }
        }
      }
    }
    log(`[openday] fonti pubbliche ${src.ente}: elenchi ${report.lists}, avvisi ${report.notices}, PDF ${report.pdfs}`);
  }
  report.structures = Object.keys(items).length;
  return { items, report };
}
