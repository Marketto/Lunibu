# Struttura del progetto

Dove sta cosa (rimando da CLAUDE.md). Cerca con `grep -n` e leggi solo le righe utili: file grandi come `src/styles.css` (≈76 KB) e i JSON di `content/` vanno letti a pezzi.

- `content/cards/<categoria>.json` schede (IT+RU+EN, voci con fasce `from/to`, `strict`, `guide`)
- `content/games.json` giochi con livello di evidenza (`forte|media|raccomandato|tappa`)
- `content/sources.json` fonti verificate (id → citazione, URL, tipo)
- `src/data/meds.json` limiti di controllo per paracetamolo/ibuprofene (dati di ricerca: ogni modifica → `evidence-verifier`)
- `src/data/growth.json` generato da `scripts/build-growth.mjs` (tabelle LMS OMS in `scripts/data-raw`)
- `src/lib/` età, ricerca, i18n, audio (`audio/engine.js`, `audio/realistic.js`, `audio/meter.js`, loop in `public/audio/`),
  sincronizzazione (`sync.js`, `drive*.js`, chiave cifrata `keystore.js`), crescita (`growth.js`), medicine (`meds.js`), temperatura (`fever*.js`),
  tappe (`milestones.js`), vaccini (`vaccines.js`, calendari in `src/data/vaccines/` con fonti verificate), import CSV (`csv.js`), temi chiaro/scuro/alto contrasto (`theme.js`, contrasti in `tests/contrast.test.js`), date locali e id (`util.js`: mai `toISOString()` per date locali)
- `src/data/tour.js` slide del giro delle funzioni (logica in `src/lib/tour.js`, stato `lunibu:tour` non sincronizzato)
- `src/components/` UI (Paper, Characters, Scenes, Views, Sounds, Games, Diary, Fever, Milestones, SyncCard, ImportCsv,
  Onboarding, Tour, VolumeCheck, Terms, Common, KidForm, MiniPlayer, ErrorBoundary, Luna, Checklist, Schools, Places (sezione «Luoghi»), NoteBox, ComunePicker, KidSections; diario in `diary/`); viste pesanti caricate con `React.lazy`
- `content/meals.json` porzioni per pasto/fascia d'età (pranzo Regione Piemonte, colazione e merenda Emilia-Romagna; mai per peso) e `content/pappa.json` testi con fonti della scheda «Pappa» del Diario (logica in `src/lib/meals.js`, UI `src/components/Pappa.jsx` + `pappaText.js`, diario in collezione sincronizzata `meals`): ogni modifica → `evidence-verifier`
- `content/checklist.json` pratiche dopo la nascita (voci nazionali + note `region`/`local` per codice ISTAT, fonti CK*)
- `scripts/build-places.mjs` (+ `scripts/places/`, adattatori nidi in `scripts/places/nidi/`: Lazio, Milano, Piemonte; coordinate OSM
  via Overpass in `scripts/places/osm.mjs`, solo abbinamenti univoci; geocodifica indirizzi Nominatim con cache committata in
  `scripts/data-raw/geocode-cache.json` in `scripts/places/geocode.mjs`, policy: 1 req/s, un solo job, 4/min in CI ricorrente): dati pubblici ISTAT, IndicePA,
  MIM, Regioni/Comuni scaricati in GitHub Actions (deploy; scuole e open day ogni settimana solo novembre–marzo, luoghi una volta al mese) → `public/data/places/<regione>.json`, non
  committati, caricati a richiesta (`src/lib/places.js`); nessun commit automatico
- `scripts/places/luoghi.mjs`: passo «Luoghi» del build (Overpass per regione → `public/data/places/<regione>-luoghi.json`, comune via confini ISTAT; `LUOGHI_OFF=1`, `LUOGHI_BUDGET_MIN`); UI in `src/components/Places.jsx` + `placesText.js`, logica in `src/lib/luoghi.js`
- `scripts/openday/` (`extract.mjs` regole, `crawl.mjs` raccolta) + `.github/workflows/openday.yml`: open day dai siti ufficiali di scuole/Comuni (robots.txt, 1 req/s per host, estrazione a regole, cache Actions `openday-out-*`, nessun commit) → `<regione>-openday.json` copiato da `build-places.mjs`; UI in `Schools.jsx` (`odText` in `birthText.js`)
- `scripts/watch-sources.mjs` + `.github/workflows/sources-watch.yml`: sorveglianza settimanale delle fonti (snapshot in `.cache/sources`, issue `fonti-da-verificare`, nessun commit)
- `scripts/` build contenuti, controlli, hook
- `.claude/agents/`, `.claude/skills/` configurazione agentica
