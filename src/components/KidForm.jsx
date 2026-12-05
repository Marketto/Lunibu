import React from 'react';
import { motion } from 'framer-motion';
import { t } from '../lib/i18n.js';
import { validBirth } from '../lib/age.js';
import { spring } from './Common.jsx';
import { localDate } from '../lib/util.js';
import { COUNTRIES } from '../lib/vaccines.js';
import ComunePicker from './ComunePicker.jsx';

const todayISO = () => localDate();
const AV = ['#f7c48f', '#b9b2ec', '#a8d0be', '#f1b4c3', '#a9c7ee', '#f7d79a'];

export function KidForm({ kid, index, lang, onChange, onRemove, children }) {
  const s = t(lang);
  const future = kid.birth && kid.birth > todayISO();
  const label = kid.name || s.unnamedKid(index);
  return (
    <motion.div className="kid-card" layout initial={{ opacity: 0, y: 20, rotate: index % 2 ? 1.5 : -1.5 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ ...spring, delay: index * 0.06 }}>
      <div className="kid-card-head">
        <span className="av" style={{ background: AV[index % AV.length] }}>{label.slice(0, 1).toUpperCase()}</span>
        <strong>{label}</strong>
        {onRemove && <button className="rm" onClick={onRemove}>{s.remove}</button>}
      </div>
      <label className={`check${kid.birth ? ' off' : ''}`}>
        <input type="checkbox" checked={!!kid.expecting && !kid.birth} disabled={!!kid.birth} onChange={(e) => {
          const rest = { ...kid }; delete rest.expecting;
          onChange(e.target.checked ? { ...rest, birth: '', expecting: true } : rest);
        }} />
        <span className="box" aria-hidden="true">{kid.expecting && !kid.birth ? '✓' : ''}</span>
        <span>{s.expectingLabel}{kid.birth ? <small className="muted"> — {s.expectingOff}</small> : null}</span>
      </label>
      <label className="field">
        <span>{s.birthDate}</span>
        <input type="date" max={todayISO()} value={kid.birth || ''} disabled={!!kid.expecting && !kid.birth}
          onChange={(e) => { const rest = { ...kid }; delete rest.expecting; onChange({ ...rest, birth: e.target.value }); }} />
      </label>
      {future && <p className="error">{s.birthFuture}</p>}
      {!future && kid.birth && !validBirth(kid.birth) && <p className="error">{s.birthTooOld}</p>}
      <label className="field">
        <span>{s.nameOptional}</span>
        <input type="text" maxLength={30} value={kid.name || ''} onChange={(e) => onChange({ ...kid, name: e.target.value })} />
      </label>
      <label className="field">
        <span>{s.countryLabel}</span>
        <select value={kid.country || ''} onChange={(e) => { const rest = { ...kid }; delete rest.country; onChange(e.target.value ? { ...rest, country: e.target.value } : rest); }}>
          <option value="">{s.countryNone}</option>
          {COUNTRIES.map((c) => <option key={c} value={c}>{s.countryNames[c]}</option>)}
        </select>
      </label>
      <ComunePicker kid={kid} lang={lang} onChange={(patch) => {
        const next = { ...kid, ...patch };
        for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
        onChange(next);
      }} />
      {children}
    </motion.div>
  );
}
