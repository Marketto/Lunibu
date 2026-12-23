// «Nidi e scuole dell'infanzia» nella scheda del bimbo: elenco per distanza con filtri, scheda con fonte per campo,
// note private del genitore (placeNotes, sincronizzate) e confronto affiancato. Dati statici: src/lib/places.js.
import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { loadIndex, loadRegion, loadShapes, loadOpenday, regionsNear, nearestComune, mergeRegions, comuneAt } from '../lib/places.js';
import { enrollmentLevels, listPlaces, mapsUrl, safeUrl, noteId, srcInfo, compareRows, posSrcInfo, posTextKey, hasOwnPos, mergeOpenday, nextOpenDate, isPastEvent } from '../lib/schools.js';
import { BIRTH_TEXT } from './birthText.js';
import { LOCALE } from '../lib/i18n.js';
import NoteBox from './NoteBox.jsx';
import { MAP_TEXT } from './mapText.js';
import { useOrigin, AddressSearch, MapLegend } from './MapBits.jsx';
import { localDate } from '../lib/util.js';

const SchoolMap = lazy(() => import('./SchoolMap.jsx'));
const PAGE = 15;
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

// Ricerca web degli open day: non esiste una fonte aperta, quindi si apre una ricerca (nome + comune).
const openDayUrl = (p) => `https://www.google.com/search?q=${encodeURIComponent(`open day "${p.name}" ${p.comune || ''}`.trim())}`;

// Open day trovati automaticamente sul sito ufficiale (scripts/openday/crawl.mjs): provenienza, estratto verbatim e link alla pagina.
function OpenDay({ p, od, lang, s, today }) {
  if (!od) return null;
  const events = od.items[p.id] || [];
  const checked = od.checked[p.id];
  const day = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd).toLocaleDateString(LOCALE[lang], { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }); };
  return (
    <section className="pl-od" aria-label={s.odTitle} data-testid="od-section">
      <h4>📅 {s.odTitle}</h4>
      {events.map((e) => (
        <div className="pl-od-ev" key={e.url + e.dates.join()}>
          <p><strong>{e.dates.map(day).join(' · ')}</strong>{e.times?.length ? ` — ${s.odTimes}: ${e.times.join(', ')}` : ''}{isPastEvent(e, today) ? ` (${s.odPast})` : ''}</p>
          <blockquote className="small">«{e.text}»</blockquote>
          <p className="small">
            <span className={`src ${e.official ? 'src-off' : 'src-mine'}`}>{e.official ? s.odOfficial(e.source, e.ente) : s.odUnofficial}</span>{' '}
            <span className="muted">{s.odAuto}</span>
            {e.istituto && <> <span className="muted">{s.odInstitute}</span></>}
            {e.comune && <> <span className="muted">{s.odComune}</span></>}
          </p>
          {!e.mentionsInfanzia && <p className="small note care">{s.odNoInfanzia}</p>}
          {safeUrl(e.url) && <p className="pl-links"><a className="btn small" href={e.url} target="_blank" rel="noreferrer noopener">{s.odOpen}</a> <span className="small muted">{fmt(e.fetched, lang)}</span></p>}
        </div>
      ))}
      {!events.length && <p className="small muted">{checked ? s.odNone(fmt(checked, lang)) : s.odNotChecked}</p>}
      <p className="small muted">{s.odMethod}</p>
    </section>
  );
}

function Card({ p, lang, s, sources, note, setNotes, comuneSite, od, today }) {
  const o = srcInfo(p.src, sources);
  const web = safeUrl(p.web);
  const rows = [
    ['code', p.id, o], ['level', s.scLevelName[p.level], o],
    p.level === 'nido' ? (p.natura && ['gestione', s.scNatura[p.natura] || p.natura, o])
      : (p.gestione && ['gestione', (s.scGestName[p.gestione] || p.gestione) + (p.gestioneBy ? ` (${s.scGestBy[p.gestioneBy]})` : ''), o]),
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
      <OpenDay p={p} od={od} lang={lang} s={s} today={today} />
      <p className="pl-links">
        {web && <a className="btn small" href={web} target="_blank" rel="noreferrer">{s.scSchoolSite}</a>}
        {p.level === 'nido' && !web && comuneSite && <a className="btn small" href={comuneSite} target="_blank" rel="noreferrer">{s.scNidiSite}</a>}
        <a className="btn small" href={mapsUrl(p)} target="_blank" rel="noreferrer noopener">🗺️ {s.scMaps}</a>
        <a className="btn small" href={openDayUrl(p)} target="_blank" rel="noreferrer noopener">📅 {s.scOpenDay}</a>
      </p>
      <p className="small muted">{s.scMapsNote} {s.scOpenDayNote}</p>
      <NoteBox key={p.id} place={p} note={note} setNotes={setNotes} s={s} />
    </div>
  );
}

