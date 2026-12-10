import { useEffect, useState } from 'react';
import { Keyboard, RotateCcw } from 'lucide-react';
import { ACTIONS, comboOf, pretty, resetKey, resetKeys, setKey, useKeys } from '../lib/shortcuts';

/** Settings card: click a shortcut, press the new keys. */
export default function ShortcutsCard() {
  const keys = useKeys();
  const [rec, setRec] = useState(null); // id of the action being recorded
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!rec) return undefined;
    document.body.dataset.recordKey = '1';
    const onKey = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return setRec(null);
      const c = comboOf(e);
      if (!c) return; // only a modifier so far
      const clash = setKey(rec, c);
      setMsg(clash ? `${pretty(c)} is already used for "${clash}"` : '');
      setRec(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      delete document.body.dataset.recordKey;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [rec]);

  return (
    <div className="card">
      <h3><Keyboard size={16} /> Keyboard shortcuts</h3>
      {ACTIONS.map((a) => (
        <div className="row" key={a.id}>
          <span>{a.label}</span>
          <span className="keys-btns">
            <button className={'kbd' + (rec === a.id ? ' rec' : '')} onClick={() => { setMsg(''); setRec(rec === a.id ? null : a.id); }}>
              {rec === a.id ? 'Press keys… (Esc cancels)' : pretty(keys[a.id])}
            </button>
            <button className="icon-btn" disabled={keys[a.id] === a.def} onClick={() => resetKey(a.id)} title="Back to default" aria-label={`Reset ${a.label}`}><RotateCcw size={14} /></button>
          </span>
        </div>
      ))}
      {msg && <p className="hint">{msg}</p>}
      <div className="row"><span className="hint">Shortcuts do not work while you type in a box.</span><button className="btn sm" onClick={resetKeys}>Reset all</button></div>
    </div>
  );
}
