// Parser tolleranti: le colonne si ricavano per nome, non per posizione.
import { parseCsv, findCols, cell, clean, norm, nameKey, normUrl, normEmail, pad6, isEmptyVal } from './lib.mjs';

/** ISTAT elenco comuni. rows = array di array (primo foglio), header ricavato scandendo le righe. */
export function parseIstatComuni(rows) {
  const h = rows.findIndex((r) => r.some((c) => /codice\s*comune/i.test(String(c))) && r.some((c) => /denominazione/i.test(String(c))));
  if (h < 0) throw new Error('ISTAT: header non trovato');
  const headers = rows[h].map((c) => clean(c));
  const c = findCols(headers, {
    regCode: ['Codice Regione'],
    regName: ['Denominazione Regione'],
    alfa: ['Codice Comune formato alfanumerico'],
    num: ['Codice Comune formato numerico'],
    name: ['Denominazione in italiano', 'Denominazione (Italiana e straniera)', 'Denominazione comune'],
    sigla: ['Sigla automobilistica', 'Sigla provincia'],
    cat: ['Codice Catastale del comune', 'Codice catastale'],
  });
  if (c.name < 0 || (c.alfa < 0 && c.num < 0) || c.regCode < 0) throw new Error('ISTAT: colonne mancanti ' + JSON.stringify(c));
  const out = [];
  for (const r of rows.slice(h + 1)) {
    const istat = pad6(c.alfa >= 0 && cell(r, c.alfa) ? cell(r, c.alfa) : cell(r, c.num));
    const name = cell(r, c.name);
    if (!istat || !name) continue;
    out.push({
      istat, name,
      prov: cell(r, c.sigla).toUpperCase(),
      regCode: String(cell(r, c.regCode)).replace(/\D/g, '').padStart(2, '0'),
      regName: cell(r, c.regName),
      cat: cell(r, c.cat).toUpperCase(),
    });
  }
  return { headers, comuni: out };
}

/** IndicePA enti: sito del comune e aziende sanitarie. text = CSV. */
export function parseIpa(text, comuneByIstat = new Map(), regionByName = new Map()) {
  const rows = parseCsv(text);
  const headers = rows[0] || [];
  const c = findCols(headers, {
    name: ['Denominazione_ente'], tipo: ['Tipologia'], cat: ['Codice_Categoria'], istat: ['Codice_Comune_ISTAT'],
    reg: ['Regione'], site: ['Sito_istituzionale'],
  });
  if (c.name < 0 || c.site < 0) throw new Error('IPA: colonne mancanti ' + JSON.stringify(c));
  const comuni = new Map(); // istat → {score, site}
  const asl = [];
  const tipi = new Map();
  for (const r of rows.slice(1)) {
    const name = cell(r, c.name), tipoRaw = cell(r, c.tipo), tipo = norm(tipoRaw), cat = cell(r, c.cat).toUpperCase();
    tipi.set(`${cat}|${tipoRaw}`, (tipi.get(`${cat}|${tipoRaw}`) || 0) + 1);
    const site = normUrl(cell(r, c.site));
    const istat = pad6(cell(r, c.istat));
    const isAsl = cat === 'L7' || tipo.includes('aziendesanitarielocali') || (c.cat < 0 && c.tipo < 0 && /^(azienda sanitaria locale|asl|ausl)\b/i.test(name));
    if (isAsl) {
      if (/azienda zero|emergenza|azienda regionale|ospedalier|policlinico|universitari|istituto/i.test(name)) continue; // la categoria L7 include anche enti regionali e ospedalieri
      const rc = (istat && comuneByIstat.get(istat)?.regCode) || regionByName.get(nameKey(cell(r, c.reg))) || null;
      asl.push({ name, site, istat: istat || null, regCode: rc });
      continue;
    }
    if (!istat || !site) continue;
    // Nei dati reali Tipologia è generica ("Pubbliche Amministrazioni"): la categoria è L6 (comuni e loro consorzi) / L7 (aziende sanitarie locali)
    const isComuneType = cat === 'L6' || tipo.includes('comuni');
    if (!isComuneType && (c.cat >= 0 || c.tipo >= 0)) continue;
    let score = 1;
    if (/^(comune|citt[aà]|municipio)\b/i.test(name)) score += 3;
    if (/unione|comunit|consorzio|azienda|fondazione|istituzione|asp\b|ambito|distretto|bacino/i.test(name)) score -= 2;
    const cur = comuni.get(istat);
    if (!cur || score > cur.score) comuni.set(istat, { score, site });
  }
  return { headers, comuni, asl, tipi: [...tipi].sort((a, b) => b[1] - a[1]).slice(0, 30) };
}

