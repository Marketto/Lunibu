# Lunibù · Лунибу

> ⚠️ **Scarico di responsabilità — leggere prima dell'uso**
>
> Lunibù è **solo un'utility per cercare rapidamente dati** tratti da linee guida (OMS, società scientifiche) e
> studi pubblicati. **Non è un dispositivo medico, non fa diagnosi e non sostituisce in alcun modo pediatri,
> nutrizionisti, logopedisti, psicologi o altri professionisti.** I contenuti possono essere incompleti, semplificati
> o non aggiornati: **approfondisci sempre e verifica le fonti originali** citate in ogni scheda, e per qualsiasi
> dubbio sulla salute di tuo figlio rivolgiti al pediatra. In emergenza chiama il **112**.
>
> *RU:* Lunibù — **лишь инструмент для быстрого поиска данных** из рекомендаций и исследований. Это не медицинское
> изделие и не замена педиатру или другим специалистам. **Всегда проверяйте первоисточники.** В экстренных случаях — **112**.
>
> *EN:* Lunibù is **only a utility for quickly looking up data** drawn from guidelines (WHO, scientific societies) and
> published studies. **It is not a medical device, does not make diagnoses and does not replace pediatricians,
> nutritionists, speech therapists, psychologists or other professionals in any way.** The content may be incomplete,
> simplified or out of date: **always dig deeper and check the original sources** cited in every card, and for any
> doubt about your child's health talk to the pediatrician. In an emergency call **112 (EU) or your local emergency number**.

PoC di un'app per genitori di bambini **0–12 anni**: risposte e consigli basati su linee guida e studi
scientifici revisionati, in **italiano, russo e inglese**, che funziona **offline**, senza backend e senza AI.

## Cosa fa

- **Onboarding**: numero di figli, data di nascita, nome facoltativo. Tutto in `localStorage`, nessun dato esce dal dispositivo.
- **Selettore del figlio** nella ricerca (select se più figli) → l'età filtra le schede.
- **Tolleranza ±3 mesi**: misurata dal "compleanno di confine" della fascia.
  Es. 2a10m vede le schede "2 anni" (in fascia) e "3 anni" (fascia vicina); 3a3m vede "3 anni" e "2 anni".
  Logica in `src/lib/age.js`, testata in `tests/age.test.js`.
- **Ricerca offline** (MiniSearch) con stemming leggero IT/RU/EN, sinonimi colloquiali e **indice di pertinenza 0–100%**
  assoluto (dove compare la parola + quanto è esatta), non relativo al primo risultato.
- **Lazy load**: l'indice di una lingua si carica alla prima ricerca; il testo completo di una scheda
  (blocco per categoria) solo quando la si apre. Il service worker mette tutto in cache per l'uso offline.
- **Avviso pediatra**: le schede che parlano di possibili patologie hanno `alert: "pediatra"` o `"urgente"`.
  L'avviso compare **in cima alla scheda prima di ogni altro contenuto**, come badge nei risultati e come
  banner sopra i risultati. Le schede urgenti elencano i segni per chiamare il **112**.
- **Fonti** in fondo a ogni scheda, con link (DOI o pagina ufficiale), tipo di studio e livello di evidenza.
- **Dettagli filtrati per età**: ogni voce di una scheda può avere la sua fascia (`{"t","from","to"}`);
  aprendo una scheda si vedono solo le voci adatte al figlio selezionato (±3 mesi). Le soglie di sicurezza
  (miele, schermi) sono marcate `"strict": true` e non usano la tolleranza.
- **Suoni** (sezione con tab *Per dormire* / *Per giocare*), filtrati per età con la stessa tolleranza:
  rumori bianco/rosa/profondo, grembo materno, shhh, ventilatore, pioggia, onde; ninne nanne in carillon
  (melodie di pubblico dominio: Brahms, "Brilla brilla", "Fra Martino") e musiche originali generative.
  Timer di spegnimento, volume, note di sicurezza con fonti (Spencer 1990, Hugh 2014).
  I suoni sono **sintetizzati con Web Audio** e registrati in anticipo in loop (`public/audio/*.m4a`, generati con `npm run audio:render`): funzionano offline e a schermo spento, senza diritti d'autore.
- **Musica di sottofondo** rilassante attivabile in alto a destra (generativa).
- UI "nursery di carta ritagliata": giostrina della culla animata (si tocca e oscilla), icone in carta,
  modalità notte per i suoni del sonno, transizioni e micro-animazioni con Framer Motion
  (disattivate con *riduci movimento*), frasi motivazionali per tema. Font Literata + Onest (latino e cirillico, inclusi offline).

