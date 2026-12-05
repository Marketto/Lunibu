// Diario → Vaccini. Registro + pianificazione (date calcolate dal calendario ufficiale, nessun consiglio) + promemoria facoltativi.
// Logica pura in src/lib/vaccines.js; calendari in src/data/vaccines/*.json (vuoti finché la fonte non è verificata).
import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Refs, tap } from '../Common.jsx';
import { Character } from '../Characters.jsx';
import { LOCALE } from '../../lib/i18n.js';
import { VAX_TEXT } from './vaccineText.js';
import { cleanRecord, dueWindow, daysUntil, defaultReminderDate, plan, reminderAt, reminderKey, REMINDER_TITLE, upcoming, validCountry } from '../../lib/vaccines.js';
import { loadReminders, saveReminders } from '../../lib/vaccineStore.js';
import { askNotifications, downloadIcs, showNotification } from '../../lib/reminders.js';
import { uid, localDate } from '../../lib/util.js';
import { today } from './utils.js';
import IT from '../../data/vaccines/it.json';
import RU from '../../data/vaccines/ru.json';
import US from '../../data/vaccines/us.json';

const CALENDARS = { IT, RU, US };
const fmtDate = (ymd, lang) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' }); };
const L = (o, lang) => (o ? o[lang] || o.it || '' : '');
const windowText = (r, s, lang) => (r.to ? s.window(fmtDate(r.from, lang), fmtDate(r.to, lang)) : s.windowOpen(fmtDate(r.from, lang)));

function Reminder({ row, kid, reminders, setReminders, s, lang, onClose }) {
  const key = reminderKey(kid.id, row.item.id);
  const current = reminders.find((r) => r.key === key);
  const [date, setDate] = useState(defaultReminderDate(row.from, today()));
  const [msg, setMsg] = useState('');
  const at = reminderAt(date);
  const days = daysUntil(date, today());
  const inApp = async () => {
    const p = await askNotifications(); // il consenso si chiede solo qui, su richiesta dell'utente
    setMsg(p === 'granted' ? s.notifOn : p === 'denied' ? s.notifDenied : s.notifUnsupported);
    if (at) setReminders([...reminders.filter((r) => r.key !== key), { key, dueAt: at, notified: false }]);
  };
  return (
    <div className="fever-prompt vx-remind">
      <label className="field narrow"><span>{s.remindDate}</span>
        <input type="date" value={date} min={today()} onChange={(e) => e.target.value && setDate(e.target.value)} /></label>
      <p className="small muted">{s.remindHint} {days != null && days >= 0 && <strong>({days === 0 ? s.today : s.inDays(days)})</strong>}</p>
      <div className="fever-prompt-btns">
        <button className="btn small" disabled={!at} onClick={() => downloadIcs(at, lang, { titles: REMINDER_TITLE, prodId: 'Vaccine reminder' })}>📅 {s.calendar}</button>
        <button className="btn small" disabled={!at} onClick={inApp}>🔔 {s.inApp}</button>
        {current && <button className="btn small ghost" onClick={() => { setReminders(reminders.filter((r) => r.key !== key)); setMsg(''); }}>{s.cancelRem}</button>}
        <button className="btn small ghost" onClick={onClose}>{s.close}</button>
      </div>
      {(msg || current) && <p className="small muted" role="status">{msg || `🔔 ${fmtDate(localDate(new Date(current.dueAt)), lang)}`}</p>}
      <p className="small fever-disclaimer">{s.reminderDisclaimer}</p>
    </div>
  );
}

