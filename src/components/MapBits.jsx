// Parti condivise dalle mappe di Luoghi e Nidi/scuole: origine (comune | posizione | indirizzo), ricerca indirizzi, legenda.
// Leaflet resta nel chunk lazy di SchoolMap.jsx: qui solo React e funzioni pure (src/lib/mapkit.js).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { iconSvg, LUNA_MINI_SVG, nominatimUrl, parseNominatim, waitMs, MIN_GAP_MS } from '../lib/mapkit.js';

/** Stato dell'origine: 'comune' | 'gps' | 'addr'. pos = punto dell'origine attiva (null con il comune). */
export function useOrigin(s, m) {
  const [mode, setMode] = useState('comune');
  const [gps, setGps] = useState(null);
  const [addr, setAddr] = useState(null);
  const [geoMsg, setGeoMsg] = useState('');
  const asked = useRef(false);
  const pos = mode === 'gps' ? gps : mode === 'addr' ? addr : null;

  const locate = useCallback((auto) => {
    if (!navigator.geolocation) { setGeoMsg(auto ? m.geoFail : s.scUnsupported); return; }
    setGeoMsg(auto ? m.geoAsk : s.scLocating);
    navigator.geolocation.getCurrentPosition(
      (g) => { setGps({ lat: g.coords.latitude, lon: g.coords.longitude, acc: g.coords.accuracy }); setMode('gps'); setGeoMsg(''); },
      () => { if (!auto) setMode('comune'); setGeoMsg(auto ? m.geoFail : s.scDenied); },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
  }, [s, m]);

  return {
    mode, setMode, pos, gps, addr, geoMsg,
    useMe: () => locate(false),
    // Alla prima apertura della mappa: se non c'è già una posizione né un indirizzo, la chiede una volta sola.
    autoLocate: () => { if (asked.current || gps || addr) return; asked.current = true; locate(true); },
    pickAddr: (pt) => { setAddr({ lat: pt.lat, lon: pt.lon, label: pt.short || pt.label }); setMode('addr'); setGeoMsg(''); }
  };
}

/** Campo indirizzo + «Cerca»: nessun completamento mentre si scrive (policy Nominatim), 1 richiesta/s. */
export function AddressSearch({ lang, m, onPick }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [msg, setMsg] = useState('');
  const last = useRef(null);
  const timer = useRef(0);
  const abort = useRef(null);
  useEffect(() => () => { clearTimeout(timer.current); abort.current?.abort(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (busy || waitMs(last.current, Date.now()) > 0) return;
    const url = nominatimUrl(q);
    if (!url) { setMsg(m.addrShort); setRes(null); return; }
    setBusy(true); setMsg(''); setRes(null);
    last.current = Date.now();
    const ac = new AbortController();
    abort.current = ac;
    const to = setTimeout(() => ac.abort(), 12000);
    try {
      const r = await fetch(url, { headers: { 'Accept-Language': lang }, signal: ac.signal });
      if (!r.ok) throw new Error(String(r.status));
      const list = parseNominatim(await r.json());
      setRes(list);
      if (!list.length) setMsg(m.addrNone);
    } catch { setMsg(m.addrErr); } finally {
      clearTimeout(to);
      last.current = Date.now();
      timer.current = setTimeout(() => setBusy(false), MIN_GAP_MS);
    }
  };

  return (
    <form className="addr-form" onSubmit={submit} data-testid="addr-form">
      <div className="addr-row">
        <label className="field"><span>{m.addrLabel}</span>
          <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder={m.addrHint} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" data-testid="addr-input" /></label>
        <button type="submit" className="btn small primary" disabled={busy} data-testid="addr-go">{busy ? m.addrSearching : m.addrSearch}</button>
      </div>
      <p className="small muted">{m.addrPriv}</p>
      {msg && <p className="small" role="status">{msg}</p>}
      {res && res.length > 0 && (
        <div role="group" aria-label={m.addrPick}>
          <p className="small"><strong>{m.addrPick}</strong></p>
          <ul className="addr-list">
            {res.map((r) => <li key={r.id}><button type="button" className="btn small" onClick={() => { onPick(r); setRes(null); }}>{r.label}</button></li>)}
          </ul>
        </div>
      )}
      <p className="small muted">{m.addrAttr}</p>
    </form>
  );
}

// SVG statici di mapkit.js (nessun dato dell'utente): stessa grafica dei marker.
export const MapIcon = ({ k, size = 22 }) => <span className="map-ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg(k, size) }} />;
export const LunaIcon = () => <span className="map-ico map-luna-leg" aria-hidden="true" dangerouslySetInnerHTML={{ __html: LUNA_MINI_SVG }} />;

/** Legenda: items = [[chiaveIcona, etichetta]], me = etichetta della posizione (opzionale). */
export function MapLegend({ items, me }) {
  return (
    <ul className="sc-legend small map-legend">
      {items.map(([k, label]) => <li key={k}><MapIcon k={k} /> {label}</li>)}
      {me && <li><LunaIcon /> {me}</li>}
    </ul>
  );
}
