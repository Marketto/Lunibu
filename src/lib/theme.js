// Aspetto: automatico (segue il telefono) / chiaro / scuro / alto contrasto.
// Preferenza in localStorage (lunibu:theme), NON sincronizzata; applicata come data-theme su <html>.
export const THEME_KEY = 'lunibu:theme';
export const THEMES = ['auto', 'light', 'dark', 'hc'];
export const THEME_COLORS = { light: '#edf0f7', dark: '#14162e', hc: '#000000' };

export function loadTheme() {
  try { const v = localStorage.getItem(THEME_KEY); return THEMES.includes(v) ? v : 'auto'; } catch { return 'auto'; }
}

const mq = (q) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : { matches: false });

/** Tema effettivo: con "auto" segue prefers-contrast e prefers-color-scheme del telefono. */
export function resolveTheme(pref, query = mq) {
  if (pref === 'light' || pref === 'dark' || pref === 'hc') return pref;
  if (query('(prefers-contrast: more)').matches) return 'hc';
  return query('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(pref = loadTheme()) {
  if (typeof document === 'undefined') return;
  const eff = resolveTheme(pref);
  const root = document.documentElement;
  root.setAttribute('data-theme', eff);
  root.setAttribute('data-theme-pref', pref);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.removeAttribute('media'); m.setAttribute('content', THEME_COLORS[eff]); });
}

export function saveTheme(pref) {
  try { if (pref === 'auto') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, pref); } catch { /* storage non disponibile */ }
  applyTheme(pref);
}

export function initTheme() {
  applyTheme();
  for (const q of ['(prefers-color-scheme: dark)', '(prefers-contrast: more)']) {
    const m = mq(q);
    m.addEventListener?.('change', () => { if (loadTheme() === 'auto') applyTheme('auto'); });
  }
}
