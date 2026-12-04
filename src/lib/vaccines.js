// Vaccini: logica pura (nessun React/DOM/rete). Solo date calcolate dal calendario ufficiale indicato dalla fonte:
// nessun consiglio, nessun giudizio. Le date sono sempre locali (YYYY-MM-DD), mai toISOString().
import { localDate } from './util.js';

export const COUNTRIES = ['IT', 'RU', 'US'];
export const validCountry = (c) => COUNTRIES.includes(c);

const p2 = (n) => String(n).padStart(2, '0');
const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; };

/** Aggiunge `n` mesi di calendario a una data YYYY-MM-DD (il giorno si riduce all'ultimo del mese se non esiste). */
export function addMonths(ymd, n) {
  const b = parse(ymd);
  if (!b || typeof n !== 'number' || !isFinite(n)) return null;
  const total = b.y * 12 + (b.m - 1) + Math.trunc(n);
  const y = Math.floor(total / 12), m = total - y * 12;
  const last = new Date(y, m + 1, 0).getDate();
  const frac = Math.abs(n - Math.trunc(n));
  if (!frac) return `${y}-${p2(m + 1)}-${p2(Math.min(b.d, last))}`;
  // Età frazionarie della fonte (es. "4,5 месяца"): mezzo mese = 15 giorni (frazione × 30, arrotondata).
  const dt = new Date(y, m, Math.min(b.d, last) + Math.sign(n) * Math.round(frac * 30));
  return localDate(dt);
}

/** Aggiunge `n` giorni a una data YYYY-MM-DD (per età espresse in giorni o settimane dalla fonte). */
export function addDays(ymd, n) {
  const b = parse(ymd);
  if (!b || typeof n !== 'number' || !isFinite(n)) return null;
  return localDate(new Date(b.y, b.m - 1, b.d + Math.round(n)));
}

/** Finestra della voce: { from, to } (YYYY-MM-DD locali; `to` inclusa, null se la voce non indica un limite). */
export function dueWindow(birth, item) {
  // fromDays/toDays (opzionali) prevalgono sui mesi quando la fonte indica giorni o settimane.
  const from = typeof item?.fromDays === 'number' ? addDays(birth, item.fromDays) : addMonths(birth, item?.fromMonths);
  if (!from) return null;
  const to = typeof item.toDays === 'number' ? addDays(birth, item.toDays)
    : item.toMonths == null ? null : addMonths(birth, item.toMonths);
  return { from, to };
}

export const STATUSES = ['fatta', 'in finestra', 'prossima', 'scaduta'];

/** Voce di calendario valida per uno stato (campi minimi). */
const usable = (it) => it && typeof it.id === 'string' && typeof it.fromMonths === 'number';

/**
 * Pianificazione per un bimbo: una riga per voce del calendario, in ordine di età.
 *  fatta        esiste un record del bimbo con scheduleId = id della voce
 *  in finestra  oggi tra `from` e `to` (o dopo `from` se la finestra è aperta)
 *  prossima     la finestra non è ancora iniziata
 *  scaduta      finestra finita e nessun record ("non registrata": solo un'informazione, nessun giudizio)
 * Senza paese, senza data di nascita o con calendario vuoto: [].
 */
export function plan(kid, records, calendar, today = localDate()) {
  if (!kid || !validCountry(kid.country) || !kid.birth) return [];
  if (calendar?.country && calendar.country !== kid.country) return [];
  const items = (calendar?.items || []).filter(usable);
  const done = new Map();
  for (const r of records || []) if (r.kidId === kid.id && r.scheduleId && !done.has(r.scheduleId)) done.set(r.scheduleId, r);
  return items
    .map((item, i) => ({ item, i, w: dueWindow(kid.birth, item) }))
    .filter((x) => x.w)
    .sort((a, b) => a.w.from.localeCompare(b.w.from) || a.i - b.i)
    .map(({ item, w }) => {
      const record = done.get(item.id) || null;
      const status = record ? 'fatta'
        : today < w.from ? 'prossima'
          : w.to && today > w.to ? 'scaduta' : 'in finestra';
      return { item, from: w.from, to: w.to, status, record };
    });
}

/** Le prossime `n` voci non registrate la cui finestra è aperta o futura (le scadute non sono incluse). */
export const upcoming = (rows, n = 3) => rows.filter((r) => r.status === 'in finestra' || r.status === 'prossima').slice(0, n);

/* ---------- promemoria (solo una comodità) ---------- */
export const REMINDER_HOUR = 9;
/** Data YYYY-MM-DD -> istante locale (ms) alle 9:00. */
export function reminderAt(ymd) {
  const p = parse(ymd);
  return p ? new Date(p.y, p.m - 1, p.d, REMINDER_HOUR, 0, 0).getTime() : null;
}
/** Data predefinita del promemoria: inizio finestra, o oggi se la finestra è già iniziata. */
export const defaultReminderDate = (from, today = localDate()) => (from > today ? from : today);
/** Giorni di calendario da `today` a `ymd` (negativo se passato). */
export function daysUntil(ymd, today = localDate()) {
  const a = parse(ymd), b = parse(today);
  if (!a || !b) return null;
  return Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 86400000);
}
export const REMINDER_TITLE = { it: 'Lunibù: promemoria vaccino', ru: 'Lunibù: напоминание о прививке', en: 'Lunibù: vaccine reminder' };

/** Chiave del promemoria locale (nessun nome né dato personale nel valore salvato). */
export const reminderKey = (kidId, scheduleId) => `${kidId}:${scheduleId}`;

/** Validazione di un record da salvare; ritorna il record pulito o null. */
export function cleanRecord(f, kid, today = localDate()) {
  const name = String(f.name || '').trim().slice(0, 80);
  if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(f.date || '')) return null;
  if (f.date > today || (kid.birth && f.date < kid.birth)) return null;
  const dose = f.dose === '' || f.dose == null ? null : Math.round(+String(f.dose).replace(',', '.'));
  const lot = String(f.lot || '').trim().slice(0, 40), place = String(f.place || '').trim().slice(0, 80);
  return {
    id: f.id, kidId: kid.id, date: f.date, name, ...(f.scheduleId ? { scheduleId: f.scheduleId } : {}),
    ...(dose > 0 && dose <= 20 ? { dose } : {}), ...(lot ? { lot } : {}), ...(place ? { place } : {}), source: f.source === 'import' ? 'import' : 'manual'
  };
}
