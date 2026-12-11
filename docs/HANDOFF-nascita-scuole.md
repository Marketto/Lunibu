# Passaggio di consegne: pratiche dopo la nascita, nidi e scuole (4 dic 2026)

Lavoro preparato in una sessione di app-forge, da integrare in Lunibù.
Le regole d'oro di `CLAUDE.md` valgono per tutto quello che segue.

## Cosa ha chiesto il proprietario
1. Portare in Lunibù la «Checklist nascita». Oggi è una pagina separata: https://claude.ai/artifact/TNp3wi3diS1pS9CZ9aRHFx (si legge con `read_artifact`).
   La pagina ha:
   - voci in ordine di tempo, dal mese prima del parto al nido;
   - varianti per Empoli, Roma e «altro comune»;
   - scadenze calcolate dalla data di nascita.
2. Aggiungere la ricerca di nidi, scuole dell'infanzia e scuole, con questi criteri:
   - distanza;
   - valutazioni;
   - orari;
   - approcci educativi;
   - servizi;
   - corsi;
   - costi extra.
3. Condizione posta dal proprietario: va dentro Lunibù **solo se si garantiscono criteri di affidabilità e fonti attendibili**.

## Scelte già fatte dal proprietario
- Integrazione in Lunibù, non un'app nuova.
- I dati che mancano negli open data (valutazioni, orari, costi…) arrivano da tutti e tre questi canali:
  - **note private del genitore**, salvate sul dispositivo e incluse nella sync esistente;
  - **scheda curata da noi**, ricavata solo da pagine ufficiali, con fonte e data su ogni campo;
  - **link alle recensioni**: apre Google Maps, senza chiavi né server, con l'etichetta «opinioni non verificate».
- Mascotte: **la luna di Lunibù diventa una mascotte** kawaii animata.
- Niente musica di sottofondo.

## Scelte ancora aperte (pagina di proposte)
Pagina: https://claude.ai/artifact/1jWqTUfqZfSzKAGeWqg8vC. Spec in `docs/proposte/2026-12-01-nascita-scuole.json`, HTML accanto.
Il proprietario non ha ancora mandato il prompt di risposta, quindi **non toccare il codice dell'interfaccia** finché non arriva. Le scelte sono:
- **Dove mettere le nuove sezioni** (una sola scelta; ci sono già 5 schede in basso, una sesta no):
  - P1: dentro «Bimbi», nella scheda di ogni figlio;
  - P2: «Giochi» e «Suoni» uniti, e una nuova scheda «Pratiche»;
  - P3: due riquadri in cima a «Domande».
- **P4, scheda di una struttura**: ogni campo ha l'etichetta della sua fonte. Due varianti: A, elenco per distanza con filtri; B, confronto affiancato.
- **P5, mascotte Luna**: tre varianti. A, falce con cuffietta; B, luna piena tipo mochi; C, falce a culla con la stellina.

## Analisi di affidabilità
### Checklist
- Delle 18 fonti attuali, circa 10 sono giornali o siti di consulenza: dottrinalavoro, orizzontescuola, quotidianopiu, quifinanza, gonews, altroconsumo, centrofiscale, newsistruzione, quotidiano.net, quotidianosanita.
- Vanno sostituite con fonti primarie: circolari e messaggi INPS, Ministero della Giustizia, Agenzia delle Entrate, ANPR, Regione Lazio e Toscana, Roma Capitale, Comune di Empoli, ASL. Poi le fonti vanno in `content/sources.json`.
- Vanno tolte (regola 0) le voci che nessuna fonte ufficiale dice:
  - lista nascita su Amazon;
  - «chiedere a vicini e altri genitori»;
  - «tre domande al punto nascita».
- Importi e bonus cambiano con la legge di bilancio (nati 2027): ogni voce porta la data di verifica.
- **Sovrapposizione con la 1.18.0**: il registro vaccini c'è già. La voce «prenotare il primo ciclo di vaccini» va collegata a quello, non duplicata.
- Ogni voce segue la pipeline `add-content`: `source-researcher` → `evidence-verifier` → testo IT → RU + EN → `evidence-verifier`.

### Elenchi delle strutture
- **Scuole dell'infanzia, statali e paritarie**: anagrafe del ministero su dati.istruzione.it (open data, licenza IODL 2.0). Copre tutta l'Italia. Le coordinate non ci sono sempre: si ricavano una volta in GitHub Actions e si salvano in un file statico, così l'app resta offline e senza server.
- **Nidi (0–3)**: non esiste un elenco nazionale aperto. Si parte da:
  - Regione Lazio, elenco dei servizi educativi accreditati (PDF aggiornato più volte l'anno);
  - Regione Piemonte, elenco annuale;
  - Toscana e Comune di Empoli, da cercare;
  - Comune di Milano, dataset con coordinate.
- **Orari, costi, approcci educativi, servizi, corsi**: solo da pagine ufficiali (sito della struttura, PTOF su Scuola in Chiaro, carta dei servizi, delibere delle rette). Dove manca un dato si scrive «non pubblicato», mai una stima. All'inizio solo Empoli e Roma.
- **Distanza**: calcolata sul telefono, dalla posizione o da un indirizzo scelto.
- **Fasce**: nidi 0–3 e infanzia 3–6. La primaria in un secondo tempo, ora che l'app copre 0–12.

## Prossimi passi suggeriti
1. Aspettare il prompt di risposta della pagina di proposte e segnare gli esiti nella spec.
2. Rifare le fonti della checklist con la pipeline e la verifica indipendente, poi portarla in `content/` o in un nuovo file di dati.
3. Script `scripts/build-places.mjs` (nato come build-schools): scarica gli open data, li normalizza, ricava le coordinate e scrive un JSON per Regione, caricato a richiesta.
4. Interfaccia secondo le scelte, mascotte (`Characters.jsx`, poi l'icona dell'app) e slide del giro delle funzioni con `since`.
5. Testo della privacy: il link esterno a Google Maps e l'eventuale uso della posizione.

## Esiti delle scelte (4 dic 2026)
- Posizione: **P1**, dentro «Bimbi», nella scheda di ogni figlio.
- Strutture: **P4 A + B**, elenco per distanza con filtri e confronto affiancato di alcune strutture.
- Mascotte: **P5 A**, falce con cuffietta lilla e pompon a stella (SVG nella spec, variante A).
