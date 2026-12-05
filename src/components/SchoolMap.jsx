// Mappa OpenStreetMap di nidi e scuole, e dei Luoghi (Leaflet; colorOf/describe personalizzabili). Caricata a richiesta (React.lazy) solo quando si tocca «Mappa».
// Solo strutture con posizione propria; marker = circleMarker (nessuna immagine esterna).
import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export const MAX_MARKERS = 300;
const COLORS = { nido: '#c2410c', infanzia: '#1d4ed8' };
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const schoolColor = (p) => COLORS[p.level] || '#555';
const schoolDescribe = (p, s) => ({
  title: String(p.name || '').replace(/^"|"$/g, ''),
  lines: [s.scLevelName[p.level]?.split(' (')[0] || '', (p.address || p.comune) ? [p.address, p.comune].filter(Boolean).join(', ') : '', p.km != null ? s.scKm(p.km) : ''],
});

export default function SchoolMap({ places, pos, s, onOpen, colorOf = schoolColor, describe = schoolDescribe }) {
  const ref = useRef(null);
  const openRef = useRef(onOpen);
  openRef.current = onOpen;

  useEffect(() => {
    const map = L.map(ref.current, { zoomControl: true, attributionControl: true });
    L.tileLayer(TILES, { maxZoom: 19, attribution: '© OpenStreetMap contributors', updateWhenIdle: true, keepBuffer: 0 }).addTo(map);
    const pts = [];
    for (const p of places) {
      const ll = [p.lat, p.lon];
      pts.push(ll);
      const m = L.circleMarker(ll, { radius: 6, color: '#fff', weight: 1.5, fillColor: colorOf(p), fillOpacity: 0.95 }).addTo(map);
      const box = document.createElement('div');
      const d = describe(p, s);
      const b = document.createElement('strong'); b.textContent = d.title; box.appendChild(b);
      for (const t of d.lines) if (t) { const x = document.createElement('div'); x.textContent = t; box.appendChild(x); }
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn small'; btn.textContent = s.scMapOpen;
      btn.addEventListener('click', () => openRef.current(p.id));
      box.appendChild(btn);
      m.bindPopup(box);
    }
    if (pos && Number.isFinite(pos.lat)) {
      const ll = [pos.lat, pos.lon];
      if (Number.isFinite(pos.acc)) L.circle(ll, { radius: pos.acc, color: '#0f766e', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(map);
      L.circleMarker(ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#0f766e', fillOpacity: 1 }).addTo(map).bindTooltip(s.scLegMe);
      pts.push(ll);
    }
    if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [24, 24], maxZoom: 16 });
    else map.setView([42.5, 12.5], 5);
    return () => map.remove();
  }, [places, pos?.lat, pos?.lon, pos?.acc, s, colorOf, describe]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={ref} className="sc-map" role="region" aria-label={s.scMapAria} />;
}
