import { describe, it, expect } from 'vitest';
import { evaluateCheck, questions } from '../src/lib/feverCheck.js';
import { FEVER_TEXT } from '../src/lib/feverText.js';

describe('questionario «Come sta?»', () => {
  it('sveglio e tutto come al solito: 3 risposte, verde con le voci verdi', () => {
    let r = evaluateCheck({}, 30);
    expect(r.next.id).toBe('state');
    r = evaluateCheck({ state: ['awake'], how: ['usual'], signs: [] }, 30);
    expect(r.done).toBe(true);
    expect(r.level).toBe('g');
    expect(r.items.sort()).toEqual(['g1', 'g2', 'g3', 'g4', 'g5']);
  });
  it('dorme e non lo sveglio: niente domande su umore e bere', () => {
    const r = evaluateCheck({ state: ['asleep'], wake: ['leave'], signs: [] }, 30);
    expect(r.questions.map((q) => q.id)).toEqual(['state', 'wake', 'signs']);
    expect(r.done).toBe(true);
    expect(r.items).toEqual(['g4']);
  });
  it('dorme, toccandolo si sveglia: tornano le domande da sveglio', () => {
    const r = evaluateCheck({ state: ['asleep'], wake: ['yes'] }, 30);
    expect(r.next.id).toBe('how');
  });
  it('macchie → prova del bicchiere; non scompaiono → rosso', () => {
    let r = evaluateCheck({ state: ['awake'], how: ['usual'], signs: ['rash'] }, 30);
    expect(r.next.id).toBe('glass');
    r = evaluateCheck({ state: ['awake'], how: ['usual'], signs: ['rash'], glass: ['stays'] }, 30);
    expect(r.level).toBe('r');
    r = evaluateCheck({ state: ['awake'], how: ['usual'], signs: ['rash'], glass: ['fades'] }, 30);
    expect(r.level).toBe('a');
  });
  it('voci per età: a2 solo < 12 mesi, r11 solo < 18 mesi', () => {
    const ids = (m) => questions({ months: m, asleep: false, awake: false, rash: false }).find((q) => q.id === 'signs').opts.map((o) => o.id);
    expect(ids(9)).toContain('a2'); expect(ids(9)).toContain('r11');
    expect(ids(15)).not.toContain('a2'); expect(ids(15)).toContain('r11');
    expect(ids(30)).not.toContain('r11');
  });
  it('avvisi automatici: almeno giallo; febbre da 5 giorni dal diario, non chiesta', () => {
    expect(evaluateCheck({ state: ['awake'], how: ['usual'], signs: [] }, 30, [{ kind: 'b3' }]).level).toBe('a');
    expect(evaluateCheck({ state: ['awake'], how: ['usual'], signs: [] }, 1, [{ kind: 'b1', strict: true }]).level).toBe('a');
    expect(questions({ months: 30 }).some((q) => q.id.includes('day'))).toBe(false);
  });
  it('ogni voce usata ha il testo verificato in tre lingue', () => {
    const all = new Set();
    for (const m of [1, 9, 15, 30]) for (const ctx of [{ asleep: true }, { asleep: false }, { rash: true }]) for (const q of questions({ months: m, ...ctx })) for (const o of q.opts) for (const k of o.items || []) all.add(k);
    for (const l of ['it', 'ru', 'en']) for (const k of all) expect(FEVER_TEXT[l].items[k], `${l} ${k}`).toBeTruthy();
  });
});
