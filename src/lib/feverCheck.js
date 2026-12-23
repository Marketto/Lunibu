// Questionario facoltativo «Come sta?» dopo una misura: raggruppa in poche domande le voci verde/giallo/rosso
// già verificate (GREEN/AMBER/RED in fever.js, testi in feverText.js). Le domande sono una realizzazione dell'app:
// non aggiungono voci né soglie. Il risultato dice a quale elenco corrispondono le risposte, non è una valutazione.
import { amberItems, redItems } from './fever.js';

/**
 * Domande in ordine. `show(ctx)` decide se appare; le opzioni possono dipendere dall'età.
 * Ogni opzione accende voci (g*, a*, r*) e/o flag (asleep, awake, rash).
 * ctx = { months, asleep, awake, rash }.
 */
export function questions(ctx) {
  const up = !ctx.asleep || ctx.awake; // sveglio, o svegliato toccandolo
  const amber = new Set(amberItems(ctx.months));
  const red = new Set(redItems(ctx.months));
  const Q = [
    { id: 'state', opts: [{ id: 'awake', items: [] }, { id: 'asleep', items: [], set: 'asleep' }] },
    ctx.asleep && { id: 'wake', opts: [{ id: 'yes', items: ['g2'], set: 'awake' }, { id: 'no', items: ['r1'] }, { id: 'leave', items: [] }] },
    up && { id: 'how', opts: [{ id: 'usual', items: ['g1', 'g2', 'g3'] }, { id: 'a1', items: ['a1'] }, { id: 'unwell', items: ['r2', 'r3'] }, { id: 'r1', items: ['r1'] }] },
    {
      id: 'signs', multi: true, none: up ? ['g4', 'g5'] : ['g4'],
      opts: [
        { group: 'skin' }, { id: 'r4', items: ['r4'] }, { id: 'r6', items: ['r6'] }, { id: 'r5', items: ['r5'] }, { id: 'rash', items: [], set: 'rash' },
        ...(up ? [{ group: 'drink' }, { id: 'a3', items: ['a3'] }, ...(amber.has('a2') ? [{ id: 'a2', items: ['a2'] }] : []), { id: 'r10', items: ['r10'] }] : []),
        { group: 'other' }, { id: 'r8', items: ['r8'] }, { id: 'r9', items: ['r9'] }, ...(red.has('r11') ? [{ id: 'r11', items: ['r11'] }] : []),
        { id: 'a4', items: ['a4'] }, { id: 'a5', items: ['a5'] }, { id: 'a7', items: ['a7'] }
      ]
    },
    ctx.rash && { id: 'glass', opts: [{ id: 'fades', items: ['a6'] }, { id: 'stays', items: ['r7'] }] }
  ];
  return Q.filter(Boolean);
}

/** Contesto dalle risposte date finora. answers = { [qid]: [optId...] } */
export function contextFrom(answers, months) {
  const ctx = { months, asleep: false, awake: false, rash: false };
  // due passaggi: i flag di una domanda possono far apparire le successive
  for (let i = 0; i < 2; i++) {
    for (const q of questions(ctx)) for (const id of answers[q.id] || []) {
      const o = q.opts.find((x) => x.id === id);
      if (o?.set) ctx[o.set] = true;
    }
  }
  return ctx;
}

/** Voci accese, domanda successiva e livello («g» | «a» | «r»), considerando anche gli avvisi automatici. */
export function evaluateCheck(answers, months, warn = []) {
  const ctx = contextFrom(answers, months);
  const qs = questions(ctx);
  const items = [];
  for (const q of qs) {
    const a = answers[q.id];
    if (!a) continue;
    if (q.multi && !a.length) items.push(...q.none);
    for (const id of a) items.push(...(q.opts.find((x) => x.id === id)?.items || []));
  }
  const uniq = [...new Set(items)];
  const next = qs.find((q) => !answers[q.id]) || null;
  const level = levelOf(uniq, warn);
  return { ctx, questions: qs, items: uniq, next, level, done: !next };
}

/** Gli avvisi automatici (sotto i 3 mesi, 3-6 mesi con 39 °C, febbre da 5 giorni) chiedono un parere medico:
 *  portano almeno al giallo; il rosso viene solo dalle voci rosse. */
export function levelOf(items, warn = []) {
  const alert = warn.some((w) => w.strict || w.kind === 'b3');
  return items.some((k) => k[0] === 'r') ? 'r' : items.some((k) => k[0] === 'a') || alert ? 'a' : 'g';
}
