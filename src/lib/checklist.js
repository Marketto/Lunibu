// Pratiche dopo la nascita: logica pura (scadenze, varianti locali, spunte). Dati in content/checklist.json.
// Date sempre "locali" (mai toISOString): vedi util.js.
import { localDate } from './util.js';
import { monthsAt } from './growth.js';

const ymd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); };
const dim = (y, m) => new Date(y, m + 1, 0).getDate();

/** Data di nascita + d giorni (locale). */
export function addDays(birth, d) {
  const x = ymd(birth);
  return localDate(new Date(x.getFullYear(), x.getMonth(), x.getDate() + d));
}
/** Data di nascita + m mesi; se il giorno non esiste nel mese di arrivo, ultimo giorno del mese. */
export function addMonths(birth, m) {
  const x = ymd(birth);
  const t = x.getMonth() + m;
  const y = x.getFullYear() + Math.floor(t / 12), mo = ((t % 12) + 12) % 12;
  return localDate(new Date(y, mo, Math.min(x.getDate(), dim(y, mo))));
}

/** Scadenze di una voce: [{ label, date }] da `due` ({d|m, l}). Senza data di nascita valida: []. */
export function dueDates(item, birth) {
  if (!birth || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) return [];
  return (item.due || []).map((x) => ({ label: x.l, date: x.m ? addMonths(birth, x.m) : addDays(birth, x.d) }));
}

/** Giorni da `today` a `date` (negativo = passata). */
export const daysBetween = (today, date) => Math.round((ymd(date) - ymd(today)) / 86400000);

/** La voce vale per questo bimbo? `regions` (codici regione) e `comuni` (codici ISTAT) limitano dove è mostrata. */
export function itemVisible(item, kid = {}) {
  if (item.regions?.length && !item.regions.includes(kid.region)) return false;
  if (item.comuni?.length && !item.comuni.includes(kid.istat)) return false;
  return true;
}

/** Note aggiuntive per il comune/regione del bimbo: { region, local } (oggetti con sources e testi) o null. */
export function itemNotes(item, kid = {}) {
  return {
    region: (kid.region && item.region?.[kid.region]) || null,
    local: (kid.istat && item.local?.[kid.istat]) || null
  };
}

/** Mesi di vita del bimbo oggi: -1 se in arrivo, null se senza data valida e non in arrivo. */
export function kidMonths(kid = {}, today = localDate()) {
  if (kid.birth) { const m = monthsAt(kid.birth, today); return Number.isFinite(m) ? Math.max(0, m) : null; }
  return kid.expecting ? -1 : null;
}

/** Finestra [da, a] in mesi in cui la voce è proposta: quella della voce, altrimenti quella della fase. */
export const itemMonths = (item, phase) => item.months || phase?.months || null;

/** La voce è adatta all'età? Senza età (né data né «in arrivo») nessuna voce; senza finestra sempre. */
export function itemInWindow(item, phase, kid = {}, today = localDate()) {
  const w = itemMonths(item, phase);
  if (!w) return true;
  const m = kidMonths(kid, today);
  return m != null && w[0] <= m && m <= w[1];
}

/** Fasi con le sole voci valide per il bimbo; con `todoOnly` solo quelle non spuntate. Le fasi vuote spariscono. */
export function visiblePhases(phases, kid = {}, { todoOnly = false, today = localDate() } = {}) {
  const done = kid.checklist || {};
  return phases
    .map((p) => ({ ...p, items: p.items.filter((it) => itemVisible(it, kid) && itemInWindow(it, p, kid, today) && !(todoOnly && isDone(done, it.id))) }))
    .filter((p) => p.items.length);
}

/* ---------- spunte: kid.checklist = { idVoce: 'AAAA-MM-GG' } (fatta) | { idVoce: 'x:AAAA-MM-GG' } (tolta) ---------- */
export const isDone = (cl, id) => /^\d{4}-/.test(cl?.[id] || '');
const dateOf = (v) => String(v).slice(-10);

/** Nuovo oggetto spunte con la voce segnata/tolta. La rimozione lascia una traccia datata per la sincronizzazione. */
export function setDone(cl = {}, id, done, today = localDate()) {
  return { ...cl, [id]: done ? today : `x:${today}` };
}

/** Unione di due insiemi di spunte (sincronizzazione): per ogni voce vince la data più recente; a parità, `a` (locale). */
export function mergeChecklist(a = {}, b = {}) {
  const out = { ...a };
  for (const [id, v] of Object.entries(b || {})) {
    if (typeof v !== 'string' || !/^(x:)?\d{4}-\d{2}-\d{2}$/.test(v)) continue;
    if (!(id in out) || dateOf(v) > dateOf(out[id])) out[id] = v;
  }
  return out;
}

/** { done, total } sulle voci valide e adatte all'età del bimbo. */
export function progress(phases, kid = {}, today = localDate()) {
  const items = phases.flatMap((p) => p.items.filter((it) => itemVisible(it, kid) && itemInWindow(it, p, kid, today)));
  return { done: items.filter((it) => isDone(kid.checklist, it.id)).length, total: items.length };
}
