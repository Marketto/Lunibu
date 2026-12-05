import React, { lazy, Suspense, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { t } from '../lib/i18n.js';
import { validKid } from '../lib/age.js';
import { KidForm } from './KidForm.jsx';
import { LangSwitch, Wait, tap } from './Common.jsx';
import { useAudio } from '../lib/audio/useAudio.jsx';
import InstallCard from './Install.jsx';
import { ShareCard, VersionLine } from './Share.jsx';

import { TERMS } from '../lib/terms.js';
import { BIRTH_TEXT } from './birthText.js';
import { localDate } from '../lib/util.js';
import { THEMES, loadTheme, saveTheme } from '../lib/theme.js';
import ErrorBoundary from './ErrorBoundary.jsx';
const SyncCard = lazy(() => import('./SyncCard.jsx'));
const KidSections = lazy(() => import('./KidSections.jsx'));
const KEYS = ['birth', 'istat', 'region', 'expecting'];

export default function Settings({ lang, setLang, kids, setKids, onReset, syncState, onSync, onKidPatch, onOpenVax, placeNotes = [], setPlaceNotes }) {
  const s = t(lang);
  const audio = useAudio();
  const [draft, setDraft] = useState(kids);
  const [saved, setSaved] = useState(false);
  const [theme, setTheme] = useState(loadTheme);
  const [confirmReset, setConfirmReset] = useState(false);
  const [rmIdx, setRmIdx] = useState(null); // bimbo già salvato di cui si chiede conferma di eliminazione
  const today = localDate();
  const valid = draft.length > 0 && draft.every((k) => validKid(k));
  const dirty = JSON.stringify(draft) !== JSON.stringify(kids);
  // spunte e altri campi scritti subito (fuori dal pulsante Salva): vanno sia allo stato sia alla bozza
  const patchKid = (id, patch) => { setDraft((d) => d.map((x) => (x.id === id ? { ...x, ...patch } : x))); onKidPatch?.(id, patch); };

  return (
    <div>
      <h1 style={{ marginTop: 6 }}>{s.kids}</h1>
      <AnimatePresence>
        {draft.map((k, i) => (
          <KidForm key={i} kid={k} index={i} lang={lang}
            onChange={(nk) => { setDraft((d) => d.map((x, j) => (j === i ? nk : x))); setSaved(false); }}
            onRemove={draft.length > 1 ? () => (k.id ? setRmIdx(i) : setDraft((d) => d.filter((_, j) => j !== i))) : null}>
            {(() => {
              const saved = k.id && kids.find((x) => x.id === k.id);
              if (!saved) return <p className="small muted">{BIRTH_TEXT[lang].saveFirst}</p>;
              return (
                <ErrorBoundary lang={lang}><Suspense fallback={<Wait />}>
                  <KidSections kid={saved} lang={lang} dirty={KEYS.some((f) => (k[f] || '') !== (saved[f] || ''))}
                    onPatch={(patch) => patchKid(k.id, patch)} onOpenVax={() => onOpenVax?.(k.id)} placeNotes={placeNotes} setPlaceNotes={setPlaceNotes} />
                </Suspense></ErrorBoundary>
              );
            })()}
          </KidForm>
        ))}
      </AnimatePresence>
      {rmIdx !== null && draft[rmIdx] && (
        <div className="note urgent" role="alert" style={{ flexDirection: 'column' }}>
          <span>{s.removeKidConfirm}</span>
          <div className="row" style={{ width: '100%', marginTop: 10 }}>
            <button className="btn" onClick={() => setRmIdx(null)}>{s.back}</button>
            <button className="btn danger" style={{ background: 'var(--urg-ink)', color: '#fff' }}
              onClick={() => { setDraft((d) => d.filter((_, j) => j !== rmIdx)); setSaved(false); setRmIdx(null); }}>{s.remove}</button>
          </div>
        </div>
      )}
      <div className="row">
        {draft.length < 6 && (
          <motion.button className="btn" onClick={() => setDraft((d) => [...d, { birth: '', name: '' }])} {...tap}>＋ {s.addKid}</motion.button>
        )}
        <motion.button className="btn primary" disabled={!valid || !dirty} {...tap}
          onClick={() => { setKids(draft.map((k) => { const live = kids.find((x) => x.id === k.id)?.checklist; return { ...k, birth: k.birth, name: (k.name || '').trim(), ...(live ? { checklist: live } : {}) }; })); setSaved(true); }}>
          {saved && !dirty ? `✓ ${s.save}` : s.save}
        </motion.button>
      </div>
      <p className="muted small" style={{ marginTop: 12 }}>{s.privacyNote}</p>

      <ErrorBoundary lang={lang}><Suspense fallback={<Wait />}><SyncCard lang={lang} state={syncState} onMerge={onSync} /></Suspense></ErrorBoundary>

      <InstallCard lang={lang} />
      <ShareCard lang={lang} />

      <h2 style={{ marginTop: 30 }}>{s.language}</h2>
      <div style={{ marginTop: 10 }} data-tour="lang"><LangSwitch lang={lang} setLang={setLang} /></div>

      <h2 style={{ marginTop: 30 }}>{s.appearance}</h2>
      <div data-tour="theme" className="lang-switch theme-switch" role="group" aria-label={s.appearance} style={{ marginTop: 10, flexWrap: 'wrap' }}>
        {THEMES.map((k) => (
          <button key={k} aria-pressed={theme === k} className={theme === k ? 'on' : ''} onClick={() => { setTheme(k); saveTheme(k); }}>
            <i className="ls-bg" style={{ display: theme === k ? 'block' : 'none' }} />
            <span>{theme === k ? '✓ ' : ''}{s[{ auto: 'themeAuto', light: 'themeLight', dark: 'themeDark', hc: 'themeHc' }[k]]}</span>
          </button>
        ))}
      </div>
      <p className="muted small" style={{ marginTop: 6 }}>{s.themeHint}</p>

      <button className="toggle-row" style={{ width: '100%', textAlign: 'left', marginTop: 24 }} onClick={audio.toggleAmbient} role="switch" aria-checked={audio.ambient}>
        <span>
          <strong>{s.ambientOnLabel}</strong>
          <span className="muted small" style={{ display: 'block', marginTop: 2 }}>{s.ambientHint}</span>
        </span>
        <span className={`switch ${audio.ambient ? 'on' : ''}`}><motion.i layout transition={{ type: 'spring', stiffness: 500, damping: 30 }} /></span>
      </button>

      <div style={{ marginTop: 30 }}>
        <AnimatePresence mode="wait">
          {!confirmReset ? (
            <motion.button key="a" className="btn danger block" onClick={() => setConfirmReset(true)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              {s.resetAll}
            </motion.button>
          ) : (
            <motion.div key="b" className="note urgent" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} style={{ flexDirection: 'column' }}>
              <span>{s.resetConfirm}</span>
              <div className="row" style={{ width: '100%', marginTop: 10 }}>
                <button className="btn" onClick={() => setConfirmReset(false)}>{s.back}</button>
                <button className="btn danger" style={{ background: 'var(--urg-ink)', color: '#fff' }} onClick={onReset}>{s.resetAll}</button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <a className="btn block" style={{ marginTop: 14, textDecoration: 'none' }} href="#condizioni">{TERMS[lang].title}</a>
      <p className="footnote">{s.disclaimer}</p>
      <p className="small muted" style={{ marginTop: 24, textAlign: 'center' }}><VersionLine lang={lang} /></p>
    </div>
  );
}
