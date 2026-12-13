// Piatto che si completa: confronta alimenti e quantità con le porzioni delle fonti (content/meals.json).
// Nessun dato inventato: un alimento senza porzione di fonte per pasto ed età resta «senza dati» e non viene giudicato.
// Il peso del bambino non entra nel calcolo: le fonti danno le porzioni per fascia d'età, non per peso.

/** Fascia del pasto che contiene months (from incluso, to escluso). */
export function bandFor(meal, months) {
  if (!meal || months == null) return null;
  return meal.bands.find((b) => months >= b.from && months < b.to) || null;
}

/** Porzione {min, max} dell'alimento per pasto e fascia, o null. max null = «almeno min». */
export function rangeFor(food, mealId, bandId) {
  return food?.q?.[mealId]?.[bandId] || null;
}

/** Alimento non adatto all'età (voce strict delle fonti, senza tolleranza). */
export const tooEarly = (food, months) => food?.notBefore != null && months != null && months < food.notBefore;

/**
 * Stato di un alimento:
 * 'no'     → non adatto a questa età
 * 'nodata' → nessuna porzione di fonte per questo pasto ed età: si mostra senza giudizio
 * 'low' | 'ok' | 'high' → sotto, dentro o sopra la porzione della fonte
 */
export function itemStatus(food, amount, months, mealId, bandId) {
  if (!food) return 'nodata';
  if (tooEarly(food, months)) return 'no';
  const r = rangeFor(food, mealId, bandId);
  if (!r) return 'nodata';
  const g = Number(amount) || 0;
  if (g < r.min - 1e-9) return 'low';
  if (r.max != null && g > r.max + 1e-9) return 'high';
  return 'ok';
}

/** Scala della barra: da 0 a max·1,5 (o min·2 se manca il massimo); la porzione della fonte è evidenziata. */
export function barScale(r) {
  const top = r.max != null ? r.max * 1.5 : r.min * 2;
  return { top, from: r.min / top, to: (r.max ?? top) / top };
}

const groupIds = (g) => (Array.isArray(g) ? g : [g]);

/**
 * Valuta il piatto.
 * items: [{ id, g }]; data: meals.json; mealId: 'colazione' | 'pranzo' | 'merenda'; months: età.
 * Se la fonte indica la composizione del pasto per quell'età (band.groups), ogni gruppo ha un riempimento 0..1
 * e il piatto è «completo» quando tutti i gruppi sono nella porzione. Senza composizione si valutano solo le porzioni.
 */
export function evaluatePlate(items, data, mealId, months) {
  const meal = data.meals[mealId];
  const band = bandFor(meal, months);
  const foods = Object.fromEntries(data.foods.map((f) => [f.id, f]));
  const rows = items.map((it) => {
    const food = foods[it.id];
    return { ...it, food, group: food?.group, status: itemStatus(food, it.g, months, mealId, band?.id), range: rangeFor(food, mealId, band?.id) };
  });
  const groups = (band?.groups || []).map((g) => {
    const ids = groupIds(g);
    const mine = rows.filter((r) => ids.includes(r.group) && r.status !== 'no');
    let fill = 0;
    for (const r of mine) if (r.range) fill = Math.max(fill, Math.min(1, (Number(r.g) || 0) / r.range.min));
    const high = mine.some((r) => r.status === 'high');
    const state = !mine.length ? 'missing' : fill >= 1 - 1e-9 ? (high ? 'high' : 'ok') : 'low';
    return { id: ids.join('|'), ids, fill, state, items: mine };
  });
  const blocked = rows.some((r) => r.status === 'no');
  const judged = rows.filter((r) => ['low', 'ok', 'high'].includes(r.status));
  const complete = groups.length > 0 && !blocked && groups.every((g) => g.state === 'ok');
  // senza composizione di fonte: «porzioni in linea» quando ogni alimento valutabile è nella porzione
  const portionsOk = !groups.length && judged.length > 0 && !blocked && judged.every((r) => r.status === 'ok');
  const suggest = [];
  for (const g of groups) {
    if (g.state === 'low') {
      const r = g.items.filter((x) => x.range).sort((a, b) => b.g / b.range.min - a.g / a.range.min)[0];
      if (r) suggest.push({ kind: 'more', group: g.id, food: r.id, add: +(r.range.min - (Number(r.g) || 0)).toFixed(2) });
    }
  }
  for (const g of groups) {
    if (g.state === 'missing') {
      const options = data.foods.filter((f) => g.ids.includes(f.group) && rangeFor(f, mealId, band.id) && !tooEarly(f, months)).map((f) => f.id);
      suggest.push({ kind: 'add', group: g.id, options });
    }
  }
  for (const r of rows) if (r.status === 'high') suggest.push({ kind: 'less', group: r.group, food: r.id });
  return { band, rows, groups, blocked, complete, portionsOk, suggest };
}

/** Alimenti proponibili per pasto ed età: con porzione di fonte, più quelli «non adatti» da segnalare. */
export function foodsFor(data, mealId, months) {
  const band = bandFor(data.meals[mealId], months);
  if (!band) return [];
  return data.foods.filter((f) => rangeFor(f, mealId, band.id) || f.showIn?.includes(mealId));
}

/** Pasti con almeno una fascia che copre l'età. */
export function mealsFor(data, months) {
  return Object.keys(data.meals).filter((m) => bandFor(data.meals[m], months));
}
