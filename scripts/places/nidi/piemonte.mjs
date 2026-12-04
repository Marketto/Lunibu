// Nidi del Piemonte: elenco regionale "Servizi prima infanzia al 31/12/AAAA" (PDF, tabella con una riga per servizio).
// Il link all'allegato si legge dalla pagina del sistema dei servizi 0-3 anni; se non si trova si usa l'URL noto.
// Le colonne si ricostruiscono dalla posizione orizzontale del testo (pdfjs-dist, senza canvas); ogni riga è ancorata al codice ISTAT.
import { clean } from '../lib.mjs';
import { readPdfPages } from './lazio.mjs';

export const region = '01';
export const PAGE_URL = 'https://www.regione.piemonte.it/web/temi/istruzione-formazione-lavoro/istruzione/0-6-anni-servizi-contributi/sistema-dei-servizi-educativi-per-linfanzia-03-anni';
export const KNOWN_URL = 'https://www.regione.piemonte.it/web/media/24892/download';
export const source = {
  id: 'PIEMONTE-SPI', ente: 'Regione Piemonte', titolo: 'Servizi prima infanzia al 31/12/2025', url: KNOWN_URL,
  licenza: 'Nessuna licenza dichiarata; dati pubblici (art. 52 CAD)', aggiornamento: '2025-12-31',
};
export const nidiNote = {
  it: 'Elenco della Regione Piemonte dei servizi per la prima infanzia al 31/12/2025, pubblicato a fini conoscitivi.',
  ru: 'Список Региона Пьемонт служб для раннего детства по состоянию на 31.12.2025, опубликованный в ознакомительных целях.',
  en: 'List of early childhood services published by the Piedmont Region as of 12/31/2025, for informational purposes.',
};

// Ascissa di inizio delle colonne: PROVINCIA, COMUNE, ISTAT, TIPOLOGIA, NATURA, DENOMINAZIONE, INDIRIZZO, CAP, CAPACITÀ,
// CODICE GEOLOC, RCERP/COD PES, AUTORIZZAZIONE, TITOLARE.
const BOUNDS = [105, 185, 218, 342, 400, 502, 615, 665, 730, 850, 920, 1020];
const ISTAT_RE = /^\d{6}$/;

/** Link all'allegato "Servizi prima infanzia al 31 dicembre AAAA" nella pagina (il più recente). */
export function pickPiemonteLink(html, base = PAGE_URL) {
  const MESI = { gennaio: '01', febbraio: '02', marzo: '03', aprile: '04', maggio: '05', giugno: '06', luglio: '07', agosto: '08', settembre: '09', ottobre: '10', novembre: '11', dicembre: '12' };
  const found = [];
  for (const m of String(html).matchAll(/<a\b[^>]*href\s*=\s*["']([^"']*\/media\/\d+\/download[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = clean(m[2].replace(/<[^>]+>/g, ' ').replace(/&#0?39;|&rsquo;/g, '\''));
    const d = /servizi\s+prima\s+infanzia\s+al\s+(\d{1,2})\s+([a-zà]+)\s+(\d{4})/i.exec(text);
    if (!d || !MESI[d[2].toLowerCase()]) continue;
    let url; try { url = new URL(m[1].trim().replace(/&amp;/g, '&'), base).href; } catch { continue; }
    found.push({ url, iso: `${d[3]}-${MESI[d[2].toLowerCase()]}-${d[1].padStart(2, '0')}` });
  }
  found.sort((a, b) => (a.iso < b.iso ? 1 : a.iso > b.iso ? -1 : 0));
  return found[0] || null;
}

