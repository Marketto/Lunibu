// Utilità senza dipendenze per build-places: CSV, ZIP, shapefile, UTM, download con cache.
import { inflateRawSync } from 'node:zlib';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 lunibu-places-build';

// ---------- testo ----------
export const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
export const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const nameKey = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function decodeText(buf) {
  if (!buf) return '';
  let t;
  try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('latin1').decode(buf); }
  return t.charCodeAt(0) === 0xfeff ? t.slice(1) : t;
}

/** Parser CSV tollerante: delimitatore rilevato (, ; tab), virgolette, righe vuote ignorate. */
export function parseCsv(text, delimiter) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (!delimiter) {
    const first = text.slice(0, text.indexOf('\n') > 0 ? text.indexOf('\n') : 2000);
    const cnt = (c) => first.split(c).length - 1;
    delimiter = [',', ';', '\t'].sort((a, b) => cnt(b) - cnt(a))[0];
  }
  const rows = [];
  let row = [], field = '', q = false;
  const n = text.length;
  for (let i = 0; i < n; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c;
    } else if (c === '"') q = true;
    else if (c === delimiter) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); if (row.length > 1 || row[0] !== '') rows.push(row); }
  return rows;
}

/** Trova gli indici di colonna per nome. spec: { chiave: ['alias1', ...] }. Prima uguaglianza, poi "contiene". */
export function findCols(headers, spec) {
  const hs = headers.map(norm);
  const out = {};
  for (const [key, aliases] of Object.entries(spec)) {
    let idx = -1;
    for (const a of aliases) { idx = hs.indexOf(norm(a.replace(/^=/, ''))); if (idx >= 0) break; }
    if (idx < 0) for (const a of aliases) { if (a.startsWith('=')) continue; const na = norm(a); idx = hs.findIndex((h) => h && h.includes(na)); if (idx >= 0) break; }
    out[key] = idx;
  }
  return out;
}
export const cell = (row, idx) => (idx >= 0 && idx < row.length ? clean(row[idx]) : '');

