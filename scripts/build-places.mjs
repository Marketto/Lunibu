// Dati pubblici per tutta Italia → public/data/places/ (index.json + un file per regione). Eseguito in GitHub Actions.
// Fonti: ISTAT (elenco comuni, confini), IndicePA (siti dei comuni, ASL), MIM (anagrafe scuole, edilizia scolastica).
// Cache: .cache/places (download grezzi + ultimo risultato). Se un sito è giù si usa la copia in cache.
import { mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import * as XLSX from 'xlsx';
import { makeFetcher, decodeText, readZipEntries, extractZipEntry, parseDbf, shpCentroids, shpRings, simplifyRing, encodeRings, utmToLatLon, nameKey, pad6 } from './places/lib.mjs';
import { parseIstatComuni, parseIpa, parseMim, parseEdilizia, pickLatestCsv } from './places/parsers.mjs';
import { loadNidi } from './places/nidi/index.mjs';
import { loadOsm, matchUnique, OSM_SOURCE, OSM_LICENSE_NOTE, distKm } from './places/osm.mjs';
import { loadLuoghi, buildShapeIndex, assignComuni, finalize, LUOGHI_SOURCE, LUOGHI_LICENSE_NOTE, CATS as LUOGHI_CATS } from './places/luoghi.mjs';
import { addrKey, geocodeAddress, createLimiter, openCache, mergeOverlay, NOMINATIM_SOURCE, NOMINATIM_LICENSE_NOTE } from './places/geocode.mjs';

const OUT = resolve(process.env.PLACES_OUT || 'public/data/places');
const CACHE = resolve(process.env.PLACES_CACHE || '.cache/places');
const KEEP = join(CACHE, 'last-output');
// Open day raccolti da scripts/openday/crawl.mjs (workflow openday.yml): se ci sono, si copiano accanto ai file regionali
// e l'index.json riceve `openday` per regione. Il deploy ripristina la cache `openday-` in questa cartella.
const OPENDAY_DIR = resolve(process.env.OPENDAY_OUT || '.cache/openday-out');
const report = { headers: {}, warnings: [], counts: {} };
const errors = [];
const warn = (m) => { console.warn('[warn] ' + m); report.warnings.push(m); };
const fail = (m) => { console.error('[error] ' + m); errors.push(m); };
const { download, get } = makeFetcher(CACHE);
const today = new Date().toISOString().slice(0, 10);
const sources = [];
const addSource = (s) => { if (!sources.some((x) => x.id === s.id)) sources.push(s); };

const URL_ISTAT = 'https://www.istat.it/storage/codici-unita-amministrative/Elenco-comuni-italiani.xlsx';
const URL_IPA = 'https://indicepa.gov.it/ipa-dati/datastore/dump/d09adf99-dc10-4349-8c53-27b1e5aa97b6?bom=True';
const CAT_SCUOLE = 'https://dati.istruzione.it/opendata/opendata/catalogo/elements1/?area=Scuole';
const CAT_EDILIZIA = 'https://dati.istruzione.it/opendata/opendata/catalogo/elements1/?area=Edilizia%20Scolastica';

// ---------- 1. ISTAT comuni ----------
async function stepIstat() {
  const d = await download('istat-comuni.xlsx', URL_ISTAT);
  const wb = XLSX.read(d.buf, { type: 'buffer' });
  let parsed, lastErr;
  for (const sn of wb.SheetNames) {
    try { parsed = parseIstatComuni(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' })); break; } catch (e) { lastErr = e; }
  }
  if (!parsed) throw lastErr;
  report.headers.istat = parsed.headers;
  addSource({ id: 'istat-comuni', ente: 'ISTAT', titolo: 'Elenco dei comuni italiani', url: URL_ISTAT, licenza: 'CC BY 4.0', scaricato: d.downloaded });
  return parsed.comuni;
}

// ---------- 2. centroidi dai confini ISTAT ----------
async function stepConfini(comuni) {
  const y = new Date().getFullYear();
  let d, usedUrl;
  for (let yy = y; yy >= y - 3; yy--) {
    const url = `https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/${yy}/Limiti0101${yy}_g.zip`;
    try { d = await download(`istat-confini-${yy}.zip`, url, { retries: 2 }); usedUrl = url; break; } catch (e) { warn(`confini ${yy}: ${e.message}`); }
  }
  if (!d) throw new Error('confini ISTAT non scaricabili');
  const entries = readZipEntries(d.buf);
  const shps = entries.filter((e) => /(^|\/)Com\d+_g[^/]*\.shp$/i.test(e.name));
  report.headers.confiniZip = shps.map((e) => e.name);
  const pick = shps.find((e) => /wgs84/i.test(e.name)) || shps[0];
  if (!pick) throw new Error('shapefile comuni non trovato nello zip: ' + entries.map((e) => e.name).slice(0, 20).join(', '));
  const base = pick.name.replace(/\.shp$/i, '');
  const find = (ext) => entries.find((e) => e.name.toLowerCase() === (base + ext).toLowerCase());
  const shp = extractZipEntry(d.buf, pick), dbfE = find('.dbf');
  if (!dbfE) throw new Error('dbf mancante');
  const dbf = parseDbf(extractZipEntry(d.buf, dbfE));
  report.headers.confiniDbf = dbf.fields;
  const key = dbf.fields.find((f) => /^PRO_COM_T$/i.test(f)) || dbf.fields.find((f) => /^PRO_COM$/i.test(f));
  if (!key) throw new Error('campo PRO_COM non trovato: ' + dbf.fields.join(','));
  const cents = shpCentroids(shp);
  const prjE = find('.prj');
  const prj = prjE ? extractZipEntry(d.buf, prjE).toString('latin1') : '';
  const first = cents.find(Boolean);
  const projected = first && (Math.abs(first.x) > 360 || Math.abs(first.y) > 360);
  const zone = /32N|32632|zone_?32/i.test(prj) ? 32 : /33N|32633|zone_?33/i.test(prj) ? 33 : 32;
  report.headers.confiniInfo = { shp: pick.name, projected: !!projected, prj: prj.slice(0, 120), zone };
  const byIstat = new Map(comuni.map((c) => [c.istat, c]));
  let n = 0;
  dbf.rows.forEach((r, i) => {
    const c = r && cents[i] && byIstat.get(pad6(r[key]));
    if (!c) return;
    const ll = projected ? utmToLatLon(cents[i].x, cents[i].y, zone) : { lat: cents[i].y, lon: cents[i].x };
    if (ll.lat < 35 || ll.lat > 48 || ll.lon < 6 || ll.lon > 19) return;
    c.lat = +ll.lat.toFixed(5); c.lon = +ll.lon.toFixed(5); n++;
  });
  // Confini semplificati (tolleranza ~60 m) per riconoscere il comune dalla posizione, sul telefono.
  const rings = shpRings(shp);
  const tol = projected ? 60 : 0.0006;
  dbf.rows.forEach((r, i) => {
    const c = r && rings[i] && byIstat.get(pad6(r[key]));
    if (!c) return;
    const ll = rings[i].map((ring) => simplifyRing(ring, tol).map(([x, y]) => {
      const q = projected ? utmToLatLon(x, y, zone) : { lat: y, lon: x };
      return [q.lat, q.lon];
    }));
    c.shape = encodeRings(ll);
  });
  if (n < comuni.length * 0.9) warn(`centroidi trovati solo per ${n}/${comuni.length} comuni`);
  addSource({ id: 'istat-confini', ente: 'ISTAT', titolo: 'Confini delle unità amministrative a fini statistici (generalizzati)', url: usedUrl, licenza: 'CC BY 4.0', scaricato: d.downloaded });
}

// ---------- 3. IndicePA ----------
async function stepIpa(comuni) {
  const d = await download('indicepa-enti.csv', URL_IPA, { timeoutMs: 300000 });
  const byIstat = new Map(comuni.map((c) => [c.istat, c]));
  const byName = new Map(); for (const c of comuni) byName.set(nameKey(c.regName), c.regCode);
  const ipa = parseIpa(decodeText(d.buf), byIstat, byName);
  report.headers.ipa = ipa.headers;
  report.headers.ipaTipologie = ipa.tipi;
  let n = 0;
  for (const [istat, v] of ipa.comuni) { const c = byIstat.get(istat); if (c) { c.site = v.site; n++; } }
  const aslByRegion = new Map();
  for (const a of ipa.asl) {
    if (!a.regCode) continue;
    const arr = aslByRegion.get(a.regCode) || [];
    arr.push({ name: a.name, site: a.site });
    aslByRegion.set(a.regCode, arr);
    const c = a.istat && byIstat.get(a.istat);
    if (c) (c.asl ||= []).push({ name: a.name, site: a.site });
  }
  report.counts.ipaSiti = n; report.counts.ipaAsl = ipa.asl.length;
  if (n < comuni.length * 0.5) warn(`siti comunali trovati solo per ${n}/${comuni.length}`);
  addSource({ id: 'indicepa', ente: 'AgID - IndicePA', titolo: 'Enti: Indice dei domicili digitali delle pubbliche amministrazioni', url: 'https://indicepa.gov.it/ipa-dati/dataset/enti', licenza: 'CC BY 4.0', scaricato: d.downloaded });
  return aslByRegion;
}

// ---------- 4. MIM ----------
async function findCsv(catalogUrl, prefix, cacheId) {
  const page = async (url, id) => decodeText((await download(id, url, { retries: 2 })).buf);
  const html = await page(catalogUrl, cacheId);
  let u = pickLatestCsv(html, catalogUrl, prefix);
  if (u) return u;
  // il catalogo potrebbe rimandare a pagine di dettaglio dei dataset
  const links = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1].replace(/&amp;/g, '&'))
    .filter((h) => /datasetId|leaf|dataset|SCUANAGRAFE|SCUANAAUT|EDIANAGRAFE/i.test(h)).slice(0, 40);
  report.headers['catalogLinks:' + prefix] = links.slice(0, 15);
  for (const [i, l] of links.entries()) {
    try { u = pickLatestCsv(await page(new URL(l, catalogUrl).href, `${cacheId}-sub${i}`), new URL(l, catalogUrl).href, prefix); if (u) return u; } catch { /* prossimo */ }
  }
  return null;
}

async function stepMim(comuni) {
  const byCat = new Map(comuni.filter((c) => c.cat).map((c) => [c.cat, c]));
  const nameCount = new Map(); for (const c of comuni) nameCount.set(nameKey(c.name), (nameCount.get(nameKey(c.name)) || 0) + 1);
  const byName = new Map(comuni.filter((c) => nameCount.get(nameKey(c.name)) === 1).map((c) => [nameKey(c.name), c]));
  const sets = [
    ['SCUANAGRAFESTAT', 'statale', 'mim-statali', 'Anagrafe scuole statali'],
    ['SCUANAGRAFEPAR', 'paritaria', 'mim-paritarie', 'Anagrafe scuole paritarie'],
    ['SCUANAAUTSTAT', 'statale', 'mim-aut-statali', 'Anagrafe scuole statali delle province autonome'],
    ['SCUANAAUTPAR', 'paritaria', 'mim-aut-paritarie', 'Anagrafe scuole paritarie delle province autonome'],
  ];
  const schools = new Map();
  let unmatched = 0;
  for (const [prefix, gestione, sid, titolo] of sets) {
    try {
      const url = await findCsv(CAT_SCUOLE, prefix, 'mim-catalogo-scuole.html');
      if (!url) throw new Error(`file ${prefix}*.csv non trovato nel catalogo`);
      const d = await download(`${sid}.csv`, url, { timeoutMs: 300000 });
      const p = parseMim(decodeText(d.buf), gestione, sid);
      report.headers[sid] = p.headers; report.headers[sid + ':tipologie'] = p.tipi;
      let n = 0;
      for (const s of p.schools) {
        const c = byCat.get(s.cat) || byName.get(nameKey(s.comuneName));
        if (!c) { unmatched++; continue; }
        if (schools.has(s.id)) continue;
        schools.set(s.id, { ...s, istat: c.istat, comune: c.name, regCode: c.regCode });
        n++;
      }
      report.counts[sid] = n;
      addSource({ id: sid, ente: 'Ministero dell\'Istruzione e del Merito', titolo, url, licenza: 'IODL 2.0', scaricato: d.downloaded });
    } catch (e) { fail(`MIM ${prefix}: ${e.message}`); }
  }
  report.counts.mimNonAbbinate = unmatched;
  if (unmatched) warn(`${unmatched} scuole senza comune corrispondente (scartate)`);
  // Edilizia scolastica: coordinate degli edifici, se presenti
  try {
    const url = await findCsv(CAT_EDILIZIA, 'EDIANAGRAFESTA', 'mim-catalogo-edilizia.html');
    if (!url) throw new Error('file EDIANAGRAFESTA*.csv non trovato nel catalogo');
    const d = await download('mim-edilizia.csv', url, { timeoutMs: 300000 });
    const e = parseEdilizia(decodeText(d.buf));
    report.headers.edilizia = e.headers;
    let n = 0;
    if (e.usable) {
      for (const s of schools.values()) { const g = e.coords.get(s.id); if (g) { s.lat = g.lat; s.lon = g.lon; s.geo = 'edificio'; n++; } }
      addSource({ id: 'mim-edilizia', ente: 'Ministero dell\'Istruzione e del Merito', titolo: 'Anagrafe edilizia scolastica (coordinate degli edifici)', url, licenza: 'IODL 2.0', scaricato: d.downloaded });
    } else warn('edilizia scolastica: nessuna coordinata utilizzabile, uso i centroidi dei comuni');
    report.counts.scuoleConCoordinateEdificio = n;
  } catch (e) { warn(`edilizia scolastica non disponibile (${e.message}): uso i centroidi dei comuni`); }
  return schools;
}

// ---------- 5. OpenStreetMap (coordinate più precise, ODbL) ----------
async function stepOsm(comuni, schools, nidi) {
  const byIstat = new Map(comuni.map((c) => [c.istat, c]));
  const regions = [...new Set(comuni.map((c) => c.regCode))].sort();
  const osm = await loadOsm({ cacheDir: CACHE, regions, log: console });
  const stats = new Map(), samples = [];
  const items = [];
  for (const s of schools.values()) if (s.geo !== 'edificio') items.push({ key: 's:' + s.id, name: s.name, address: s.address, comune: byIstat.get(s.istat), kind: 'scuola', ref: s, region: s.regCode });
  for (const [code, list] of nidi) for (const n of list) if (n.geo !== 'edificio') items.push({ key: 'n:' + n.id, name: n.name, address: n.address, comune: byIstat.get(n.istat), kind: 'nido', ref: n, region: code });
  for (const code of regions) {
    const els = osm.get(code);
    if (!els) { stats.set(code, { osm: false, scuole: [0, 0], nidi: [0, 0] }); continue; }
    const its = items.filter((i) => i.region === code && i.comune);
    const res = matchUnique(its, els, { nameKey });
    const st = { osm: true, elementi: els.length, scuole: [0, 0], nidi: [0, 0] };
    for (const it of its) {
      const k = it.kind === 'scuola' ? 'scuole' : 'nidi';
      st[k][1]++;
      const m = res.get(it.key);
      if (!m) continue;
      it.ref.lat = +m.el.lat.toFixed(6); it.ref.lon = +m.el.lon.toFixed(6); it.ref.geo = 'osm';
      st[k][0]++;
      samples.push({ region: code, kind: it.kind, comune: it.comune.name, mim: it.name, osm: m.el.name, osmId: m.el.osmId, score: +m.score.toFixed(2) });
    }
    stats.set(code, st);
  }
  addSource(OSM_SOURCE);
  report.counts.osm = Object.fromEntries([...stats]);
  console.log('Coordinate OSM per regione (abbinati/totali):');
  for (const [code, st] of stats) {
    const pc = (a) => (a[1] ? (100 * a[0] / a[1]).toFixed(1) : '0.0');
    console.log(`  ${code} ${st.osm ? '' : '(Overpass non disponibile) '}scuole ${st.scuole[0]}/${st.scuole[1]} (${pc(st.scuole)}%) nidi ${st.nidi[0]}/${st.nidi[1]} (${pc(st.nidi)}%)`);
  }
  report.osmSamples = samples.filter((_, i) => i % Math.max(1, Math.floor(samples.length / 10)) === 0).slice(0, 10);
  for (const x of report.osmSamples) console.log(`  [campione] ${x.comune}: "${x.mim}" <-> "${x.osm}" (${x.osmId}, ${x.score})`);
}

// ---------- 5b. Luoghi per bambini da OpenStreetMap (parchi giochi, sport, cultura), ODbL ----------
// LUOGHI_OFF=1 salta il passo; LUOGHI_BUDGET_MIN = minuti massimi di richieste Overpass (default 20).
async function stepLuoghi(comuni) {
  const out = new Map();
  if (process.env.LUOGHI_OFF === '1') { console.log('[luoghi] saltato (LUOGHI_OFF=1)'); return out; }
  // LUOGHI_REGIONS=12,03: solo queste regioni (prove locali).
  const only = (process.env.LUOGHI_REGIONS || '').split(',').map((x) => x.trim()).filter(Boolean);
  const regions = [...new Set(comuni.map((c) => c.regCode))].sort().filter((c) => !only.length || only.includes(c));
  const raw = await loadLuoghi({ cacheDir: CACHE, regions, budgetMs: (+process.env.LUOGHI_BUDGET_MIN || 20) * 60e3, log: console });
  for (const [code, list] of raw) {
    const index = buildShapeIndex(comuni.filter((c) => c.regCode === code));
    if (!index.length) { warn(`luoghi ${code}: confini dei comuni non disponibili, regione saltata`); continue; }
    const { items, dropped } = assignComuni(list, index);
    out.set(code, finalize(items));
    const n = Object.fromEntries(LUOGHI_CATS.map((k) => [k, items.filter((i) => i.cat === k).length]));
    console.log(`[luoghi] ${code}: ${items.length} luoghi (${LUOGHI_CATS.map((k) => `${k} ${n[k]}`).join(', ')}); fuori dai comuni ${dropped}`);
    report.counts['luoghi' + code] = { ...n, scartati: dropped };
  }
  if (out.size) addSource(LUOGHI_SOURCE);
  return out;
}

// ---------- 6. Geocodifica degli indirizzi con Nominatim (cache obbligatoria, policy in places/geocode.mjs) ----------
// GEOCODE_FILL=1: 1 richiesta ogni 1100 ms fino a GEOCODE_MAX_MIN minuti (default 330), per il job dedicato.
// Altrimenti (CI ricorrente): 1 richiesta ogni 15 s (4/min), al massimo GEOCODE_MAX (default 40). GEOCODE_OFF=1 disattiva le nuove richieste.
const GEOCODE_FILE = resolve(process.env.GEOCODE_CACHE_FILE || 'scripts/data-raw/geocode-cache.json');
const GEOCODE_OVERLAY = join(CACHE, 'geocode.json');
async function stepGeocode(comuni, schools, nidi, { fetchImpl = fetch } = {}) {
  // GEOCODE_OFF=1: nessuna nuova richiesta, ma la cache (committata + overlay) si applica comunque.
  const off = process.env.GEOCODE_OFF === '1';
  if (off) console.log('[geocode] nuove richieste disattivate (GEOCODE_OFF=1): uso solo la cache');
  const fill = process.env.GEOCODE_FILL === '1';
  const byIstat = new Map(comuni.map((c) => [c.istat, c]));
  const cache = openCache({ committedFile: GEOCODE_FILE, overlayFile: GEOCODE_OVERLAY });
  const items = [];
  const add = (ref, region) => {
    const comune = byIstat.get(ref.istat);
    if (ref.geo === 'edificio' || ref.geo === 'osm' || !ref.address || !comune) return;
    items.push({ ref, region, comune, address: ref.address, cap: ref.cap || null, key: addrKey({ address: ref.address, cap: ref.cap, istat: ref.istat }) });
  };
  for (const s of schools.values()) add(s, s.regCode);
  for (const [code, list] of nidi) for (const n of list) add(n, code);
  // GEOCODE_FIRST=058091,048014: comuni (codici ISTAT) da elaborare per primi.
  const first = (process.env.GEOCODE_FIRST || '').split(',').map((x) => x.trim()).filter(Boolean);
  const rank = (k) => { const i = first.findIndex((c) => k.startsWith(c + '|')); return i < 0 ? first.length : i; };
  items.sort((a, b) => rank(a.key) - rank(b.key) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const limiter = fill
    ? createLimiter({ minIntervalMs: +process.env.GEOCODE_INTERVAL_MS || 1100, maxMs: (+process.env.GEOCODE_MAX_MIN || 330) * 60000 })
    : createLimiter({ minIntervalMs: 15000, maxRequests: +process.env.GEOCODE_MAX || 40 });
  const stats = new Map(), samples = [];
  const st = (code) => stats.get(code) || stats.set(code, { indirizzo: 0, via: 0, miss: 0, daChiedere: 0, totale: 0 }).get(code);
  let sinceSave = 0, done = new Map();
  for (const it of items) {
    const s = st(it.region); s.totale++;
    let status = cache.status(it.key);
    if (!off && !status && !done.has(it.key) && !limiter.stopped) {
      const r = await geocodeAddress(it, { fetchImpl, limiter, log: console });
      if (r) { r.miss ? cache.set(it.key, { miss: true, v: r.v }) : cache.set(it.key, r); status = r.miss ? 'miss' : 'hit'; if (++sinceSave >= 25) { cache.saveOverlay(); sinceSave = 0; } }
      if (r) done.set(it.key, true);
    }
    if (status === 'hit') {
      const e = cache.get(it.key);
      it.ref.lat = e.lat; it.ref.lon = e.lon; it.ref.geo = e.level;
      s[e.level]++;
      samples.push({ region: it.region, comune: it.comune.name, address: it.address, level: e.level, osm: e.osm, km: Number.isFinite(it.comune.lat) ? +distKm(it.comune.lat, it.comune.lon, e.lat, e.lon).toFixed(2) : null });
    } else if (status === 'miss') s.miss++; else s.daChiedere++;
  }
  cache.saveOverlay();
  const found = samples.length;
  if (found) addSource(NOMINATIM_SOURCE);
  report.counts.geocode = { richieste: limiter.count, stop: limiter.stopped || null, trovati: found, perRegione: Object.fromEntries([...stats]) };
  console.log(`[geocode] ${limiter.count} richieste${limiter.stopped ? ` (interrotta: ${limiter.stopped})` : ''}; indirizzi con coordinate ${found}/${items.length}`);
  for (const [code, x] of [...stats].sort()) console.log(`  ${code} indirizzo ${x.indirizzo} via ${x.via} non trovati ${x.miss} da chiedere ${x.daChiedere} (totale ${x.totale})`);
  report.geocodeSamples = samples.filter((_, i) => i % Math.max(1, Math.floor(samples.length / 10)) === 0).slice(0, 10);
  for (const x of report.geocodeSamples) console.log(`  [campione] ${x.comune}: "${x.address}" → ${x.level} (${x.osm || '?'}, ${x.km} km dal centro)`);
  if (fill) console.log(`[geocode] voci fuse nella cache committata: ${mergeOverlay({ committedFile: GEOCODE_FILE, overlayFile: GEOCODE_OVERLAY })}`);
}

// ---------- scrittura ----------
function writeJson(file, obj) { writeFileSync(file, JSON.stringify(obj)); }

function writeAll({ comuni, schools, aslByRegion, nidi, nidiNotes, luoghi = new Map() }) {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const generated = new Date().toISOString();
  const regions = new Map();
  for (const c of comuni) if (!regions.has(c.regCode)) regions.set(c.regCode, c.regName);
  const index = { generated, sources, regions: [], errors: errors.length ? errors : undefined, warnings: report.warnings.length ? report.warnings : undefined };
  for (const [code, name] of [...regions].sort()) {
    const cs = comuni.filter((c) => c.regCode === code).sort((a, b) => a.name.localeCompare(b.name, 'it'));
    const ss = [...schools.values()].filter((s) => s.regCode === code).sort((a, b) => a.comune.localeCompare(b.comune, 'it') || a.name.localeCompare(b.name, 'it'));
    const nd = nidi.get(code) || [];
    const file = `${code}.json`;
    writeJson(join(OUT, file), {
      region: { code, name }, generated, licenseNote: `${OSM_LICENSE_NOTE} ${NOMINATIM_LICENSE_NOTE}`,
      comuni: cs.map((c) => ({ istat: c.istat, name: c.name, prov: c.prov, lat: c.lat ?? null, lon: c.lon ?? null, site: c.site ?? null, ...(c.asl ? { asl: c.asl } : {}) })),
      asl: aslByRegion.get(code) || [],
      schools: ss.map((s) => {
        const comune = cs.find((c) => c.istat === s.istat);
        const own = ['edificio', 'osm', 'indirizzo', 'via'].includes(s.geo);
        return {
          id: s.id, name: s.name, level: s.level, gestione: s.gestione, ...(s.gestioneBy ? { gestioneBy: s.gestioneBy } : {}), istat: s.istat, comune: s.comune,
          address: s.address, cap: s.cap, email: s.email, pec: s.pec, web: s.web,
          lat: own ? s.lat : comune?.lat ?? null, lon: own ? s.lon : comune?.lon ?? null,
          geo: own ? s.geo : 'comune', src: s.src,
        };
      }),
      nidi: nd, nidiNote: nidiNotes.get(code) || null,
    });
    const pts = cs.filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon));
    const bbox = pts.length ? [Math.min(...pts.map((c) => c.lat)), Math.min(...pts.map((c) => c.lon)), Math.max(...pts.map((c) => c.lat)), Math.max(...pts.map((c) => c.lon))].map((x) => +x.toFixed(3)) : null;
    const shapesFile = `${code}-confini.json`;
    const shapes = Object.fromEntries(cs.filter((c) => c.shape?.length).map((c) => [c.istat, c.shape]));
    if (Object.keys(shapes).length) writeJson(join(OUT, shapesFile), { region: code, generated, source: 'istat-confini', enc: 'delta1e4', shapes });
    const lg = luoghi.get(code);
    const luoghiFile = `${code}-luoghi.json`;
    if (lg) writeJson(join(OUT, luoghiFile), { region: code, generated, licenseNote: LUOGHI_LICENSE_NOTE, items: lg });
    const odFile = `${code}-openday.json`;
    const od = existsSync(join(OPENDAY_DIR, odFile));
    if (od) cpSync(join(OPENDAY_DIR, odFile), join(OUT, odFile));
    index.regions.push({ code, name, file, shapes: Object.keys(shapes).length ? shapesFile : undefined, ...(lg ? { luoghi: luoghiFile, luoghiCount: lg.length } : {}), ...(od ? { openday: odFile } : {}), bbox, counts: { comuni: cs.length, scuole: ss.length, nidi: nd.length } });
  }
  writeJson(join(OUT, 'index.json'), index);
  return index;
}

