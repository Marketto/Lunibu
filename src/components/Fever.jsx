// Diario → Temperatura. Registro + "Come sta?" + promemoria facoltativi (scelte personali dell'utente).
// La logica è in src/lib/fever.js; i testi verificati in src/lib/feverText.js.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Refs, tap } from './Common.jsx';
import { Character } from './Characters.jsx';
import { LOCALE } from '../lib/i18n.js';
import { FEVER_REFS, FEVER_SOURCES, FEVER_TEXT } from '../lib/feverText.js';
import {
  DEFAULT_PREFS, FEVER_C, GREEN, MIN, SITES, TEMP_MAX, TEMP_MIN, ageWarnings, amberItems, checklistHeader,
  completedMonths, isNight, normalizePrefs, redItems, reminderPlan
} from '../lib/fever.js';
import { clearPrefs, loadRawPrefs, loadReminder, saveRawPrefs, saveReminder } from '../lib/feverStore.js';
import { uid, nowLocal } from '../lib/util.js';
import { showNotification, downloadIcs } from '../lib/reminders.js';
import SOURCES from '../../content/sources.json';
import FeverReport from './diary/FeverReport.jsx';
import FeverCheck from './diary/FeverCheck.jsx';
import { levelOf } from '../lib/feverCheck.js';

const parseVal = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? Math.round(n * 10) / 10 : null; };
const validVal = (n) => n != null && n >= TEMP_MIN && n <= TEMP_MAX;
const dec = (n, lang) => (n == null ? '–' : n.toFixed(1).replace('.', lang === 'en' ? '.' : ','));
const pad2 = (n) => String(n).padStart(2, '0');
const when = (iso, lang) => new Date(iso).toLocaleString(LOCALE[lang], { dateStyle: 'short', timeStyle: 'short' });
const RANGES = [1, 3, 7];

function Block({ k, s, className = '', children }) {
  return <p className={`fever-info ${className}`}>{children ?? s[k]} <Refs ids={FEVER_REFS[k]} /></p>;
}

function Warnings({ list, s, onlyAlerts = false }) {
  const shown = list.filter((w) => !onlyAlerts || w.kind !== 'b4');
  if (!shown.length) return null;
  return (
    <>
      {shown.map((w) => (
        <div key={w.kind} className={`fever-warn ${w.strict ? 'strict' : ''}`} role={w.strict ? 'alert' : 'note'}>
          <strong aria-hidden="true">{w.strict ? '⚠️' : 'ℹ️'}</strong>
          <p>{s[w.kind]} <Refs ids={FEVER_REFS[w.kind]} />{w.kind === 'b3' && <><br /><small>{s.b3note}</small></>}</p>
        </div>
      ))}
    </>
  );
}

/** Elenchi statici di consultazione (verde / giallo / rosso + "Dorme"): nessun risultato calcolato dai dati inseriti. */
function ReadingLists({ s, months, header, night }) {
  const list = (cls, title, keys, refs, result, extra) => (
    <section className={`fever-result ${cls}`} aria-label={title}>
      <h4>{title} <Refs ids={refs} /></h4>
      <ul>{keys.map((k) => <li key={k}>{s.items[k]}</li>)}</ul>
      <p><span className="small">{s.lead}</span> <strong>{result}</strong></p>
      {extra}
    </section>
  );
  return (
    <div className="fever-sheet">
      <h3>{s.how}</h3>
      <Block k={header} s={s} className="small muted" />
      <p className="small muted">{s.howIntro}</p>
      {list('green', s.greenTitle, GREEN, FEVER_REFS.green, s.results.green)}
      {list('amber', s.amberTitle, amberItems(months), FEVER_REFS.amber, s.results.amber, <p className="small">{s.amberNote} <Refs ids={['M1', 'M10']} /></p>)}
      {list('red', s.redTitle, redItems(months), FEVER_REFS.red, s.results.red, <a className="btn danger fever-112" href="tel:112">📞 {s.call112}</a>)}
      <details className="fever-asleep" open={night}>
        <summary>{s.asleep} <Refs ids={FEVER_REFS.asleep} /></summary>
        <p className="small">{s.results.asleep}</p>
        <a className="btn ghost fever-112-soft" href="tel:112">📞 {s.call112}</a>
      </details>
    </div>
  );
}

