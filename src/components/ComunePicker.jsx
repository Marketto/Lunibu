// Comune di residenza del bimbo: regione → ricerca per nome. Salva kid.region (codice ISTAT, 2 cifre), kid.istat (6 cifre), kid.comune (nome, solo per mostrarlo).
// L'elenco è letto da public/data/places/ solo quando l'utente apre la scelta.
import React, { useEffect, useMemo, useState } from 'react';
import { loadIndex, loadRegion, searchComuni } from '../lib/places.js';
import { BIRTH_TEXT } from './birthText.js';

export default function ComunePicker({ kid, lang, onChange }) {
  const s = BIRTH_TEXT[lang];
  const [open, setOpen] = useState(false);
  const [regions, setRegions] = useState(null);
  const [region, setRegion] = useState(kid.region || '');
  const [comuni, setComuni] = useState(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (!open || regions) return undefined;
    let alive = true;
    loadIndex().then((i) => alive && setRegions(i.regions)).catch(() => alive && setErr(true));
    return () => { alive = false; };
  }, [open, regions]);
  useEffect(() => {
    if (!open || !region) { setComuni(null); return undefined; }
    let alive = true;
    setErr(false);
    loadRegion(region).then((r) => alive && setComuni(r.comuni)).catch(() => alive && setErr(true));
    return () => { alive = false; };
  }, [open, region]);
  const found = useMemo(() => (comuni ? searchComuni(comuni, q, 8) : []), [comuni, q]);
  const regionName = regions?.find((r) => r.code === region)?.name;

  const pick = (c) => { onChange({ region, istat: c.istat, comune: c.name }); setOpen(false); setQ(''); };
  const clear = () => onChange({ region: undefined, istat: undefined, comune: undefined });
  const id = `cp-${kid.id || 'new'}`;

  return (
    <div className="field comune-pick">
      <span id={`${id}-l`}>{s.cpLabel}</span>
      <div className="cp-cur">
        <strong>{kid.istat ? kid.comune || kid.istat : <span className="muted">{s.cpNone}</span>}</strong>
        <button type="button" className="btn small" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{kid.istat ? s.cpChange : s.cpPickRegion}</button>
        {kid.istat && <button type="button" className="btn small ghost" onClick={clear}>{s.cpRemove}</button>}
      </div>
      {open && (
        <div className="cp-panel">
          {err && <p className="small error" role="alert">{s.cpError}</p>}
          {!regions && !err && <p className="small muted" role="status">{s.cpLoading}</p>}
          {regions && (
            <label className="field">
              <span>{s.cpRegion}</span>
              <select value={region} onChange={(e) => { setRegion(e.target.value); setQ(''); }}>
                <option value="">{s.cpPickRegion}</option>
                {regions.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
              </select>
            </label>
          )}
          {region && (
            <label className="field">
              <span>{s.cpSearch}{regionName ? ` · ${regionName}` : ''}</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} disabled={!comuni} autoComplete="off" />
            </label>
          )}
          {region && !comuni && !err && <p className="small muted" role="status">{s.cpLoading}</p>}
          {q && comuni && !found.length && <p className="small muted">{s.cpNoResult}</p>}
          {found.length > 0 && (
            <ul className="cp-list">
              {found.map((c) => <li key={c.istat}><button type="button" onClick={() => pick(c)}>{c.name} <span className="muted small">({c.prov})</span></button></li>)}
            </ul>
          )}
        </div>
      )}
      <p className="small muted">{s.cpHint}</p>
    </div>
  );
}
