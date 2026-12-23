// Report per la pediatra: grafico della temperatura, misure e medicine di un periodo, da stampare o salvare in PDF.
// Contiene solo i dati inseriti dai genitori: nessun consiglio né dose suggerita.
import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { tap } from '../Common.jsx';
import { FeverChart } from '../Fever.jsx';
import { LOCALE } from '../../lib/i18n.js';
import { lastEpisode, reportData } from '../../lib/report.js';
import { latestWeight, toMg } from '../../lib/meds.js';
import { localDateTime } from '../../lib/util.js';
import { ageInMonths } from '../../lib/age.js';

const TEXT = {
  it: {
    open: 'Report per la pediatra', title: 'Diario di temperatura e medicine',
    period: 'Periodo', last: 'Ultimo periodo', lastHint: 'Dall\'ultima febbre o medicina, all\'indietro fino a 24 ore senza febbre né medicine.',
    none: 'Nessuna febbre o medicina registrata.', h24: 'Ultime 24 ore', d3: 'Ultimi 3 giorni', d7: 'Ultimi 7 giorni', custom: 'Scegli date',
    from: 'Dal', to: 'Al', counts: (t, m) => `${t} misure · ${m} medicine`, print: 'Stampa o salva PDF', csv: 'CSV del periodo', close: 'Chiudi',
    child: 'Bambino/a', born: 'nato/a il', bornF: 'nata il', bornM: 'nato il', age: (y, m) => (y ? `${y} ${y === 1 ? 'anno' : 'anni'}${m ? ` e ${m} ${m === 1 ? 'mese' : 'mesi'}` : ''}` : `${m} ${m === 1 ? 'mese' : 'mesi'}`),
    weight: (kg, d) => `Ultimo peso registrato: ${kg} kg (${d})`, temps: 'Temperature', meds: 'Medicine',
    cols: { at: 'Data e ora', t: '°C', site: 'Sede', hot: 'Sembra caldo', note: 'Nota', name: 'Medicina', route: 'Via', amount: 'Quantità', mg: 'mg' },
    yes: 'sì', noTemps: 'Nessuna temperatura nel periodo.', noMeds: 'Nessuna medicina nel periodo.', made: (d) => `Creato con Lunibù il ${d}`,
    foot: 'Dati inseriti dai genitori nell\'app Lunibù. Non è un documento clinico e non sostituisce la valutazione del pediatra.',
    chartNote: 'P = paracetamolo, I = ibuprofene. Linea tratteggiata: 38 °C.', check: 'Elenco corrispondente'
  },
  ru: {
    open: 'Отчёт для педиатра', title: 'Дневник температуры и лекарств',
    period: 'Период', last: 'Последний период', lastHint: 'От последней температуры или лекарства назад до 24 часов без температуры и лекарств.',
    none: 'Нет записанной температуры или лекарств.', h24: 'Последние 24 часа', d3: 'Последние 3 дня', d7: 'Последние 7 дней', custom: 'Выбрать даты',
    from: 'С', to: 'По', counts: (t, m) => `измерений: ${t} · лекарств: ${m}`, print: 'Печать или PDF', csv: 'CSV за период', close: 'Закрыть',
    child: 'Ребёнок', born: 'дата рождения', bornF: 'дата рождения', bornM: 'дата рождения', age: (y, m) => (y ? `${y} г. ${m ? `${m} мес.` : ''}`.trim() : `${m} мес.`),
    weight: (kg, d) => `Последний записанный вес: ${kg} кг (${d})`, temps: 'Температура', meds: 'Лекарства',
    cols: { at: 'Дата и время', t: '°C', site: 'Место', hot: 'Кажется горячим', note: 'Заметка', name: 'Лекарство', route: 'Путь', amount: 'Количество', mg: 'мг' },
    yes: 'да', noTemps: 'Нет измерений за период.', noMeds: 'Нет лекарств за период.', made: (d) => `Создано в Lunibù ${d}`,
    foot: 'Данные внесены родителями в приложение Lunibù. Это не медицинский документ и он не заменяет осмотр педиатра.',
    chartNote: 'P = парацетамол, I = ибупрофен. Пунктир: 38 °C.', check: 'Соответствует списку'
  },
  en: {
    open: 'Report for the pediatrician', title: 'Temperature and medicine diary',
    period: 'Period', last: 'Latest period', lastHint: 'From the latest fever or medicine, back to a 24-hour gap with no fever or medicine.',
    none: 'No fever or medicine logged.', h24: 'Last 24 hours', d3: 'Last 3 days', d7: 'Last 7 days', custom: 'Pick dates',
    from: 'From', to: 'To', counts: (t, m) => `${t} readings · ${m} medicines`, print: 'Print or save PDF', csv: 'CSV for the period', close: 'Close',
    child: 'Child', born: 'born', bornF: 'born', bornM: 'born', age: (y, m) => (y ? `${y} yr${y === 1 ? '' : 's'}${m ? ` ${m} mo` : ''}` : `${m} mo`),
    weight: (kg, d) => `Latest logged weight: ${kg} kg (${d})`, temps: 'Temperatures', meds: 'Medicines',
    cols: { at: 'Date and time', t: '°C', site: 'Site', hot: 'Feels hot', note: 'Note', name: 'Medicine', route: 'Route', amount: 'Amount', mg: 'mg' },
    yes: 'yes', noTemps: 'No temperatures in this period.', noMeds: 'No medicines in this period.', made: (d) => `Made with Lunibù on ${d}`,
    foot: 'Data entered by the parents in the Lunibù app. This is not a clinical document and does not replace the pediatrician\'s assessment.',
    chartNote: 'P = paracetamol, I = ibuprofen. Dashed line: 38 °C.', check: 'Matching list'
  }
};

