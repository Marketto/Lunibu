// Nidi del Lazio: Elenco Servizi Educativi per l'Infanzia Accreditati (DGR 964/2022), PDF aggiornato circa ogni mese.
// Il nome del file cambia a ogni aggiornamento: si legge il link dalla pagina dell'accreditamento.
// Il PDF è una tabella: le colonne si ricostruiscono dalla posizione orizzontale del testo (pdfjs-dist, senza canvas).
import { clean } from '../lib.mjs';

export const region = '12';
export const PAGE_URL = 'https://regione.lazio.it/cittadini/sociale-famiglie/Servizi-Prima-Infanzia/Accreditamento-Servizi-Educativi';
export const source = {
  id: 'LAZIO-ACCR', ente: 'Regione Lazio', titolo: 'Elenco Servizi Educativi per l\'Infanzia Accreditati', url: PAGE_URL,
  licenza: 'Nessuna licenza dichiarata; dati pubblici (art. 52 CAD)', aggiornamento: null,
};
export const nidiNote = {
  it: 'Elenco ufficiale dei soli servizi accreditati dalla Regione Lazio; i servizi solo autorizzati non sono inclusi.',
  ru: 'Официальный список только аккредитованных Регионом Лацио служб; службы, имеющие лишь разрешение, не включены.',
  en: 'Official list of only the services accredited by the Lazio Region; services that are only authorized are not included.',
};

const ROMA = '058091';
// Confini delle colonne (ascissa di inizio del testo): Scadenza, Cod. strut., Tipo, Posti, Natura, Titolarità, Gestione,
// Denominazione, Comune, Prov., Indirizzo, BURL n., BURL data. La prima colonna (Numero accred.) è prima del primo confine.
const BOUNDS = [70, 108, 135, 186, 214, 254, 306, 345, 527, 630, 649, 765, 785];
const CODE_RE = /^AR[A-Z]{0,3}\d{3,6}$/;

/** Link al PDF più recente nella pagina (preferisce la data nel percorso /AAAA-MM/ e nel nome gg-mm-aa). */
export function pickPdfLink(html, base = PAGE_URL) {
  const found = [];
  for (const m of String(html).matchAll(/href\s*=\s*["']([^"']+\.pdf)\s*["']/gi)) {
    const h = m[1].trim().replace(/&amp;/g, '&');
    if (!/elenco/i.test(h) || !/accreditat/i.test(h)) continue;
    let url; try { url = new URL(h, base).href; } catch { continue; }
    const ym = /\/(\d{4})-(\d{2})\//.exec(url);
    const dm = /(\d{2})-(\d{2})-(\d{2,4})(?=\D*\.pdf)/i.exec(url);
    let iso = null;
    if (dm) iso = `${dm[3].length === 2 ? '20' + dm[3] : dm[3]}-${dm[2]}-${dm[1]}`;
    const key = (iso || (ym ? `${ym[1]}-${ym[2]}-00` : '0000-00-00'));
    found.push({ url, iso, key });
  }
  found.sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
  return found[0] || null;
}

const fixText = (s) => clean(String(s).replace(/¿/g, '\'')); // il PDF codifica l'apostrofo come "¿"
const tcase = (s) => { s = clean(s); return s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s; };