export const isEmptyVal = (s) => !s || /^(non disponibile|n\/?d|nd|-+|null|nan|non presente)$/i.test(s.trim());
export function normUrl(s) {
  s = clean(s);
  if (isEmptyVal(s)) return null;
  if (/^(mailto:|tel:)/i.test(s) || !/[a-z0-9]\.[a-z]{2,}/i.test(s)) return null;
  // Schemi ripetuti o storpiati nei dati sorgente: "https://https//x", "http://http://x", "https:/x", "www.x".
  const bare = s.replace(/^(?:\s*https?:?\/*)+/i, '').replace(/^\/+/, '');
  const scheme = /^http:\/\//i.test(s) && !/^https?:?\/*https/i.test(s) ? 'http://' : 'https://';
  return scheme + bare;
}
export const normEmail = (s) => { s = clean(s).toLowerCase(); return isEmptyVal(s) || !s.includes('@') ? null : s; };
export const pad6 = (s) => { const d = String(s ?? '').replace(/\D/g, ''); return d ? d.padStart(6, '0').slice(-6) : ''; };

// ---------- ZIP (store/deflate, senza zip64) ----------
export function readZipEntries(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('ZIP: fine directory non trovata');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = [];
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP: directory centrale non valida');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    entries.push({ name: buf.toString('utf8', p + 46, p + 46 + nl), method, csize, usize, off });
    p += 46 + nl + el + cl;
  }
  return entries;
}
export function extractZipEntry(buf, e) {
  const nl = buf.readUInt16LE(e.off + 26), el = buf.readUInt16LE(e.off + 28);
  const start = e.off + 30 + nl + el;
  const data = buf.subarray(start, start + e.csize);
  if (e.method === 0) return Buffer.from(data);
  if (e.method === 8) return inflateRawSync(data);
  throw new Error('ZIP: metodo ' + e.method + ' non supportato');
}

// ---------- DBF ----------
export function parseDbf(buf, wanted) {
  const n = buf.readUInt32LE(4), hl = buf.readUInt16LE(8), rl = buf.readUInt16LE(10);
  const fields = [];
  for (let p = 32; p < hl - 1 && buf[p] !== 0x0d; p += 32) {
    const name = buf.toString('latin1', p, p + 11).replace(/\0.*$/, '').trim();
    fields.push({ name, len: buf[p + 16] });
  }
  let off = 1; for (const f of fields) { f.off = off; off += f.len; }
  const dec = (b) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return b.toString('latin1'); } };
  const sel = fields.filter((f) => !wanted || wanted.includes(f.name));
  const rows = [];
  for (let i = 0; i < n; i++) {
    const base = hl + i * rl;
    if (buf[base] === 0x2a) { rows.push(null); continue; }
    const r = {};
    for (const f of sel) r[f.name] = dec(buf.subarray(base + f.off, base + f.off + f.len)).trim();
    rows.push(r);
  }
  return { fields: fields.map((f) => f.name), rows };
}

// ---------- SHP poligoni: centroide per record (area pesata, buchi sottratti) ----------
export function shpCentroids(buf) {
  const out = [];
  let p = 100;
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p + 4) * 2;
    const c = p + 8;
    p = c + len;
    const type = buf.readInt32LE(c);
    if (![5, 15, 25].includes(type)) { out.push(null); continue; }
    const nParts = buf.readInt32LE(c + 36), nPts = buf.readInt32LE(c + 40);
    const partsAt = c + 44, ptsAt = partsAt + 4 * nParts;
    const starts = []; for (let i = 0; i < nParts; i++) starts.push(buf.readInt32LE(partsAt + 4 * i));
    starts.push(nPts);
    let A = 0, Cx = 0, Cy = 0, sx = 0, sy = 0;
    for (let k = 0; k < nParts; k++) {
      let a = 0, cx = 0, cy = 0;
      const s = starts[k], e = starts[k + 1];
      const X = (i) => buf.readDoubleLE(ptsAt + 16 * i), Y = (i) => buf.readDoubleLE(ptsAt + 16 * i + 8);
      const x0 = X(s), y0 = Y(s); // traslazione per stabilità numerica
      for (let i = s; i < e - 1; i++) {
        const xa = X(i) - x0, ya = Y(i) - y0, xb = X(i + 1) - x0, yb = Y(i + 1) - y0;
        const cr = xa * yb - xb * ya;
        a += cr; cx += (xa + xb) * cr; cy += (ya + yb) * cr;
        sx += X(i); sy += Y(i);
      }
      a /= 2;
      if (a !== 0) { A += a; Cx += cx / 6 + a * x0; Cy += cy / 6 + a * y0; }
    }
    if (A !== 0) out.push({ x: Cx / A, y: Cy / A });
    else out.push(nPts ? { x: sx / nPts, y: sy / nPts } : null);
  }
  return out;
}

// ---------- SHP poligoni: anelli per record ([[x,y],...] per parte) ----------
export function shpRings(buf) {
  const out = [];
  let p = 100;
  while (p + 8 <= buf.length) {
    const len = buf.readUInt32BE(p + 4) * 2;
    const c = p + 8;
    p = c + len;
    const type = buf.readInt32LE(c);
    if (![5, 15, 25].includes(type)) { out.push(null); continue; }
    const nParts = buf.readInt32LE(c + 36), nPts = buf.readInt32LE(c + 40);
    const partsAt = c + 44, ptsAt = partsAt + 4 * nParts;
    const starts = []; for (let i = 0; i < nParts; i++) starts.push(buf.readInt32LE(partsAt + 4 * i));
    starts.push(nPts);
    const rings = [];
    for (let k = 0; k < nParts; k++) {
      const ring = [];
      for (let i = starts[k]; i < starts[k + 1]; i++) ring.push([buf.readDoubleLE(ptsAt + 16 * i), buf.readDoubleLE(ptsAt + 16 * i + 8)]);
      rings.push(ring);
    }
    out.push(rings);
  }
  return out;
}

/** Douglas-Peucker su un anello (unità del sistema di coordinate). */
export function simplifyRing(pts, tol) {
  if (pts.length <= 4) return pts;
  const [fx, fy] = pts[0], [lx, ly] = pts[pts.length - 1];
  if (fx === lx && fy === ly) { // anello chiuso: si divide nel punto più lontano dall'inizio
    let k = 1, md = -1;
    for (let i = 1; i < pts.length - 1; i++) { const d = Math.hypot(pts[i][0] - fx, pts[i][1] - fy); if (d > md) { md = d; k = i; } }
    const a = simplifyLine(pts.slice(0, k + 1), tol), b = simplifyLine(pts.slice(k), tol);
    const r = [...a, ...b.slice(1)];
    return r.length >= 4 ? r : pts;
  }
  const r = simplifyLine(pts, tol);
  return r.length >= 4 ? r : pts;
}
function simplifyLine(pts, tol) {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (mi > 0 && md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Anelli in lat/lon → interi delta-codificati (×1e4, ~11 m): [lat0,lon0,dlat1,dlon1,...] per anello. */
export function encodeRings(rings) {
  return rings.map((ring) => {
    const out = []; let pl = 0, po = 0;
    ring.forEach(([lat, lon], i) => {
      const L = Math.round(lat * 1e4), O = Math.round(lon * 1e4);
      if (i === 0) out.push(L, O); else if (L !== pl || O !== po) out.push(L - pl, O - po); else return;
      pl = L; po = O;
    });
    return out;
  }).filter((r) => r.length >= 8);
}

// ---------- UTM inverso (serie di Krüger, WGS84/ETRS89 ≈ stessa ellissoide per questo scopo) ----------
const WA = 6378137, WF = 1 / 298.257223563;
const N_ = WF / (2 - WF);
const AA = (WA / (1 + N_)) * (1 + N_ ** 2 / 4 + N_ ** 4 / 64);
const n2 = N_ ** 2, n3 = N_ ** 3, n4 = N_ ** 4;
// Coefficienti della serie di Krüger (4 termini, errore sub-millimetrico)
const ALPHA = [N_ / 2 - (2 * n2) / 3 + (5 * n3) / 16 + (41 * n4) / 180, (13 * n2) / 48 - (3 * n3) / 5 + (557 * n4) / 1440, (61 * n3) / 240 - (103 * n4) / 140, (49561 * n4) / 161280];
const BETA = [N_ / 2 - (2 * n2) / 3 + (37 * n3) / 96 - n4 / 360, n2 / 48 + n3 / 15 - (437 * n4) / 1440, (17 * n3) / 480 - (37 * n4) / 840, (4397 * n4) / 161280];
const DELTA = [2 * N_ - (2 * n2) / 3 - 2 * n3 + (116 * n4) / 45, (7 * n2) / 3 - (8 * n3) / 5 - (227 * n4) / 45, (56 * n3) / 15 - (136 * n4) / 35, (4279 * n4) / 630];
const K0 = 0.9996, E0 = 500000;
const rad = Math.PI / 180;

/** UTM (E,N metri, emisfero nord, fuso) → {lat, lon} gradi. */
export function utmToLatLon(E, N, zone = 32) {
  const xi = N / (K0 * AA), eta = (E - E0) / (K0 * AA);
  let xi1 = xi, eta1 = eta;
  for (let j = 1; j <= 4; j++) {
    xi1 -= BETA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    eta1 -= BETA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const chi = Math.asin(Math.sin(xi1) / Math.cosh(eta1));
  let lat = chi;
  for (let j = 1; j <= 4; j++) lat += DELTA[j - 1] * Math.sin(2 * j * chi);
  const lon = (zone * 6 - 183) * rad + Math.atan2(Math.sinh(eta1), Math.cos(xi1));
  return { lat: lat / rad, lon: lon / rad };
}
/** Diretta (usata nei test). */
export function latLonToUtm(lat, lon, zone = 32) {
  const phi = lat * rad, lam = lon * rad - (zone * 6 - 183) * rad;
  const t = Math.sinh(Math.atanh(Math.sin(phi)) - ((2 * Math.sqrt(N_)) / (1 + N_)) * Math.atanh(((2 * Math.sqrt(N_)) / (1 + N_)) * Math.sin(phi)));
  const xi = Math.atan2(t, Math.cos(lam)), eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
  let x = xi, y = eta;
  for (let j = 1; j <= 4; j++) { x += ALPHA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); y += ALPHA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); }
  return { E: E0 + K0 * AA * y, N: K0 * AA * x };
}

// ---------- rete + cache ----------
export function makeFetcher(cacheDir, log = console) {
  const raw = join(cacheDir, 'raw');
  mkdirSync(raw, { recursive: true });
  async function get(url, { timeoutMs = 180000, retries = 3 } = {}) {
    let lastErr;
    for (let i = 0; i < retries; i++) {
      try {
        const res = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*', 'accept-language': 'it-IT,it;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) { const e = new Error(`HTTP ${res.status} ${url}`); e.status = res.status; throw e; }
        return Buffer.from(await res.arrayBuffer());
      } catch (e) {
        lastErr = e;
        if (e.status === 404) break;
        await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
      }
    }
    throw lastErr;
  }
  /** Scarica e salva in cache; se fallisce usa la copia in cache. Ritorna {buf,url,downloaded,fromCache}. */
  async function download(id, url, opts) {
    const f = join(raw, id), m = join(raw, id + '.meta.json');
    // PLACES_OFFLINE=1: usa la copia già scaricata, se c'è (aggiornamento mensile dei soli luoghi fuori stagione).
    if (process.env.PLACES_OFFLINE === '1' && existsSync(f) && existsSync(m)) {
      const meta = JSON.parse(readFileSync(m, 'utf8'));
      log.log(`[cache] ${id}: PLACES_OFFLINE, uso la copia del ${meta.downloaded}`);
      return { buf: readFileSync(f), ...meta, fromCache: true };
    }
    try {
      const buf = await get(url, opts);
      writeFileSync(f, buf);
      const meta = { url, downloaded: new Date().toISOString().slice(0, 10) };
      writeFileSync(m, JSON.stringify(meta));
      log.log(`[download] ${id}: ${url} (${(buf.length / 1e6).toFixed(1)} MB)`);
      return { buf, ...meta, fromCache: false };
    } catch (e) {
      if (existsSync(f) && existsSync(m)) {
        const meta = JSON.parse(readFileSync(m, 'utf8'));
        log.warn(`[cache] ${id}: download fallito (${e.message}); uso la copia del ${meta.downloaded}`);
        return { buf: readFileSync(f), ...meta, fromCache: true };
      }
      throw e;
    }
  }
  return { get, download };
}
