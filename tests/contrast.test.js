import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { STRINGS } from '../src/lib/i18n.js';
import { resolveTheme, THEMES, THEME_COLORS } from '../src/lib/theme.js';

const css = fs.readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const block = (sel) => {
  const m = css.match(new RegExp(`${sel.replace(/[[\]'.]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`blocco ${sel} mancante`);
  return Object.fromEntries([...m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
};
const base = block(':root');
const THEME_VARS = {
  light: base,
  dark: { ...base, ...block(":root[data-theme='dark']") },
  hc: { ...base, ...block(":root[data-theme='hc']") },
};

const hex = (h) => { const v = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)); };
const parse = (s, bg) => {
  if (s.startsWith('#')) return hex(s);
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`colore non gestito: ${s}`);
  const [r, g, b, a = 1] = m[1].split(',').map(Number);
  return [r, g, b].map((c, i) => Math.round(c * a + bg[i] * (1 - a)));
};
const lin = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// coppie [testo, sfondo] usate dall'interfaccia
const PAIRS = [
  ['--ink', '--mist'], ['--ink', '--paper'], ['--ink-soft', '--mist'], ['--ink-soft', '--paper'],
  ['--link', '--mist'], ['--link', '--paper'], ['--link', '--info-bg'],
  ['--on-ink', '--ink'], ['--on-accent', '--accent'], ['--ink', '--lav'],
  ['--care-ink', '--care-bg'], ['--urg-ink', '--urg-bg'], ['--ok-ink', '--ok-bg'], ['--blue-ink', '--blue-bg'],
  ['--ink', '--info-bg'], ['--ink', '--nav-bg'], ['--ink', '--mist-2'],
];
const MIN = { light: 4.5, dark: 4.5, hc: 7 };

describe('contrasto dei temi (WCAG)', () => {
  for (const [theme, v] of Object.entries(THEME_VARS)) {
    for (const [fg, bg] of PAIRS) {
      it(`${theme}: ${fg} su ${bg} >= ${MIN[theme]}:1`, () => {
        const b = parse(v[bg], parse(v['--mist'], [0, 0, 0]));
        expect(ratio(parse(v[fg], b), b), `${fg} ${v[fg]} su ${bg} ${v[bg]}`).toBeGreaterThanOrEqual(MIN[theme]);
      });
    }
    it(`${theme}: focus ring e bordi controlli (lav-d) >= 3:1`, () => {
      const m = parse(v['--mist'], [0, 0, 0]);
      expect(ratio(parse(v['--lav-d'], m), m)).toBeGreaterThanOrEqual(3); // focus ring / bordo controlli
    });
  }
  it('alto contrasto: bordi bianchi pieni', () => {
    expect(THEME_VARS.hc['--line']).toBe('#ffffff');
    expect(THEME_VARS.hc['--paper']).toBe('#000000');
  });
});

// Simulazione daltonismo (matrici di Machado et al. 2009, gravità 1.0): gli stati restano distinguibili per luminosità
// e, soprattutto, non dipendono solo dal colore (simboli CSS e testo).
const CVD = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
const sim = (m, rgb) => {
  const l = rgb.map(lin);
  return m.map((row) => { const y = row[0] * l[0] + row[1] * l[1] + row[2] * l[2]; const c = Math.min(1, Math.max(0, y)); return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)); });
};
describe('daltonismo', () => {
  for (const [theme, v] of Object.entries(THEME_VARS)) {
    for (const [name, m] of Object.entries(CVD)) {
      for (const [fg, bg] of [['--care-ink', '--care-bg'], ['--urg-ink', '--urg-bg'], ['--ok-ink', '--ok-bg']]) {
        it(`${theme}/${name}: ${fg} leggibile`, () => {
          const b = parse(v[bg], parse(v['--mist'], [0, 0, 0]));
          expect(ratio(sim(m, parse(v[fg], b)), sim(m, b))).toBeGreaterThanOrEqual(MIN[theme]);
        });
      }
    }
  }
  it('gli stati hanno un simbolo oltre al colore', () => {
    for (const sel of ['.fever-result h4::before', '.fever-result.amber h4::before', '.fever-result.red h4::before', '.vx-chip.fatta::before',
      '.vx-chip.in-finestra::before', '.vx-chip.scaduta::before', '.ms-chip.done::before', '.src-off::before', '.src-mine::before', '.dose-check.stop::before']) {
      expect(css.includes(sel + ' { content:'), sel).toBe(true);
    }
  });
});

describe('selezione tema', () => {
  const q = (dark, more) => (s) => ({ matches: s.includes('contrast') ? more : dark });
  it('auto segue il telefono, le scelte esplicite no', () => {
    expect(resolveTheme('auto', q(false, false))).toBe('light');
    expect(resolveTheme('auto', q(true, false))).toBe('dark');
    expect(resolveTheme('auto', q(true, true))).toBe('hc');
    expect(resolveTheme('light', q(true, true))).toBe('light');
    expect(resolveTheme('hc', q(false, false))).toBe('hc');
  });
  it('theme-color per ogni tema e testi IT/RU/EN', () => {
    expect(Object.keys(THEME_COLORS)).toEqual(['light', 'dark', 'hc']);
    expect(THEMES).toEqual(['auto', 'light', 'dark', 'hc']);
    for (const l of ['it', 'ru', 'en']) for (const k of ['appearance', 'themeAuto', 'themeLight', 'themeDark', 'themeHc', 'themeHint']) expect(STRINGS[l][k], `${l}.${k}`).toBeTruthy();
  });
});