- **Guide sì / con moderazione / da evitare** per cibi (6–12 mesi, 1–3, 3–6 anni) e giochi (0–12 mesi, 1–3, 3–6):
  ogni voce ha motivo e fonte numerata (sezione `guide` delle schede).
- **Suoni**: una sola traccia alla volta, pulsante Ferma sempre visibile, filtro anti-acuti comune
  (high-shelf −6 dB sopra 3,5 kHz, passa-basso 9 kHz, limitatore) e **volumi normalizzati** sul livello
  pesato A misurato (`?debug` espone le misure). Nuovi suoni: viaggio in auto, asciugacapelli.
- **Installabile** (PWA): icone PNG 192/512/maskable/apple-touch, scheda "Installa" (prompt su Android/Chrome,
  istruzioni su iPhone).
- **Condizioni d'uso e scarico di responsabilità** (`src/lib/terms.js`) con accettazione esplicita al primo avvio
  e nuova accettazione a ogni cambio di versione. ⚠️ Il testo va fatto verificare da un legale prima della pubblicazione.

- **Misura il volume** (sezione Suoni): fonometro con il microfono (pesatura A, AGC/noise suppression disattivati,
  niente registrato). Modalità "al lettino" con un secondo telefono (la più affidabile) e "stima rapida" con un solo
  telefono: sottrae il rumore di fondo, stima il livello alla distanza scelta (inverso del quadrato, coerente con
  Hugh 2014, +3 dB di margine stanza), suggerisce la distanza minima e **abbassa** il volume in automatico (mai alza).
  Calibrazione opzionale con un fonometro o un'app calibrata; senza calibrazione margine di 6 dB (limite 44 invece di 50 dB(A)).

## Lingue (IT / RU / EN)

