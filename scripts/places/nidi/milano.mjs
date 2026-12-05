// Nidi del Comune di Milano: dataset DS47 "Asili nido e scuole dell'infanzia" (CC BY 4.0, coordinate WGS84).
// Il CSV contiene più anni scolastici: si uniscono, tenendo la voce più recente per indirizzo. Si cerca prima nel CKAN una risorsa CSV aggiornata.
import { decodeText, parseCsv, findCols, cell, clean, normEmail } from '../lib.mjs';

export const region = '03';
export const MILANO = '015146';
const CKAN = 'https://dati.comune.milano.it/api/3/action/package_search?q=nidi&rows=20';
const DEFAULT_CSV = 'https://dati.comune.milano.it/dataset/443d69ac-8487-4707-b18b-04269a880a7e/resource/372d6b0e-af5b-4dad-a9c3-4fa0318a7dc8/download/ds47_nidi_infanzia.csv';
export const source = {
  id: 'MILANO-DS47', ente: 'Comune di Milano', titolo: 'Istruzione: Asili Nido - localizzazione delle strutture (DS47)', url: 'https://dati.comune.milano.it/dataset/ds47-istruzione-asili-nido-localizzazione-delle-strutture',
  licenza: 'CC BY 4.0', aggiornamento: null,
};
export const nidiNote = {
  it: 'Elenco ufficiale disponibile solo per il Comune di Milano, con dati degli anni scolastici dal 2016/17 al 2018/19: alcuni servizi potrebbero non essere più attivi.',
  ru: 'Официальный список доступен только для коммуны Милан, с данными за учебные годы с 2016/17 по 2018/19: некоторые учреждения могут уже не работать.',
  en: 'Official list available only for the Municipality of Milan, with data from school years 2016/17 to 2018/19: some services may no longer be active.',
};

const SMALL = new Set(['del', 'della', 'delle', 'dei', 'degli', 'di', 'da', 'de', 'e', 'in', 'al', 'alla', 'dal', 'dalla', 'd', 'la', 'le', 'il', 'lo']);
export const titleCase = (s) => clean(s).toLowerCase().replace(/[\p{L}\p{N}]+/gu, (w, i) => (i > 0 && SMALL.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
const num = (s) => { const v = parseFloat(String(s ?? '').replace(',', '.')); return Number.isFinite(v) ? v : null; };

/** Sceglie dal pacchetto CKAN la risorsa CSV dei nidi (nome contenente "nidi"); null se assente. */
export function pickCkanCsv(json) {
  let best = null;
  for (const p of json?.result?.results || []) {
    for (const r of p.resources || []) {
      if (!/csv/i.test(r.format || '') || !/nidi|nido/i.test(`${r.name} ${r.url}`)) continue;
      const when = r.last_modified || r.created || '';
      if (!best || when > best.when) best = { url: r.url, when, title: p.title, name: p.name };
    }
  }
  return best;
}

/** CSV → nidi (solo "Nido d'infanzia", tutti gli anni scolastici, senza doppioni per indirizzo). */
export function parseMilanoCsv(text, ctx) {
  const rows = parseCsv(text);
  const headers = rows[0];
  const c = findCols(headers, {
    anno: ['CODANNOSCOLASTICO'], nome: ['=NOMINATIVO'], grado: ['=GRADO'], struttura: ['=TIPO_STRUTTURA'], classe: ['=CLASSEETA'],
    tipoVia: ['=TIPO_VIA'], via: ['=INDIRIZZO'], civico: ['NUMEROCIVICO'], cap: ['=CAP'], email: ['=EMAIL'], tel: ['=TELEFONO'],
    municipio: ['=MUNICIPIO'], lon: ['LONG_WGS84'], lat: ['LAT_WGS84'],
  });
  if (c.nome < 0 || c.lon < 0 || c.lat < 0) throw new Error('colonne attese non trovate: ' + headers.join(','));
  const data = rows.slice(1).filter((r) => c.grado < 0 || /nido/i.test(cell(r, c.grado)));
  // Il file contiene più anni scolastici e le strutture comunali sono quasi assenti nell'ultimo: si uniscono gli anni,
  // dal più recente, e si tiene una sola voce per indirizzo (quella dell'anno più recente).
  data.sort((a, b) => (parseInt(cell(b, c.anno), 10) || 0) - (parseInt(cell(a, c.anno), 10) || 0));
  const milano = ctx.comuneByIstat.get(MILANO);
  const out = [], seen = new Map(), ids = new Set();
  for (const r of data) {
    const name = clean(cell(r, c.nome));
    if (!name) continue;
    const address = titleCase([cell(r, c.tipoVia), cell(r, c.via), cell(r, c.civico)].filter(Boolean).join(' '));
    // stesso indirizzo in anni diversi = stessa struttura; nello stesso anno con nomi diversi = strutture distinte
    const key = ctx.nameKey(address || name), anno = cell(r, c.anno), nk = ctx.nameKey(name);
    const prev = seen.get(key);
    if (prev && (prev.anno !== anno || prev.names.has(nk))) continue;
    if (prev) prev.names.add(nk); else seen.set(key, { anno, names: new Set([nk]) });
    const lat = num(cell(r, c.lat)), lon = num(cell(r, c.lon));
    const ok = lat !== null && lon !== null && lat > 45.3 && lat < 45.65 && lon > 8.95 && lon < 9.45;
    const struttura = clean(cell(r, c.struttura));
    let id = 'MIL-' + ctx.nameKey(name + ' ' + address).replace(/ /g, '-').slice(0, 60);
    for (let i = 2; ids.has(id); i++) id = id.replace(/(-\d+)?$/, '') + '-' + i;
    ids.add(id);
    const tel = clean(cell(r, c.tel));
    out.push({
      id, name, tipo: 'Nido d\'infanzia', natura: /^comunale/i.test(struttura) ? 'pubblico' : /convenzion|accredit/i.test(struttura) ? 'convenzionato' : 'privato', gestione: struttura || null,
      ...(cell(r, c.classe) ? { eta: cell(r, c.classe) } : {}),
      istat: MILANO, comune: milano?.name || 'Milano', ...(cell(r, c.municipio) ? { municipio: cell(r, c.municipio) } : {}),
      address, cap: cell(r, c.cap) || null, email: normEmail(cell(r, c.email)), pec: null, web: null, ...(tel ? { tel } : {}),
      lat: ok ? lat : milano?.lat ?? null, lon: ok ? lon : milano?.lon ?? null, geo: ok ? 'edificio' : 'comune', src: source.id,
    });
  }
  return out;
}

export async function load(ctx) {
  let url = DEFAULT_CSV;
  try {
    const pick = pickCkanCsv(JSON.parse((await ctx.fetch(CKAN, { retries: 2 })).toString('utf8')));
    if (pick) { url = pick.url; ctx.log.log(`[milano] CKAN: ${pick.name} (${pick.when})`); }
  } catch (e) { ctx.log.warn(`[milano] CKAN non disponibile (${e.message}): uso l'indirizzo noto`); }
  const buf = await ctx.fetch(url);
  const nidi = parseMilanoCsv(decodeText(buf), ctx);
  if (nidi.length < 50) throw new Error(`pochi nidi trovati (${nidi.length})`);
  ctx.log.log(`[milano] ${url}: ${nidi.length} nidi`);
  source.aggiornamento = new Date().toISOString().slice(0, 10);
  return nidi;
}
