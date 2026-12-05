// Prova di fumo nel browser: apre ogni sezione dell'app (IT/RU/EN) dalla build in dist/, salva gli screenshot in
// shots/ e fallisce se compaiono errori JavaScript. Uso: npm run build && npm run test:e2e
// Richiede Chromium (playwright: `npx playwright install chromium`, oppure CHROME_PATH).
import { preview } from 'vite';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
function loadPlaywright() {
  for (const m of ['playwright', 'playwright-core', '/opt/npm-tools/node_modules/playwright']) {
    try { return require(m); } catch { /* prossimo */ }
  }
  throw new Error('playwright non trovato: npm i, poi npx playwright install chromium');
}
if (!existsSync(join(root, 'dist/index.html'))) { console.error('Manca dist/: esegui prima npm run build'); process.exit(1); }

const { chromium } = loadPlaywright();
const executablePath = process.env.CHROME_PATH || undefined;
const shots = join(root, 'shots');
mkdirSync(shots, { recursive: true });
const PORT = 4183;
const server = await preview({ root, preview: { port: PORT, strictPort: true }, logLevel: 'error' });
const browser = await chromium.launch({ executablePath });
const { TERMS_VERSION } = await import('../src/lib/terms.js');
const { TOUR } = await import('../src/data/tour.js');
const tourIds = TOUR.map((s) => s.id);

// Bimbo di prova di 4 anni con una misura, una temperatura e una medicina: abbastanza per aprire ogni vista.
const birth = new Date(Date.now() - 4.5 * 365.25 * 864e5).toISOString().slice(0, 10);
const day = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
const seed = (lang) => ({
  lang, accepted: true, terms: TERMS_VERSION, activeKid: 0,
  kids: [{ id: 'k1', name: 'Test', birth, sex: 'f', country: 'IT', region: '12', istat: '058091', comune: 'Roma' }, { id: 'k2', name: 'Attesa', birth: '', expecting: true }],
  growth: [{ id: 'g1', kidId: 'k1', date: day, weight: 16, height: 103 }],
  temps: [{ id: 't1', kidId: 'k1', at: `${day}T10:00`, value: 37.8, site: 'ascella' }],
  meds: [], medPlans: [], milestones: []
});

