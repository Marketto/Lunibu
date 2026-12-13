// Pappa: piatto che si completa (A), due piatti tra cui scegliere (B), svezzamento (D).
// Porzioni e testi solo dalle fonti (content/meals.json, content/pappa.json); il peso non entra nel calcolo.
import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Refs, spring, tap } from './Common.jsx';
import Luna from './Luna.jsx';
import { PAPPA_TEXT } from './pappaText.js';
import DATA from '../../content/meals.json';
import TEXT from '../../content/pappa.json';
import { barScale, evaluatePlate, foodsFor, mealsFor, tooEarly } from '../lib/meals.js';
import { localDate, uid } from '../lib/util.js';

// Lo svezzamento si chiude intorno ai 12 mesi (PA1 p. 23): dopo i 24 mesi la vista mostra solo sicurezza e «prime volte».
const WEAN_UNTIL = 24;
const FOODS = Object.fromEntries(DATA.foods.map((f) => [f.id, f]));
const GROUP_COLOR = { cereali: '#f3c97a', proteine: '#f1a3a0', verdura: '#9fd0a8', pane: '#e2b98c', frutta: '#f5a7c3', latte: '#a9c7ee', 'cereali|verdura': '#c9d68c' };
const tx = (x, lang) => (x ? x[lang] || x.it : '');
const stepOf = (f) => f.step || (f.unit === 'n' ? 1 : f.unit === 'ml' ? 25 : 5);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* memoria non disponibile */ } }
};

function Note({ item, lang, className = '' }) {
  if (!item) return null;
  return <p className={`pp-note small ${className}`}>{tx(item, lang)} <Refs ids={item.src} /></p>;
}

