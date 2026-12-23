// «Come sta?»: questionario facoltativo dopo una misura. Le voci sono quelle verificate (s.items); qui cambiano
// solo il raggruppamento e l'ordine. Il risultato dice a quale elenco corrispondono le risposte.
import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Refs, tap } from '../Common.jsx';
import { FEVER_REFS } from '../../lib/feverText.js';
import { evaluateCheck } from '../../lib/feverCheck.js';

const UI = {
  it: {
    title: 'Come sta? (facoltativo)', skip: 'Salta: la misura resta registrata', confirm: 'Conferma', change: 'Cambia', again: 'Rifai',
    q: { state: 'Adesso dorme o è sveglio?', wake: 'Se lo tocchi, si sveglia subito e resta sveglio?', how: 'Com\'è da sveglio?', signs: 'Noti uno di questi?', glass: 'Premi un bicchiere trasparente sulle macchie: scompaiono?' },
    why: { state: 'La prima risposta decide quali domande servono.', signs: 'Puoi sceglierne più di uno, o nessuno: poi conferma.' },
    o: {
      'state.awake': 'È sveglio', 'state.asleep': 'Sta dormendo',
      'wake.yes': 'Sì, si sveglia subito e resta sveglio', 'wake.no': 'No, è difficile da svegliare o non resta sveglio', 'wake.leave': 'Non lo sveglio: guardo solo pelle, respiro, mani e piedi',
      'how.usual': 'Come al solito', 'how.unwell': 'Sembra molto malato, confuso o agitato, o piange in modo strano',
      'signs.rash': 'Macchie o un\'eruzione sulla pelle', 'glass.fades': 'Sì, sbiadiscono alla pressione', 'glass.stays': 'No, non scompaiono'
    },
    groups: { skin: 'Pelle e respiro', drink: 'Bere e pipì', other: 'Altro' },
    none: 'Nessuno', match: 'Le tue risposte corrispondono all\'elenco', levels: { g: 'Verde', a: 'Giallo', r: 'Rosso' },
    soFar: { g: 'Finora verde', a: 'Finora giallo', r: 'Segnale rosso' }, notDiag: 'Non è una diagnosi: se sei preoccupato chiedi un parere anche con il verde.'
  },
  ru: {
    title: 'Как он себя чувствует? (необязательно)', skip: 'Пропустить: измерение сохранено', confirm: 'Подтвердить', change: 'Изменить', again: 'Заново',
    q: { state: 'Сейчас спит или не спит?', wake: 'Если коснуться, сразу просыпается и не засыпает снова?', how: 'Каков он, когда не спит?', signs: 'Замечаете что-то из этого?', glass: 'Прижмите прозрачный стакан к пятнам: они исчезают?' },
    why: { state: 'От первого ответа зависит, какие вопросы нужны.', signs: 'Можно выбрать несколько или ничего, затем подтвердите.' },
    o: {
      'state.awake': 'Не спит', 'state.asleep': 'Спит',
      'wake.yes': 'Да, сразу просыпается и не засыпает', 'wake.no': 'Нет, трудно разбудить или снова засыпает', 'wake.leave': 'Не бужу: смотрю только кожу, дыхание, руки и ноги',
      'how.usual': 'Как обычно', 'how.unwell': 'Кажется очень больным, спутанным или возбуждённым, или странно плачет',
      'signs.rash': 'Пятна или сыпь на коже', 'glass.fades': 'Да, бледнеют при надавливании', 'glass.stays': 'Нет, не исчезают'
    },
    groups: { skin: 'Кожа и дыхание', drink: 'Питьё и моча', other: 'Другое' },
    none: 'Ничего', match: 'Ваши ответы соответствуют списку', levels: { g: 'Зелёный', a: 'Жёлтый', r: 'Красный' },
    soFar: { g: 'Пока зелёный', a: 'Пока жёлтый', r: 'Красный сигнал' }, notDiag: 'Это не диагноз: если вы беспокоитесь, обратитесь за советом и при зелёном.'
  },
  en: {
    title: 'How are they? (optional)', skip: 'Skip: the reading stays saved', confirm: 'Confirm', change: 'Change', again: 'Start over',
    q: { state: 'Are they asleep or awake now?', wake: 'If you touch them, do they wake at once and stay awake?', how: 'How are they when awake?', signs: 'Do you notice any of these?', glass: 'Press a clear glass on the spots: do they fade?' },
    why: { state: 'The first answer decides which questions are needed.', signs: 'Pick any, or none, then confirm.' },
    o: {
      'state.awake': 'Awake', 'state.asleep': 'Asleep',
      'wake.yes': 'Yes, they wake at once and stay awake', 'wake.no': 'No, hard to wake or do not stay awake', 'wake.leave': 'I will not wake them: I only check skin, breathing, hands and feet',
      'how.usual': 'As usual', 'how.unwell': 'Seem very unwell, confused or very agitated, or cry oddly',
      'signs.rash': 'Spots or a rash on the skin', 'glass.fades': 'Yes, they fade under pressure', 'glass.stays': 'No, they do not fade'
    },
    groups: { skin: 'Skin and breathing', drink: 'Drinking and pee', other: 'Other' },
    none: 'None', match: 'Your answers match the list', levels: { g: 'Green', a: 'Amber', r: 'Red' },
    soFar: { g: 'Green so far', a: 'Amber so far', r: 'Red sign' }, notDiag: 'This is not a diagnosis: if you are worried, ask for advice even with green.'
  }
};

