// Report per il pediatra: periodo e dati (temperature e medicine) di un bambino.
// Solo dati inseriti dai genitori: nessun consiglio, nessuna dose suggerita.
import { isFeverReading } from './fever.js';

const H = 3600000;
const ms = (iso) => new Date(iso).getTime();

/**
 * Ultimo periodo continuativo: parte dall'ultima misura «preoccupante» (febbre ≥ 38 °C o «sembra caldo»)
 * o dall'ultima medicina e torna indietro finché trova una finestra di almeno `gapH` ore senza misure
 * preoccupanti né medicine. Il periodo finisce all'ultimo dato registrato (anche una misura normale).
 * Restituisce { from, to } in ISO, o null se non ci sono misure preoccupanti né medicine.
 */
export function lastEpisode({ temps = [], meds = [], kidId, gapH = 24 }) {
  const ev = [
    ...temps.filter((t) => t.kidId === kidId && isFeverReading(t)).map((t) => ms(t.at)),
    ...meds.filter((m) => m.kidId === kidId).map((m) => ms(m.at))
  ].filter(isFinite).sort((a, b) => a - b);
  if (!ev.length) return null;
  let start = ev[ev.length - 1];
  for (let i = ev.length - 2; i >= 0; i--) {
    if (start - ev[i] >= gapH * H) break;
    start = ev[i];
  }
  const all = [...temps.filter((t) => t.kidId === kidId).map((t) => ms(t.at)), ...ev].filter((t) => isFinite(t) && t >= start);
  return { from: new Date(start).toISOString(), to: new Date(Math.max(...all)).toISOString() };
}

/** Dati del bambino nel periodo [from, to] (estremi inclusi), in ordine di tempo. */
export function reportData({ temps = [], meds = [], kidId, from, to }) {
  const a = ms(from), b = ms(to);
  const inside = (x) => x.kidId === kidId && ms(x.at) >= a && ms(x.at) <= b;
  const byAt = (p, q) => p.at.localeCompare(q.at);
  return { temps: temps.filter(inside).sort(byAt), meds: meds.filter(inside).sort(byAt) };
}