async function main() {
  mkdirSync(CACHE, { recursive: true });
  let comuni = [], schools = new Map(), aslByRegion = new Map(), nidi = new Map(), nidiNotes = new Map(), luoghi = new Map();
  try { comuni = await stepIstat(); } catch (e) { fail('ISTAT comuni: ' + e.message); }
  if (comuni.length) {
    try { await stepConfini(comuni); } catch (e) { fail('Confini ISTAT: ' + e.message); warn('centroidi null'); }
    try { luoghi = await stepLuoghi(comuni); } catch (e) { warn('Luoghi: ' + e.message); }
    try { aslByRegion = await stepIpa(comuni); } catch (e) { fail('IndicePA: ' + e.message); }
    try { schools = await stepMim(comuni); } catch (e) { fail('MIM: ' + e.message); }
    try {
      const nd = await loadNidi({ fetch: (url, o) => download('nidi-' + createHash('sha1').update(url).digest('hex').slice(0, 12), url, o).then((d) => d.buf), comuni, comuneByIstat: new Map(comuni.map((c) => [c.istat, c])), nameKey, log: console });
      nidi = nd.byRegion; nidiNotes = nd.notes; nd.sources.forEach(addSource); nd.errors.forEach(fail);
    } catch (e) { fail('nidi: ' + e.message); }
  }
  if (comuni.length && process.env.OSM_OFF !== '1') { try { await stepOsm(comuni, schools, nidi); } catch (e) { warn('OSM: ' + e.message); } }
  if (comuni.length) { try { await stepGeocode(comuni, schools, nidi); } catch (e) { warn('Geocodifica: ' + e.message); } }
  let index;
  if (!comuni.length) {
    if (existsSync(join(KEEP, 'index.json'))) {
      rmSync(OUT, { recursive: true, force: true }); cpSync(KEEP, OUT, { recursive: true });
      const idx = JSON.parse(readFileSync(join(OUT, 'index.json'), 'utf8'));
      idx.errors = [...errors, 'usato l\'ultimo risultato in cache'];
      writeJson(join(OUT, 'index.json'), idx); index = idx;
    } else {
      rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
      index = { generated: new Date().toISOString(), sources: [], regions: [], errors };
      writeJson(join(OUT, 'index.json'), index);
    }
  } else {
    index = writeAll({ comuni, schools, aslByRegion, nidi, nidiNotes, luoghi });
    rmSync(KEEP, { recursive: true, force: true }); cpSync(OUT, KEEP, { recursive: true });
  }
  report.index = { generated: index.generated, errors: index.errors, regions: index.regions };
  writeFileSync(join(CACHE, 'report.json'), JSON.stringify(report, null, 2));
  let tot = 0;
  for (const f of readdirSync(OUT)) { const s = statSync(join(OUT, f)).size; tot += s; console.log(`${f.padEnd(14)} ${(s / 1024).toFixed(0).padStart(7)} KB`); }
  console.log(`Totale ${(tot / 1e6).toFixed(1)} MB; regioni ${index.regions.length}; errori ${errors.length}`);
  for (const r of index.regions) console.log(`${r.code} ${r.name.padEnd(28)} comuni ${String(r.counts.comuni).padStart(5)} scuole ${String(r.counts.scuole).padStart(5)}`);
  // Non fallisce mai il deploy: gli errori sono nell'index.json
}
main().catch((e) => { console.error(e); process.exitCode = 0; });