function CheckItem({ checked, onChange, children }) {
  return (
    <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="box" aria-hidden="true">{checked ? '✓' : ''}</span> <span>{children}</span></label>
  );
}

/* ---------- grafico ---------- */
export function FeverChart({ readings, doses, days, s, lang, from, to, wide = false }) {
  const W = wide ? 680 : 340, Hh = wide ? 240 : 200, P = { l: 30, r: 10, t: 16, b: 26 };
  // periodo: ultimi `days` giorni, oppure [from, to] per il report (con un po' di margine ai lati)
  const pad = from ? Math.max(3600000, (new Date(to) - new Date(from)) * 0.04) : 0;
  const end = to ? new Date(to).getTime() + pad : Date.now(), start = from ? new Date(from).getTime() - pad : end - days * 86400000;
  const pts = readings.filter((r) => r.t >= start && r.t <= end);
  if (pts.length < (from ? 1 : 2)) return <p className="small muted">{s.chartEmpty}</p>;
  const vs = pts.map((p) => p.value);
  const yMin = Math.min(36, Math.floor(Math.min(...vs) - 0.5)), yMax = Math.max(39, Math.ceil(Math.max(...vs) + 0.5));
  const x = (t) => P.l + ((t - start) / (end - start)) * (W - P.l - P.r);
  const y = (v) => Hh - P.b - ((v - yMin) / (yMax - yMin)) * (Hh - P.t - P.b);
  const ticks = []; for (let v = Math.ceil(yMin); v <= yMax; v += 1) ticks.push(v);
  const marks = doses.filter((d) => d.t >= start && d.t <= end);
  const fmtT = (t) => (from ? new Date(t).toLocaleString(LOCALE[lang], { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : new Date(t).toLocaleDateString(LOCALE[lang], { day: '2-digit', month: '2-digit' }));
  const label = `${s.chart}: ${pts.map((p) => `${dec(p.value, lang)} °C ${when(new Date(p.t).toISOString(), lang)}`).join('; ')}`;
  return (
    <svg className="growth-chart fever-chart" viewBox={`0 0 ${W} ${Hh}`} role="img" aria-label={label}>
      {ticks.map((v) => <g key={v}><line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className="grid" /><text x={P.l - 4} y={y(v) + 3} className="axis" textAnchor="end">{v}</text></g>)}
      <line x1={P.l} x2={W - P.r} y1={y(FEVER_C)} y2={y(FEVER_C)} className="fever-line" />
      <text x={P.l + 3} y={y(FEVER_C) - 3} className="axis">38 °C</text>
      {marks.map((d) => (
        <g key={d.id}>
          <line x1={x(d.t)} x2={x(d.t)} y1={P.t} y2={Hh - P.b} className="dose-mark" />
          <text x={x(d.t)} y={P.t - 4} className="dose-letter" textAnchor="middle">{d.active === 'ibuprofene' ? 'I' : 'P'}</text>
          <title>{`${d.active === 'ibuprofene' ? s.drugI : s.drugP} ${when(new Date(d.t).toISOString(), lang)}`}</title>
        </g>
      ))}
      {pts.length > 1 && <path d={pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`).join('')} className="kid-line" />}
      {pts.map((p) => <circle key={p.id} cx={x(p.t)} cy={y(p.value)} r={5} className={`kid-pt ${p.value >= FEVER_C ? 'warn' : ''}`} />)}
      <text x={P.l} y={Hh - 7} className="axis">{fmtT(start)}</text>
      <text x={W - P.r} y={Hh - 7} className="axis" textAnchor="end">{fmtT(end)}</text>
    </svg>
  );
}


/* Grafico scorrevole: tutta la storia in orizzontale; l'intervallo scelto (24 ore, 3 o 7 giorni) è la larghezza visibile.
   L'asse dei gradi resta fisso a sinistra; all'apertura si vede la parte più recente. */
function ScrollFeverChart({ readings, doses, days, s, lang }) {
  const box = useRef(null);
  const [vw, setVw] = useState(320);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => setVw(el.clientWidth || 320)); ro.observe(el); setVw(el.clientWidth || 320);
    return () => ro.disconnect();
  }, []);
  const AX = 28, Hh = 200, P = { t: 18, b: 30 };
  const end = Date.now();
  const first = Math.min(end - days * 86400000, ...readings.map((r) => r.t), ...doses.map((d) => d.t));
  const start = first - 3600000;
  const pxPerMs = (vw - AX) / (days * 86400000);
  const W = Math.max(vw - AX, Math.round((end - start) * pxPerMs) + 12);
  useLayoutEffect(() => { const el = box.current; if (el) el.scrollLeft = el.scrollWidth; }, [W, days]);
  if (readings.length < 2) return <p className="small muted">{s.chartEmpty}</p>;
  const vs = readings.map((p) => p.value);
  const yMin = Math.min(36, Math.floor(Math.min(...vs) - 0.5)), yMax = Math.max(39, Math.ceil(Math.max(...vs) + 0.5));
  const x = (t) => 6 + (t - start) * pxPerMs;
  const y = (v) => Hh - P.b - ((v - yMin) / (yMax - yMin)) * (Hh - P.t - P.b);
  const ticks = []; for (let v = Math.ceil(yMin); v <= yMax; v += 1) ticks.push(v);
  // una tacca per giorno (a mezzanotte) e, sotto i 3 giorni, ogni 6 ore
  const step = days <= 1 ? 6 : days <= 3 ? 12 : 24;
  const marks = []; const d0 = new Date(start); d0.setMinutes(0, 0, 0); d0.setHours(Math.ceil(d0.getHours() / step) * step);
  for (let t = d0.getTime(); t <= end; t += step * 3600000) marks.push(t);
  const fmt = (t) => { const d = new Date(t); return d.getHours() === 0 ? d.toLocaleDateString(LOCALE[lang], { day: '2-digit', month: '2-digit' }) : `${pad2(d.getHours())}:00`; };
  const label = `${s.chart}: ${readings.map((p) => `${dec(p.value, lang)} °C ${when(new Date(p.t).toISOString(), lang)}`).join('; ')}`;
  return (
    <div className="fever-scroll-wrap">
      <svg className="fever-axis" width={AX} height={Hh} aria-hidden="true">
        {ticks.map((v) => <text key={v} x={AX - 4} y={y(v) + 3} className="axis" textAnchor="end">{v}</text>)}
      </svg>
      <div className="fever-scroll" ref={box} tabIndex={0} aria-label={s.chart}>
        <svg className="growth-chart fever-chart" width={W} height={Hh} style={{ width: W, height: Hh }} viewBox={`0 0 ${W} ${Hh}`} role="img" aria-label={label}>
          {ticks.map((v) => <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} className="grid" />)}
          {marks.map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={P.t} y2={Hh - P.b} className={new Date(t).getHours() === 0 ? 'grid day' : 'grid'} /><text x={x(t)} y={Hh - 10} className="axis" textAnchor="middle">{fmt(t)}</text></g>)}
          <line x1={0} x2={W} y1={y(FEVER_C)} y2={y(FEVER_C)} className="fever-line" />
          {doses.map((d) => (
            <g key={d.id}>
              <line x1={x(d.t)} x2={x(d.t)} y1={P.t} y2={Hh - P.b} className="dose-mark" />
              <text x={x(d.t)} y={P.t - 5} className="dose-letter" textAnchor="middle">{d.active === 'ibuprofene' ? 'I' : 'P'}</text>
            </g>
          ))}
          <path d={readings.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`).join('')} className="kid-line" />
          {readings.map((p) => <circle key={p.id} cx={x(p.t)} cy={y(p.value)} r={5} className={`kid-pt ${p.value >= FEVER_C ? 'warn' : ''}`}><title>{`${dec(p.value, lang)} °C · ${when(new Date(p.t).toISOString(), lang)}`}</title></circle>)}
        </svg>
      </div>
    </div>
  );
}

/* ---------- promemoria ---------- */
function ReminderBanner({ reminder, setReminder, s, lang }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  if (!reminder) return null;
  const rem = reminder.dueAt - now;
  const due = rem <= 0;
  return (
    <div className={`fever-banner ${due ? 'due' : ''}`} role="timer" aria-live="off">
      <strong>⏱ {due ? s.bannerDue : s.bannerIn(pad2(Math.floor(rem / MIN)), pad2(Math.floor((rem % MIN) / 1000)))}</strong>
      <div className="row">
        <button className="btn small" onClick={() => downloadIcs(reminder.dueAt, lang)}>📅 {s.calendar}</button>
        <button className="btn small ghost" onClick={() => setReminder(null)}>{due ? s.dismiss : s.cancelRem}</button>
      </div>
    </div>
  );
}

function ReminderPrompt({ plan, s, lang, hours, prefs, onAccept, onDecline }) {
  const [changing, setChanging] = useState(false);
  const [set, setSet] = useState(null); // { dueAt } dopo il "Sì"
  const [mins, setMins] = useState(String(plan.minutes));
  const [notif, setNotif] = useState('');
  const m = Math.round(parseVal(mins) ?? 0);
  const accept = async (minutes) => {
    // il permesso delle notifiche si chiede solo qui, al primo "Sì"
    let msg = '';
    if (typeof Notification === 'undefined') msg = s.notifUnsupported;
    else {
      let p = Notification.permission;
      if (p === 'default') { try { p = await Notification.requestPermission(); } catch { p = 'denied'; } }
      msg = p === 'granted' ? s.notifOn : s.notifDenied;
    }
    setNotif(msg);
    const r = { dueAt: Date.now() + minutes * MIN, notified: false };
    setSet({ ...r, minutes });
    onAccept(r);
  };
  if (set) {
    return (
      <div className="fever-prompt">
        <p><strong>⏱ {s.bannerIn(pad2(set.minutes), '00')}</strong></p>
        <p className="small muted">{notif}</p>
        <button className="btn small" onClick={() => downloadIcs(set.dueAt, lang)}>📅 {s.calendar}</button>
        <p className="small fever-disclaimer">{s.remindDisclaimer}</p>
      </div>
    );
  }
  const why = plan.reason === 'doubled' ? s.why.doubled(hours) : typeof s.why[plan.reason] === 'function' ? s.why[plan.reason](plan.minutes, prefs.followHours) : s.why[plan.reason];
  return (
    <div className="fever-prompt">
      <p><strong>{s.remindQ(changing ? (m || plan.minutes) : plan.minutes)}</strong></p>
      <p className="small muted">{why}</p>
      {changing && (
        <label className="field"><span>{s.minutes}</span>
          <input inputMode="numeric" value={mins} onChange={(e) => setMins(e.target.value)} /></label>
      )}
      <div className="fever-prompt-btns">
        <motion.button className="btn primary" onClick={() => accept(changing ? Math.min(720, Math.max(1, m || plan.minutes)) : plan.minutes)} {...tap}>{changing ? s.setMinutes : s.yes}</motion.button>
        <button className="btn" onClick={onDecline}>{s.no}</button>
        {!changing && <button className="btn ghost" onClick={() => setChanging(true)}>{s.change}</button>}
      </div>
      <p className="small fever-disclaimer">{s.remindDisclaimer}</p>
    </div>
  );
}

/* ---------- preferenze ---------- */
function Prefs({ raw, setRaw, s, lang }) {
  const p = normalizePrefs(raw);
  const set = (patch) => setRaw({ ...(raw || {}), ...patch });
  const tiers = (raw?.tiers?.length ? raw.tiers : DEFAULT_PREFS.tiers.map((t) => ({ minutes: t.minutes })));
  return (
    <details className="ga fever-prefs">
      <summary>{s.prefs}</summary>
      <p className="small muted">{s.prefsNote}</p>
      <Block k="e" s={s} className="small" />
      {DEFAULT_PREFS.tiers.map((t, i) => (
        <label key={t.min} className="field"><span>{s.tierLabel(dec(t.min, lang))}</span>
          <input inputMode="numeric" value={tiers[i]?.minutes ?? ''} onChange={(e) => set({ tiers: DEFAULT_PREFS.tiers.map((d, j) => ({ min: d.min, minutes: j === i ? e.target.value : tiers[j]?.minutes ?? d.minutes })) })} /></label>
      ))}
      <p className="small muted">{s.prefsFloor}</p>
      <label className="field"><span>{s.windowLabel}</span>
        <input inputMode="decimal" value={raw?.windowH ?? DEFAULT_PREFS.windowH} onChange={(e) => set({ windowH: e.target.value })} /></label>
      <CheckItem checked={p.withIbuprofen} onChange={(v) => set({ withIbuprofen: v })}>{s.ibuLabel}</CheckItem>
      <label className="field"><span>{s.okLabel}</span>
        <input inputMode="decimal" value={raw?.okBelow ?? DEFAULT_PREFS.okBelow} onChange={(e) => set({ okBelow: e.target.value })} /></label>
      <p className="small muted">{s.followText}</p>
      <label className="field"><span>{s.followMinLabel}</span>
        <input inputMode="numeric" value={raw?.followMin ?? DEFAULT_PREFS.followMin} onChange={(e) => set({ followMin: e.target.value })} /></label>
      <label className="field"><span>{s.longMinLabel}</span>
        <input inputMode="numeric" value={raw?.longMin ?? DEFAULT_PREFS.longMin} onChange={(e) => set({ longMin: e.target.value })} /></label>
      <label className="field"><span>{s.followHLabel}</span>
        <input inputMode="decimal" value={raw?.followHours ?? DEFAULT_PREFS.followHours} onChange={(e) => set({ followHours: e.target.value })} /></label>
      <button className="btn ghost wide" onClick={() => setRaw(null)}>{s.prefsReset}</button>
    </details>
  );
}

/* ---------- scheda ---------- */
export default function Fever({ lang, kid, temps, setTemps, meds, growth = [], onExport }) {
  const s = FEVER_TEXT[lang];
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null); // { rec, plan } dopo il salvataggio
  const [days, setDays] = useState(3);
  const [reminder, setReminderState] = useState(loadReminder);
  const [rawPrefs, setRawPrefsState] = useState(loadRawPrefs);
  const prefs = useMemo(() => normalizePrefs(rawPrefs), [rawPrefs]);
  const setReminder = (r) => { setReminderState(r); saveReminder(r); };
  const setRawPrefs = (p) => { setRawPrefsState(p); if (p) saveRawPrefs(p); else clearPrefs(); };

  // notifica all'ora prevista, solo se l'utente l'ha consentita e l'app è ancora in memoria
  useEffect(() => {
    if (!reminder || reminder.notified) return undefined;
    const ms = reminder.dueAt - Date.now();
    if (ms <= 0) return undefined;
    const id = setTimeout(() => { showNotification(s.notifBody, s.bannerDue); setReminder({ ...reminder, notified: true }); }, ms);
    return () => clearTimeout(id);
  }, [reminder?.dueAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const mine = useMemo(() => temps.filter((t) => t.kidId === kid.id).sort((a, b) => a.at.localeCompare(b.at)), [temps, kid.id]);
  const history = (excludeId) => mine.filter((t) => t.id !== excludeId && (typeof t.value === 'number' || t.feelsHot)).map((t) => ({ at: t.at, value: t.value ?? null, feelsHot: !!t.feelsHot }));
  const kidDoses = useMemo(() => meds.filter((m) => m.kidId === kid.id && (m.active === 'paracetamolo' || m.active === 'ibuprofene')).map((m) => ({ id: m.id, active: m.active, t: new Date(m.at).getTime() })), [meds, kid.id]);
  const readings = mine.filter((t) => typeof t.value === 'number').map((t) => ({ id: t.id, t: new Date(t.at).getTime(), value: t.value }));

  const startForm = () => { setSaved(null); setForm({ at: nowLocal(), value: '', feelsHot: false, site: 'axilla', note: '' }); };
  const v = form ? parseVal(form.value) : null;
  const hasVal = !!form && String(form.value).trim() !== '';
  const ready = form && (hasVal ? validVal(v) : form.feelsHot);
  const atISO = form && form.at && !isNaN(new Date(form.at)) ? new Date(form.at).toISOString() : null;
  const draftWarn = useMemo(() => (ready && atISO ? ageWarnings({ birth: kid.birth, at: atISO, value: hasVal ? v : null, feelsHot: form.feelsHot, history: history(form.id) }) : []), [form, atISO, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    if (!ready || !atISO) return;
    const rec = { id: form.id || uid(), kidId: kid.id, at: atISO, value: hasVal ? v : null, feelsHot: !!form.feelsHot, ...(hasVal ? { site: form.site } : {}), ...(form.note.trim() ? { note: form.note.trim().slice(0, 500) } : {}), ...(form.check ? { check: { ...form.check, level: levelOf(form.check.items, draftWarn) } } : {}) };
    setTemps([...temps.filter((t) => t.id !== rec.id), rec]);
    const rs = [...readings.filter((r) => r.id !== rec.id), ...(rec.value != null ? [{ id: rec.id, t: new Date(rec.at).getTime(), value: rec.value }] : [])].map((r) => ({ at: new Date(r.t).toISOString(), value: r.value }));
    const plan = rec.value != null ? reminderPlan({ readings: rs, meds, kidId: kid.id, prefs }) : null;
    setSaved({ rec, plan, warn: ageWarnings({ birth: kid.birth, at: rec.at, value: rec.value, feelsHot: rec.feelsHot, history: history(rec.id) }) });
    setForm(null);
  };

  const night = isNight();
  const nowISO = new Date().toISOString();
  const kidMonths = completedMonths(kid.birth, nowISO);
  const header = checklistHeader(kid.birth, nowISO);
  const dosesShown = kidDoses.some((d) => d.t >= Date.now() - days * 86400000);

  return (
    <div className="fever">
      <details className="ga fever-limits">
        <summary>ℹ️ {s.limits}</summary>
        <div className="med-never"><strong>ℹ️</strong><div>
          <p>{s.legal}</p>
          <p>{s.reminderLimit}</p>
        </div></div>
      </details>
      <Block k="a" s={s} className="lead small" />
      <details className="ga">
        <summary>{s.infoSummary}</summary>
        <Block k="c" s={s} />
        <Block k="f" s={s} />
        <Block k="g" s={s} />
      </details>

      {/* elenchi completi verde/giallo/rosso: chiusi, si aprono a richiesta (di notte «Dorme» resta aperto dentro) */}
      <details className="ga fever-lists"><summary>🚦 {s.how}</summary><ReadingLists s={s} months={kidMonths} header={header} night={night} /></details>

      <ReminderBanner reminder={reminder} setReminder={setReminder} s={s} lang={lang} />

      <AnimatePresence initial={false}>
        {form ? (
          <motion.div key="form" className="diary-form" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            <CheckItem checked={form.feelsHot} onChange={(on) => setForm({ ...form, feelsHot: on })}>{s.feelsHot}</CheckItem>
            {form.feelsHot && <p className="small muted">{s.feelsHotNote} <Refs ids={['M1']} /></p>}
            {(
              <div className="field-row">
                <label className="field"><span>{s.value}</span>
                  <input inputMode="decimal" value={form.value} placeholder="37,0" aria-invalid={!!form.value && !validVal(v)} onChange={(e) => setForm({ ...form, value: e.target.value })} /></label>
                <label className="field"><span>{s.site}</span>
                  <select value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })}>
                    {SITES.map((k) => <option key={k} value={k}>{s.sites[k]}</option>)}
                  </select></label>
              </div>
            )}
            {hasVal && !validVal(v) && <p className="small fever-bad" role="alert">{s.valueBad}</p>}
            <label className="field"><span>{s.date}</span>
              <input type="datetime-local" value={form.at} min={`${kid.birth}T00:00`} max={nowLocal()} onChange={(e) => setForm({ ...form, at: e.target.value })} /></label>
            <Warnings list={draftWarn} s={s} />
            {/* «Come sta?»: questionario facoltativo dentro la registrazione; la nota libera resta, chiusa */}
            <FeverCheck lang={lang} s={s} months={completedMonths(kid.birth, atISO || new Date().toISOString())} warn={draftWarn} embedded
              onChange={(check) => setForm((f) => ({ ...f, check }))} />
            <details className="fl-note" open={!!form.note}>
              <summary className="small">✎ {s.note}</summary>
              <textarea rows={2} maxLength={500} value={form.note} placeholder={s.notePh} aria-label={s.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </details>
            <div className="row">
              <button className="btn ghost" onClick={() => setForm(null)}>{s.cancel}</button>
              <motion.button className="btn primary" onClick={save} disabled={!ready || !atISO} {...tap}>{s.save}</motion.button>
            </div>
          </motion.div>
        ) : (
          <motion.button key="add" className="btn primary wide" onClick={startForm} {...tap}>＋ {s.add}</motion.button>
        )}
      </AnimatePresence>

      {saved && !form && (
        <div className="fever-saved">
          <Warnings list={saved.warn} s={s} />
          {saved.plan && <ReminderPrompt key={saved.rec.id} plan={saved.plan} s={s} lang={lang} hours={prefs.windowH} prefs={prefs} onAccept={setReminder} onDecline={() => setSaved({ ...saved, plan: null })} />}
        </div>
      )}

      {mine.length > 0 && (
        <div className="chart-card">
          <h3>{s.chart} <small>(°C)</small></h3>
          <div className="seg small" role="radiogroup" aria-label={s.chart}>
            {RANGES.map((d) => <button key={d} role="radio" aria-checked={days === d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}><span>{s.range(d)}</span></button>)}
          </div>
          <ScrollFeverChart readings={readings} doses={kidDoses} days={days} s={s} lang={lang} />
          {kidDoses.length > 0 && <p className="small muted">{s.chartDoses} <Refs ids={['M10']} /></p>}
          {dosesShown && <Block k="d" s={s} className="small muted" />}
        </div>
      )}

      <ul className="diary-list fever-list" tabIndex={mine.length > 4 ? 0 : undefined} aria-label={s.chart}>
        {!mine.length && <li className="empty"><Character name="sun" size={56} /> {s.none}</li>}
        {[...mine].reverse().map((t) => {
          const warn = ageWarnings({ birth: kid.birth, at: t.at, value: t.value, feelsHot: t.feelsHot, history: history(t.id).filter((h) => h.at < t.at) });
          const hi = (t.value != null && t.value >= FEVER_C) || t.feelsHot;
          return (
            <li key={t.id} className={hi ? 'hi' : ''}>
              <div className="fl-row">
                {t.check && <i className={`fc-dot ${t.check.level}`} title={s[{ g: 'greenTitle', a: 'amberTitle', r: 'redTitle' }[t.check.level]]} aria-label={s[{ g: 'greenTitle', a: 'amberTitle', r: 'redTitle' }[t.check.level]]} />}
                <strong className="fl-val">{t.value != null ? `${dec(t.value, lang)} °C` : s.hot}</strong>
                <span className="fl-meta small">{when(t.at, lang)}{t.site ? ` · ${s.sites[t.site]}` : ''}{t.feelsHot && t.value != null ? ` · ${s.hot}` : ''}</span>
                <button className="link-btn" onClick={() => { setTemps(temps.filter((x) => x.id !== t.id)); if (saved?.rec.id === t.id) setSaved(null); }} aria-label={s.del}>✕</button>
              </div>
              {t.note && <p className="small fever-note">{t.note}</p>}
              {/* lista compatta: gli avvisi della misura si aprono a richiesta */}
              <Warnings list={warn.filter((w) => w.strict)} s={s} onlyAlerts />
              {warn.some((w) => !w.strict && w.kind !== 'b4') && (
                <details className="fl-warn"><summary className="small">ℹ️ {s.warnShort}</summary><Warnings list={warn.filter((w) => !w.strict)} s={s} onlyAlerts /></details>
              )}
            </li>
          );
        })}
      </ul>

      <Prefs raw={rawPrefs} setRaw={setRawPrefs} s={s} lang={lang} />
      {(mine.length > 0 || kidDoses.length > 0) && <FeverReport lang={lang} kid={kid} temps={temps} meds={meds} growth={growth} s={s} onCsv={onExport} />}
      <details className="diary-sources">
        <summary>{s.sources} ({FEVER_SOURCES.length})</summary>
        <ol>{FEVER_SOURCES.filter((id) => SOURCES[id]).map((id) => <li key={id}><a href={SOURCES[id].url} target="_blank" rel="noreferrer">{SOURCES[id].label}</a> <small>[{id}]</small></li>)}</ol>
      </details>
    </div>
  );
}
