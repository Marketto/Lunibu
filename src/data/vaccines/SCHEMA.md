Schema dei calendari vaccinali (non inserire dati a memoria: solo da fonte verificata, regola 0).

File: { country: 'IT'|'RU'|'US', source: { id, title, url, version, date }, items: [...] }
- source.id deve esistere in content/sources.json quando items non e' vuoto (tests/vaccines.test.js).
- Voce: { id, antigen, label: {it,ru,en}, dose (numero), fromMonths (>=0), toMonths (numero | null = aperta),
  status: {it,ru,en} | null (es. dicitura della fonte), note: {it,ru,en} | null }
- Finestra = da (nascita + fromMonths mesi) a (nascita + toMonths mesi, inclusa); fine null = nessun limite indicato.
- Opzionali: fromDays/toDays (età in giorni o settimane della fonte; prevalgono su fromMonths/toMonths per la finestra).
  fromMonths/toMonths possono essere frazionari (es. 4.5 = "4,5 месяца"): la frazione si calcola come frazione × 30 giorni.
- Opzionale a livello di file: sources [id] = fonti aggiuntive (es. note o status presi da un'altra fonte), mostrate con la principale.
- Opzionale a livello di file: versionNote {it,ru,en} mostrata sotto la fonte (es. versione e data di consultazione).
- Fonti: VXIT (+ VXITb, VXITL), VXRU (+ VXRUb), VXUS in content/sources.json.