/** pages: array di pagine, ognuna array di { s, x, y } (testo, ascissa, ordinata). Ritorna le righe della tabella. */
export function parseLazioPages(pages) {
  const rows = [];
  for (const items of pages) {
    const all = items.filter((i) => clean(i.s)).map((i) => ({ s: clean(i.s), x: i.x, y: i.y })).sort((a, b) => b.y - a.y || a.x - b.x);
    const nb = all.find((i) => /^NB:/i.test(i.s));
    const body = nb ? all.filter((i) => i.y > nb.y + 1) : all; // niente piè di pagina
    const heads = body.filter((i) => i.x < 50 && CODE_RE.test(i.s)).map((i) => ({ y: i.y, c: Array(14).fill(''), items: [] }));
    for (const it of body) {
      // le celle su più righe sono centrate sulla riga del codice: si assegna alla riga più vicina (intestazioni e titoli restano esclusi)
      let best = null, bd = 12;
      for (const h of heads) { const d = Math.abs(h.y - it.y); if (d < bd || (d === bd && best === null)) { best = h; bd = d; } }
      if (best) best.items.push(it);
    }
    for (const h of heads) {
      h.items.sort((a, b) => b.y - a.y || a.x - b.x);
      for (const it of h.items) {
        let k = BOUNDS.findIndex((b) => it.x < b); if (k < 0) k = 13;
        h.c[k] = (h.c[k] ? h.c[k] + ' ' : '') + it.s;
      }
      rows.push(h);
    }
  }
  const iso = (m) => (m ? `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2]}-${m[1]}` : null);
  return rows.map(({ c }) => {
    const mixed = `${c[1]} ${c[2]}`; // scadenza e codice struttura a volte finiscono nella stessa colonna
    const codes = mixed.replace(/\d{2}\/\d{2}\/\d{2,4}/g, ' ').match(/\b\d{3,7}\b/g) || [];
    const posti = parseInt(c[4], 10);
    return {
      accred: c[0], scadenza: iso(/(\d{2})\/(\d{2})\/(\d{2,4})/.exec(mixed)), codStrut: codes[0] || null,
      tipo: tcase(c[3]), posti: Number.isFinite(posti) ? posti : null,
      // L'elenco del Lazio contiene solo servizi accreditati: i privati accreditati sono «convenzionati».
      natura: /pubblic/i.test(c[5]) ? 'pubblico' : /privat/i.test(c[5]) ? 'convenzionato' : null,
      titolarita: clean(c[6]), gestione: clean(c[7]), name: fixText(c[8]), comune: fixText(c[9]), prov: clean(c[10]),
      address: fixText(c[11]), burl: clean(c[12]),
    };
  });
}

/** "MUNICIPIO ROMA XIV" → { name: 'ROMA', municipio: 'XIV' }. */
export function splitMunicipio(comune) {
  const m = /^\s*municipio\s+roma\s+([IVXL]+|\d+)\s*$/i.exec(comune);
  return m ? { name: 'Roma', municipio: m[1].toUpperCase() } : { name: comune, municipio: null };
}

/** Righe grezze → nidi. Ritorna { nidi, unmatched: [comune...] }. */
export function buildLazioNidi(rows, ctx) {
  const lazio = ctx.comuni.filter((c) => c.regCode === region);
  const byName = new Map();
  for (const c of lazio) byName.set(ctx.nameKey(c.name), [...(byName.get(ctx.nameKey(c.name)) || []), c]);
  const nidi = [], unmatched = new Set(), ids = new Set();
  for (const r of rows) {
    const { name: cname, municipio } = splitMunicipio(r.comune);
    let c = municipio ? ctx.comuneByIstat.get(ROMA) : null;
    if (!c) {
      const cand = byName.get(ctx.nameKey(cname)) || [];
      c = cand.length === 1 ? cand[0] : cand.find((x) => x.prov === r.prov) || null;
    }
    if (!c) { unmatched.add(r.comune); continue; }
    let id = 'LAZ-' + (r.codStrut || r.accred);
    if (ids.has(id)) id = 'LAZ-' + r.accred;
    if (ids.has(id)) continue;
    ids.add(id);
    nidi.push({
      id, name: r.name, tipo: r.tipo, natura: r.natura, posti: r.posti, istat: c.istat, comune: c.name,
      ...(municipio ? { municipio } : {}), address: r.address, lat: c.lat ?? null, lon: c.lon ?? null,
      geo: 'comune', src: 'LAZIO-ACCR', note: 'solo servizi accreditati',
    });
  }
  return { nidi, unmatched: [...unmatched] };
}

export async function readPdfPages(buf) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: false, verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const t = await (await doc.getPage(n)).getTextContent();
    pages.push(t.items.map((i) => ({ s: i.str, x: i.transform[4], y: i.transform[5] })));
  }
  return pages;
}

export async function load(ctx) {
  const html = (await ctx.fetch(PAGE_URL)).toString('utf8');
  const link = pickPdfLink(html);
  if (!link) throw new Error('link al PDF dell\'elenco non trovato nella pagina');
  const rows = parseLazioPages(await readPdfPages(await ctx.fetch(link.url)));
  if (rows.length < 100) throw new Error(`tabella PDF non riconosciuta (${rows.length} righe)`);
  const { nidi, unmatched } = buildLazioNidi(rows, ctx);
  if (unmatched.length) ctx.log.warn(`[lazio] comuni non abbinati (${unmatched.length}): ${unmatched.slice(0, 10).join(', ')}`);
  ctx.log.log(`[lazio] ${link.url}: ${rows.length} righe, ${nidi.length} servizi`);
  source.url = link.url;
  source.aggiornamento = link.iso;
  return nidi;
}
