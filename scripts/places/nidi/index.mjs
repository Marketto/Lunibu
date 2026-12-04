// Adattatori regionali per i nidi (0-3 anni). Nessun adattatore per ora.
//
// Ogni adattatore è un file <nome>.mjs in questa cartella (i file che iniziano con "_" e index.mjs sono ignorati) con:
//   export const region = '09';                       // codice ISTAT regione (2 cifre) a cui appartengono i nidi
//   export const source = { id, ente, titolo, url, licenza };   // finisce in index.json → sources
//   export const nidiNote = { it, ru, en };            // (facoltativo) avviso mostrato per la regione
//   export async function load(ctx) → Array<nido>    // ctx: { fetch(url) → Buffer, comuni, comuneByIstat, nameKey, log }
// nido: { id, name, istat, comune, address, cap, email, pec, web, lat, lon, geo:'edificio'|'comune', src, ... }
// Un adattatore che fallisce non blocca il build: l'errore finisce in index.json (campo errors).
import { readdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));

export async function loadNidi(ctx) {
  const byRegion = new Map(), sources = [], errors = [], notes = new Map();
  const files = readdirSync(dir).filter((f) => f.endsWith('.mjs') && f !== 'index.mjs' && !f.startsWith('_'));
  for (const f of files) {
    try {
      const mod = await import(pathToFileURL(`${dir}/${f}`).href);
      const list = await mod.load(ctx);
      byRegion.set(mod.region, [...(byRegion.get(mod.region) || []), ...list]);
      if (mod.source) sources.push(mod.source);
      if (mod.nidiNote) notes.set(mod.region, mod.nidiNote); // { it, ru, en }
    } catch (e) { errors.push(`nidi/${f}: ${e.message}`); }
  }
  return { byRegion, sources, errors, notes };
}
