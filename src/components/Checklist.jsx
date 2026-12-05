// «Pratiche dopo la nascita» nella scheda del bimbo: fasi in ordine, scadenze dalla data di nascita, note per regione/comune.
// Dati: content/checklist.json (fonti verificate). Logica pura: src/lib/checklist.js. Le spunte vivono in kid.checklist.
import React, { useMemo, useState } from 'react';
import CK from '../../content/checklist.json';
import { Refs } from './Common.jsx';
import { BIRTH_TEXT } from './birthText.js';
import { LOCALE } from '../lib/i18n.js';
import { dueDates, daysBetween, itemNotes, isDone, setDone, progress, visiblePhases, kidMonths } from '../lib/checklist.js';
import { localDate } from '../lib/util.js';

const L = (o, lang) => (o ? o[lang] || o.it || {} : {});
const fmt = (ymd, lang) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' }); };

/** Sezione comprimibile con intestazione-pulsante. */
export function Fold({ id, title, meta, open, setOpen, children }) {
  return (
    <section className="kid-fold">
      <h3>
        <button type="button" className="fold-head" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen(!open)}>
          <span className="fold-t">{title}</span>
          {meta && <span className="fold-meta">{meta}</span>}
          <span className="fold-chev" aria-hidden="true">{open ? '▴' : '▾'}</span>
        </button>
      </h3>
      {open && <div id={`${id}-body`} className="fold-body">{children}</div>}
    </section>
  );
}

function Item({ it, kid, lang, s, today, onPatch, onOpenVax }) {
  const [more, setMore] = useState(false);
  const tx = L(it, lang);
  const done = isDone(kid.checklist, it.id);
  const dues = dueDates(it, kid.birth);
  const expecting = !kid.birth && !!kid.expecting;
  const { region, local } = itemNotes(it, kid);
  const cid = `ck-${kid.id}-${it.id}`;
  return (
    <li className={`ck-item ${done ? 'done' : ''}`}>
      <div className="ck-row">
        <input id={cid} type="checkbox" checked={done} aria-label={s.ckMark(tx.t)}
          onChange={(e) => onPatch({ checklist: setDone(kid.checklist, it.id, e.target.checked, today) })} />
        <div className="ck-main">
          <label htmlFor={cid} className="ck-t">{tx.t}</label>
          <div className="ck-chips">
            <span className="chip muted">{s.ckCat[it.cat]}</span>
            {expecting && it.due?.filter((x) => x.l !== 'firstDose').map((x) => <span key={x.l} className="chip">{s.ckFromBirth}: {s.ckDue[x.l]} {x.m ? s.ckMonths(x.m) : s.ckDays(x.d)}</span>)}
            {dues.map((d) => {
              const n = daysBetween(today, d.date);
              const past = n < 0 && !done;
              return <span key={d.label} className={`chip ${past ? 'care' : ''}`}>{s.ckDue[d.label]} {fmt(d.date, lang)}{!done && (past ? ` · ${s.ckPast}` : n === 0 ? ` · ${s.ckToday}` : n <= 30 ? ` · ${s.ckIn(n)}` : '')}</span>;
            })}
            {it.validFor && <span className="chip muted">{s.ckValid}: {typeof it.validFor === 'string' ? it.validFor : it.validFor[lang] || it.validFor.it}</span>}
          </div>
        </div>
        <button type="button" className="btn small ghost" aria-expanded={more} onClick={() => setMore(!more)}>{more ? s.ckHideDetails : s.ckDetails}</button>
      </div>
      {more && (
        <div className="ck-more">
          <p>{tx.n} <Refs ids={it.sources} /></p>
          {region && <p className="ck-var"><strong>{s.ckRegionNote}.</strong> {L(region, lang).n} <Refs ids={region.sources} /></p>}
          {local && <p className="ck-var"><strong>{s.ckLocalNote}.</strong> {L(local, lang).n} <Refs ids={local.sources} /></p>}
          {it.linkVax && onOpenVax && <button type="button" className="btn small" onClick={onOpenVax}>💉 {s.ckVaxLink}</button>}
        </div>
      )}
    </li>
  );
}

export default function Checklist({ kid, lang, onPatch, onOpenVax }) {
  const s = BIRTH_TEXT[lang];
  const today = localDate();
  const [todoOnly, setTodoOnly] = useState(false);
  const phases = useMemo(() => visiblePhases(CK.phases, kid, { todoOnly }), [kid, todoOnly]);
  const pr = progress(CK.phases, kid);
  const noAge = kidMonths(kid) == null;
  return (
    <div className="ck">
      {!kid.istat && <p className="small muted">{s.ckNoComune}</p>}
      <p className="small muted">{CK.note[lang] || CK.note.it} <Refs ids={CK.noteSources} /> <strong>{s.ckVerified(fmt(CK.verified, lang))}.</strong></p>
      <p className="small muted">{s.ckSync}</p>
      {noAge && <p className="small muted" role="status">{s.ckNeedBirth}</p>}
      {kid.birth && <p className="small muted">{s.ckAgeNote(kid.name || s.ckThisKid)}</p>}
      <div className="ck-bar">
        <span className="small" role="status">{s.ckProgress(pr.done, pr.total)}</span>
        <button type="button" className={`btn small ${todoOnly ? 'primary' : ''}`} aria-pressed={todoOnly} onClick={() => setTodoOnly(!todoOnly)}>{s.ckOnlyTodo}</button>
      </div>
      {!phases.length && !noAge && <p className="muted small">{s.ckEmptyTodo}</p>}
      {phases.map((p) => (
        <div key={p.id} className="ck-phase">
          <h4>{kid.birth && p.id === 'prima' ? s.ckStillValid : (p.title[lang] || p.title.it)}</h4>
          <ul>{p.items.map((it) => <Item key={it.id} it={it} kid={kid} lang={lang} s={s} today={today} onPatch={onPatch} onOpenVax={onOpenVax} />)}</ul>
        </div>
      ))}
      <p className="small muted">{s.ckCheck}</p>
    </div>
  );
}