export default function FeverCheck({ lang, s, months, warn = [], onChange, embedded = false }) {
  const u = UI[lang];
  const [answers, setAnswers] = useState({});
  const [sel, setSel] = useState([]);
  const [closed, setClosed] = useState(false);
  const ev = evaluateCheck(answers, months, warn);
  const label = (q, o) => u.o[`${q.id}.${o.id}`] || o.items.map((k) => s.items[k]).join('; ');
  const sub = (q, o) => (u.o[`${q.id}.${o.id}`] && o.items.length ? o.items.map((k) => s.items[k]).join(' · ') : null);
  const dot = (o) => (o.items?.some((k) => k[0] === 'r') ? 'r' : o.items?.some((k) => k[0] === 'a') ? 'a' : o.items?.length ? 'g' : 'n');
  const answer = (qid, ids) => {
    // cambiando una risposta si tolgono quelle successive
    const order = ev.questions.map((q) => q.id);
    const keep = {}; for (const id of order) { if (id === qid) break; if (answers[id]) keep[id] = answers[id]; }
    const next = { ...keep, [qid]: ids };
    setAnswers(next); setSel([]);
    const r = evaluateCheck(next, months, warn);
    onChange?.(r.done ? { level: r.level, items: r.items } : null);
  };
  const reds = ev.items.filter((k) => k[0] === 'r');
  if (closed) return null;
  const q = ev.next;
  return (
    <section className={`fever-check ${embedded ? 'embedded' : ''}`} aria-label={u.title}>
      <h3>{u.title}</h3>
      {ev.questions.filter((x) => answers[x.id]).map((x) => (
        <div key={x.id} className="fc-done">
          <span className="fc-q">{u.q[x.id]}</span>
          <span className="fc-a">{answers[x.id].length ? answers[x.id].map((id) => label(x, x.opts.find((o) => o.id === id)).split(/[,;:]/)[0]).join(' · ') : u.none}</span>
          <button className="link-btn small" onClick={() => { const at = ev.questions.findIndex((y) => y.id === x.id); setAnswers(Object.fromEntries(Object.entries(answers).filter(([k]) => ev.questions.findIndex((y) => y.id === k) < at))); setSel([]); onChange?.(null); }}>{u.change}</button>
        </div>
      ))}
      {reds.length > 0 && q && (
        <div className="fever-result red fc-alert" role="alert">
          <p><strong>{s.results.red}</strong></p>
          <ul>{reds.map((k) => <li key={k}>{s.items[k]}</li>)}</ul>
          <a className="btn danger fever-112" href="tel:112">📞 {s.call112}</a> <Refs ids={FEVER_REFS.red} />
        </div>
      )}
      <AnimatePresence mode="wait">
        {q ? (
          <motion.div key={q.id} className="fc-card" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {q.id === 'wake' && <p className="small fc-info">{s.results.asleep} <Refs ids={FEVER_REFS.asleep} /></p>}
            <h4>{u.q[q.id]}</h4>
            {u.why[q.id] && <p className="small muted">{u.why[q.id]}</p>}
            {q.opts.map((o, i) => (o.group
              ? <p key={`g${i}`} className="fc-group">{u.groups[o.group]}</p>
              : (
                <motion.button key={o.id} type="button" className={`fc-opt ${sel.includes(o.id) ? 'on' : ''}`} aria-pressed={q.multi ? sel.includes(o.id) : undefined}
                  onClick={() => (q.multi ? setSel(sel.includes(o.id) ? sel.filter((x) => x !== o.id) : [...sel, o.id]) : answer(q.id, [o.id]))} {...tap}>
                  <i className={`fc-dot ${dot(o)} ${q.multi ? 'sq' : ''}`} aria-hidden="true" />
                  <span>{label(q, o)}{sub(q, o) && <small>{sub(q, o)}</small>}</span>
                </motion.button>
              )))}
            {q.multi && <button type="button" className="btn primary wide" onClick={() => answer(q.id, sel)}>{u.confirm}</button>}
            {!embedded && <button type="button" className="link-btn small fc-skip" onClick={() => setClosed(true)}>{u.skip}</button>}
          </motion.div>
        ) : (
          <motion.div key="res" className={`fever-result ${{ g: 'green', a: 'amber', r: 'red' }[ev.level]} fc-res`} initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}>
            <h4>{u.match}: {u.levels[ev.level]} <Refs ids={FEVER_REFS[{ g: 'green', a: 'amber', r: 'red' }[ev.level]]} /></h4>
            <p><strong>{s.results[{ g: 'green', a: 'amber', r: 'red' }[ev.level]]}</strong></p>
            <ul>{(ev.level === 'g' ? ev.items : ev.items.filter((k) => k[0] === ev.level)).map((k) => <li key={k}>{s.items[k]}</li>)}</ul>
            {ev.level === 'a' && <p className="small">{s.amberNote} <Refs ids={['M1', 'M10']} /></p>}
            {ev.level === 'r' && <a className="btn danger fever-112" href="tel:112">📞 {s.call112}</a>}
            <p className="small muted">{u.notDiag}</p>
            <button type="button" className="link-btn small" onClick={() => { setAnswers({}); setSel([]); onChange?.(null); }}>{u.again}</button>
          </motion.div>
        )}
      </AnimatePresence>
      {Object.keys(answers).length > 0 && q && <p className={`small fc-sofar ${ev.level}`}>● {u.soFar[ev.level]}</p>}
    </section>
  );
}
