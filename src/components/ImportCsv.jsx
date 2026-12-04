import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { tap } from './Common.jsx';
import { parseCsv, guessMapping, dateOrderState, buildRecords, FIELDS, detectPreset, xlsxCell, buildFromBabyTracker, summarizeMeds, suggestActive } from '../lib/csv.js';
import { ACTIVE } from '../lib/meds.js';

const MEDMAP_KEY = 'lunibu:medmap'; // scelte dell'utente: restano sul dispositivo, mai nel repository
const loadMedMap = () => { try { return JSON.parse(localStorage.getItem(MEDMAP_KEY)) || {}; } catch { return {}; } };
const saveMedMap = (m) => { try { localStorage.setItem(MEDMAP_KEY, JSON.stringify(m)); } catch { /* storage pieno/bloccato */ } };


export const TX = {
  it: {
    structHint: 'Il tuo file non è riconosciuto bene? Copia solo la struttura (nomi dei fogli e delle colonne, nessun dato, nessuna foto) e mandala per ricevere supporto.', structCopy: 'Copia la struttura del file', structCopied: 'Struttura copiata',
    title: 'Importa da CSV o Excel', local: 'Il file viene letto solo sul tuo telefono: non viene inviato da nessuna parte.',
    pick: 'Scegli un file CSV o Excel (.xls, .xlsx)', step: (n) => `Passo ${n} di 3`, preview: 'Anteprima delle prime 5 righe',
    next: 'Avanti', back: 'Indietro', cancel: 'Chiudi', empty: 'Nessuna riga leggibile in questo file.', err: 'Impossibile leggere il file.',
    mapTitle: 'Collega le colonne', none: '— non importare —',
    f: { date: 'Data / data e ora', weight: 'Peso', height: 'Lunghezza / altezza', head: 'Circonferenza testa', med: 'Nome del farmaco', dose: 'Quantità di farmaco', note: 'Nota' },
    unitFor: 'Unità', dateOrder: 'Le date sono ambigue (es. 03/04/2025). Come sono scritte?', dmy: 'giorno/mese', mdy: 'mese/giorno',
    needDate: 'Scegli la colonna della data e almeno un dato da importare.',
    kidAsk: 'Per quale bimbo sono questi dati?', tempsDone: (n) => `, ${n} temperature`, tempsImported: (n) => `Importate anche ${n} temperature (Diario → Temperatura).`, vaxDone: (n) => `, ${n} ${n === 1 ? 'vaccino' : 'vaccini'}`, vaxImported: (n) => `Importati anche ${n} ${n === 1 ? 'vaccino' : 'vaccini'} (Diario → Vaccini): controlla i nomi.`, summary: (g, m, k) => `${g} misure, ${m} medicine, ${k} righe ignorate`,
    reasons: { noDate: 'data mancante o illeggibile', empty: 'nessun dato', badValue: 'valori non plausibili', outOfRange: 'data prima della nascita o futura', noName: 'dose senza nome del farmaco', duplicate: 'già presenti' },
    confirm: 'Importa', done: (g, m) => `Importate ${g} misure e ${m} medicine. Valutazioni e controlli delle dosi si aggiornano da soli.`,
    verify: 'Controlla che i valori importati siano giusti: l\'app non può verificarli.',
    recognized: 'Riconosciuto: esportazione di Baby Tracker', medTitle: 'Medicine trovate',
    medHelp: 'Lunibù non conosce i nomi commerciali: indica tu il principio attivo per attivare il controllo prudenziale.',
    medTimes: (n) => `${n} volte`, activeLbl: 'Principio attivo', noCheck: 'Nessun controllo', conc: 'Concentrazione (mg/ml, scritta su confezione e foglietto)', concIU: 'UI per goccia / per ml (scritte sulla confezione)', concOther: 'altra',
    notImported: (t, o) => [t && `${t} temperature`, o && `${o} altre attività`].filter(Boolean).join(' e ') + ' non importate (Lunibù non le registra)'
  },
  ru: {
    structHint: 'Файл распознаётся плохо? Скопируйте только структуру (названия листов и столбцов, без данных и фото) и отправьте её для поддержки.', structCopy: 'Скопировать структуру файла', structCopied: 'Структура скопирована',
    title: 'Импорт из CSV или Excel', local: 'Файл читается только на вашем телефоне и никуда не отправляется.',
    pick: 'Выберите файл CSV или Excel (.xls, .xlsx)', step: (n) => `Шаг ${n} из 3`, preview: 'Первые 5 строк',
    next: 'Далее', back: 'Назад', cancel: 'Закрыть', empty: 'В этом файле нет читаемых строк.', err: 'Не удалось прочитать файл.',
    mapTitle: 'Сопоставьте столбцы', none: '— не импортировать —',
    f: { date: 'Дата / дата и время', weight: 'Вес', height: 'Длина / рост', head: 'Окружность головы', med: 'Название лекарства', dose: 'Количество лекарства', note: 'Заметка' },
    unitFor: 'Единицы', dateOrder: 'Даты неоднозначны (например, 03/04/2025). Как они записаны?', dmy: 'день/месяц', mdy: 'месяц/день',
    needDate: 'Выберите столбец с датой и хотя бы одно данное для импорта.',
    kidAsk: 'Для какого ребёнка эти данные?', tempsDone: (n) => `, ${n} измерений температуры`, tempsImported: (n) => `Также импортировано измерений температуры: ${n} (Дневник → Температура).`, vaxDone: (n) => `, прививок: ${n}`, vaxImported: (n) => `Также импортировано прививок: ${n} (Дневник → Прививки): проверьте названия.`, summary: (g, m, k) => `${g} измерений, ${m} лекарств, ${k} строк пропущено`,
    reasons: { noDate: 'нет даты или она нечитаема', empty: 'нет данных', badValue: 'неправдоподобные значения', outOfRange: 'дата до рождения или в будущем', noName: 'доза без названия лекарства', duplicate: 'уже есть' },
    confirm: 'Импортировать', done: (g, m) => `Импортировано: ${g} измерений и ${m} лекарств. Оценки и проверки доз обновятся сами.`,
    verify: 'Проверьте, что импортированные значения верны: приложение не может это проверить.',
    recognized: 'Распознано: экспорт из Baby Tracker', medTitle: 'Найденные лекарства',
    medHelp: 'Lunibù не знает торговых названий: укажите действующее вещество, чтобы включить осторожную проверку.',
    medTimes: (n) => `${n} раз`, activeLbl: 'Действующее вещество', noCheck: 'Без проверки', conc: 'Концентрация (мг/мл, указана на упаковке и в инструкции)', concIU: 'МЕ на каплю / на мл (написано на упаковке)', concOther: 'другая',
    notImported: (t, o) => [t && `${t} измерений температуры`, o && `${o} других записей`].filter(Boolean).join(' и ') + ' не импортированы (Lunibù их не ведёт)'
  },
  en: {
    structHint: 'Is your file not recognized well? Copy only its structure (sheet and column names, no data, no photos) and send it to get support.', structCopy: 'Copy the file structure', structCopied: 'Structure copied',
    title: 'Import from CSV or Excel', local: 'The file is read only on your phone: it is not sent anywhere.',
    pick: 'Choose a CSV or Excel file (.xls, .xlsx)', step: (n) => `Step ${n} of 3`, preview: 'Preview of the first 5 rows',
    next: 'Next', back: 'Back', cancel: 'Close', empty: 'No readable rows in this file.', err: 'Unable to read the file.',
    mapTitle: 'Match the columns', none: '— do not import —',
    f: { date: 'Date / date and time', weight: 'Weight', height: 'Length / height', head: 'Head circumference', med: 'Medicine name', dose: 'Amount of medicine', note: 'Note' },
    unitFor: 'Unit', dateOrder: 'The dates are ambiguous (e.g. 03/04/2025). How are they written?', dmy: 'day/month', mdy: 'month/day',
    needDate: 'Choose the date column and at least one data item to import.',
    kidAsk: 'Which child is this data for?', tempsDone: (n) => `, ${n} temperature readings`, tempsImported: (n) => `Also imported ${n} temperature readings (Diary → Temperature).`, vaxDone: (n) => `, ${n} ${n === 1 ? 'vaccine' : 'vaccines'}`, vaxImported: (n) => `Also imported ${n} ${n === 1 ? 'vaccine' : 'vaccines'} (Diary → Vaccines): check the names.`, summary: (g, m, k) => `${g} measurements, ${m} medicines, ${k} rows ignored`,
    reasons: { noDate: 'missing or unreadable date', empty: 'no data', badValue: 'implausible values', outOfRange: 'date before birth or in the future', noName: 'dose without a medicine name', duplicate: 'already present' },
    confirm: 'Import', done: (g, m) => `Imported ${g} measurements and ${m} medicines. Assessments and dose checks update on their own.`,
    verify: 'Check that the imported values are correct: the app cannot verify them.',
    recognized: 'Recognized: Baby Tracker export', medTitle: 'Medicines found',
    medHelp: 'Lunibù does not know brand names: indicate the active ingredient yourself to turn on the cautionary check.',
    medTimes: (n) => `${n} ${n === 1 ? 'time' : 'times'}`, activeLbl: 'Active ingredient', noCheck: 'No check', conc: 'Concentration (mg/ml, written on the packaging and leaflet)', concIU: 'IU per drop / per ml (written on the packaging)', concOther: 'other',
    notImported: (t, o) => [t && `${t} temperature readings`, o && `${o} other activities`].filter(Boolean).join(' and ') + ' not imported (Lunibù does not record them)'
  }
};
const NAMES = { it: { paracetamolo: 'Paracetamolo', ibuprofene: 'Ibuprofene', vitaminaD: 'Vitamina D (colecalciferolo)' }, ru: { paracetamolo: 'Парацетамол', ibuprofene: 'Ибупрофен', vitaminaD: 'Витамин D (колекальциферол)' }, en: { paracetamolo: 'Paracetamol (acetaminophen)', ibuprofene: 'Ibuprofen', vitaminaD: 'Vitamin D (cholecalciferol)' } };
const UNITS = { weight: ['kg', 'g', 'lb'], height: ['cm', 'in'], head: ['cm', 'in'], dose: ['mg', 'ml'] };