function Form({ s, kid, calendar, init, onSave, onCancel, lang }) {
  const items = useMemo(() => (calendar?.items || []).filter((i) => i && i.id), [calendar]);
  const [f, setF] = useState(() => ({ id: init?.id, name: init?.name || '', date: init?.date || today(), scheduleId: init?.scheduleId || '', dose: init?.dose ?? '', lot: init?.lot || '', place: init?.place || '', source: init?.source }));
  const [mode, setMode] = useState(init?.scheduleId || (items.length && !init?.name) ? 'cal' : 'free');
  const rec = cleanRecord({ ...f, id: f.id || 'x' }, kid, today());
  const dateBad = !!f.date && (f.date > today() || (kid.birth && f.date < kid.birth));
  const pick = (id) => {
    const it = items.find((i) => i.id === id);
    setF({ ...f, scheduleId: id, name: it ? L(it.label, lang) : '', dose: it?.dose ?? '' });
  };
  return (
    <motion.div className="diary-form" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
      {items.length > 0 && (
        <div className="seg small" role="radiogroup" aria-label={s.name}>
          {['cal', 'free'].map((m) => (
            <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''}
              onClick={() => { setMode(m); if (m === 'free') setF({ ...f, scheduleId: '' }); }}><span>{m === 'cal' ? s.fromCal : s.free}</span></button>
          ))}
        </div>
      )}
      {mode === 'cal' && items.length > 0 ? (
        <label className="field"><span>{s.name}</span>
          <select value={f.scheduleId} onChange={(e) => pick(e.target.value)}>
            <option value="">{s.pick}</option>
            {items.filter((i) => i.id === init?.scheduleId || !kid.birth || (dueWindow(kid.birth, i)?.from || '') <= (f.date || today()))
              .map((i) => <option key={i.id} value={i.id}>{L(i.label, lang)} · {s.doseN(i.dose)}</option>)}
          </select></label>
      ) : (
        <label className="field"><span>{s.freeName}</span>
          <input type="text" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      )}
      <div className="field-row">
        <label className="field"><span>{s.date}</span>
          <input type="date" value={f.date} min={kid.birth} max={today()} aria-invalid={dateBad} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label className="field narrow"><span>{s.dose}</span>
          <input inputMode="numeric" value={f.dose} onChange={(e) => setF({ ...f, dose: e.target.value.replace(/\D/g, '').slice(0, 2) })} /></label>
      </div>
      {dateBad && <p className="small fever-bad" role="alert">{s.badDate}</p>}
      <div className="field-row">
        <label className="field"><span>{s.lot}</span>
          <input type="text" maxLength={40} value={f.lot} onChange={(e) => setF({ ...f, lot: e.target.value })} /></label>
        <label className="field"><span>{s.place}</span>
          <input type="text" maxLength={80} value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></label>
      </div>
      {!f.name.trim() && <p className="small muted">{s.needName}</p>}
      <div className="row">
        <button className="btn ghost" onClick={onCancel}>{s.cancel}</button>
        <motion.button className="btn primary" disabled={!rec} onClick={() => rec && onSave({ ...rec, id: f.id || uid() })} {...tap}>{s.save}</motion.button>
      </div>
    </motion.div>
  );
}

function PlanRow({ r, s, lang, kid, reminders, setReminders, onLog, inlineForm }) {
  const [open, setOpen] = useState(false);
  const it = r.item;
  const hasRem = reminders.some((x) => x.key === reminderKey(kid.id, it.id));
  return (
    <li className={`vx-row st-${r.status.replace(' ', '-')}`}>
      <div className="dl-head">
        <strong>{L(it.label, lang)}</strong>
        <span className={`chip vx-chip ${r.status.replace(' ', '-')}`}>{s.st[r.status]}</span>
      </div>
      <p className="small muted">{s.doseN(it.dose)} · {s.ageFrom(it.fromMonths)} · {windowText(r, s, lang)}</p>
      {L(it.status, lang) && <p className="small">{L(it.status, lang)}</p>}
      {L(it.note, lang) && <p className="small">{L(it.note, lang)}</p>}
      {r.record && <p className="small muted">{s.doneOn(fmtDate(r.record.date, lang))}</p>}
      {r.status !== 'fatta' && (
        <div className="row vx-actions">
          <button className="btn small" onClick={() => onLog(r)}>✓ {s.addFor}</button>
          {r.status !== 'scaduta' && <button className="btn small ghost" aria-expanded={open} onClick={() => setOpen(!open)}>🔔 {s.remind}{hasRem ? ' ✓' : ''}</button>}
        </div>
      )}
      {open && <Reminder row={r} kid={kid} reminders={reminders} setReminders={setReminders} s={s} lang={lang} onClose={() => setOpen(false)} />}
      <AnimatePresence initial={false}>{inlineForm}</AnimatePresence>
    </li>
  );
}

