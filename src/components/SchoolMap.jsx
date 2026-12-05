// Mappa OpenStreetMap di nidi e scuole e dei Luoghi (Leaflet + leaflet.markercluster). Caricata a richiesta (React.lazy) solo quando si tocca «Mappa».
// Marker = L.divIcon con SVG inline (nessuna immagine esterna); popup costruito con textContent (mai innerHTML con dati).
import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import { iconKeyFor, iconSvg, LUNA_MINI_SVG } from '../lib/mapkit.js';
import { MAP_TEXT } from './mapText.js';
import { safeUrl, mapsUrl } from '../lib/schools.js';

const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const schoolDescribe = (p, s, m) => {
  const web = safeUrl(p.web);
  return {
    title: String(p.name || '').replace(/^"|"$/g, ''),
    rows: [
      [m.pType, s.scLevelName[p.level]?.split(' (')[0] || ''],
      p.gestione && [m.pGest, s.scGestName[p.gestione]?.split(' (')[0] || p.gestione],
      (p.address || p.comune) && [m.pAddress, [p.address, p.comune].filter(Boolean).join(', ')],
      p.km != null && [m.pDist, s.scKm(p.km)],
      web && [m.pSite, web.replace(/^https?:\/\//, '').replace(/\/$/, ''), web]
    ].filter(Boolean),
    links: [[m.pMapsOpen, mapsUrl(p)]]
  };
};

const icons = new Map();
const iconFor = (key) => {
  if (!icons.has(key)) icons.set(key, L.divIcon({ className: 'map-pin', html: iconSvg(key, 30), iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] }));
  return icons.get(key);
};
const lunaIcon = L.divIcon({ className: 'map-luna', html: `<span class="map-luna-in">${LUNA_MINI_SVG}</span>`, iconSize: [36, 36], iconAnchor: [18, 18] });

function popupDom(p, d, s, m, openRef) {
  const box = document.createElement('div');
  box.className = 'map-pop';
  const h = document.createElement('strong'); h.textContent = d.title || m.pNoName; box.appendChild(h);
  for (const [label, text, href] of d.rows || []) {
    if (!text) continue;
    const row = document.createElement('div');
    const b = document.createElement('span'); b.className = 'muted'; b.textContent = `${label}: `; row.appendChild(b);
    if (href && safeUrl(href)) {
      const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noreferrer noopener'; a.textContent = text; row.appendChild(a);
    } else row.appendChild(document.createTextNode(text));
    box.appendChild(row);
  }
  const act = document.createElement('div'); act.className = 'map-pop-act';
  for (const [label, href] of d.links || []) {
    if (!safeUrl(href)) continue;
    const a = document.createElement('a'); a.className = 'btn small'; a.href = href; a.target = '_blank'; a.rel = 'noreferrer noopener'; a.textContent = `🗺️ ${label}`; act.appendChild(a);
  }
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'btn small'; btn.textContent = s.scMapOpen;
  btn.addEventListener('click', () => openRef.current(p.id));
  act.appendChild(btn);
  box.appendChild(act);
  return box;
}

/** places: [{id, lat, lon, …}]; pos: {lat, lon, acc?, label?} (posizione GPS o punto dell'indirizzo); center: {lat, lon} di ripiego (comune del bimbo). */
export default function SchoolMap({ places, pos, center, s, lang = 'it', onOpen, describe = schoolDescribe }) {
  const ref = useRef(null);
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  const m = MAP_TEXT[lang] || MAP_TEXT.it;

  useEffect(() => {
    const map = L.map(ref.current, { zoomControl: true, attributionControl: true });
    L.tileLayer(TILES, { maxZoom: 19, attribution: '© OpenStreetMap contributors', updateWhenIdle: true, keepBuffer: 0 }).addTo(map);
    const group = new MarkerClusterGroup({
      chunkedLoading: true, disableClusteringAtZoom: 17, showCoverageOnHover: false, maxClusterRadius: 50,
      clusterLabel: (c) => `${m.clusterAria}: ${c.getChildCount()}`,
      iconCreateFunction: (c) => {
        const n = c.getChildCount();
        const cls = n < 10 ? 's' : n < 100 ? 'm' : 'l';
        const size = cls === 's' ? 34 : cls === 'm' ? 40 : 46;
        return L.divIcon({ className: `lg-cluster lg-cluster-${cls}`, html: `<span>${n}</span>`, iconSize: [size, size] });
      }
    });
    const pts = [];
    const markers = [];
    for (const p of places) {
      const ll = [p.lat, p.lon];
      pts.push(ll);
      const d0 = describe(p, s, m);
      const mk = L.marker(ll, { icon: iconFor(iconKeyFor(p)), title: d0.title || m.pNoName, alt: d0.title || m.pNoName, keyboard: true });
      mk.bindPopup(() => popupDom(p, describe(p, s, m), s, m, openRef), { maxWidth: 270, minWidth: 190 });
      markers.push(mk);
    }
    group.addLayers(markers);
    map.addLayer(group);
    if (pos && Number.isFinite(pos.lat)) {
      const ll = [pos.lat, pos.lon];
      if (Number.isFinite(pos.acc)) L.circle(ll, { radius: pos.acc, color: '#0f766e', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(map);
      const me = L.marker(ll, { icon: lunaIcon, zIndexOffset: 2000, title: pos.label || s.scLegMe, alt: pos.label || s.scLegMe }).addTo(map);
      const tip = document.createElement('span'); tip.textContent = pos.label || s.scLegMe;
      me.bindTooltip(tip);
      map.setView(ll, 14);
    } else if (center && Number.isFinite(center.lat)) map.setView([center.lat, center.lon], 13);
    else if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [24, 24], maxZoom: 16 });
    else map.setView([42.5, 12.5], 5);
    return () => map.remove();
  }, [places, pos?.lat, pos?.lon, pos?.acc, pos?.label, center?.lat, center?.lon, s, lang, describe]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={ref} className="sc-map" role="region" aria-label={s.scMapAria} />;
}
