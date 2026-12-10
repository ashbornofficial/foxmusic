import { ChevronDown } from 'lucide-react';
import { ACCENTS, DENSITIES, FONTS, PALETTES, RADII, resetTheme, setTheme, useTheme } from '../lib/theme';
import { isMobile } from '../lib/platform';

function Toggle({ on, onChange, title, sub }) {
  return (
    <div className="tog-row">
      <button className={'tog' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label={title} onClick={() => onChange(!on)} />
      <div>
        <b>{title}</b>
        <small>{sub}</small>
      </div>
    </div>
  );
}

/** Slider with named stops (Relaxed / Standard / Tight, 4 / 8 / 12 / 16 ...). */
function Steps({ values, labels, value, onChange }) {
  const i = Math.max(0, values.indexOf(value));
  return (
    <div className="steps">
      <input
        type="range"
        min="0"
        max={values.length - 1}
        step="1"
        value={i}
        onChange={(e) => onChange(values[+e.target.value])}
        style={{ '--v': (i / (values.length - 1)) * 100 + '%' }}
      />
      <div className="ticks">
        {values.map((v, k) => (
          <span key={String(v)} className={k === i ? 'on' : ''} onClick={() => onChange(v)}>{labels[k]}</span>
        ))}
      </div>
    </div>
  );
}

export default function ThemesCard() {
  const t = useTheme();
  return (
    <div className="card themes">
      <div>
        <h2>Themes</h2>
        <p className="sub">Customize the visual style of your workspace.</p>
      </div>

      <div className="mode-seg" role="tablist" aria-label="Appearance">
        {['auto', 'light', 'dark'].map((m) => (
          <button key={m} className={t.mode === m ? 'on' : ''} onClick={() => setTheme({ mode: m, palette: 'default' })} role="tab" aria-selected={t.mode === m}>
            {m[0].toUpperCase() + m.slice(1)}
          </button>
        ))}
      </div>

      <div>
        <label className="t">Looks</label>
        <div className="pal-grid">
          {PALETTES.map((p) => (
            <button key={p.id} className={'pal' + ((t.palette || 'default') === p.id ? ' on' : '')} onClick={() => setTheme(p.id === 'default' ? { palette: 'default' } : { palette: p.id, accent: p.accent, albumAccent: false })} title={p.name}>
              <span className="pal-sw" style={{ background: `linear-gradient(135deg, ${p.c[0]} 55%, ${p.c[1]} 55%)` }}><i style={{ background: (ACCENTS.find((a) => a.id === (p.accent || t.accent)) || ACCENTS[3]).hex }} /></span>
              <b>{p.name}</b>
              <small>{p.mode ? (p.mode === 'dark' ? 'Dark' : 'Light') : 'Auto'}</small>
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="t">Accent color</label>
        <div className="swatches has-sel">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              className={'sw' + (t.accent === a.id && !t.albumAccent ? ' on' : '')}
              style={{ '--c': a.hex }}
              onClick={() => setTheme({ accent: a.id, albumAccent: false })}
              aria-label={a.name}
              title={a.name}
            >
              {t.accent === a.id && !t.albumAccent && <em>{a.name}</em>}
            </button>
          ))}
        </div>
      </div>

      <div>
        <label className="t">Density</label>
        <Steps values={DENSITIES} labels={['Relaxed', 'Standard', 'Tight']} value={t.density} onChange={(v) => setTheme({ density: v })} />
      </div>

      <div>
        <label className="t">Font</label>
        <div className="sel">
          <select value={t.font} onChange={(e) => setTheme({ font: e.target.value })}>
            {FONTS.map((f) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
          <ChevronDown size={18} />
        </div>
      </div>

      <div>
        <label className="t">Corner radius</label>
        <Steps values={RADII} labels={RADII.map(String)} value={t.radius} onChange={(v) => setTheme({ radius: v })} />
      </div>

      <div>
        <Toggle on={t.anim} onChange={(v) => setTheme({ anim: v })} title="Smooth animations" sub="Enable fluid transitions for design elements." />
        <Toggle on={t.boldFocus} onChange={(v) => setTheme({ boldFocus: v })} title="Bold focus rings" sub="Increase visibility of selected layers and tools." />
        <Toggle on={t.albumAccent} onChange={(v) => setTheme({ albumAccent: v })} title="Accent from album art" sub="Tint the app with the colors of the song that is playing." />
        {!isMobile && <Toggle on={t.compactSide} onChange={(v) => setTheme({ compactSide: v })} title="Use compact sidebar icons" sub="Maximize canvas space for your projects." />}
      </div>

      <button className="btn sm reset" onClick={resetTheme}>Reset theme</button>
    </div>
  );
}
