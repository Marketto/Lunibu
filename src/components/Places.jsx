// «Luoghi»: parchi giochi, sport e cultura vicino a te, da OpenStreetMap (© contributors, ODbL). Elenco dal più vicino con
// filtri (categoria, ambito, testo, età del bimbo), mappa a richiesta e note private (placeNotes, sincronizzate).
// Dati statici generati in build (scripts/places/luoghi.mjs): nessun servizio esterno, salvo la mappa quando la apri.
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { loadIndex, loadRegion, loadShapes, loadLuoghi, regionsNear, nearestComune, comuneAt } from '../lib/places.js';
import { safeUrl, noteId } from '../lib/schools.js';
import { CATS, noteKey, kidYears, hasAge, listLuoghi, luogoMapsUrl } from '../lib/luoghi.js';
import { LUOGHI_KINDS } from '../lib/mapkit.js';
import { MAP_TEXT } from './mapText.js';
import { useOrigin, AddressSearch, MapLegend } from './MapBits.jsx';
import { BIRTH_TEXT } from './birthText.js';
import { PLACES_TEXT } from './placesText.js';
import NoteBox from './NoteBox.jsx';
import { LOCALE } from '../lib/i18n.js';

const SchoolMap = lazy(() => import('./SchoolMap.jsx'));
const PAGE = 20;
const OSM_TYPE = { n: 'node', w: 'way', r: 'relation' };
const fmt = (iso, lang) => { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleDateString(LOCALE[lang], { day: 'numeric', month: 'short', year: 'numeric' }); };
const merge = (rs, ls) => ({
  comuni: rs.flatMap((r) => r?.comuni || []), items: ls.flatMap((l) => l?.items || []),
  generated: ls.map((l) => l?.generated).filter(Boolean).sort().pop() || null, missing: !ls.some(Boolean),
});

class MapGuard extends React.Component {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  render() { return this.state.bad ? <p className="small muted" role="alert">{this.props.s.scMapErr}</p> : this.props.children; }
}

const Schools = lazy(() => import('./Schools.jsx'));

/** Sezione «Luoghi»: due schede, nidi e scuole dell'infanzia | parchi, sport e cultura. */
export default function PlacesHub(props) {
  const { lang, kids = [], active = 0, placeNotes = [], setPlaceNotes } = props;
  const p = PLACES_TEXT[lang];
  const kid = kids[Math.max(0, active)];
  const young = !kid || kid.expecting || (kid.birth && monthsSince(kid.birth) < 72);
  const [tab, setTab] = useState(young ? 'scuole' : 'attivita');
  return (
    <div className="places-hub">
      <h1>{p.title}</h1>
      <div className="seg seg-light" role="tablist" aria-label={p.hubLabel}>
        {[['scuole', p.tabSchools], ['attivita', p.tabActivities]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)} data-testid={`pl-tab-${id}`}>{tab === id && <span className="seg-bg" />}<span>{label}</span></button>
        ))}
      </div>
      {tab === 'scuole'
        ? (kid ? <Suspense fallback={<p className="small muted">…</p>}><Schools key={kid.id} kid={kid} lang={lang} placeNotes={placeNotes} setPlaceNotes={setPlaceNotes} /></Suspense>
          : <p className="note small">{p.noKid}</p>)
        : <Places {...props} />}
    </div>
  );
}
const monthsSince = (birth) => { const b = new Date(+birth.slice(0, 4), +birth.slice(5, 7) - 1, +birth.slice(8, 10)); return (Date.now() - b) / (30.4375 * 86400e3); };