const H = 3600000;
const fmt = (iso, lang) => new Date(iso).toLocaleString(LOCALE[lang], { dateStyle: 'short', timeStyle: 'short' });
const dec = (n, lang) => (n == null ? '–' : (+n).toFixed(1).replace('.', lang === 'en' ? '.' : ','));
const toLocalInput = (iso) => localDateTime(new Date(iso));

export default function FeverReport({ lang, kid, temps, meds, growth, s: fs, onCsv }) {
  const t = TEXT[lang];
  const [open, setOpen] = useState(false);
  const episode = useMemo(() => lastEpisode({ temps, meds, kidId: kid.id }), [temps, meds, kid.id]);
  const [mode, setMode] = useState('last');
  const now = Date.now();
  const [custom, setCustom] = useState(() => ({ from: toLocalInput(new Date(now - 3 * 24 * H).toISOString()), to: toLocalInput(new Date(now).toISOString()) }));
  const range = useMemo(() => {
    const n = new Date().toISOString();
    if (mode === 'last') return episode;
    if (mode === 'custom') {
      const f = new Date(custom.from), e = new Date(custom.to);
      return isNaN(f) || isNaN(e) || f > e ? null : { from: f.toISOString(), to: e.toISOString() };
    }
    const h = { h24: 24, d3: 72, d7: 168 }[mode];
    return { from: new Date(Date.now() - h * H).toISOString(), to: n };
  }, [mode, custom, episode]);
  const data = useMemo(() => (range ? reportData({ temps, meds, kidId: kid.id, ...range }) : { temps: [], meds: [] }), [range, temps, meds, kid.id]);
  const readings = data.temps.filter((x) => typeof x.value === 'number').map((x) => ({ id: x.id, t: new Date(x.at).getTime(), value: x.value }));
  const doses = data.meds.filter((m) => m.active === 'paracetamolo' || m.active === 'ibuprofene').map((m) => ({ id: m.id, active: m.active, t: new Date(m.at).getTime() }));
  const empty = !data.temps.length && !data.meds.length;
  const w = range ? latestWeight(growth, kid.id, range.to) : null;
  const months = ageInMonths(kid.birth, range ? new Date(range.to) : new Date());

  const chart = (wide) => (range ? <FeverChart readings={readings} doses={doses} s={fs} lang={lang} from={range.from} to={range.to} wide={wide} /> : null);
  const modes = ['last', 'h24', 'd3', 'd7', 'custom'];

  const sheet = range && (
    <div className="fever-report" aria-hidden={!open}>
      <header>
        <p className="fr-brand">Lunibù</p>
        <h1>{t.title}</h1>
        <p><strong>{kid.name || t.child}</strong>{kid.birth && <> · {kid.sex === 'f' ? t.bornF : kid.sex === 'm' ? t.bornM : t.born} {new Date(kid.birth).toLocaleDateString(LOCALE[lang])} · {t.age(Math.floor(months / 12), months % 12)}</>}</p>
        <p>{t.period}: <strong>{fmt(range.from, lang)} – {fmt(range.to, lang)}</strong></p>
        {w && <p>{t.weight(dec(w.kg, lang).replace(/[.,]0$/, ''), new Date(w.date).toLocaleDateString(LOCALE[lang]))}</p>}
      </header>
      {readings.length > 0 && <section className="fr-chart">{chart(true)}<p className="fr-small">{t.chartNote}</p></section>}
      <section>
        <h2>{t.temps}</h2>
        {data.temps.length ? (
          <table>
            <thead><tr><th>{t.cols.at}</th><th>{t.cols.t}</th><th>{t.cols.site}</th><th>{t.cols.hot}</th><th>{t.cols.note}</th></tr></thead>
            <tbody>{data.temps.map((x) => (
              <tr key={x.id} className={(x.value >= 38 || x.feelsHot) ? 'hi' : ''}><td>{fmt(x.at, lang)}</td><td>{x.value != null ? dec(x.value, lang) : '–'}</td><td>{x.site ? fs.sites[x.site] : ''}</td><td>{x.feelsHot ? t.yes : ''}</td><td>{[x.check ? `${t.check}: ${fs[{ g: 'greenTitle', a: 'amberTitle', r: 'redTitle' }[x.check.level]]}` : '', x.note || ''].filter(Boolean).join(' · ')}</td></tr>
            ))}</tbody>
          </table>
        ) : <p>{t.noTemps}</p>}
      </section>
      <section>
        <h2>{t.meds}</h2>
        {data.meds.length ? (
          <table>
            <thead><tr><th>{t.cols.at}</th><th>{t.cols.name}</th><th>{t.cols.route}</th><th>{t.cols.amount}</th><th>{t.cols.mg}</th><th>{t.cols.note}</th></tr></thead>
            <tbody>{data.meds.map((m) => {
              const mg = toMg(m);
              return <tr key={m.id}><td>{fmt(m.at, lang)}</td><td>{m.name}</td><td>{m.route || ''}</td><td>{m.amount} {m.unit}{m.conc ? ` (${m.conc} mg/ml)` : ''}</td><td>{mg ? Math.round(mg * 10) / 10 : ''}</td><td>{m.note || ''}</td></tr>;
            })}</tbody>
          </table>
        ) : <p>{t.noMeds}</p>}
      </section>
      <footer><p>{t.foot}</p><p>{t.made(new Date().toLocaleString(LOCALE[lang], { dateStyle: 'short', timeStyle: 'short' }))}</p></footer>
    </div>
  );

  return (
    <>
      <motion.button className="btn wide fever-report-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open} {...tap}>📄 {t.open}</motion.button>
      <AnimatePresence>
        {open && (
          <motion.section className="chart-card fr-panel" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <h3>{t.period}</h3>
            <div className="fr-modes" role="radiogroup" aria-label={t.period}>
              {modes.map((m) => <button key={m} type="button" role="radio" aria-checked={mode === m} className={`chip ${mode === m ? 'on' : ''}`} onClick={() => setMode(m)}>{t[m]}</button>)}
            </div>
            {mode === 'last' && <p className="small muted">{episode ? t.lastHint : t.none}</p>}
            {mode === 'custom' && (
              <div className="fr-dates">
                <label className="field"><span>{t.from}</span><input type="datetime-local" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} /></label>
                <label className="field"><span>{t.to}</span><input type="datetime-local" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} /></label>
              </div>
            )}
            {range && (
              <>
                <p className="small"><strong>{fmt(range.from, lang)} – {fmt(range.to, lang)}</strong> · {t.counts(data.temps.length, data.meds.length)}</p>
                {chart(false)}
                <div className="row fr-actions">
                  <motion.button className="btn primary" disabled={empty} onClick={() => window.print()} {...tap}>🖨️ {t.print}</motion.button>
                  <motion.button className="btn ghost" disabled={empty} onClick={() => onCsv(range)} {...tap}>⤓ {t.csv}</motion.button>
                </div>
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>
      {open && sheet && createPortal(sheet, document.body)}
    </>
  );
}