// Struttura del file SENZA dati: nomi dei fogli, intestazioni e "forma" del primo valore di ogni colonna
// (cifre → 9, lettere → a). Serve a chiedere supporto senza condividere dati o foto.
export function maskValue(v) {
  const t = String(v ?? '').trim();
  if (!t) return '';
  return t.slice(0, 24).replace(/\p{L}/gu, 'a').replace(/\d/g, '9');
}
export function describe(sheets) {
  return sheets.filter((sh) => sh.rows.length).map((sh) => {
    const [head, ...body] = sh.rows;
    const cols = head.map((h, i) => {
      const v = body.find((r) => String(r[i] ?? '').trim())?.[i];
      return `  - ${String(h || '(vuota)').slice(0, 40)}: ${maskValue(v) || '—'}`;
    });
    return `Foglio "${sh.name}" (${body.length} righe)\n${cols.join('\n')}`;
  }).join('\n\n');
}

export default function ImportCsv({ lang, kids, active, growth, meds, setGrowth, setMeds, temps = [], setTemps, vaccines = [], setVaccines, onClose }) {
  const s = TX[lang];
  const [step, setStep] = useState(0);
  const [data, setData] = useState(null); // { rows }
  const [err, setErr] = useState('');
  const [map, setMap] = useState(null);
  const [units, setUnits] = useState({ weight: 'kg', height: 'cm', head: 'cm', dose: 'mg' });
  const [order, setOrder] = useState('dmy');
  const [kidIdx, setKidIdx] = useState(active);
  const [result, setResult] = useState(null);
  const [preset, setPreset] = useState(null);
  const [sel, setSel] = useState(() => {
    const saved = loadMedMap(), out = {};
    for (const [k, v] of Object.entries(saved)) {
      const chips = ACTIVE[v.active]?.conc || [];
      if (ACTIVE[v.active]?.kind === 'daily') { out[k] = { active: v.active, conc: v.conc > 0 ? 'other' : '', concOther: v.conc > 0 ? String(v.conc) : '' }; continue; }
      out[k] = { active: v.active || '', conc: v.conc > 0 ? (chips.includes(v.conc) ? String(v.conc) : 'other') : '', concOther: v.conc > 0 && !chips.includes(v.conc) ? String(v.conc) : '' };
    }
    return out;
  });
  const medMap = useMemo(() => Object.fromEntries(Object.entries(sel).filter(([, v]) => v.active).map(([k, v]) => {
    const c = v.conc === 'other' ? parseFloat(String(v.concOther).replace(',', '.')) : +v.conc;
    return [k, { active: v.active, conc: c > 0 ? c : null }];
  })), [sel]);

  const headers = data?.rows[0] || [];
  const body = useMemo(() => (data ? data.rows.slice(1) : []), [data]);
  const dState = useMemo(() => (map && map.date >= 0 ? dateOrderState(body.map((r) => r[map.date])) : { ambiguous: false, order: 'dmy' }), [map, body]);
  const effOrder = dState.ambiguous ? order : dState.order;

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      let rows;
      if (/\.(xlsx|xlsm|xls|ods)$/i.test(f.name) || /sheet|excel|opendocument/.test(f.type)) {
        // Excel (.xlsx, vecchio .xls) e LibreOffice (.ods): la libreria si carica solo quando serve.
        // Si leggono solo i valori delle celle: immagini e foto nel file vengono ignorate.
        const XLSX = await import('xlsx');
        const wb = XLSX.read(await f.arrayBuffer(), { cellDates: true, cellStyles: false, bookImages: false });
        const names = wb.SheetNames;
        const cell = xlsxCell;
        let best = null;
        const struct = [];
        for (const name of names) {
          const r = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: false }).map((row) => row.map(cell));
          struct.push({ name, rows: r });
          const g = r.length ? guessMapping(r[0]) : {};
          const score = detectPreset(r) ? 99 : Object.values(g).filter((x) => x >= 0).length;
          if (r.length > 1 && (!best || score > best.score)) best = { rows: r, score, name };
        }
        rows = best ? best.rows : [];
        setStructure(describe(struct));
        setSheets(names.length > 1 && best ? `${best.name} (${names.length})` : '');
      } else {
        rows = parseCsv(await f.text()).rows;
        setStructure(describe([{ name: f.name.replace(/.*\./, '').toUpperCase(), rows }]));
      }
      if (rows.length < 2) { setErr(s.empty); return; }
      setErr(''); setData({ rows }); setMap(guessMapping(rows[0])); setPreset(detectPreset(rows)); setStep(1);
    } catch { setErr(s.err); }
  };
  const [sheets, setSheets] = useState('');
  const [structure, setStructure] = useState('');
  const [copied, setCopied] = useState(false);
  const copyStructure = async () => { try { await navigator.clipboard.writeText(structure); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch {} };
  const ref = React.useRef(null);
  React.useEffect(() => { ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [step]);

  const kid = kids[kidIdx] || kids[0];
  const built = useMemo(() => {
    if (preset && step >= 1) return buildFromBabyTracker(data.rows, { kid, existing: { growth, meds, temps, vaccines }, medMap });
    if (step < 3 || !map) return null;
    return buildRecords(body, map, { order: effOrder, wUnit: units.weight, hUnit: units.height, headUnit: units.head, doseUnit: units.dose, kid, names: NAMES[lang], existing: { growth, meds } });
  }, [step, map, body, units, effOrder, kid, lang, preset, medMap]); // eslint-disable-line
  const mapOk = map && map.date >= 0 && ['weight', 'height', 'head', 'med'].some((f) => map[f] >= 0);
  const skipped = built ? Object.values(built.ignored).reduce((a, b) => a + b, 0) : 0;
  const reasons = built ? Object.entries(built.ignored).filter(([k, n]) => n && s.reasons[k]).map(([k, n]) => `${s.reasons[k]}: ${n}`).join('; ') : '';
  const medList = built && preset ? summarizeMeds(built.meds) : [];
  const setSelFor = (key, patch) => setSel((p) => ({ ...p, [key]: { active: '', conc: '', concOther: '', ...p[key], ...patch } }));

  // Suggerimento: nomi che sembrano vitamina D (o paracetamolo/ibuprofene) preselezionati, l'utente può cambiarli
  const medKeys = medList.map((m) => m.key + '\u0000' + m.name).join('\u0001');
  React.useEffect(() => {
    setSel((p) => {
      const add = {};
      for (const m of medList) if (!p[m.key]) { const a = suggestActive(m.name); if (a) add[m.key] = { active: a, conc: '', concOther: '' }; }
      return Object.keys(add).length ? { ...p, ...add } : p;
    });
  }, [medKeys]); // eslint-disable-line

  const confirm = () => {
    if (built.growth.length) setGrowth([...growth, ...built.growth]);
    if (built.meds.length) setMeds([...meds, ...built.meds]);
    if (built.temps?.length && setTemps) setTemps([...temps, ...built.temps]);
    if (built.vaccines?.length && setVaccines) setVaccines([...vaccines, ...built.vaccines]);
    if (preset) saveMedMap(medMap);
    setResult(s.done(built.growth.length, built.meds.length) + (built.temps?.length ? ' ' + s.tempsImported(built.temps.length) : '') + (built.vaccines?.length ? ' ' + s.vaxImported(built.vaccines.length) : ''));
  };

  return (
    <motion.section ref={ref} className="diary-form imp" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} aria-label={s.title}>
      <h3>{s.title} {step > 0 && !result && <small className="muted">· {s.step(step)}</small>}</h3>
      <p className="small muted">{s.local}</p>
      {preset && step >= 1 && !result && <p className="small" role="status"><strong>{s.recognized}</strong></p>}
      {sheets && step === 1 && <p className="small muted">{lang === 'ru' ? 'Лист' : lang === 'en' ? 'Sheet' : 'Foglio'}: {sheets}</p>}
      {structure && step >= 1 && !result && (
        <div className="struct-box">
          <p className="small muted">{s.structHint}</p>
          <button type="button" className="btn ghost small" onClick={copyStructure}>{copied ? `✓ ${s.structCopied}` : s.structCopy}</button>
        </div>
      )}

      {result ? (
        <>
          <p role="status"><strong>{result}</strong></p>
          <p className="small muted">{s.verify}</p>
          <button className="btn primary" onClick={onClose}>{s.cancel}</button>
        </>
      ) : step === 0 ? (
        <>
          <label className="field"><span>{s.pick}</span><input type="file" accept=".csv,.txt,.xlsx,.xls,.xlsm,.ods,text/csv,text/plain,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.oasis.opendocument.spreadsheet" onChange={onFile} /></label>
          {err && <p className="small" role="alert">{err}</p>}
          <div className="row"><button className="btn ghost" onClick={onClose}>{s.cancel}</button></div>
        </>
      ) : step === 1 ? (
        <>
          <p className="small"><strong>{s.preview}</strong></p>
          <div className="imp-table" tabIndex={0}>
            <table><thead><tr>{headers.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>{body.slice(0, 5).map((r, i) => <tr key={i}>{headers.map((_, j) => <td key={j}>{r[j]}</td>)}</tr>)}</tbody></table>
          </div>
          <div className="row"><button className="btn ghost" onClick={() => setStep(0)}>{s.back}</button>
            <motion.button className="btn primary" onClick={() => setStep(preset && !medList.length ? 3 : 2)} {...tap}>{s.next}</motion.button></div>
        </>
      ) : step === 2 && preset ? (
        medList.length ? (
          <>
            <p className="small"><strong>{s.medTitle}</strong></p>
            <p className="small muted">{s.medHelp}</p>
            {medList.map((m) => {
              const v = sel[m.key] || { active: '', conc: '', concOther: '' };
              const a = ACTIVE[v.active];
              return (
                <div key={m.key} className="imp-med">
                  <label className="field"><span><strong>{m.name}</strong> · {s.medTimes(m.count)}</span>
                    <select aria-label={`${s.activeLbl}: ${m.name}`} value={v.active} onChange={(e) => setSelFor(m.key, { active: e.target.value, conc: '', concOther: '' })}>
                      <option value="">{s.noCheck}</option>
                      {Object.keys(ACTIVE).map((k) => <option key={k} value={k}>{NAMES[lang][k] || k}</option>)}
                    </select></label>
                  {a?.kind === 'daily' && (
                    <label className="field"><span>{s.concIU}</span>
                      <input inputMode="decimal" value={v.concOther} onChange={(e) => setSelFor(m.key, { conc: 'other', concOther: e.target.value })} /></label>
                  )}
                  {a?.conc && m.ml && (
                    <div className="field"><span>{s.conc}</span>
                      <div className="chips">
                        {[...a.conc, 'other'].map((c) => (
                          <button type="button" key={c} aria-pressed={String(v.conc) === String(c)} className={`chip ${String(v.conc) === String(c) ? 'on' : ''}`} onClick={() => setSelFor(m.key, { conc: c })}>
                            {c === 'other' ? s.concOther : `${c} mg/ml`}</button>
                        ))}
                        {v.conc === 'other' && <input className="mini-input" inputMode="decimal" aria-label="mg/ml" value={v.concOther} placeholder="mg/ml" onChange={(e) => setSelFor(m.key, { concOther: e.target.value })} />}
                      </div></div>
                  )}
                </div>
              );
            })}
            <div className="row"><button className="btn ghost" onClick={() => setStep(1)}>{s.back}</button>
              <motion.button className="btn primary" onClick={() => setStep(3)} {...tap}>{s.next}</motion.button></div>
          </>
        ) : null
      ) : step === 2 ? (
        <>
          <p className="small"><strong>{s.mapTitle}</strong></p>
          {FIELDS.map((f) => (
            <div key={f} className="imp-map">
              <label className="field"><span>{s.f[f]}</span>
                <select value={map[f]} onChange={(e) => setMap({ ...map, [f]: +e.target.value })}>
                  <option value={-1}>{s.none}</option>
                  {headers.map((h, i) => <option key={i} value={i}>{h || `#${i + 1}`}</option>)}
                </select></label>
              {UNITS[f] && map[f] >= 0 && (
                <label className="field narrow"><span>{s.unitFor}</span>
                  <select value={units[f]} onChange={(e) => setUnits({ ...units, [f]: e.target.value })}>{UNITS[f].map((u) => <option key={u}>{u}</option>)}</select></label>
              )}
            </div>
          ))}
          {dState.ambiguous && (
            <fieldset className="flags"><legend>{s.dateOrder}</legend>
              <div className="seg small" role="radiogroup">
                {['dmy', 'mdy'].map((o) => <button key={o} role="radio" aria-checked={order === o} className={order === o ? 'on' : ''} onClick={() => setOrder(o)}><span>{s[o]}</span></button>)}
              </div></fieldset>
          )}
          {!mapOk && <p className="small muted">{s.needDate}</p>}
          <div className="row"><button className="btn ghost" onClick={() => setStep(1)}>{s.back}</button>
            <motion.button className="btn primary" disabled={!mapOk} onClick={() => setStep(3)} {...tap}>{s.next}</motion.button></div>
        </>
      ) : (
        <>
          {kids.length > 1 && (
            <label className="field"><span>{s.kidAsk}</span>
              <select value={kidIdx} onChange={(e) => setKidIdx(+e.target.value)}>{kids.map((k, i) => <option key={k.id} value={i}>{k.name || k.birth}</option>)}</select></label>
          )}
          <p role="status"><strong>{s.summary(built.growth.length, built.meds.length, skipped - (built.ignored.otherActivities || 0)) + (built.temps?.length ? s.tempsDone(built.temps.length) : '') + (built.vaccines?.length ? s.vaxDone(built.vaccines.length) : '')}</strong>{reasons && <> ({reasons})</>}</p>
          {preset && built.ignored.otherActivities > 0 && <p className="small muted">{s.notImported(0, built.ignored.otherActivities)}</p>}
          <p className="small muted">{s.verify}</p>
          <div className="row"><button className="btn ghost" onClick={() => setStep(preset && !medList.length ? 1 : 2)}>{s.back}</button>
            <motion.button className="btn primary" disabled={!built.growth.length && !built.meds.length && !built.temps?.length && !built.vaccines?.length} onClick={confirm} {...tap}>{s.confirm}</motion.button></div>
        </>
      )}
    </motion.section>
  );
}