function Places({ lang, kids = [], active = 0, placeNotes = [], setPlaceNotes }) {
  const b = BIRTH_TEXT[lang], p = PLACES_TEXT[lang], m = MAP_TEXT[lang];
  const kid = kids[Math.max(0, active)];
  const years = useMemo(() => kidYears(kid, new Date()), [kid?.birth, kid?.expecting]); // eslint-disable-line react-hooks/exhaustive-deps
  const [home, setHome] = useState(null);
  const [near, setNear] = useState(null);
  const [hereIstat, setHereIstat] = useState(null);
  const [sources, setSources] = useState([]);
  const o = useOrigin(b, m); // origine: comune | posizione (GPS) | indirizzo
  const { pos, mode, geoMsg } = o;
  const [showAddr, setShowAddr] = useState(false);
  const [cat, setCat] = useState('all');
  const [scope, setScope] = useState('comune');
  const [text, setText] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState(null);
  const [view, setView] = useState('list');

  useEffect(() => {
    setHome(null);
    if (!kid?.region || !kid?.istat) return undefined;
    let alive = true;
    Promise.all([loadRegion(kid.region).catch(() => null), loadLuoghi(kid.region)]).then(([r, l]) => alive && setHome(merge([r], [l])));
    loadIndex().then((i) => alive && setSources(i.sources || [])).catch(() => {});
    return () => { alive = false; };
  }, [kid?.region, kid?.istat]);

  // Con la posizione: regioni attorno al punto (anche diverse da quella del bimbo).
  useEffect(() => {
    if (!pos) { setNear(null); setHereIstat(null); return undefined; }
    let alive = true;
    loadIndex().then((i) => {
      setSources(i.sources || []);
      const codes = regionsNear(i, pos);
      return Promise.all([
        Promise.all(codes.map((c) => loadRegion(c).catch(() => null))),
        Promise.all(codes.map((c) => loadShapes(c).catch(() => null))),
        Promise.all(codes.map((c) => loadLuoghi(c))),
      ]).then(([rs, shapes, ls]) => {
        if (!alive) return;
        setNear(merge(rs, ls));
        setHereIstat(comuneAt(shapes, pos));
        setScope('comune');
      });
    }).catch(() => { if (alive) setNear({ comuni: [], items: [], generated: null, missing: true }); });
    return () => { alive = false; };
  }, [pos?.lat, pos?.lon]); // eslint-disable-line react-hooks/exhaustive-deps

  const meMode = !!pos;
  const data = meMode ? near : (kid?.istat ? home : null);
  const comuniByIstat = useMemo(() => new Map((data?.comuni || []).map((c) => [c.istat, c])), [data]);
  const here = meMode && data ? (comuniByIstat.get(hereIstat) || nearestComune(data.comuni, pos)) : null;
  const kidComune = kid?.istat && home ? home.comuni.find((c) => c.istat === kid.istat) : null;
  const scopeIstat = meMode ? here?.istat : kid?.istat;
  const scopeName = meMode ? (here?.name || '') : (kid?.comune || kidComune?.name || '');
  const origin = meMode ? pos : kidComune && Number.isFinite(kidComune.lat) ? { lat: kidComune.lat, lon: kidComune.lon } : null;
  const notes = useMemo(() => Object.fromEntries(placeNotes.map((n) => [n.id, n])), [placeNotes]);
  const kindName = (it) => p.kinds[it.kind] || it.kind;
  const nameOf = (it) => it.name || kindName(it);
  const comuneName = useCallback((istat) => comuniByIstat.get(istat)?.name || '', [comuniByIstat]);

  const { list, hiddenByAge } = useMemo(() => (data ? listLuoghi(data.items, {
    cat, istat: scope === 'comune' ? scopeIstat : undefined, text, origin, years, showAll,
    label: (it) => `${it.name || ''} ${p.kinds[it.kind] || ''}`, comuneName,
  }) : { list: [], hiddenByAge: 0 }), [data, cat, scope, scopeIstat, text, origin?.lat, origin?.lon, years, showAll, lang, comuneName]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setShown(PAGE); setOpen(null); }, [cat, scope, text, showAll, mode, kid?.id]);
  const mapS = useMemo(() => ({ ...b, scMapAria: p.mapAria }), [lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const describe = useCallback((it, _s, mm) => {
    const web = safeUrl(it.web);
    const age = [Number.isFinite(it.minAge) && p.ageFrom(it.minAge), Number.isFinite(it.maxAge) && p.ageTo(it.maxAge)].filter(Boolean).join(' · ');
    return {
      title: it.name || p.kinds[it.kind],
      rows: [
        [mm.pType, p.kinds[it.kind] || it.kind],
        it.km != null && [mm.pDist, b.scKm(it.km)],
        age && [mm.pAge, age],
        it.hours && [mm.pHours, it.hours],
        it.wheelchair && [mm.pWheel, p.wheel[it.wheelchair]],
        web && [mm.pSite, web.replace(/^https?:\/\//, '').replace(/\/$/, ''), web]
      ].filter(Boolean),
      links: [[mm.pMapsOpen, luogoMapsUrl(it, comuneName(it.istat))]]
    };
  }, [lang, comuneName]); // eslint-disable-line react-hooks/exhaustive-deps
  const legendKinds = useMemo(() => LUOGHI_KINDS.filter((k) => list.some((it) => it.kind === k)), [list]);

  const setNote = (it) => (v) => {
    const rest = placeNotes.filter((n) => n.id !== noteId(noteKey(it.id)));
    setPlaceNotes(v === 'delete' ? rest : [...rest, v]);
  };
  const openFromMap = (id) => {
    const i = list.findIndex((x) => x.id === id);
    setView('list');
    if (i >= shown) setShown(i + 1);
    setOpen(id);
    setTimeout(() => document.getElementById(`lg-${id}`)?.scrollIntoView({ block: 'start' }), 60);
  };
  const src = sources.find((x) => x.id === 'OSM-LUOGHI');
  const hasKidComune = !!(kid?.istat && kid?.region);
  const ready = meMode ? !!near : hasKidComune && !!home;
  const sel = (label, value, set, opts) => (
    <label className="field narrow"><span>{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
  );
  const ageChips = (it) => (hasAge(it)
    ? <>{Number.isFinite(it.minAge) && <span className="chip">{p.ageFrom(it.minAge)}</span>}{Number.isFinite(it.maxAge) && <span className="chip">{p.ageTo(it.maxAge)}</span>}</>
    : <span className="chip muted">{p.ageNone}</span>);

  return (
    <div className="sc lg">
      <p className="small muted">{p.intro}</p>

      <div className="sc-origin">
        <strong className="small">{b.scFrom}</strong>
        <div className="sc-btns">
          {hasKidComune && <button type="button" className={`btn small ${mode === 'comune' ? 'primary' : ''}`} aria-pressed={mode === 'comune'} onClick={() => o.setMode('comune')}>{b.scFromComune(kid.comune || kidComune?.name || '')}</button>}
          <button type="button" className={`btn small ${mode === 'gps' ? 'primary' : ''}`} aria-pressed={mode === 'gps'} data-testid="lg-me-btn" onClick={o.useMe}>📍 {o.gps ? (mode === 'gps' && here ? b.scFromMeNear(here.name) : b.scFromMe) : b.scUseMe}</button>
          <button type="button" className={`btn small ${mode === 'addr' ? 'primary' : ''}`} aria-pressed={mode === 'addr'} aria-expanded={showAddr} data-testid="lg-addr-btn" onClick={() => (o.addr && !showAddr ? (o.setMode('addr'), setShowAddr(true)) : setShowAddr((x) => !x))}>🏠 {mode === 'addr' && o.addr ? m.fromAddrSet(o.addr.label.slice(0, 40)) : m.fromAddr}</button>
        </div>
        <p className="small muted">{b.scUseMeWhy}</p>
        {showAddr && <AddressSearch lang={lang} m={m} onPick={(r) => { o.pickAddr(r); setShowAddr(false); }} />}
        {geoMsg && <p className="small" role="status">{geoMsg}</p>}
        {mode === 'gps' && Number.isFinite(pos?.acc) && <p className={`small ${pos.acc > 2000 ? 'note' : 'muted'}`} role="status">{b.scAccuracy(Math.round(pos.acc), pos.acc > 2000)}</p>}
      </div>

      {!meMode && !hasKidComune && <p className="note care" style={{ margin: '12px 0' }} role="status"><span className="small">{p.noOrigin}</span></p>}
      {(meMode || hasKidComune) && !ready && <p className="small muted" role="status">{p.loading}</p>}

      {ready && (
        <>
          {data.missing && <p className="note care" style={{ margin: '12px 0' }} role="status"><span className="small">{p.missing}</span></p>}
          <div className="sc-filters">
            {sel(p.cat, cat, setCat, ['all', ...CATS].map((k) => [k, p.cats[k]]))}
            {sel(b.scScope, scope, setScope, [['comune', b.scScopeOne(scopeName)], ['all', meMode ? b.scScopeNear : b.scScopeAll]])}
            <label className="field"><span>{p.text}</span><input type="search" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" /></label>
          </div>
          {years != null && (
            <div className="lg-age">
              <label className="pn-visit"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> {p.ageSwitch}</label>
              {!showAll && hiddenByAge > 0 && <p className="small muted" role="status">{p.ageHidden(hiddenByAge)}</p>}
            </div>
          )}

          <div className="sc-btns" role="group" aria-label={`${b.scListView} / ${b.scMapView}`} style={{ marginTop: 12 }}>
            <button type="button" className={`btn small ${view === 'list' ? 'primary' : ''}`} aria-pressed={view === 'list'} onClick={() => setView('list')}>{b.scListView}</button>
            <button type="button" className={`btn small ${view === 'map' ? 'primary' : ''}`} aria-pressed={view === 'map'} data-testid="lg-map-btn" onClick={() => { setView('map'); o.autoLocate(); }}>🗺️ {b.scMapView}</button>
          </div>
          <p className="small muted">{b.scMapPriv}</p>
          {view === 'map' && (
            <div className="sc-mapbox">
              <Suspense fallback={<p className="small muted" role="status">{b.scMapLoading}</p>}>
                <MapGuard s={b}>
                  {list.length || meMode ? <SchoolMap places={list} pos={meMode ? pos : null} center={origin} s={mapS} lang={lang} onOpen={openFromMap} describe={describe} /> : <p className="small muted">{p.none}</p>}
                </MapGuard>
              </Suspense>
              <MapLegend items={legendKinds.map((k) => [k, p.kinds[k]])} me={meMode ? (mode === 'addr' ? pos.label : b.scLegMe) : null} />
            </div>
          )}

          <p className="small muted" role="status">{p.count(Math.min(shown, list.length), list.length)}</p>
          {!list.length && !data.missing && <p className="small muted">{p.none}</p>}
          <ul className="pl-list">
            {list.slice(0, shown).map((it) => {
              const isOpen = open === it.id;
              const note = notes[noteId(noteKey(it.id))];
              const web = safeUrl(it.web);
              const cn = comuneName(it.istat);
              return (
                <li key={it.id} id={`lg-${it.id}`} className="pl-item">
                  <div className="pl-head">
                    <div className="pl-name">
                      <strong>{nameOf(it)}</strong>
                      <span className="small muted">{[cn, it.km != null ? b.scKm(it.km) : null].filter(Boolean).join(' · ')}</span>
                      <span className="pl-chips">
                        <span className="chip"><i className={`dot ${it.cat}`} /> {kindName(it)}</span>
                        {ageChips(it)}
                        {it.wheelchair && <span className="chip muted">{p.wheel[it.wheelchair]}</span>}
                        {note && <span className="chip care">✎ {b.scMine}</span>}
                      </span>
                    </div>
                    <div className="pl-act">
                      <button type="button" className="btn small" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : it.id)}>{isOpen ? b.scHide : b.scDetails}</button>
                    </div>
                  </div>
                  {isOpen && (
                    <div className="pl-card">
                      <dl className="pl-fields">
                        {it.hours && <div className="pl-f"><dt>{p.hours}</dt><dd>{it.hours}</dd></div>}
                        {web && <div className="pl-f"><dt>{p.web}</dt><dd><a href={web} target="_blank" rel="noreferrer noopener">{web.replace(/^https?:\/\//, '')}</a></dd></div>}
                      </dl>
                      <p className="pl-links">
                        {web && <a className="btn small" href={web} target="_blank" rel="noreferrer noopener">{p.web}</a>}
                        <a className="btn small" href={luogoMapsUrl(it, cn)} target="_blank" rel="noreferrer noopener">🗺️ {p.mapsOpen}</a>
                        <a className="btn small" href={`https://www.openstreetmap.org/${OSM_TYPE[it.id[0]]}/${it.id.slice(1)}`} target="_blank" rel="noreferrer noopener">{p.osmView}</a>
                      </p>
                      <p className="small muted">{p.mapsNote}</p>
                      <NoteBox key={it.id} place={{ id: noteKey(it.id) }} note={note} setNotes={setNote(it)} s={b} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {list.length > shown && <button type="button" className="btn block" onClick={() => setShown((n) => n + PAGE)}>{b.scMore}</button>}
          <p className="small muted lg-src">
            {p.data}: <a href={src?.url || 'https://www.openstreetmap.org/copyright'} target="_blank" rel="noreferrer noopener">{p.copyright}</a>{data.generated ? ` · ${p.generated(fmt(data.generated, lang))}` : ''}
          </p>
        </>
      )}
      <p className="small muted">{p.disclaimer}</p>
    </div>
  );
}