const MIM_COLS = {
  id: ['CODICESCUOLA', 'CODICE MECCANOGRAFICO'],
  name: ['DENOMINAZIONESCUOLA', 'DENOMINAZIONE SCUOLA', 'DENOMINAZIONE'],
  address: ['INDIRIZZOSCUOLA', 'INDIRIZZO'],
  cap: ['CAPSCUOLA', '=CAP'],
  cat: ['CODICECOMUNESCUOLA', 'CODICECOMUNE'],
  comune: ['DESCRIZIONECOMUNE', '=COMUNE'],
  prov: ['=PROVINCIA', '=SIGLAPROVINCIA'],
  tipo: ['DESCRIZIONETIPOLOGIAGRADOISTRUZIONESCUOLA', 'TIPOLOGIAGRADOISTRUZIONE', 'DESCRIZIONETIPOLOGIA'],
  email: ['INDIRIZZOEMAILSCUOLA', '=EMAIL'],
  pec: ['INDIRIZZOPECSCUOLA', '=PEC'],
  web: ['SITOWEBSCUOLA', 'SITOWEB'],
};

/** MIM anagrafe scuole (statali/paritarie/province autonome): solo infanzia. */
export function parseMim(text, gestione, src) {
  const rows = parseCsv(text);
  const headers = rows[0] || [];
  const c = findCols(headers, MIM_COLS);
  if (c.id < 0 || c.name < 0) throw new Error('MIM: colonne mancanti ' + JSON.stringify(c));
  const tipiVisti = new Map();
  const schools = [];
  for (const r of rows.slice(1)) {
    const tipo = cell(r, c.tipo), name = cell(r, c.name);
    if (c.tipo >= 0) tipiVisti.set(tipo, (tipiVisti.get(tipo) || 0) + 1);
    const isInf = c.tipo >= 0 ? /\binfanzia\b/i.test(tipo) && !/\bnido\b/i.test(tipo) : /\binfanzia\b/i.test(name);
    if (!isInf) continue;
    const id = cell(r, c.id).toUpperCase();
    if (!id) continue;
    // Paritarie comunali: l'anagrafe aperta non indica l'ente gestore; si riconoscono dal nome («comunale»,
    // «Comune di») o da email/sito sul dominio di un Comune. Il criterio si dichiara nella scheda (gestioneBy).
    let g = gestione, by;
    if (gestione === 'paritaria') {
      if (/\bCOMUNAL[EI]\b|\bCOMUNE DI\b/i.test(name)) { g = 'comunale'; by = 'nome'; }
      else if (/(^|[@.\/])comune\./i.test(`${cell(r, c.email)} ${cell(r, c.web)}`)) { g = 'comunale'; by = 'sito'; }
    }
    schools.push({
      id, name, level: 'infanzia', gestione: g, ...(by ? { gestioneBy: by } : {}),
      cat: cell(r, c.cat).toUpperCase(), comuneName: cell(r, c.comune), prov: cell(r, c.prov),
      address: isEmptyVal(cell(r, c.address)) ? null : cell(r, c.address),
      cap: isEmptyVal(cell(r, c.cap)) ? null : cell(r, c.cap),
      email: normEmail(cell(r, c.email)), pec: normEmail(cell(r, c.pec)), web: normUrl(cell(r, c.web)), src,
    });
  }
  return { headers, schools, tipi: [...tipiVisti].sort((a, b) => b[1] - a[1]).slice(0, 40) };
}

/** Edilizia scolastica: se ci sono coordinate, mappa codice scuola → {lat,lon}. */
export function parseEdilizia(text) {
  const rows = parseCsv(text);
  const headers = rows[0] || [];
  const c = findCols(headers, {
    school: ['CODICESCUOLA', 'CODICEMECCANOGRAFICO'],
    lat: ['LATITUDINE', '=LAT', '=COORDINATAY'],
    lon: ['LONGITUDINE', '=LON', '=LNG', '=COORDINATAX'],
  });
  const map = new Map();
  if (c.school < 0 || c.lat < 0 || c.lon < 0) return { headers, coords: map, usable: false };
  const num = (s) => { const v = parseFloat(String(s).replace(',', '.')); return Number.isFinite(v) ? v : null; };
  for (const r of rows.slice(1)) {
    const id = cell(r, c.school).toUpperCase(), lat = num(cell(r, c.lat)), lon = num(cell(r, c.lon));
    if (!id || lat == null || lon == null) continue;
    if (lat < 35 || lat > 48 || lon < 6 || lon > 19) continue; // fuori Italia: dato sporco
    map.set(id, { lat: +lat.toFixed(5), lon: +lon.toFixed(5) });
  }
  return { headers, coords: map, usable: map.size > 0 };
}

/** Dal testo HTML del catalogo MIM: il CSV più recente con dato prefisso (ordinato per cifre nel nome). */
export function pickLatestCsv(html, baseUrl, prefix) {
  const re = new RegExp(`(?:href|src)\\s*=\\s*["']([^"']*?(?:${prefix})([A-Za-z0-9_-]*)\\.csv)["']`, 'gi');
  const found = [];
  for (let m; (m = re.exec(html)); ) found.push({ url: new URL(m[1].replace(/&amp;/g, '&'), baseUrl).href, key: m[2] });
  if (!found.length) {
    const re2 = new RegExp(`(${prefix})([A-Za-z0-9_-]*)\\.csv`, 'gi');
    for (let m; (m = re2.exec(html)); ) found.push({ url: new URL(m[0], baseUrl).href, key: m[2] });
  }
  found.sort((a, b) => (b.key.match(/\d+/)?.[0] || '').localeCompare(a.key.match(/\d+/)?.[0] || '') || b.key.localeCompare(a.key));
  return found[0]?.url || null;
}
