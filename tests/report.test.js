import { describe, it, expect } from 'vitest';
import { lastEpisode, reportData } from '../src/lib/report.js';

const T = (at, value, extra = {}) => ({ id: at, kidId: 'k', at, value, ...extra });
const M = (at) => ({ id: 'm' + at, kidId: 'k', at, name: 'Paracetamolo', amount: 5, unit: 'ml' });

describe('report per il pediatra', () => {
  it('ultimo periodo: si ferma alla finestra di 24 h senza febbre né medicine', () => {
    const temps = [
      T('2026-12-01T08:00:00Z', 38.5), // episodio vecchio
      T('2026-12-10T08:00:00Z', 38.2),
      T('2026-12-10T20:00:00Z', 37.0), // normale: non interrompe e non apre
      T('2026-12-11T18:00:00Z', 38.9), // 34 h dopo la febbre precedente → nuovo inizio? no: c'è una medicina in mezzo
      T('2026-12-12T09:00:00Z', 36.8)
    ];
    const meds = [M('2026-12-11T02:00:00Z')];
    expect(lastEpisode({ temps, meds, kidId: 'k' })).toEqual({ from: '2026-12-10T08:00:00.000Z', to: '2026-12-12T09:00:00.000Z' });
  });
  it('un buco di 24 h esatte chiude il periodo', () => {
    const temps = [T('2026-12-10T08:00:00Z', 38.2), T('2026-12-11T08:00:00Z', 38.4)];
    expect(lastEpisode({ temps, kidId: 'k' }).from).toBe('2026-12-11T08:00:00.000Z');
  });
  it('«sembra caldo» conta; solo misure normali → nessun periodo', () => {
    expect(lastEpisode({ temps: [T('2026-12-10T08:00:00Z', null, { feelsHot: true })], kidId: 'k' })).toEqual({ from: '2026-12-10T08:00:00.000Z', to: '2026-12-10T08:00:00.000Z' });
    expect(lastEpisode({ temps: [T('2026-12-10T08:00:00Z', 36.9)], kidId: 'k' })).toBe(null);
    expect(lastEpisode({ temps: [T('2026-12-10T08:00:00Z', 39, { kidId: 'altro' })], kidId: 'k' })).toBe(null);
  });
  it('dati del periodo: estremi inclusi, solo il bambino scelto, in ordine', () => {
    const temps = [T('2026-12-11T00:00:00Z', 38), T('2026-12-10T00:00:00Z', 37), T('2026-12-12T00:00:01Z', 39), { ...T('2026-12-11T01:00:00Z', 40), kidId: 'x' }];
    const r = reportData({ temps, meds: [M('2026-12-10T12:00:00Z')], kidId: 'k', from: '2026-12-10T00:00:00Z', to: '2026-12-12T00:00:00Z' });
    expect(r.temps.map((t) => t.at)).toEqual(['2026-12-10T00:00:00Z', '2026-12-11T00:00:00Z']);
    expect(r.meds).toHaveLength(1);
  });
});