export default function Vaccines({ lang, kid, vaccines = [], setVaccines, onExport }) {
  const s = VAX_TEXT[lang];
  const [form, setForm] = useState(null); // { init? }
  const [asking, setAsking] = useState(null); // id da eliminare
  const [reminders, setRemindersState] = useState(loadReminders);
  const setReminders = (l) => { setRemindersState(l); saveReminders(l); };
  const calendar = validCountry(kid.country) ? CALENDARS[kid.country] : null;
  const hasItems = !!calendar?.items?.length;
  const mine = useMemo(() => vaccines.filter((v) => v.kidId === kid.id).sort((a, b) => b.date.localeCompare(a.date)), [vaccines, kid.id]);
  const rows = useMemo(() => plan(kid, vaccines, calendar, today()), [kid, vaccines, calendar]);
  const next = upcoming(rows, 3);

  // avviso in-app: controllo ogni minuto (solo con l'app aperta; il consenso è stato chiesto dall'utente)
  useEffect(() => {
    const check = () => {
      const now = Date.now();
      const due = reminders.filter((r) => !r.notified && r.dueAt <= now);
      if (!due.length) return;
      showNotification(s.notifBody, s.notifDue, 'lunibu-vaccine');
      setReminders(reminders.map((r) => (due.includes(r) ? { ...r, notified: true } : r)));
    };
    check();
    const id = setInterval(check, 60000);
    return () => clearInterval(id);
  }, [reminders, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (rec) => { setVaccines([...vaccines.filter((v) => v.id !== rec.id), rec]); setForm(null); };
  const logFor = (r, from = 'plan') => setForm({ row: r.item.id, from, init: { scheduleId: r.item.id, name: L(r.item.label, lang), dose: r.item.dose ?? '', date: today() } });

  const inline = (r) => (form?.row === r.item.id
    ? <Form key={`row-${r.item.id}`} s={s} kid={kid} calendar={calendar} init={form.init} lang={lang} onSave={save} onCancel={() => setForm(null)} />
    : null);

  return (
    <div className="vaccines">
      <h3>{s.title}</h3>
      <p className="lead small">{s.lead}</p>

      {!validCountry(kid.country) && <p className="small muted">{s.noCountry}</p>}
      {validCountry(kid.country) && !hasItems && <p className="note small" role="status">{s.emptyCal}</p>}

      {hasItems && (
        <section aria-label={s.planTitle}>
          <h4>{s.nextTitle}</h4>
          {next.length ? (
            <ul className="diary-list">
              {next.map((r) => <PlanRow key={r.item.id} r={r} s={s} lang={lang} kid={kid} reminders={reminders} setReminders={setReminders} onLog={(x) => logFor(x, 'next')} inlineForm={form?.from === 'next' ? inline(r) : null} />)}
            </ul>
          ) : <p className="small muted">{s.nextNone}</p>}
          <h4>{s.planTitle}</h4>
          <ul className="diary-list">
            {rows.filter((r) => r.status !== 'prossima').map((r) => <PlanRow key={r.item.id} r={r} s={s} lang={lang} kid={kid} reminders={reminders} setReminders={setReminders} onLog={logFor} inlineForm={form?.from !== 'next' ? inline(r) : null} />)}
          </ul>
          {rows.some((r) => r.status === 'prossima') && (
            <details className="vx-later">
              <summary>{s.laterTitle(rows.filter((r) => r.status === 'prossima').length)}</summary>
              <p className="small muted">{s.laterHint}</p>
              <ul className="diary-list">
                {rows.filter((r) => r.status === 'prossima').map((r) => <PlanRow key={r.item.id} r={r} s={s} lang={lang} kid={kid} reminders={reminders} setReminders={setReminders} onLog={logFor} inlineForm={form?.from !== 'next' ? inline(r) : null} />)}
              </ul>
            </details>
          )}
          <p className="small">{s.calSource}: <Refs ids={[calendar.source.id, ...(calendar.sources || [])]} /> {calendar.source.url
            ? <a href={calendar.source.url} target="_blank" rel="noreferrer">{calendar.source.title || calendar.source.id}</a> : calendar.source.title}
            {calendar.source.version && <> · {s.version} {calendar.source.version}</>}{calendar.source.date && <> · {s.accessed} {calendar.source.date}</>}</p>
          {L(calendar.versionNote, lang) && <p className="small">{L(calendar.versionNote, lang)}</p>}
          <p className="small fever-disclaimer"><strong>{s.fixed}</strong></p>
        </section>
      )}

      <AnimatePresence initial={false}>
        {form && !form.row ? (
          <Form key={form.init?.id || 'new'} s={s} kid={kid} calendar={calendar} init={form.init} lang={lang} onSave={save} onCancel={() => setForm(null)} />
        ) : (
          <motion.button key="add" className="btn primary wide" onClick={() => setForm({})} {...tap}>＋ {s.add}</motion.button>
        )}
      </AnimatePresence>

      <ul className="diary-list">
        {!mine.length && <li className="empty"><Character name="sun" size={56} /> {s.none}</li>}
        {mine.map((v) => (
          <motion.li key={v.id} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}>
            <div className="dl-head">
              <strong>{v.name}</strong>
              <span className="muted small">{fmtDate(v.date, lang)}</span>
              <button className="link-btn" onClick={() => setAsking(v.id)} aria-label={`${s.del}: ${v.name}`}>✕</button>
            </div>
            <div className="dl-vals">
              {v.dose != null && <span className="chip">{s.doseN(v.dose)}</span>}
              {v.lot && <span className="chip">{s.lotL}: {v.lot}</span>}
              {v.place && <span className="chip">{s.placeL}: {v.place}</span>}
              {v.source === 'import' && <span className="chip">{s.imported}</span>}
            </div>
            {asking === v.id ? (
              <div className="row" role="alert">
                <span className="small">{s.del2(v.name)}</span>
                <button className="btn small danger" onClick={() => { setVaccines(vaccines.filter((x) => x.id !== v.id)); setAsking(null); }}>{s.confirmDel}</button>
                <button className="btn small ghost" onClick={() => setAsking(null)}>{s.cancel}</button>
              </div>
            ) : (
              <button className="btn small ghost" onClick={() => setForm({ init: v })}>{s.edit}</button>
            )}
          </motion.li>
        ))}
      </ul>
      {mine.length > 0 && onExport && <button className="btn ghost wide" onClick={onExport}>⤓ {s.export}</button>}
    </div>
  );
}
