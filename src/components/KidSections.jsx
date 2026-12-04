// Sezioni nella scheda di ogni bimbo (Bimbi): «Pratiche dopo la nascita» e «Nidi e scuole dell'infanzia». Caricato a richiesta.
import React, { useState } from 'react';
import Checklist, { Fold } from './Checklist.jsx';
import Schools from './Schools.jsx';
import { BIRTH_TEXT } from './birthText.js';
import { monthsAt } from '../lib/growth.js';
import { localDate } from '../lib/util.js';
import { progress } from '../lib/checklist.js';
import CK from '../../content/checklist.json';

export default function KidSections({ kid, lang, dirty, onPatch, onOpenVax, placeNotes, setPlaceNotes }) {
  const s = BIRTH_TEXT[lang];
  const young = kid.birth && monthsAt(kid.birth, localDate()) < 36; // primi 3 anni: pratiche aperte
  const [ckOpen, setCkOpen] = useState(!!young);
  const [scOpen, setScOpen] = useState(false);
  const pr = progress(CK.phases, kid);
  return (
    <div className="kid-sections">
      {dirty && <p className="small muted">{s.unsaved}</p>}
      <Fold id={`ck-${kid.id}`} title={s.ckTitle} meta={s.ckProgress(pr.done, pr.total)} open={ckOpen} setOpen={setCkOpen}>
        <Checklist kid={kid} lang={lang} onPatch={onPatch} onOpenVax={onOpenVax} />
      </Fold>
      <Fold id={`sc-${kid.id}`} title={s.scTitle} open={scOpen} setOpen={setScOpen}>
        <Schools kid={kid} lang={lang} placeNotes={placeNotes} setPlaceNotes={setPlaceNotes} />
      </Fold>
    </div>
  );
}
