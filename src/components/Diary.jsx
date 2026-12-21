import React, { lazy, Suspense, useState } from 'react';
import { motion } from 'framer-motion';
import { spring, tap } from './Common.jsx';
import { monthsAt } from '../lib/growth.js';
import { MILESTONE_TEXT, t } from '../lib/i18n.js';
import Milestones from './Milestones.jsx';
import Fever from './Fever.jsx';
import Vaccines from './diary/Vaccines.jsx';
import { VAX_TEXT } from './diary/vaccineText.js';
import { FEVER_TEXT } from '../lib/feverText.js';
import { DIARY_TEXT } from './diary/text.js';
import { PAPPA_TEXT } from './pappaText.js';
import { isExpecting } from '../lib/age.js';
import { today } from './diary/utils.js';
import { Growth } from './diary/Growth.jsx';
import { Meds } from './diary/Meds.jsx';
import { downloadCsv } from './diary/downloadCsv.js';

export { DIARY_TEXT };

const ImportCsv = lazy(() => import('./ImportCsv.jsx'));
const Pappa = lazy(() => import('./Pappa.jsx'));
const IMPORT_BTN = { it: 'Importa da un\'altra app (CSV)', ru: 'Импорт из другого приложения (CSV)', en: 'Import from another app (CSV)' };

const TABS = ['growth', 'meds', 'temp', 'vax', 'miles', 'pappa'];

/* ---------- Pagina Diario ---------- */
export default function Diary({ lang, kids, active, setActive, growth, meds, setGrowth, setMeds, setKid, medPlans = [], setMedPlans, milestones = [], setMilestones, temps = [], setTemps, vaccines = [], setVaccines, meals = [], setMeals, initialTab }) {
  const s = DIARY_TEXT[lang];
  const [tab, setTab] = useState(TABS.includes(initialTab) ? initialTab : 'growth');
  const [importing, setImporting] = useState(false);
  const kid = kids[Math.max(0, active)];
  const waiting = isExpecting(kid);
  const months = kid && !waiting ? Math.floor(monthsAt(kid.birth, today())) : null;
  if (waiting) {
    return (
      <div className="diary">
        <h1>{s.title}</h1>
        <p className="lead" role="status">{t(lang).diaryAfterBirth}</p>
      </div>
    );
  }
  return (
    <div className="diary">
      <h1>{s.title}</h1>
      <p className="lead">{s.sub}</p>
      <div className="seg big six" role="tablist">
        {TABS.map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)} role="tab" aria-selected={tab === k} data-tour={k === 'temp' ? 'diary-temp' : k === 'vax' ? 'diary-vax' : k === 'pappa' ? 'diary-pappa' : undefined}>
            {tab === k && <motion.i layoutId="diary-tab" className="seg-pill" transition={spring} />}
            <span>{k === 'growth' ? s.tabGrowth : k === 'meds' ? s.tabMeds : k === 'temp' ? FEVER_TEXT[lang].tab : k === 'vax' ? VAX_TEXT[lang].tab : k === 'pappa' ? PAPPA_TEXT[lang].tab : MILESTONE_TEXT[lang].tab}</span>
          </button>
        ))}
      </div>
      {tab === 'growth' && !kid.sex && (
        <motion.div className="sex-ask" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <p>{s.sexAsk}</p>
          <div className="row">
            <motion.button className="btn" onClick={() => setKid({ ...kid, sex: 'm' })} {...tap}>{s.boy}</motion.button>
            <motion.button className="btn" onClick={() => setKid({ ...kid, sex: 'f' })} {...tap}>{s.girl}</motion.button>
          </div>
        </motion.div>
      )}
      {tab === 'growth' && kid.sex && (
        <>
          {months < 24 && (
            <details className="ga"><summary>{s.pretermQ}</summary><label className="field"><span>{s.preterm}</span>
              <select value={kid.gaWeeks || ''} onChange={(e) => setKid({ ...kid, gaWeeks: e.target.value ? +e.target.value : undefined })}>
                <option value="">≥ 37</option>
                {Array.from({ length: 15 }, (_, i) => 22 + i).map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </label></details>
          )}
          <Growth lang={lang} kid={kid} growth={growth} setGrowth={setGrowth} />
        </>
      )}
      {tab === 'meds' && <Meds lang={lang} kid={kid} months={months} meds={meds} setMeds={setMeds} growth={growth} medPlans={medPlans} setMedPlans={setMedPlans} temps={temps} />}
      {tab === 'temp' && <Fever lang={lang} kid={kid} temps={temps} setTemps={setTemps} meds={meds} growth={growth} onExport={(range) => downloadCsv({ kid, lang, meds, growth, temps, vaccines, range })} />}
      {tab === 'vax' && <Vaccines lang={lang} kid={kid} vaccines={vaccines} setVaccines={setVaccines} onExport={() => downloadCsv({ kid, lang, meds, growth, temps, vaccines })} />}
      {tab === 'pappa' && <Suspense fallback={null}><Pappa lang={lang} kid={kid} months={months} meals={meals} setMeals={setMeals} /></Suspense>}
      {tab === 'miles' && <Milestones lang={lang} kid={kid} milestones={milestones} setMilestones={setMilestones} />}
      {importing
        ? <Suspense fallback={null}><ImportCsv lang={lang} kids={kids.filter((k) => !isExpecting(k))} active={Math.max(0, kids.filter((k) => !isExpecting(k)).indexOf(kid))} growth={growth} meds={meds} setGrowth={setGrowth} setMeds={setMeds} temps={temps} setTemps={setTemps} vaccines={vaccines} setVaccines={setVaccines} onClose={() => setImporting(false)} /></Suspense>
        : <button className="btn ghost wide" style={{ marginTop: 14 }} onClick={() => setImporting(true)}>⤒ {IMPORT_BTN[lang]}</button>}
    </div>
  );
}
