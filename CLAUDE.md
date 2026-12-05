# Lunibù — istruzioni per gli agenti

App PWA per genitori di bambini 0–12 anni (IT/RU/EN), offline, senza backend né AI a runtime.
**È solo un'utility per cercare rapidamente dati tratti dalla ricerca**: ogni contenuto deve rimandare alle fonti
e invitare ad approfondire e verificare.

## Regole d'oro (non negoziabili)

0. **Non creiamo contenuti: riportiamo quelli autorevoli.** Ogni frase di schede, giochi, tappe, avvisi e guida —
   titoli, riassunti, consigli, esempi e frasi tra virgolette compresi — deve essere detta dalla fonte citata
   (parafrasi fedele: stesso significato, numeri, età, contesto e forza della raccomandazione). Vietati consigli o
   esempi inventati, deduzioni proprie (anche se etichettate) e generalizzazioni oltre età o contesto della fonte.
   Se una fonte autorevole non lo dice, **non si scrive**: si omette il tema o si dichiara che non ci sono fonti.
   Gli argomenti proposti dall'utente sono esempi di temi da cercare, non contenuti da riempire.
   Unica eccezione: *confezionare* strumenti pratici (musiche e suoni, istruzioni di un gioco) seguendo descrizioni
   accurate presenti nelle fonti; si presentano come realizzazione dell'app e non aggiungono affermazioni di beneficio.
1. **Nessun dato di ricerca senza fonte verificata.** Ogni affermazione nelle schede (`content/cards/*.json`) e nei
   giochi (`content/games.json`) deve citare un id presente in `content/sources.json`.
2. **Verifica dopo ogni trasformazione.** Dopo *qualsiasi* passaggio che crea o modifica dati di ricerca
   (estrazione da paper, sintesi, riscrittura, traduzione, cambio di fasce d'età) si esegue un passaggio di verifica
   indipendente con l'agente `evidence-verifier` (modello affidabile, effort alto). Chi scrive non verifica se stesso.
3. **Linguaggio onesto**: associazione ≠ causa; numeri e fasce d'età come nella fonte; prove deboli dichiarate deboli.
4. **Mai suggerire dosi di farmaci**: il diario controlla solo limiti prudenziali; nessun testo deve poter essere letto come posologia.
5. **Fonti ovunque**: ogni indicazione mostra le sue fonti in linea (componenti `Refs`/`InlineRefs`).
6. **Sicurezza bambini**: soglie di sicurezza (miele < 12 mesi, schermi < 2 anni, frutta secca intera < 5 anni,
   latte crudo < 5 anni, nuoto) sono voci `strict: true` senza tolleranza. Schede su possibili patologie: `alert`.
7. **Mai committare dati sensibili**: niente email personali, token, chiavi, file `.env`. L'unica identità ammessa è
   l'account GitHub del proprietario (autore commit con indirizzo `users.noreply.github.com`), senza righe
   `Co-Authored-By` né altre identità nei messaggi di commit.
   Lo script `npm run check:secrets` e gli hook lo controllano.
8. **Disclaimer sempre visibile** (app e README): strumento di ricerca rapida, non sostituisce i professionisti.

## Router: chi fa cosa (modello ed effort per costo/affidabilità)

| Operazione | Agente / skill | Modello · effort | Perché |
|---|---|---|---|
| Cercare paper, linee guida, estrarre citazioni e numeri | `source-researcher` | sonnet · medium | molte ricerche web, serve precisione ma non ragionamento profondo |
| **Verificare** dati, citazioni, testi, traduzioni | `evidence-verifier` | **opus · high** | è il controllo di affidabilità: indipendente e severo |
| Scrivere/aggiornare schede e giochi (IT) dai dati verificati | `content-writer` + skill `add-content` | sonnet · medium | trasformazione guidata da schema |
| Traduzione russa allineata | `translator-ru` | sonnet · medium | fedeltà di significato e numeri |
| Traduzione inglese allineata | `translator-en` | sonnet · medium | fedeltà di significato e numeri; inglese US, unità metriche |
| UI, animazioni, componenti React | `ui-engineer` | sonnet · medium | codice front-end |
| Motore audio, misure di loudness | `audio-engineer` + skill `audio-loudness` | sonnet · medium | DSP e misure ripetibili |
| Build, test, screenshot, controlli ripetitivi | `qa-runner` | haiku · low | comandi deterministici, basso consumo |
| Commit, push, deploy, controllo segreti | `release-manager` + skill `release` | haiku · low | procedura fissa |

Regole di instradamento:
- Lavoro di una sola riga o un controllo noto → fallo direttamente, senza agenti (mai per testi di contenuto).
- Nessun agente scrive testo di contenuto che non abbia una fonte verificata (regola 0); il verificatore classifica ogni
  frase e blocca quelle non dette dalla fonte.
- Ricerca e verifica girano in **parallelo** su temi diversi, mai sulla stessa scheda.
- Ogni agente riceve: obiettivo, file da leggere, formato di output (JSON dove possibile) → risposte brevi = meno token.
- I risultati del verificatore che segnalano "must fix" bloccano il merge finché non sono corretti e ri-verificati.

## Pipeline contenuti (skill `add-content`)

```
source-researcher → evidence-verifier (fonti) → content-writer (IT) → translator-ru + translator-en
→ npm run content (schema) → evidence-verifier (testo IT+RU+EN vs fonti) → npm test → qa-runner (screenshot)
```

Nuova funzionalità visibile → aggiungi una slide in `src/data/tour.js` con `since` = nuova versione.

## Comandi

```bash
npm run dev            # sviluppo
npm run content        # valida contenuti e genera indici (fallisce se mancano fonti/traduzioni/fasce)
npm test               # età, tolleranza, filtri, soglie strict, ricerca IT/RU/EN, guide
npm run build          # build PWA in dist/
npm run check:secrets  # cerca email personali, token e chiavi nei file tracciati
npm run test:e2e       # dopo il build: apre ogni sezione IT/RU/EN nel browser, screenshot in shots/
```

## Struttura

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