const SMALL = new Set(['del', 'della', 'delle', 'dei', 'degli', 'di', 'da', 'de', 'e', 'in', 'al', 'alla', 'dal', 'dalla', 'd', 'la', 'le', 'il', 'lo', 'sul', 'sulla']);
/** Maiuscole/minuscole leggibili; i nomi già con minuscole (e le sigle con punti) restano come sono. */
const tcase = (s) => {
  s = clean(s);
  if (!s || /[a-zà-ù]/.test(s)) return s;
  return s.toLowerCase().replace(/[\p{L}\p{N}]+/gu, (w, i) => (i > 0 && SMALL.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
};

/** Tipologia del PDF → etichetta e categoria. "SP c/o ..." = sezione primavera presso un'altra scuola/nido. */
export function mapTipo(raw) {
  const t = clean(raw).replace(/\s*-\s*/g, ' ').toLowerCase();
  if (/^sp\b/.test(t) || /primavera/.test(t)) return 'Sezione primavera';
  if (/spazio\s+gioco/.test(t)) return 'Spazio gioco';
  if (/nido\s+in\s+famiglia/.test(t)) return 'Nido in famiglia';
  if (/micro\s*nido/.test(t)) return 'Micro nido';
  if (/nido/.test(t)) return 'Nido d\'infanzia';
  return clean(raw) ? tcase(raw) : null;
}

/** pages: array di pagine, ognuna array di { s, x, y }. Ritorna le righe grezze della tabella. */
export function parsePiemontePages(pages) {
  const rows = [];
  for (const items of pages) {
    const all = items.filter((i) => clean(i.s)).map((i) => ({ s: clean(i.s), x: i.x, y: i.y })).sort((a, b) => b.y - a.y || a.x - b.x);
    const heads = all.filter((i) => i.x > 180 && i.x < 215 && ISTAT_RE.test(i.s)).map((i) => ({ y: i.y, c: Array(13).fill(''), items: [] }));
    for (const it of all) {
      // le celle su più righe sono centrate sulla riga dell'ISTAT: si assegna alla riga più vicina (intestazioni e piè di pagina restano fuori)
      let best = null, bd = 10;
      for (const h of heads) { const d = Math.abs(h.y - it.y); if (d < bd) { best = h; bd = d; } }
      if (best) best.items.push(it);
    }
    for (const h of heads) {
      h.items.sort((a, b) => b.y - a.y || a.x - b.x);
      for (const it of h.items) {
        let k = BOUNDS.findIndex((b) => it.x < b); if (k < 0) k = 12;
        h.c[k] = (h.c[k] ? h.c[k] + ' ' : '') + it.s;
      }
      rows.push(h.c);
    }
  }
  return rows.map((c) => {
    const posti = parseInt(c[8], 10);
    const nat = clean(c[4]).toUpperCase();
    return {
      prov: clean(c[0]), comune: clean(c[1]), istat: clean(c[2]), tipoRaw: clean(c[3]), tipo: mapTipo(c[3]),
      natura: nat.startsWith('PRIV') ? 'privato' : nat.startsWith('COMUN') || nat.startsWith('PUBBL') ? 'pubblico' : null,
      gestione: nat.startsWith('COMUN') ? 'Comunale' : null,
      name: tcase(c[5]), address: tcase(c[6]), cap: /^\d{5}$/.test(clean(c[7])) ? clean(c[7]) : null,
      posti: Number.isFinite(posti) ? posti : null, geoloc: clean(c[9]), rcerp: clean(c[10]).replace(/\s+/g, ''),
      autorizzazione: clean(c[11]), titolare: clean(c[12]),
    };
  });
}

/** Righe grezze → nidi. Ritorna { nidi, unmatched: [istat...] }. */
export function buildPiemonteNidi(rows, ctx) {
  const nidi = [], unmatched = new Set(), ids = new Set();
  for (const r of rows) {
    const c = ctx.comuneByIstat.get(r.istat);
    if (!c || c.regCode !== region) { unmatched.add(`${r.comune} (${r.istat})`); continue; }
    const base = r.geoloc || r.rcerp;
    if (!base && !r.name) continue;
    let id = 'PIE-' + (base || ctx.nameKey(r.name).replace(/ /g, '-'));
    if (ids.has(id) && r.rcerp) id = 'PIE-' + r.rcerp;
    for (let n = 2; ids.has(id); n++) id = `PIE-${base}-${n}`;
    ids.add(id);
    nidi.push({
      id, name: r.name || r.tipo || 'Servizio', tipo: r.tipo, natura: r.natura, posti: r.posti, istat: c.istat, comune: c.name,
      address: r.address, ...(r.cap ? { cap: r.cap } : {}), lat: c.lat ?? null, lon: c.lon ?? null, geo: 'comune', src: 'PIEMONTE-SPI',
      ...(r.titolare ? { titolare: r.titolare } : {}),
    });
  }
  return { nidi, unmatched: [...unmatched] };
}

export async function load(ctx) {
  let link = null;
  try { link = pickPiemonteLink((await ctx.fetch(PAGE_URL)).toString('utf8')); } catch (e) { ctx.log.warn(`[piemonte] pagina non letta (${e.message}); uso l'URL noto`); }
  const url = link?.url || KNOWN_URL;
  const rows = parsePiemontePages(await readPdfPages(await ctx.fetch(url)));
  if (rows.length < 500) throw new Error(`tabella PDF non riconosciuta (${rows.length} righe)`);
  const { nidi, unmatched } = buildPiemonteNidi(rows, ctx);
  if (unmatched.length) ctx.log.warn(`[piemonte] comuni non abbinati (${unmatched.length}): ${unmatched.slice(0, 10).join(', ')}`);
  ctx.log.log(`[piemonte] ${url}: ${rows.length} righe, ${nidi.length} servizi`);
  source.url = url;
  if (link) source.aggiornamento = link.iso;
  return nidi;
}