/* ---------- Piatto (SVG) ---------- */
function PlateArt({ wedges, done, lang }) {
  const n = Math.max(wedges.length, 1);
  const R = 92; const c = 110;
  const arc = (i, fill) => {
    const a0 = (i / n) * 2 * Math.PI - Math.PI / 2; const a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2;
    const r = 30 + (R - 30) * Math.max(0, Math.min(1, fill));
    const p = (a, rr) => `${c + rr * Math.cos(a)} ${c + rr * Math.sin(a)}`;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    if (n === 1) return `M${c - r} ${c}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
    return `M${c} ${c}L${p(a0, r)}A${r} ${r} 0 ${large} 1 ${p(a1, r)}Z`;
  };
  return (
    <div className="pp-plate-wrap">
      <svg viewBox="0 0 220 220" className="pp-plate" role="img" aria-label={wedges.map((w) => `${w.label} ${Math.round(w.fill * 100)}%`).join(', ')}>
        <circle cx="110" cy="110" r="106" fill="var(--paper)" stroke="var(--line)" strokeWidth="2" />
        <circle cx="110" cy="110" r="94" fill="none" stroke="var(--hair)" strokeWidth="2" />
        {wedges.map((w, i) => (
          <g key={w.id}>
            <path d={arc(i, 1)} fill={w.color} opacity=".16" stroke={w.state === 'missing' ? w.color : 'none'} strokeDasharray="5 5" strokeWidth="2" />
            <motion.path d={arc(i, 1)} fill={w.color} style={{ transformOrigin: '110px 110px', transformBox: 'view-box' }} initial={false} animate={{ scale: (30 + (R - 30) * Math.max(0, Math.min(1, w.fill))) / R }} transition={spring} />
          </g>
        ))}
        {!wedges.length && <text x="110" y="116" textAnchor="middle" fontSize="40">🍽️</text>}
      </svg>
      <AnimatePresence>
        {done && (
          <motion.div className="pp-luna" initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={spring}>
            <Luna size={84} lang={lang} />
            {[...Array(8)].map((_, i) => (
              <motion.i key={i} className="pp-star" initial={{ x: 0, y: 0, opacity: 1 }} animate={{ x: Math.cos(i * 0.785) * 90, y: Math.sin(i * 0.785) * 90, opacity: 0 }} transition={{ duration: 1.1, delay: 0.1 }}>★</motion.i>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function RangeBar({ r, value }) {
  const s = barScale(r);
  const pos = Math.min(1, (Number(value) || 0) / s.top);
  return (
    <div className="pp-bar" aria-hidden="true">
      <i className="pp-band" style={{ left: `${s.from * 100}%`, width: `${Math.max(1.5, (s.to - s.from) * 100)}%` }} />
      <motion.i className="pp-mark" initial={false} animate={{ left: `${pos * 100}%` }} transition={spring} />
    </div>
  );
}

function amountLabel(f, v, s) {
  if (f.unit === 'n') return String(v).replace('.', ',').replace(/^0,5$/, '½').replace(/,5$/, '½');
  return `${v} ${s.units[f.unit]}`;
}

/* ---------- A: Piatto ---------- */
function PlateView({ lang, months, plate, setPlate, onUseAs }) {
  const s = PAPPA_TEXT[lang];
  const meals = mealsFor(DATA, months);
  const meal = meals.includes(plate.meal) ? plate.meal : meals[0];
  const ev = useMemo(() => (meal ? evaluatePlate(plate.items, DATA, meal, months) : null), [plate.items, meal, months]);
  if (!meal) return <p className="lead">{s.noMeal}</p>;
  const band = ev.band;
  const choices = foodsFor(DATA, meal, months);
  const setItems = (items) => setPlate({ meal, items });
  const add = (id) => {
    if (plate.items.some((x) => x.id === id)) return;
    const f = FOODS[id]; const r = f.q?.[meal]?.[band.id];
    setItems([...plate.items, { id, g: r ? r.min : stepOf(f) }]);
  };
  const bump = (id, d) => setItems(plate.items.map((x) => (x.id === id ? { ...x, g: Math.max(0, +(x.g + d).toFixed(2)) } : x)));
  const drop = (id) => setItems(plate.items.filter((x) => x.id !== id));
  const wedges = ev.groups.length
    ? ev.groups.map((g) => ({ id: g.id, label: s.groups[g.id] || g.id, color: GROUP_COLOR[g.id] || '#cfc8f2', fill: g.fill, state: g.state }))
    : ev.rows.filter((r) => r.range).map((r) => ({ id: r.id, label: tx(r.food.name, lang), color: GROUP_COLOR[r.group] || '#cfc8f2', fill: Math.min(1, r.g / r.range.min), state: r.status }));
  const done = ev.complete || ev.portionsOk;
  const note = [].concat(TEXT.meals[meal]?.[band.id] || []);
  const merenda = meal === 'merenda' ? [TEXT.meals.merenda.all, TEXT.meals.merenda.all2] : [];
  const milk = plate.items.some((x) => x.id === 'latte') && months >= TEXT.milk.from && months < TEXT.milk.to ? TEXT.milk : null;
  return (
    <div className="pp-a">
      <div className="pp-meals" role="tablist">
        {meals.map((m) => (
          <button key={m} role="tab" aria-selected={m === meal} className={`chip ${m === meal ? 'on' : ''}`} onClick={() => setPlate({ meal: m, items: [] })}>{s.meals[m]}</button>
        ))}
      </div>
      <PlateArt wedges={wedges} done={done} lang={lang} />
      {ev.groups.length > 0 && (
        <ul className="pp-legend">
          {ev.groups.map((g) => <li key={g.id} className={`st-${g.state}`}><i style={{ background: GROUP_COLOR[g.id] }} />{s.groups[g.id] || g.id}</li>)}
        </ul>
      )}
      <AnimatePresence>
        {done && (
          <motion.div className="pp-done" role="status" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <strong>{ev.complete ? s.complete : s.portionsOk}</strong>
            <span className="small">{ev.complete ? s.completeSub : s.portionsOkSub}</span>
          </motion.div>
        )}
      </AnimatePresence>
      {!ev.groups.length && !done && <p className="small muted">{s.noComposition}</p>}
      {note.map((x, i) => <Note key={`n${i}`} item={x} lang={lang} />)}
      {merenda.filter((x) => x.from == null || months >= x.from).map((x, i) => <Note key={i} item={x} lang={lang} />)}

      {ev.rows.length === 0 && <p className="small muted pp-empty">{s.empty}</p>}
      <ul className="pp-rows">
        {ev.rows.map((r) => {
          const f = r.food;
          const unit = f.unit === 'n' ? '' : s.units[f.unit];
          return (
            <motion.li key={r.id} layout className={`pp-row st-${r.status}`} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }}>
              <div className="pp-row-head">
                <span className="pp-emoji" aria-hidden="true">{f.emoji}</span>
                <span className="pp-name">{tx(f.name, lang)}</span>
                <span className={`pp-pill st-${r.status}`}>{s.status[r.status]}</span>
              </div>
              {f.caution && TEXT[f.caution] && months < TEXT[f.caution].to && <p className="small pp-no">⚠️ {tx(TEXT[f.caution], lang)} <Refs ids={TEXT[f.caution].src} /></p>}
              {r.status === 'no' ? (
                <p className="small pp-no">{s.tooEarly(f.notBefore)} <Refs ids={f.notBeforeSrc} /></p>
              ) : (
                <div className="pp-row-body">
                  <div className="pp-step">
                    <button type="button" aria-label="−" onClick={() => bump(r.id, -stepOf(f))} {...tap}>−</button>
                    <output aria-live="polite">{amountLabel(f, r.g, s)}</output>
                    <button type="button" aria-label="+" onClick={() => bump(r.id, stepOf(f))} {...tap}>+</button>
                  </div>
                  {r.range ? (
                    <div className="pp-range">
                      <RangeBar r={r.range} value={r.g} />
                      <span className="small muted">{s.sourcePortion}: {s.portion(r.range, unit).trim()} <Refs ids={band.src} /></span>
                    </div>
                  ) : <span className="small muted">{s.noSource}</span>}
                </div>
              )}
              <button type="button" className="pp-x" aria-label={s.remove} onClick={() => drop(r.id)}>×</button>
            </motion.li>
          );
        })}
      </ul>
      <Note item={milk} lang={lang} />

      {ev.suggest.length > 0 && (
        <section className="pp-tip">
          <h3>{s.toComplete}</h3>
          <ul>
            {ev.suggest.map((x, i) => {
              if (x.kind === 'more') { const f = FOODS[x.food]; return <li key={i}>{s.more(tx(f.name, lang), amountLabel(f, x.add, s).replace(` ${s.units[f.unit]}`, ''), f.unit === 'n' ? '' : s.units[f.unit])} <button className="chip" onClick={() => bump(x.food, x.add)}>+</button></li>; }
              if (x.kind === 'less') return <li key={i}>{s.less(tx(FOODS[x.food].name, lang))}</li>;
              return (
                <li key={i}>{s.addGroup(s.groups[x.group] || x.group)}
                  <span className="pp-opts">{x.options.slice(0, 6).map((id) => <button key={id} className="chip" onClick={() => add(id)}>{FOODS[id].emoji} {tx(FOODS[id].name, lang)}</button>)}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <h3 className="pp-h">{s.add}</h3>
      <div className="pp-picker">
        {choices.map((f) => {
          const on = plate.items.some((x) => x.id === f.id);
          return (
            <motion.button key={f.id} type="button" className={`pp-food ${on ? 'on' : ''} ${tooEarly(f, months) ? 'no' : ''}`} onClick={() => (on ? drop(f.id) : add(f.id))} aria-pressed={on} {...tap}>
              <span aria-hidden="true">{f.emoji}</span>{tx(f.name, lang)}
            </motion.button>
          );
        })}
      </div>
      {plate.items.length > 0 && (
        <div className="pp-useas">
          {[1, 2].map((n) => <button key={n} type="button" className="btn ghost" onClick={() => onUseAs(n - 1, { meal, items: plate.items })}>{s.useAs(n)}</button>)}
        </div>
      )}
      <div className="pp-foot small muted">
        <p>{s.weight}</p>
        <p>{s.offered}</p>
        {TEXT.general.map((x, i) => <p key={i}>{tx(x, lang)} <Refs ids={x.src} /></p>)}
      </div>
    </div>
  );
}

/* ---------- B: due piatti ---------- */
function ChoiceView({ lang, kid, months, slots, log, setLog }) {
  const s = PAPPA_TEXT[lang];
  const [chosen, setChosen] = useState(null);
  const [saved, setSaved] = useState(false);
  const record = (amount) => {
    const plate = slots[chosen];
    setLog([{ id: uid(), kidId: kid.id, kind: 'choice', date: localDate(), meal: plate.meal, items: plate.items.map((x) => x.id), amount }]);
    setChosen(null); setSaved(true); setTimeout(() => setSaved(false), 2200);
  };
  const tips = TEXT.choice.filter((x) => (x.from == null || months >= x.from) && (x.to == null || months < x.to));
  const hist = log.filter((x) => x.kind === 'choice').slice(-5).reverse();
  return (
    <div className="pp-b">
      <p className="lead">{s.choiceIntro}</p>
      <div className="pp-slots">
        {[0, 1].map((i) => {
          const p = slots[i];
          return (
            <motion.button key={i} type="button" className={`pp-slot ${chosen === i ? 'on' : ''}`} disabled={!p} onClick={() => setChosen(i)} {...tap}>
              <strong>{s.slot(i + 1)}</strong>
              {p ? (
                <>
                  <span className="small muted">{s.meals[p.meal]}</span>
                  <span className="pp-slot-food">{p.items.map((x) => FOODS[x.id]?.emoji).join(' ')}</span>
                  <span className="small">{p.items.map((x) => tx(FOODS[x.id]?.name, lang)).join(', ')}</span>
                  {chosen === i && <span className="chip on">{s.chose}</span>}
                </>
              ) : <span className="small muted">{s.emptySlot}</span>}
            </motion.button>
          );
        })}
      </div>
      <AnimatePresence>
        {chosen != null && (
          <motion.div className="pp-howmuch" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <h3>{s.howMuch}</h3>
            <div className="pp-amounts">{Object.entries(s.amounts).map(([k, v]) => <button key={k} type="button" className="chip" onClick={() => record(k)}>{v}</button>)}</div>
          </motion.div>
        )}
      </AnimatePresence>
      {saved && <p className="small pp-saved" role="status">✓ {s.saved}</p>}
      {hist.length > 0 && (
        <section className="pp-hist">
          <h3>{s.history}</h3>
          <ul>{hist.map((h) => <li key={h.id} className="small"><span>{h.date}</span> · {s.meals[h.meal]} · {h.items.map((id) => FOODS[id]?.emoji).join(' ')} · <strong>{s.amounts[h.amount]}</strong></li>)}</ul>
        </section>
      )}
      <section className="pp-tips">
        <h3>{s.tips}</h3>
        <ul>{tips.map((x, i) => <li key={i}>{tx(x, lang)} <Refs ids={x.src} /></li>)}</ul>
        <p className="small muted">{tx(TEXT.choiceTool, lang)}</p>
      </section>
    </div>
  );
}

/* ---------- D: svezzamento ---------- */
function WeanView({ lang, kid, months, log, setLog, removeLog }) {
  const s = PAPPA_TEXT[lang];
  const [food, setFood] = useState('');
  const [planDay, setPlanDay] = useState(null);
  const [planFood, setPlanFood] = useState('');
  const areas = Object.keys(s.areas);
  // solo le voci la cui fascia della fonte non è ancora finita: a 2 anni e mezzo restano le indicazioni di sicurezza
  const items = TEXT.weaning.filter((x) => months < x.to);
  const weaning = months < WEAN_UNTIL;
  const days = [...Array(14)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() + i); return localDate(d); });
  const plans = Object.fromEntries(log.filter((x) => x.kind === 'plan').map((x) => [x.date, x]));
  const firsts = log.filter((x) => x.kind === 'first').slice().reverse();
  const addFirst = (reaction) => {
    if (!food.trim()) return;
    setLog([{ id: uid(), kidId: kid.id, kind: 'first', date: localDate(), food: food.trim(), reaction }]); setFood('');
  };
  const savePlan = () => {
    if (!planDay) return;
    const old = plans[planDay];
    if (old) removeLog(old.id);
    if (planFood.trim()) setLog([{ id: uid(), kidId: kid.id, kind: 'plan', date: planDay, food: planFood.trim() }]);
    setPlanDay(null); setPlanFood('');
  };
  return (
    <div className="pp-d">
      {months >= 12 && weaning && <p className="small muted">{s.older}</p>}
      {months < 12 && (
        <section className="pp-no12 urgent">
          <h3>⛔ {s.notBefore12}</h3>
          <ul>{TEXT.notBefore12.map((x, i) => <li key={i}>{tx(x, lang)} <Refs ids={x.src} /></li>)}</ul>
        </section>
      )}
      <div className="pp-timeline">
        {areas.map((a) => {
          const list = items.filter((x) => x.area === a).sort((p, q) => p.from - q.from);
          if (!list.length) return null;
          return (
            <section key={a} className="pp-area">
              <h3>{s.areas[a]}</h3>
              <ul>
                {list.map((x, i) => {
                  const now = months >= x.from && months < x.to;
                  return (
                    <li key={i} className={now ? 'now' : ''}>
                      {now && <span className="chip on">{s.now}</span>}
                      <span>{tx(x, lang)} <Refs ids={x.src} /></span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      {weaning && <section className="pp-week">
        <h3>{s.week}</h3>
        <p className="small muted">{s.weekHint}</p>
        <div className="pp-days">
          {days.map((d) => (
            <button key={d} type="button" className={`pp-day ${plans[d] ? 'has' : ''} ${planDay === d ? 'on' : ''}`} onClick={() => { setPlanDay(d); setPlanFood(plans[d]?.food || ''); }}>
              <span className="small">{new Date(d + 'T00:00:00').toLocaleDateString(lang === 'ru' ? 'ru-RU' : lang === 'en' ? 'en-US' : 'it-IT', { weekday: 'short', day: 'numeric' })}</span>
              <span className="pp-day-food">{plans[d]?.food || '＋'}</span>
            </button>
          ))}
        </div>
        {planDay && (
          <div className="pp-form">
            <input value={planFood} onChange={(e) => setPlanFood(e.target.value)} placeholder={s.foodPrompt} aria-label={s.foodPrompt} maxLength={40} />
            <button type="button" className="btn" onClick={savePlan}>OK</button>
          </div>
        )}
      </section>}

      <section className="pp-firsts">
        <h3>{s.firsts}</h3>
        <div className="pp-form">
          <input value={food} onChange={(e) => setFood(e.target.value)} placeholder={s.foodPrompt} aria-label={s.foodPrompt} maxLength={40} />
        </div>
        <div className="pp-amounts">{Object.entries(s.reaction).map(([k, v]) => <button key={k} type="button" className={`chip r-${k}`} disabled={!food.trim()} onClick={() => addFirst(k)}>{v}</button>)}</div>
        {firsts.length > 0 && (
          <ul className="pp-first-list">
            {firsts.map((x) => <li key={x.id} className={`r-${x.reaction}`}><span className="small">{x.date}</span> <strong>{x.food}</strong> · {s.reaction[x.reaction]} <button type="button" className="pp-x" aria-label={s.del} onClick={() => removeLog(x.id)}>×</button></li>)}
          </ul>
        )}
        <div className="pp-signs">
          <h4>{s.signs}</h4>
          <Note item={TEXT.reactions.timing} lang={lang} />
          <ul>{TEXT.reactions.signs.map((x, i) => <li key={i}>{tx(x, lang)}</li>)}</ul>
          <p className="small"><Refs ids={['PA4']} /></p>
          <p className="pp-emerg"><strong>{s.emergency}:</strong> {tx(TEXT.reactions.emergency, lang)} <Refs ids={TEXT.reactions.emergency.src} /></p>
        </div>
      </section>
    </div>
  );
}

/* ---------- Pagina ---------- */
export default function Pappa({ lang, kid, months, meals = [], setMeals }) {
  const s = PAPPA_TEXT[lang];
  const key = `lunibu:pappa:${kid.id}`;
  const [mode, setMode] = useState(() => (months < 12 ? 'svezzamento' : 'piatto'));
  const [plate, setPlate] = useState(() => store.get(`${key}:plate`, { meal: null, items: [] }));
  const [slots, setSlots] = useState(() => store.get(`${key}:slots`, [null, null]));
  useEffect(() => { store.set(`${key}:plate`, plate); }, [key, plate]);
  useEffect(() => { store.set(`${key}:slots`, slots); }, [key, slots]);
  const log = meals.filter((x) => x.kidId === kid.id);
  const addLog = (recs) => setMeals([...meals, ...recs]);
  const removeLog = (id) => setMeals(meals.filter((x) => x.id !== id));
  const useAs = (i, p) => { setSlots((sl) => sl.map((x, j) => (j === i ? p : x))); setMode('scelta'); };
  const modes = ['piatto', 'scelta', 'svezzamento'];
  return (
    <div className="pappa">
      <div className="seg seg-light pp-modes" role="tablist">
        {modes.map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {mode === m && <motion.i layoutId="pp-mode" className="seg-pill" transition={spring} />}
            <span>{m === 'svezzamento' && months >= WEAN_UNTIL ? s.modes.sicurezza : s.modes[m]}</span>
          </button>
        ))}
      </div>
      {mode === 'piatto' && <PlateView lang={lang} months={months} plate={plate} setPlate={setPlate} onUseAs={useAs} />}
      {mode === 'scelta' && <ChoiceView lang={lang} kid={kid} months={months} slots={slots} log={log} setLog={addLog} />}
      {mode === 'svezzamento' && <WeanView lang={lang} kid={kid} months={months} log={log} setLog={addLog} removeLog={removeLog} />}
    </div>
  );
}
