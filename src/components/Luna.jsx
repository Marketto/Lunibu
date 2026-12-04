import React, { useId, useRef, useState, useEffect } from 'react';

// Luna: falce di luna kawaii con cuffietta lilla e pompon a stella (mascotte).
// Frasi di incoraggiamento generiche: nessun consiglio, nessuna affermazione di salute.
export const LUNA_TEXT = {
  it: { label: 'Luna, la mascotte di Lunibù: tocca per salutare', phrases: ['Ciao!', 'Che bello vederti!', 'Un passo alla volta.', 'Ci sono anch’io!'] },
  ru: { label: 'Луна, талисман «Лунибу»: нажмите, чтобы поздороваться', phrases: ['Привет!', 'Как хорошо вас видеть!', 'Шаг за шагом.', 'Я тоже здесь!'] },
  en: { label: 'Luna, the Lunibù mascot: tap to say hello', phrases: ['Hello!', 'So nice to see you!', 'One step at a time.', 'I’m here too!'] }
};

// Corpo della mascotte (viewBox 0 0 160 170); gli id dei gradienti arrivano da useId
export function LunaArt({ u, mood = 'happy', animated = false }) {
  const g = (n) => `${u}${n}`;
  const body = 'M96 22a62 62 0 1 0 34 104A50 50 0 0 1 96 22z';
  const eye = (cx) => (mood === 'sleepy'
    ? <path d={`M${cx - 5} 85q5 5 10 0`} stroke="#2e2f57" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    : (
      <g className={animated ? 'luna-eye' : undefined}>
        <ellipse cx={cx} cy="84" rx="5.2" ry="6.5" fill="#2e2f57" />
        <circle cx={cx + 1.8} cy="81.6" r="2.184" fill="#fff" /><circle cx={cx - 1.6} cy="86.2" r="1.04" fill="#fff" />
      </g>
    ));
  return (
    <>
      <defs>
        <radialGradient id={g('body')} cx="38%" cy="30%" r="75%"><stop offset="0" stopColor="#fff6d8" /><stop offset=".55" stopColor="#f9dc93" /><stop offset="1" stopColor="#e4b45a" /></radialGradient>
        <radialGradient id={g('rim')} cx="70%" cy="75%" r="60%"><stop offset=".6" stopColor="#e4b45a" stopOpacity="0" /><stop offset="1" stopColor="#c88f3a" stopOpacity=".55" /></radialGradient>
        <radialGradient id={g('blush')}><stop offset="0" stopColor="#f59ab0" /><stop offset="1" stopColor="#f59ab0" stopOpacity="0" /></radialGradient>
        <linearGradient id={g('cap')} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c9c2f5" /><stop offset="1" stopColor="#8f86d6" /></linearGradient>
        <radialGradient id={g('star')} cx="40%" cy="35%"><stop offset="0" stopColor="#fffbe8" /><stop offset="1" stopColor="#f5c95c" /></radialGradient>
      </defs>
      <g className={animated ? 'luna-breath' : undefined}>
        <path d={body} fill={`url(#${g('body')})`} stroke="#d9a548" strokeWidth="2" />
        <path d={body} fill={`url(#${g('rim')})`} />
        <ellipse cx="46" cy="58" rx="9" ry="14" fill="#fff" opacity=".55" transform="rotate(30 46 58)" />
        <circle cx="44" cy="108" r="5" fill="#e8c072" opacity=".5" /><circle cx="58" cy="124" r="3" fill="#e8c072" opacity=".5" />
        <path d="M44 40c6-22 34-30 52-18 6 4 2 10-4 10-14-2-30 4-36 14z" fill={`url(#${g('cap')})`} stroke="#7d74c7" strokeWidth="1.5" />
        <path d="M92 26c10 4 18 14 20 26" stroke="#7d74c7" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        <g transform="translate(113 56)"><g className={animated ? 'luna-pom' : undefined}>
          <path transform="scale(0.9)" d="M0-10 2.9-3.1 10.3-3.1 4.3 1.6 6.6 9 0 4.6-6.6 9-4.3 1.6-10.3-3.1-2.9-3.1Z" fill={`url(#${g('star')})`} stroke="#e0ad45" strokeWidth="1.2" strokeLinejoin="round" />
        </g></g>
        <ellipse cx="50" cy="96" rx="7" ry="4.2" fill={`url(#${g('blush')})`} opacity=".85" /><ellipse cx="86" cy="96" rx="7" ry="4.2" fill={`url(#${g('blush')})`} opacity=".85" />
        {eye(56)}{eye(80)}
        <path d="M62 98q6 6 12 0" stroke="#2e2f57" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </g>
    </>
  );
}

// Versione statica per il set dei personaggi (Characters/Scenes), viewBox -40 -40 80 80
export function LunaMini() {
  const u = useId().replace(/:/g, '');
  return <g transform="translate(-37 -39) scale(.5)"><LunaArt u={`lm${u}`} /></g>;
}

export default function Luna({ size = 120, mood = 'happy', lang = 'it', className = '' }) {
  const u = `lu${useId().replace(/:/g, '')}`;
  const tx = LUNA_TEXT[lang] || LUNA_TEXT.it;
  const [hop, setHop] = useState(0);
  const [say, setSay] = useState(null);
  const n = useRef(0);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const tap = () => {
    setHop((h) => h + 1);
    setSay(tx.phrases[n.current++ % tx.phrases.length]);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSay(null), 2800);
  };
  return (
    <span className={`luna ${className}`} style={{ width: size }}>
      <span className="luna-bubble" role="status" aria-live="polite">{say && <span>{say}</span>}</span>
      <button type="button" className="luna-btn" onClick={tap} aria-label={tx.label}>
        <span key={hop} className={`luna-float ${hop ? 'luna-hop' : ''}`}>
          <svg viewBox="0 0 160 170" width={size} height={size * 170 / 160} aria-hidden="true">
            <ellipse className="luna-shadow" cx="80" cy="158" rx="38" ry="7" fill="#2e2f57" opacity=".16" />
            <LunaArt u={u} mood={mood} animated />
          </svg>
        </span>
      </button>
    </span>
  );
}