function Compare({ places, s, lang, sources, notes }) {
  const rows = compareRows(places, sources);
  const val = (k, p, v) => {
    if (v == null || v === '') return <span className="muted">{s.scNotPublished}</span>;
    if (k === 'level') return s.scLevelName[v];
    if (k === 'gestione') return p.level === 'nido' ? (s.scNatura[v] || v) : (s.scGestName[v] || v);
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
  const s = BIRTH_TEXT[lang], m = MAP_TEXT[lang];
  const enr = useMemo(() => enrollmentLevels(kid, localDate()), [kid.birth, kid.expecting]); // eslint-disable-line react-hooks/exhaustive-deps
  const levels = enr.levels;
  const [home, setHome] = useState(null); // file della regione del bimbo
  const [near, setNear] = useState(null);
  const [hereIstat, setHereIstat] = useState(null); // comune che contiene la posizione (confini ISTAT) // file delle regioni attorno alla posizione (solo con «Dalla mia posizione»)
  const [sources, setSources] = useState([]);
  const [err, setErr] = useState(false);
  const o = useOrigin(s, m); // origine: comune | posizione (GPS) | indirizzo
  const { pos, mode, geoMsg } = o;
  const [showAddr, setShowAddr] = useState(false);
  const [level, setLevel] = useState(levels.length === 1 ? levels[0] : 'all');
  const [gestione, setGestione] = useState('');
  const [scope, setScope] = useState('all');
  const [text, setText] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState(null);
  const [cmp, setCmp] = useState([]);
  const [showCmp, setShowCmp] = useState(false);
  const [view, setView] = useState('list'); // 'list' | 'map'
  const [od, setOd] = useState(null); // open day trovati automaticamente (file delle regioni mostrate), a richiesta
  const [onlyOd, setOnlyOd] = useState(false);
  const today = localDate();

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
    if (!pos) { setNear(null); setHereIstat(null); return undefined; }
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
  }, [pos?.lat, pos?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = pos && near ? near : home;
  const here = pos ? (data?.comuni.find((c) => c.istat === hereIstat) || nearestComune(data?.comuni, pos)) : null;
  const scopeIstat = here ? here.istat : kid.istat;
  const scopeName = here ? here.name : (kid.comune || '');
  const comune = home?.comuni.find((c) => c.istat === kid.istat);
  const origin = pos ? pos : comune && Number.isFinite(comune.lat) ? { lat: comune.lat, lon: comune.lon } : null;
  const notes = useMemo(() => Object.fromEntries(placeNotes.map((n) => [n.id, n])), [placeNotes]);
  const wanted = level === 'all' ? ['nido', 'infanzia'] : [level];
  const odCodes = (data?.regions ? data.regions.map((r) => r.code) : [data?.region?.code || kid.region]).filter(Boolean).join();
  useEffect(() => {
    if (!odCodes) return undefined;
    let alive = true;
    Promise.all(odCodes.split(',').map((c) => loadOpenday(c).catch(() => null))).then((fs) => alive && setOd(fs.some(Boolean) ? mergeOpenday(fs) : null));
    return () => { alive = false; };
  }, [odCodes]);
  const baseList = useMemo(() => (data ? listPlaces(data, { levels: wanted, gestione: gestione || undefined, istat: scope === 'comune' ? scopeIstat : undefined, text, origin }) : []),
    [data, level, gestione, scope, text, origin?.lat, origin?.lon, scopeIstat]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => (onlyOd && od ? baseList.filter((p) => nextOpenDate(od.items[p.id], today)) : baseList), [baseList, onlyOd, od, today]);
  useEffect(() => { setShown(PAGE); }, [level, gestione, scope, text, mode, onlyOd]);
  const mapAll = useMemo(() => list.filter(hasOwnPos), [list]);
  const mapPos = pos;

  if (!kid.istat || !kid.region) return <p className="small muted">{s.scNoComune}</p>;
  if (err) return <p className="small error" role="alert">{s.scError}</p>;
  if (!data) return <p className="small muted" role="status">{s.scLoading}</p>;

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
          <button type="button" className={`btn small ${mode === 'comune' ? 'primary' : ''}`} aria-pressed={mode === 'comune'} onClick={() => o.setMode('comune')}>{s.scFromComune(kid.comune || comune?.name || '')}</button>
          <button type="button" className={`btn small ${mode === 'gps' ? 'primary' : ''}`} aria-pressed={mode === 'gps'} data-testid="sc-me-btn" onClick={o.useMe}>📍 {o.gps ? (mode === 'gps' && here ? s.scFromMeNear(here.name) : s.scFromMe) : s.scUseMe}</button>
          <button type="button" className={`btn small ${mode === 'addr' ? 'primary' : ''}`} aria-pressed={mode === 'addr'} aria-expanded={showAddr} data-testid="sc-addr-btn" onClick={() => (o.addr && !showAddr ? (o.setMode('addr'), setShowAddr(true)) : setShowAddr((x) => !x))}>🏠 {mode === 'addr' && o.addr ? m.fromAddrSet(o.addr.label.slice(0, 40)) : m.fromAddr}</button>
        </div>
        <p className="small muted">{s.scUseMeWhy}</p>
        {showAddr && <AddressSearch lang={lang} m={m} onPick={(r) => { o.pickAddr(r); setShowAddr(false); }} />}
        {geoMsg && <p className="small" role="status">{geoMsg}</p>}
        {mode === 'gps' && pos && Number.isFinite(pos.acc) && <p className={`small ${pos.acc > 2000 ? 'note' : 'muted'}`} role="status">{s.scAccuracy(Math.round(pos.acc), pos.acc > 2000)}</p>}
      </div>

      <p className="note care sc-warn" style={{ margin: '12px 0' }}><span className="small">{s.scApprox}</span></p>

      <div className="sc-filters">
        {sel(s.scLevel, level, setLevel, [['all', s.scLevels.all], ['nido', s.scLevels.nido], ['infanzia', s.scLevels.infanzia]])}
        {enr.reason !== 'unknown' && <p className="small muted sc-enr">{s.scEnroll(enr.year, enr.reason)}</p>}
        {sel(s.scGest, gestione, setGestione, [['', s.scGests.all], ['pubblica', s.scGests.pubblica], ['paritaria', s.scGests.paritaria], ['privata', s.scGests.privata]])}
        <p className="small muted">{s.scGestHint}</p>
        {sel(s.scScope, scope, setScope, [['all', data?.regions ? s.scScopeNear : s.scScopeAll], ['comune', s.scScopeOne(scopeName || comune?.name || '')]])}
        {od && <label className="pl-cmp"><input type="checkbox" checked={onlyOd} onChange={(e) => setOnlyOd(e.target.checked)} data-testid="od-filter" /> {s.odFilter}</label>}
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
        <button type="button" className={`btn small ${view === 'map' ? 'primary' : ''}`} aria-pressed={view === 'map'} data-testid="sc-map-btn" onClick={() => { setView('map'); o.autoLocate(); }}>🗺️ {s.scMapView}</button>
      </div>
      <p className="small muted">{s.scMapPriv}</p>
      {view === 'map' && (
        <div className="sc-mapbox">
          <Suspense fallback={<p className="small muted" role="status">{s.scMapLoading}</p>}>
            <MapGuard s={s}>
              {mapAll.length || mapPos ? <SchoolMap places={mapAll} pos={mapPos} center={origin} s={s} lang={lang} onOpen={openFromMap} /> : <p className="small muted">{s.scMapNone}</p>}
            </MapGuard>
          </Suspense>
          <MapLegend items={[['nido', s.scLegNido], ['infanzia', s.scLegInf]]} me={mapPos ? (mode === 'addr' ? pos.label : s.scLegMe) : null} />
          {list.length - mapAll.length > 0 && <p className="small muted">{s.scMapOff(list.length - mapAll.length)}</p>}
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
                    {od && nextOpenDate(od.items[p.id], today) && <span className="chip care" data-testid="od-chip">📅 {s.odChip(fmt(nextOpenDate(od.items[p.id], today), lang))}</span>}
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
              {isOpen && <Card p={p} lang={lang} s={s} sources={sources} note={notes[noteId(p.id)]} setNotes={setNote(p)} comuneSite={safeUrl(comune?.site)} od={od} today={today} />}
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