- Interfaccia e contenuti in italiano, russo e inglese. La lingua del telefono (`navigator.language`) sceglie `ru` o `en`; altrimenti `it`. Si cambia da Bimbi → Lingua.
- Le schede, i giochi e le tappe hanno un blocco `it`, `ru` e `en`. Se `en` manca (o non è allineato a `it`), l'app mostra l'italiano.
- `npm run content` controlla che `en` abbia le stesse voci, fasce `from/to` e `strict` di `it`. In `scripts/build-content.mjs` la costante `REQUIRE_EN` (o la variabile d'ambiente `REQUIRE_EN=1`) trasforma gli avvisi sull'inglese in errori.
- Formati: date e numeri in `en-US`, unità metriche.

## English (summary)

> **Disclaimer.** Lunibù is only a quick-lookup utility for data drawn from guidelines and published studies. It is not a
> medical device, makes no diagnoses and does not replace pediatricians or other professionals. Always check the original
> sources cited in every card. In an emergency call 112 (EU) or your local emergency number.

Lunibù is an offline PWA for parents of children aged 0–12, available in Italian, Russian and English. Everything stays on
the device: no account, no server, no AI at runtime. Every statement links to its sources; the medicine check never
calculates or suggests doses. The Italian version of the terms of use prevails in case of discrepancy.

## Comandi

```bash
npm install
npm run dev      # genera indici + avvia in sviluppo
npm run build    # genera indici + build PWA in dist/
npm test         # età, tolleranza, filtri per età nelle schede, soglie strict, stemming, ricerca IT/RU/EN
```

## Contenuti

```
content/
  sources.json          # fonti verificate (id → citazione, url, tipo)
  cards/<categoria>.json # schede con testo it + ru + en
scripts/build-content.mjs # valida e genera public/data/<lang>/index.json e c/<categoria>.json
```

Ogni scheda:

```json
{
  "id": "febbre", "category": "salute",
  "ageFrom": 0, "ageTo": 48,          // mesi, ageTo escluso
  "alert": "none | pediatra | urgente",
  "evidence": "alta | moderata",
  "sources": ["B1", "B2"],
  "it": { "title", "summary", "keywords", "research", "tips", "redFlags", "urgent" },
  "ru": { ... }
}
```

La build **fallisce** se una scheda non ha fonti, se manca una traduzione, se una fonte non esiste
o se una scheda con `alert` non elenca i segnali d'allarme.

### Criteri di selezione delle fonti (PoC)

Linee guida di enti e società scientifiche (OMS, AAP, NICE, ESPGHAN, EAACI, SIP, EAPD), revisioni sistematiche
e meta-analisi (Cochrane e riviste peer-reviewed), RCT e studi di coorte su riviste indicizzate. Ogni citazione
è stata verificata (esistenza, DOI, dati riportati). Le norme italiane sono citate da Normattiva.

## Limiti noti

- 38 schede: è una PoC, non una copertura completa della letteratura 0–3.
- Le schede non sostituiscono il pediatra; i testi andrebbero rivisti da un pediatra prima della pubblicazione.
- Ricerca lessicale (non semantica): domande molto lontane dalle parole delle schede possono non trovare risultati.


## Giochi

Sezione con giochi adulto-bambino o da proporre al bambino da solo, filtrati per età (±3 mesi), con illustrazioni
"da manuale" (famiglia di orsetti), materiali, passi, perché funziona e fonti. Inclusi solo giochi con riscontri nella
ricerca; il livello di evidenza è dichiarato (forte / media / raccomandato da linee guida / tappa di sviluppo).

## Bimbi: pratiche dopo la nascita, nidi e scuole dell'infanzia

- **Pratiche dopo la nascita** (`content/checklist.json`): voci con fonti ufficiali (INPS, Agenzia delle Entrate, Ministero
  della Giustizia, ANPR, Regioni, ASL, Comuni), scadenze calcolate dalla data di nascita, note locali solo dove c'è una fonte.
- **Nidi e scuole dell'infanzia**: dati pubblici per tutta Italia generati in CI (`npm run places` / `scripts/build-places.mjs`):
  comuni ISTAT con centroide, siti dei Comuni e delle aziende sanitarie da IndicePA (CC BY 4.0), scuole dell'infanzia statali e
  paritarie dal MIM (IODL 2.0), nidi accreditati della Regione Lazio, nidi del Comune di Milano (CC BY 4.0) e servizi prima infanzia della Regione
  Piemonte. La distanza è calcolata sul telefono; la posizione è quella dell'edificio da OpenStreetMap (ODbL, `geo:'osm'`) solo
  quando nome e comune corrispondono in modo univoco; altrimenti, quando possibile, l'indirizzo geocodificato con Nominatim (OSM, ODbL, `geo:'indirizzo'|'via'`, cache in `scripts/data-raw/geocode-cache.json`, rispetta la policy: 1 richiesta/s, un solo job, 4/min nel build ricorrente; `npm run geocode:fill` o il workflow `geocode-fill` per riempirla), infine il centro del comune. Campi non pubblicati dalle fonti (orari, costi…)
  restano «non pubblicato»; le opinioni sono solo un link esterno a Google Maps.
- **Open day nella scheda**: il workflow `openday.yml` (ogni mercoledì, solo da novembre a marzo; i dati di scuole e nidi si rigenerano ogni giovedì nello stesso periodo, i luoghi una volta al mese, e tutto a ogni pubblicazione) (`scripts/openday/crawl.mjs`, estrazione a regole, nessuna AI) legge i siti
  ufficiali di scuole (MIM) e nidi (Regione/Comune, o sito del Comune da IndicePA): robots.txt rispettato, User-Agent
  `LunibuOpenDay/1.0`, 1 richiesta/s per host, max 6 pagine per host, nessun motore di ricerca né social. Salva `<regione>-openday.json` in
  una cache di Actions (`openday-out-*`, nessun commit); il deploy la ripristina in `.cache/openday-out` e `build-places.mjs` la copia in
  `public/data/places` e aggiunge `openday` all'`index.json`. La scheda mostra date, orari, estratto verbatim, link alla pagina e
  provenienza («Ufficiale — dal sito della scuola/del Comune»); l'estrazione può mancare eventi o sbagliare: verifica sulla pagina.

## Luoghi: parchi giochi, sport e cultura

- Sezione separata nella barra in basso. Dati da **OpenStreetMap** (© contributors, ODbL 1.0) tramite Overpass, generati in CI dentro
  `scripts/build-places.mjs` (`scripts/places/luoghi.mjs`, cache 30 giorni; `LUOGHI_OFF=1` salta il passo, `LUOGHI_BUDGET_MIN` limita il tempo):
  `leisure=playground`, `sports_centre`, `swimming_pool` (esclusi `access=private|no`), `water_park`, `amenity=library`, `toy_library`,
  `tourism=museum`, `zoo`, `aquarium`. Il comune è assegnato con i confini ISTAT; età, orari, sito e accessibilità solo se presenti sui tag OSM.
  Elenco dal più vicino, mappa a richiesta, note private; i luoghi fuori dalla fascia d'età del bimbo sono nascosti (interruttore per mostrarli).
  Sono dati inseriti da volontari: verifica sempre orari e accesso con il gestore.

## Diario: crescita, medicine, temperatura e vaccini

- **Crescita**: peso, lunghezza/altezza (con posizione sdraiato/in piedi, ±0,7 cm) e circonferenza cranica
  (fino a 36 mesi) sulle curve OMS: WHO Child Growth Standards 2006 (0–5 anni) e WHO Growth Reference 2007 (5–12 anni: altezza fino a 12 anni, peso fino a 10, BMI da 24 mesi a 12 anni),
  metodo LMS con le tabelle ufficiali OMS (`scripts/data-raw`, dai pacchetti `WorldHealthOrganization/anthro` e
  `anthroplus`). Percentili, grafico con le curve 3–15–50–85–97 ed età corretta per i nati pretermine.
  Avvisi non diagnostici con fonte (OMS Module C, NICE NG75, RCPCH): fuori ±2/±3 DS, sotto lo 0,4° centile,
  incrocio di centili (soglie NICE in base al peso alla nascita), calo neonatale > 10%, valori improbabili.
- **Medicine**: registrazione di qualsiasi farmaco, filtri per farmaco e periodo, grafico delle dosi al giorno, export CSV.
  Per **paracetamolo e ibuprofene** (solo principi attivi, nessuna marca) un **controllo** prudenziale – intervallo,
  numero di dosi, mg/kg per dose e al giorno, età/peso minimi, controindicazioni, durata – con limiti verificati su
  RCP AIFA, NICE NG143, NHS, MHRA, SIP 2016 e linee guida del Minzdrav RF (`src/data/meds.json`). Per la **vitamina D** il totale giornaliero è confrontato con il livello massimo tollerabile (UL) EFSA.
  **L'app non calcola né suggerisce dosi.**
- **Vaccini**: registro (vaccino, dose, data, lotto, luogo) e, se per il bimbo è scelto un Paese, le finestre di età
  del calendario ufficiale (`src/data/vaccines/`: Italia PNPV 2023-2025 prorogato al 2026 con ISS EpiCentro e AIFA per la
  legge 119/2017; Russia приказ Минздрава 1122н; USA CDC 2025). Solo date calcolate dalla fonte, nessun consiglio;
  promemoria facoltativi (notifica o file .ics) e import dall'export di Baby Tracker.
- Ogni avviso e ogni indicazione mostra in linea le sue fonti; le schede mostrano le fonti per voce e per sezione.

## Aggiornamenti, condivisione e sincronizzazione

- **Versione** (`package.json`) e build (commit) visibili in fondo all'app e in Bimbi; novità in `CHANGELOG.md`.
- **Aggiornamento automatico**: il service worker scarica la nuova versione in background e la applica quando l'app
  va in secondo piano, così non si perde un modulo a metà (`src/lib/update.js`).
- **Condividi l'app**: Web Share, copia link e QR code, senza dati.
- **Import** da altre app: CSV o Excel (.xlsx) con mappatura delle colonne, tutto letto sul telefono.
- **Altro genitore**: file `.lunibu` cifrato (PBKDF2 + AES-GCM) oppure QR con gli ultimi aggiornamenti nel frammento
  dell'URL (mai inviato al server); unione per id con tombstone per le cancellazioni, anche a cascata quando si elimina
  un bimbo (`src/lib/sync.js`).
- **Chiave di sincronizzazione** (`src/lib/keystore.js`): i due telefoni si abbinano con un QR `#pair=` che contiene una
  chiave casuale da 256 bit (in alternativa resta la frase segreta). Il segreto non è mai salvato in chiaro: è cifrato
  con una chiave derivata da una passkey WebAuthn (estensione PRF, sblocco con impronta o volto) oppure, dove la PRF non
  c'è, con una chiave AES non estraibile in IndexedDB.
- **Prova nel browser**: `npm run build && npm run test:e2e` apre ogni sezione in IT/RU/EN e salva gli screenshot in `shots/`.

## Lavorare al progetto con agenti (Claude Code)

`CLAUDE.md` descrive regole e **router**: ogni operazione va all'agente con il modello/effort adatto
(`.claude/agents/`): ricerca fonti (sonnet), **verifica indipendente obbligatoria dopo ogni trasformazione dei dati
di ricerca** (`evidence-verifier`, opus · high), scrittura e traduzione (sonnet), UI e audio (sonnet), QA e rilascio
(haiku). Le procedure ripetibili sono skill in `.claude/skills/` (`add-content`, `verify-content`, `audio-loudness`,
`release`). Gli hook in `.claude/settings.json` validano i contenuti dopo ogni modifica e bloccano commit con dati
sensibili (`npm run check:secrets`).

## Manutenzione

Ogni lunedì `.github/workflows/sources-watch.yml` (`node scripts/watch-sources.mjs`) controlla gli URL delle fonti e apre una issue `fonti-da-verificare` se una pagina è cambiata o non è più raggiungibile; nessun commit automatico.

## Deploy

Ogni push su `main` esegue `.github/workflows/deploy.yml`: test, build e pubblicazione su **GitHub Pages**
(`base: './'`, funziona in qualsiasi sottocartella). L'app è installabile come PWA dalla pagina pubblicata.
