// «Nidi e scuole dell'infanzia» nella scheda del bimbo: elenco per distanza con filtri, scheda con fonte per campo,
// note private del genitore (placeNotes, sincronizzate) e confronto affiancato. Dati statici: src/lib/places.js.
import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { loadIndex, loadRegion, loadShapes, regionsNear, nearestComune, mergeRegions, comuneAt } from '../lib/places.js';
import { enrollmentLevels, listPlaces, mapsUrl, safeUrl, noteId, noteEmpty, cleanNote, srcInfo, compareRows, posSrcInfo, posTextKey, hasOwnPos } from '../lib/schools.js';
import { BIRTH_TEXT } from './birthText.js';
import { LOCALE } from '../lib/i18n.js';
import { localDate } from '../lib/util.js';

const SchoolMap = lazy(() => import('./SchoolMap.jsx'));
const PAGE = 15;
const MAX_MARKERS = 300;
const fmt = (ymd, lang) => { if (!ymd) return ''; const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' }); };
const title = (n) => String(n || '').replace(/^"|"$/g, '');

function Src({ info, lang, s }) {
  if (!info) return null;
  const txt = info.mine ? s.scSrcMine : info.app ? s.scSrcApp : s.scSrcDate(info.label, fmt(info.date, lang));
  const cls = `src ${info.mine ? 'src-mine' : info.app ? 'src-app' : 'src-off'}`;
  return info.url && !info.mine && !info.app
    ? <a className={cls} href={info.url} target="_blank" rel="noreferrer" title={info.title}>{txt}</a>
    : <span className={cls} title={info.title}>{txt}</span>;
}
const mine = { mine: true, label: '', title: '', url: null, date: null };
const app = { app: true, label: '', title: '', url: null, date: null };

function NoteBox({ place, note, setNotes, s }) {
  const [f, setF] = useState({ text: note?.text || '', hours: note?.hours || '', cost: note?.cost || '', visited: !!note?.visited });
  const [saved, setSaved] = useState(false);
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setSaved(false); };
  const id = `pn-${place.id}`;
  const save = () => {
    setNotes(noteEmpty(f) ? 'delete' : cleanNote(place.id, f));
    setSaved(true);
  };
  return (
    <div className="pn">
      <h5>{s.scMine}</h5>
      <p className="small muted">{s.scMineHint}</p>
      <label className="field" htmlFor={`${id}-t`}><span>{s.scMineText}</span>
        <textarea id={`${id}-t`} rows={3} maxLength={1000} value={f.text} onChange={(e) => set('text', e.target.value)} /></label>
      <label className="field" htmlFor={`${id}-h`}><span>{s.scMineHours}</span>
        <input id={`${id}-h`} type="text" maxLength={120} value={f.hours} onChange={(e) => set('hours', e.target.value)} /></label>
      <label className="field" htmlFor={`${id}-c`}><span>{s.scMineCost}</span>
        <input id={`${id}-c`} type="text" maxLength={120} value={f.cost} onChange={(e) => set('cost', e.target.value)} /></label>
      <label className="pn-visit"><input type="checkbox" checked={f.visited} onChange={(e) => set('visited', e.target.checked)} /> {s.scMineVisited}</label>
      <div className="pn-btns">
        <button type="button" className="btn small primary" onClick={save}>{s.scMineSave}</button>
        {note && <button type="button" className="btn small ghost" onClick={() => { setNotes('delete'); setF({ text: '', hours: '', cost: '', visited: false }); setSaved(false); }}>{s.scMineDel}</button>}
        {saved && <span className="small" role="status">✓ {s.scMineSaved}</span>}
      </div>
    </div>
  );
}

