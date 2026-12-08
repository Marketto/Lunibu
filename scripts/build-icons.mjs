// Genera le icone PWA con la mascotte Luna (variante A): npm run icons
// SVG -> PNG via Playwright (già tra le devDependencies).
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/npm-tools/node_modules/playwright')); }

const DEFS = `<defs>
<radialGradient id="bg" cx="50%" cy="28%" r="80%"><stop offset="0" stop-color="#5a62aa"/><stop offset=".55" stop-color="#363c74"/><stop offset="1" stop-color="#23284f"/></radialGradient>
<radialGradient id="glow"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".2"/><stop offset="1" stop-color="#fff2c4" stop-opacity="0"/></radialGradient>
<radialGradient id="body" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#fff6d8"/><stop offset=".55" stop-color="#f9dc93"/><stop offset="1" stop-color="#e4b45a"/></radialGradient>
<radialGradient id="rim" cx="70%" cy="75%" r="60%"><stop offset=".6" stop-color="#e4b45a" stop-opacity="0"/><stop offset="1" stop-color="#c88f3a" stop-opacity=".55"/></radialGradient>
<radialGradient id="blush"><stop offset="0" stop-color="#f59ab0"/><stop offset="1" stop-color="#f59ab0" stop-opacity="0"/></radialGradient>
<linearGradient id="cap" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9c2f5"/><stop offset="1" stop-color="#8f86d6"/></linearGradient>
<radialGradient id="star" cx="40%" cy="35%"><stop offset="0" stop-color="#fffbe8"/><stop offset="1" stop-color="#f5c95c"/></radialGradient>
</defs>`;
const B = 'M96 22a62 62 0 1 0 34 104A50 50 0 0 1 96 22z';
const LUNA = `<path d="${B}" fill="url(#body)" stroke="#d9a548" stroke-width="2"/><path d="${B}" fill="url(#rim)"/>
<ellipse cx="46" cy="58" rx="9" ry="14" fill="#fff" opacity=".55" transform="rotate(30 46 58)"/>
<path d="M44 40c6-22 34-30 52-18 6 4 2 10-4 10-14-2-30 4-36 14z" fill="url(#cap)" stroke="#7d74c7" stroke-width="1.5"/>
<path d="M92 26c10 4 18 14 20 26" stroke="#7d74c7" stroke-width="2.5" fill="none" stroke-linecap="round"/>
<path transform="translate(113 56) scale(.9)" d="M0-10 2.9-3.1 10.3-3.1 4.3 1.6 6.6 9 0 4.6-6.6 9-4.3 1.6-10.3-3.1-2.9-3.1Z" fill="url(#star)" stroke="#e0ad45" stroke-width="1.2" stroke-linejoin="round"/>
<ellipse cx="50" cy="96" rx="7" ry="4.2" fill="url(#blush)" opacity=".85"/><ellipse cx="86" cy="96" rx="7" ry="4.2" fill="url(#blush)" opacity=".85"/>
<g fill="#2e2f57"><ellipse cx="56" cy="84" rx="5.2" ry="6.5"/><ellipse cx="80" cy="84" rx="5.2" ry="6.5"/></g>
<g fill="#fff"><circle cx="57.8" cy="81.6" r="2.2"/><circle cx="54.4" cy="86.2" r="1"/><circle cx="81.8" cy="81.6" r="2.2"/><circle cx="78.4" cy="86.2" r="1"/></g>
<path d="M62 98q6 6 12 0" stroke="#2e2f57" stroke-width="2.4" fill="none" stroke-linecap="round"/>`;
const STARS = `<g fill="#fff6d6"><circle cx="110" cy="120" r="4"/><circle cx="400" cy="110" r="5"/><circle cx="420" cy="300" r="4"/><circle cx="96" cy="400" r="3.5"/><circle cx="360" cy="430" r="3"/></g>`;

// scale: dimensione della luna in px su 512 (la falce occupa circa 112x112 su 160 -> centro ~ (74,76))
const svg = (scale, { rx = 0, stars = true } = {}) => {
  const s = scale / 160;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${DEFS}
<rect width="512" height="512" rx="${rx}" fill="url(#bg)"/>
<circle cx="256" cy="256" r="190" fill="url(#glow)"/>${stars ? STARS : ''}
<g transform="translate(${256 - 74 * s} ${262 - 76 * s}) scale(${s})">${LUNA}</g></svg>`;
};

const out = new URL('../public/icons/', import.meta.url).pathname;
const files = {
  'icon.svg': svg(430, { rx: 112 }),           // "any": arrotondata
  'maskable.svg': svg(340),                     // full-bleed, luna entro il 80% centrale (area sicura)
  'apple.svg': svg(430)                         // full-bleed, iOS arrotonda da sé
};
// Icona disegnata con app-forge (R04, proposte del 2026-12-08, modello Ottoteca): se c'è, questo script non la tocca.
if (fs.readFileSync(out + 'icon.svg', 'utf8').includes('data-app-forge=')) {
  console.log('icone di app-forge: non rigenerate (per rifarle: proposte in app-forge, skill mascotte-e-icone)');
  process.exit(0);
}
for (const [n, c] of Object.entries(files)) fs.writeFileSync(out + n, c);

const png = [['icon.svg', 'icon-512.png', 512], ['icon.svg', 'icon-192.png', 192], ['icon.svg', 'favicon-64.png', 64],
  ['maskable.svg', 'maskable-512.png', 512], ['apple.svg', 'apple-touch-icon.png', 180]];
const br = await chromium.launch();
const pg = await br.newPage();
for (const [src, dst, px] of png) {
  await pg.setViewportSize({ width: px, height: px });
  await pg.setContent(`<body style="margin:0;background:transparent"><img src="data:image/svg+xml;base64,${Buffer.from(files[src]).toString('base64')}" width="${px}" height="${px}" style="display:block"></body>`);
  await pg.screenshot({ path: out + dst, omitBackground: true });
}
await br.close();
fs.unlinkSync(out + 'apple.svg');
console.log('icone generate');
