// Note private del genitore su una struttura o un luogo (placeNotes, sincronizzate). Usato da Schools e Places.
import React, { useState } from 'react';
import { noteEmpty, cleanNote } from '../lib/schools.js';

export default function NoteBox({ place, note, setNotes, s }) {
  const [f, setF] = useState({ text: note?.text || '', hours: note?.hours || '', cost: note?.cost || '', visited: !!note?.visited });
  const [saved, setSaved] = useState(false);
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setSaved(false); };
  const id = `pn-${place.id}`;
  const save = () => {
    setNotes(noteEmpty(f) ? 'delete' : cleanNote(place.id, f));
    setSaved(true);
  };
  return (
    <div className="pn">
      <h5>{s.scMine}</h5>
      <p className="small muted">{s.scMineHint}</p>
      <label className="field" htmlFor={`${id}-t`}><span>{s.scMineText}</span>
        <textarea id={`${id}-t`} rows={3} maxLength={1000} value={f.text} onChange={(e) => set('text', e.target.value)} /></label>
      <label className="field" htmlFor={`${id}-h`}><span>{s.scMineHours}</span>
        <input id={`${id}-h`} type="text" maxLength={120} value={f.hours} onChange={(e) => set('hours', e.target.value)} /></label>
      <label className="field" htmlFor={`${id}-c`}><span>{s.scMineCost}</span>
        <input id={`${id}-c`} type="text" maxLength={120} value={f.cost} onChange={(e) => set('cost', e.target.value)} /></label>
      <label className="pn-visit"><input type="checkbox" checked={f.visited} onChange={(e) => set('visited', e.target.checked)} /> {s.scMineVisited}</label>
      <div className="pn-btns">
        <button type="button" className="btn small primary" onClick={save}>{s.scMineSave}</button>
        {note && <button type="button" className="btn small ghost" onClick={() => { setNotes('delete'); setF({ text: '', hours: '', cost: '', visited: false }); setSaved(false); }}>{s.scMineDel}</button>}
        {saved && <span className="small" role="status">✓ {s.scMineSaved}</span>}
      </div>
    </div>
  );
}