function Card({ p, lang, s, sources, note, setNotes, comuneSite }) {
  const o = srcInfo(p.src, sources);
  const web = safeUrl(p.web);
  const rows = [
    ['code', p.id, o], ['level', s.scLevelName[p.level], o],
    p.gestione && ['gestione', s.scGestName[p.gestione] || p.gestione, o],
    p.address && ['address', [p.address, p.cap, p.comune].filter(Boolean).join(', '), o],
    ['position', s[posTextKey(p.geo)], posSrcInfo(p, sources)],
    p.km != null && ['distance', p.geo === 'comune' ? s.scKmRough : s.scKm(p.km), app],
    web && ['web', <a key="w" href={web} target="_blank" rel="noreferrer">{web.replace(/^https?:\/\//, '')}</a>, o],
    p.email && ['email', <a key="e" href={`mailto:${p.email}`}>{p.email}</a>, o],
    p.pec && ['pec', p.pec, o]
  ].filter(Boolean);
  return (
    <div className="pl-card">
      <dl className="pl-fields">
        {rows.map(([k, v, src]) => (
          <div key={k} className="pl-f"><dt>{s.scFields[k]}</dt><dd>{v} <Src info={src} lang={lang} s={s} /></dd></div>
        ))}
        {['hours', 'cost', 'approach', 'services', 'courses'].map((k) => {
          const m = (k === 'hours' || k === 'cost') && note?.[k];
          return (
            <div key={k} className="pl-f"><dt>{s.scFields[k]}</dt>
              <dd>{m ? <>{m} <Src info={mine} lang={lang} s={s} /></> : <span className="muted">{s.scNotPublished}</span>}</dd></div>
          );
        })}
      </dl>
      <p className="small muted">{s.scNotPubWhere}</p>
      <p className="pl-links">
        {web && <a className="btn small" href={web} target="_blank" rel="noreferrer">{s.scSchoolSite}</a>}
        {p.level === 'nido' && !web && comuneSite && <a className="btn small" href={comuneSite} target="_blank" rel="noreferrer">{s.scNidiSite}</a>}
        <a className="btn small" href={mapsUrl(p)} target="_blank" rel="noreferrer noopener">🗺️ {s.scMaps}</a>
      </p>
      <p className="small muted">{s.scMapsNote}</p>
      <NoteBox key={p.id} place={p} note={note} setNotes={setNotes} s={s} />
    </div>
  );
}

function Compare({ places, s, lang, sources, notes }) {
  const rows = compareRows(places, sources);
  const val = (k, p, v) => {
    if (v == null || v === '') return <span className="muted">{s.scNotPublished}</span>;
    if (k === 'level') return s.scLevelName[v];
    if (k === 'gestione') return s.scGestName[v] || v;
    if (k === 'position') return s[posTextKey(v)];
    if (k === 'distance') return p.geo === 'comune' ? s.scKmRough : s.scKm(v);
    if (k === 'web') return <a href={v} target="_blank" rel="noreferrer">{v.replace(/^https?:\/\//, '')}</a>;
    return v;
  };
  return (
    <div className="cmp" role="region" aria-label={s.scCompareTitle} tabIndex={0}>
      <table>
        <caption className="sr-only">{s.scCompareTitle}</caption>
        <thead><tr><th scope="col" />{places.map((p) => <th scope="col" key={p.id}>{title(p.name)}<br /><span className="muted small">{p.comune}</span></th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{s.scFields[r.key]}</th>
              {r.values.map((c, i) => {
                const n = notes[noteId(places[i].id)];
                const m = (r.key === 'hours' || r.key === 'cost') && n?.[r.key];
                return (
                  <td key={places[i].id}>
                    {m ? <>{m} <Src info={mine} lang={lang} s={s} /></> : <>{val(r.key, places[i], c.v)}{c.src && <> <Src info={c.src.label === 'app' ? app : c.src} lang={lang} s={s} /></>}</>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

class MapGuard extends React.Component {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() { return this.state.bad ? <p className="small muted" role="alert">{this.props.s.scMapErr}</p> : this.props.children; }
}

export default function Schools({ kid, lang, placeNotes = [], setPlaceNotes }) {
  const s = BIRTH_TEXT[lang];
  const enr = useMemo(() => enrollmentLevels(kid, localDate()), [kid.birth, kid.expecting]); // eslint-disable-line react-hooks/exhaustive-deps
  const levels = enr.levels;
  const [home, setHome] = useState(null); // file della regione del bimbo
  const [near, setNear] = useState(null);
  const [hereIstat, setHereIstat] = useState(null); // comune che contiene la posizione (confini ISTAT) // file delle regioni attorno alla posizione (solo con «Dalla mia posizione»)
  const [sources, setSources] = useState([]);
  const [err, setErr] = useState(false);
  const [mode, setMode] = useState('comune'); // 'comune' | 'me'
  const [pos, setPos] = useState(null);
  const [geoMsg, setGeoMsg] = useState('');
  const [level, setLevel] = useState(levels.length === 1 ? levels[0] : 'all');
  const [gestione, setGestione] = useState('');
  const [scope, setScope] = useState('all');
  const [text, setText] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState(null);
  const [cmp, setCmp] = useState([]);
  const [showCmp, setShowCmp] = useState(false);
  const [view, setView] = useState('list'); // 'list' | 'map'

  useEffect(() => {
    if (!kid.region) return undefined;
    let alive = true;
    setErr(false);
    loadRegion(kid.region).then((r) => alive && setHome(r)).catch(() => alive && setErr(true));
    loadIndex().then((i) => alive && setSources(i.sources || [])).catch(() => {});
    return () => { alive = false; };
  }, [kid.region]);

  useEffect(() => { setLevel(levels.length === 1 ? levels[0] : 'all'); }, [levels.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  // Con la posizione: si caricano le regioni attorno al punto (anche se diverse da quella del bimbo).
  useEffect(() => {
    if (mode !== 'me' || !pos) { setNear(null); setHereIstat(null); return undefined; }
    let alive = true;
    loadIndex().then((i) => {
      const codes = regionsNear(i, pos);
      if (!codes.length) return null;
      return Promise.all([
        Promise.all(codes.map((c) => loadRegion(c).catch(() => null))),
        Promise.all(codes.map((c) => loadShapes(c).catch(() => null))),
      ]).then(([rs, shapes]) => {
        if (!alive) return;
        setNear(mergeRegions(rs));
        setHereIstat(comuneAt(shapes, pos));
        setScope('comune'); // scuole del comune in cui ti trovi, ordinate per distanza
      });
    }).catch(() => {});
    return () => { alive = false; };
  }, [mode, pos?.lat, pos?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = mode === 'me' && near ? near : home;
  const here = mode === 'me' && pos ? (data?.comuni.find((c) => c.istat === hereIstat) || nearestComune(data?.comuni, pos)) : null;
  const scopeIstat = here ? here.istat : kid.istat;
  const scopeName = here ? here.name : (kid.comune || '');
  const comune = home?.comuni.find((c) => c.istat === kid.istat);
  const origin = mode === 'me' && pos ? pos : comune && Number.isFinite(comune.lat) ? { lat: comune.lat, lon: comune.lon } : null;
  const notes = useMemo(() => Object.fromEntries(placeNotes.map((n) => [n.id, n])), [placeNotes]);
  const wanted = level === 'all' ? ['nido', 'infanzia'] : [level];
  const list = useMemo(() => (data ? listPlaces(data, { levels: wanted, gestione: gestione || undefined, istat: scope === 'comune' ? scopeIstat : undefined, text, origin }) : []),
    [data, level, gestione, scope, text, origin?.lat, origin?.lon, scopeIstat]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setShown(PAGE); }, [level, gestione, scope, text, mode]);
  const mapAll = useMemo(() => list.filter(hasOwnPos), [list]);
  const mapPlaces = useMemo(() => mapAll.slice(0, MAX_MARKERS), [mapAll]); // già ordinate dalla più vicina
  const mapPos = mode === 'me' ? pos : null;

  if (!kid.istat || !kid.region) return <p className="small muted">{s.scNoComune}</p>;
  if (err) return <p className="small error" role="alert">{s.scError}</p>;
  if (!data) return <p className="small muted" role="status">{s.scLoading}</p>;

  const useMe = () => {
    if (!navigator.geolocation) { setGeoMsg(s.scUnsupported); return; }
    setGeoMsg(s.scLocating);
    navigator.geolocation.getCurrentPosition(
      (g) => { setPos({ lat: g.coords.latitude, lon: g.coords.longitude, acc: g.coords.accuracy }); setMode('me'); setGeoMsg(''); },
      () => { setMode('comune'); setGeoMsg(s.scDenied); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  };
  // updatedAt lo mette setList (App.jsx); l'eliminazione lascia la lapide
  const setNote = (p) => (v) => {
    const rest = placeNotes.filter((n) => n.id !== noteId(p.id));
    setPlaceNotes(v === 'delete' ? rest : [...rest, v]);
  };
  const toggleCmp = (id) => setCmp((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < 3 ? [...c, id] : c));
  const openFromMap = (id) => {
    const i = list.findIndex((p) => p.id === id);
    setView('list');
    if (i >= shown) setShown(i + 1);
    setOpen(id);
    setTimeout(() => document.getElementById(`pl-${id}`)?.scrollIntoView({ block: 'start' }), 60);
  };
  const byId = new Map(list.map((p) => [p.id, p]));
  const cmpPlaces = cmp.map((id) => byId.get(id)).filter(Boolean);
  const noNidi = !data.nidi?.length && wanted.includes('nido');
  const sel = (label, value, set, opts) => (
    <label className="field narrow"><span>{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  );

  return (
    <div className="sc">
      <p className="small muted">{s.scIntro}</p>

      <div className="sc-origin">
        <strong className="small">{s.scFrom}</strong>
        <div className="sc-btns">
          <button type="button" className={`btn small ${mode === 'comune' ? 'primary' : ''}`} aria-pressed={mode === 'comune'} onClick={() => setMode('comune')}>{s.scFromComune(kid.comune || comune?.name || '')}</button>
          <button type="button" className={`btn small ${mode === 'me' ? 'primary' : ''}`} aria-pressed={mode === 'me'} onClick={useMe}>📍 {pos ? (here ? s.scFromMeNear(here.name) : s.scFromMe) : s.scUseMe}</button>
        </div>
        <p className="small muted">{s.scUseMeWhy}</p>
        {geoMsg && <p className="small" role="status">{geoMsg}</p>}
        {mode === 'me' && pos && Number.isFinite(pos.acc) && <p className={`small ${pos.acc > 2000 ? 'note' : 'muted'}`} role="status">{s.scAccuracy(Math.round(pos.acc), pos.acc > 2000)}</p>}
      </div>

      <p className="note care sc-warn" style={{ margin: '12px 0' }}><span className="small">{s.scApprox}</span></p>

      <div className="sc-filters">
        {sel(s.scLevel, level, setLevel, [['all', s.scLevels.all], ['nido', s.scLevels.nido], ['infanzia', s.scLevels.infanzia]])}
        {enr.reason !== 'unknown' && <p className="small muted sc-enr">{s.scEnroll(enr.year, enr.reason)}</p>}
        {sel(s.scGest, gestione, setGestione, [['', s.scGests.all], ['statale', s.scGests.statale], ['paritaria', s.scGests.paritaria]])}
        {sel(s.scScope, scope, setScope, [['all', data?.regions ? s.scScopeNear : s.scScopeAll], ['comune', s.scScopeOne(scopeName || comune?.name || '')]])}
        <label className="field"><span>{s.scText}</span><input type="search" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /></label>
      </div>

      {noNidi && (
        <p className="note care" style={{ margin: '12px 0', flexDirection: 'column', alignItems: 'flex-start' }}>
          <span className="small">{s.scNoNidi}</span>
          {safeUrl(comune?.site) && <a className="btn small" href={comune.site} target="_blank" rel="noreferrer">{s.scNidiSite}</a>}
        </p>
      )}

      <div className="sc-btns" role="group" aria-label={`${s.scListView} / ${s.scMapView}`}>
        <button type="button" className={`btn small ${view === 'list' ? 'primary' : ''}`} aria-pressed={view === 'list'} onClick={() => setView('list')}>{s.scListView}</button>
        <button type="button" className={`btn small ${view === 'map' ? 'primary' : ''}`} aria-pressed={view === 'map'} data-testid="sc-map-btn" onClick={() => setView('map')}>🗺️ {s.scMapView}</button>
      </div>
      <p className="small muted">{s.scMapPriv}</p>
      {view === 'map' && (
        <div className="sc-mapbox">
          <Suspense fallback={<p className="small muted" role="status">{s.scMapLoading}</p>}>
            <MapGuard s={s}>
              {mapPlaces.length || mapPos ? <SchoolMap places={mapPlaces} pos={mapPos} s={s} onOpen={openFromMap} /> : <p className="small muted">{s.scMapNone}</p>}
            </MapGuard>
          </Suspense>
          <p className="sc-legend small"><span className="dot nido" /> {s.scLegNido} <span className="dot inf" /> {s.scLegInf}{mapPos && <> <span className="dot me" /> {s.scLegMe}</>}</p>
          {list.length - mapAll.length > 0 && <p className="small muted">{s.scMapOff(list.length - mapAll.length)}</p>}
          {mapAll.length > MAX_MARKERS && <p className="small muted">{s.scMapCap(MAX_MARKERS)}</p>}
        </div>
      )}

      <p className="small muted" role="status">{s.scCount(Math.min(shown, list.length), list.length)}</p>
      {cmp.length > 0 && (
        <div className="sc-cmpbar">
          <span className="small">{cmp.length < 2 ? s.scCompareHint : ''}</span>
          <button type="button" className="btn small primary" disabled={cmpPlaces.length < 2} onClick={() => setShowCmp((x) => !x)}>{s.scCompareGo(cmpPlaces.length)}</button>
          <button type="button" className="btn small ghost" onClick={() => { setCmp([]); setShowCmp(false); }}>{s.scCompareClear}</button>
        </div>
      )}
      {showCmp && cmpPlaces.length >= 2 && <Compare places={cmpPlaces} s={s} lang={lang} sources={sources} notes={notes} />}

      {!list.length && <p className="small muted">{s.scNone}</p>}
      <ul className="pl-list">
        {list.slice(0, shown).map((p, idx, arr) => {
          const isOpen = open === p.id;
          const roughStart = origin && p.geo === 'comune' && p.km != null && !(idx > 0 && arr[idx - 1].geo === 'comune');
          const inCmp = cmp.includes(p.id);
          const full = cmp.length >= 3 && !inCmp;
          return (
            <React.Fragment key={p.id}>
            {roughStart && <li className="pl-rough small muted" role="presentation"><strong>{s.scRoughHead}</strong></li>}
            <li id={`pl-${p.id}`} className="pl-item">
              <div className="pl-head">
                <div className="pl-name">
                  <strong>{title(p.name)}</strong>
                  <span className="small muted">{p.comune}{p.address ? ` · ${p.address}` : ''}</span>
                  <span className="pl-chips">
                    <span className="chip">{s.scLevelName[p.level]?.split(' (')[0]}</span>
                    {p.gestione && <span className="chip muted">{s.scGestName[p.gestione]?.split(' (')[0] || p.gestione}</span>}
                    <span className="chip muted">{p.km == null ? s.scNoDist : p.geo === 'comune' ? s.scKmRough : s.scKm(p.km)}</span>
                    {notes[noteId(p.id)] && <span className="chip care">✎ {s.scMine}</span>}
                  </span>
                </div>
                <div className="pl-act">
                  <label className="pl-cmp" title={full ? s.scCompareFull : undefined}>
                    <input type="checkbox" checked={inCmp} disabled={full} onChange={() => toggleCmp(p.id)} /> {s.scCompare}
                  </label>
                  <button type="button" className="btn small" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.id)}>{isOpen ? s.scHide : s.scDetails}</button>
                </div>
              </div>
              {isOpen && <Card p={p} lang={lang} s={s} sources={sources} note={notes[noteId(p.id)]} setNotes={setNote(p)} comuneSite={safeUrl(comune?.site)} />}
            </li>
            </React.Fragment>
          );
        })}
      </ul>
      {list.length > shown && <button type="button" className="btn block" onClick={() => setShown((n) => n + PAGE)}>{s.scMore}</button>}
      <p className="small muted">{s.scDisclaimer}</p>
    </div>
  );
}