const errors = [];
try {
  for (const lang of ['it', 'ru', 'en']) {
    // posizione simulata a Roma: la mappa si centra lì e mostra Luna (nessuna rete Nominatim nei test)
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 41.8902, longitude: 12.4922, accuracy: 30 }, permissions: ['geolocation'] });
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    page.on('pageerror', (e) => errors.push(`[${lang}] ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/openstreetmap\.org/.test(m.location()?.url || '') && !/openstreetmap\.org/.test(m.text())) errors.push(`[${lang}] console: ${m.text()}`); });
    await page.addInitScript(([st, seen]) => {
      localStorage.setItem('lunibu:v1', JSON.stringify(st));
      localStorage.setItem('lunibu:tour', JSON.stringify({ seen }));
    }, [seed(lang), tourIds]);
    await page.goto(`http://localhost:${PORT}/`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: join(shots, `${lang}-home.png`) });
    for (const nav of ['nav-giochi', 'nav-suoni', 'nav-diario', 'nav-luoghi', 'nav-bimbi']) {
      const el = page.locator(`[data-tour="${nav}"]`).first();
      if (!(await el.count())) { errors.push(`[${lang}] manca ${nav}`); continue; }
      await el.click();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: join(shots, `${lang}-${nav}.png`) });
      if (nav === 'nav-luoghi') {
        // Luoghi: senza i file generati (nessuna rete Overpass in build) compare solo il messaggio, non è un errore
        await page.waitForTimeout(1500);
        await page.screenshot({ path: join(shots, `${lang}-luoghi-lista.png`), fullPage: true });
        const lm = page.locator('[data-testid="lg-map-btn"]').first();
        if (await lm.count()) {
          await lm.click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(2500);
          if (!(await page.locator('.leaflet-container').count())) errors.push(`[${lang}] luoghi: la mappa non si apre`);
          await page.screenshot({ path: join(shots, `${lang}-luoghi-mappa.png`), fullPage: true });
        }
      }
      if (nav === 'nav-luoghi') {
        // nidi e scuole sono in Luoghi; mappa (le tile possono fallire senza rete, non è un errore)
        await page.locator('.top-kid select').selectOption('0', { timeout: 3000 }).catch(() => {});
        await page.locator('[data-testid="pl-tab-scuole"]').click({ timeout: 3000 }).catch((e) => errors.push(`[${lang}] luoghi: scheda nidi e scuole: ${e.message.split('\n')[0]}`));
        await page.waitForTimeout(1500);
        await page.screenshot({ path: join(shots, `${lang}-bimbi-scuole.png`), fullPage: true });
        // open day (solo se il file della regione 12 è presente nei dati generati): filtro, chip e sezione nella scheda
        const hasOd = await page.evaluate(async () => { try { const i = await (await fetch('./data/places/index.json')).json(); return !!i.regions.find((r) => r.code === '12')?.openday; } catch { return false; } });
        if (hasOd) {
          if (!(await page.locator('[data-testid="od-filter"]').count())) errors.push(`[${lang}] open day: manca il filtro`);
          else {
            await page.locator('[data-testid="od-filter"]').check();
            await page.waitForTimeout(300);
            if (!(await page.locator('[data-testid="od-chip"]').count())) errors.push(`[${lang}] open day: nessun chip con il filtro attivo`);
            await page.locator('.pl-item .btn', { hasText: /./ }).first().click({ timeout: 3000 }).catch(() => {});
            if (!(await page.locator('[data-testid="od-section"]').count())) errors.push(`[${lang}] open day: manca la sezione nella scheda`);
            await page.screenshot({ path: join(shots, `${lang}-scuole-openday.png`), fullPage: true });
            await page.locator('[data-testid="od-filter"]').uncheck();
          }
        }
        const mb = page.locator('[data-testid="sc-map-btn"]').first();
        if (await mb.count()) {
          await mb.click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(1500);
          if (!(await page.locator('.leaflet-container').count())) errors.push(`[${lang}] mappa: non si apre`);
          await page.waitForTimeout(2500);
          // con la posizione concessa: Luna sulla mappa e centro a Roma (zoom ~14)
          if (!(await page.locator('.map-luna').count())) errors.push(`[${lang}] mappa: manca Luna sulla posizione`);
          else {
            const c = await page.evaluate(() => { const el = document.querySelector('.map-luna'); const m = document.querySelector('.leaflet-container'); const a = el.getBoundingClientRect(), b = m.getBoundingClientRect(); return Math.hypot(a.x + a.width / 2 - (b.x + b.width / 2), a.y + a.height / 2 - (b.y + b.height / 2)); });
            if (c > 40) errors.push(`[${lang}] mappa: non centrata sulla posizione (${Math.round(c)}px)`);
          }
          // indirizzo: se la rete verso Nominatim non c'è il test si salta senza errore
          await page.locator('[data-testid="sc-addr-btn"]').click({ timeout: 3000 }).catch(() => {});
          if (await page.locator('[data-testid="addr-input"]').count()) {
            await page.locator('[data-testid="addr-input"]').fill('Piazza Navona, Roma');
            await page.locator('[data-testid="addr-go"]').click();
            await page.waitForTimeout(4000);
            const hit = page.locator('.addr-list button').first();
            if (await hit.count()) {
              await hit.click();
              await page.waitForTimeout(2500);
              if (!(await page.locator('.map-luna').count())) errors.push(`[${lang}] indirizzo: manca il punto sulla mappa`);
            }
          } else errors.push(`[${lang}] indirizzo: campo assente`);
          await page.locator('.leaflet-container').first().locator('xpath=..').screenshot({ path: join(shots, `${lang}-bimbi-mappa.png`) }).catch(() => {});
        } else errors.push(`[${lang}] mappa: pulsante assente`);
      }
      if (nav === 'nav-diario') {
        // sotto-schede del diario (crescita, medicine, temperatura, tappe)
        const tabs = page.locator('[data-tour="diary-temp"]').locator('xpath=..').locator('button');
        const n = Math.min(await tabs.count(), 6);
        for (let i = 0; i < n; i++) {
          await tabs.nth(i).click({ timeout: 3000 }).catch((e) => errors.push(`[${lang}] tab diario ${i}: ${e.message.split('\n')[0]}`));
          await page.waitForTimeout(500);
          await page.screenshot({ path: join(shots, `${lang}-diario-${i}.png`) });
        }
        // vaccini: «Registra come fatto» apre il modulo con la data accanto alla voce
        await page.locator('[data-tour="diary-vax"]').click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(500);
        const logBtn = page.locator('.vx-actions .btn').first();
        if (await logBtn.count()) {
          await logBtn.click({ timeout: 3000 }).catch((e) => errors.push(`[${lang}] registra vaccino: ${e.message.split('\n')[0]}`));
          await page.waitForTimeout(500);
          if (!(await page.locator('.vx-row .diary-form input[type="date"]').count())) errors.push(`[${lang}] registra vaccino: nessuna data richiesta`);
          await page.screenshot({ path: join(shots, `${lang}-vaccino-registra.png`) });
        } else errors.push(`[${lang}] vaccini: nessuna voce da registrare`);
        // bimbo in arrivo: il diario mostra solo il messaggio
        await page.locator('.top-kid select').selectOption('1', { timeout: 3000 }).catch((e) => errors.push(`[${lang}] bimbo in arrivo: ${e.message.split('\n')[0]}`));
        await page.waitForTimeout(500);
        if (!(await page.locator('.diary [role="status"]').count())) errors.push(`[${lang}] diario in arrivo: manca il messaggio`);
        await page.screenshot({ path: join(shots, `${lang}-diario-arrivo.png`) });
      }
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log(`e2e: IT/RU/EN ok, screenshot in shots/`);
