import { useRef } from 'react';
import { Download, FileUp, Wand2 } from 'lucide-react';
import { EXAMPLE, parseTheme, setCustom, useCustomTheme } from '../lib/customTheme';
import { usePlayer } from '../store.jsx';

/** Settings card: write or import a JSON theme; it applies live while the text is valid. */
export default function CustomThemeCard() {
  const c = useCustomTheme();
  const p = usePlayer();
  const file = useRef(null);
  const r = parseTheme(c.text);

  const exportIt = () => {
    const name = (r.ok && r.theme.name ? String(r.theme.name) : 'vanilla-theme').replace(/[^\w -]+/g, '').trim() || 'vanilla-theme';
    const url = URL.createObjectURL(new Blob([c.text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = name + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const importIt = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const text = await f.text();
    const v = parseTheme(text);
    if (!v.ok) return p.notify(v.error);
    setCustom({ text, on: true });
    p.notify('Theme loaded' + (v.theme.name ? ': ' + v.theme.name : ''));
  };

  return (
    <div className="card ctheme">
      <div className="tog-row">
        <button className={'tog' + (c.on ? ' on' : '')} role="switch" aria-checked={c.on} aria-label="Use my own theme" onClick={() => setCustom({ on: !c.on })} />
        <div><b>My own theme (JSON)</b><small>Change colors, corners and the accent with a small JSON file. Applies as you type.</small></div>
      </div>
      <textarea className="ctheme-text" spellCheck="false" value={c.text} onChange={(e) => setCustom({ text: e.target.value })} aria-label="Theme JSON" rows={12} />
      <p className={'ctheme-msg' + (r.ok ? ' ok' : ' bad')}>{r.ok ? `Looks good${r.theme.name ? ': ' + r.theme.name : ''}.${c.on ? '' : ' Turn the switch on to use it.'}` : r.error}</p>
      <div className="row">
        <span className="hint">Names: accent, bg, bg2, surface, card, card2, menu, text, text-2, dim, line, r</span>
      </div>
      <div className="ctheme-btns">
        <button className="btn sm" onClick={() => setCustom({ text: EXAMPLE })}><Wand2 size={14} /> Example</button>
        <button className="btn sm" onClick={() => file.current && file.current.click()}><FileUp size={14} /> Import file</button>
        <button className="btn sm" onClick={exportIt}><Download size={14} /> Save as file</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={importIt} />
      </div>
    </div>
  );
}
