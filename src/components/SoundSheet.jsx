import { useEffect, useRef } from 'react';
import { X, SlidersHorizontal, Gauge, Layers, Infinity as InfinityIcon, RotateCcw } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { useSound, setSound, resetSound, PRESETS, SPEEDS } from '../lib/sound';
import { EQ_FREQS } from '../lib/engine';

const label = (f) => (f >= 1000 ? f / 1000 + 'k' : String(f));

function Switch({ on, onChange, title, sub, disabled }) {
  return (
    <div className={'snd-row' + (disabled ? ' off' : '')}>
      <div><b>{title}</b>{sub && <small>{sub}</small>}</div>
      <button className={'tog' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label={title} disabled={disabled} onClick={() => onChange(!on)} />
    </div>
  );
}

/** One vertical equalizer band: drag up / down (-12 dB ... +12 dB). */
function Band({ f, g, active, onChange }) {
  const ref = useRef(null);
  const set = (e) => {
    const r = ref.current.getBoundingClientRect();
    const y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    onChange(Math.round((12 - 24 * y) * 2) / 2);
  };
  return (
    <div className={'eqb' + (active ? ' on' : '')}>
      <em>{g > 0 ? '+' : ''}{g}</em>
      <div
        className="eqb-track"
        ref={ref}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(e); }}
        onPointerMove={(e) => e.buttons && set(e)}
        onDoubleClick={() => onChange(0)}
      >
        <i className="eqb-zero" />
        <i className="eqb-fill" style={{ top: g >= 0 ? (12 - g) / 24 * 100 + '%' : '50%', bottom: g >= 0 ? '50%' : (12 + g) / 24 * 100 + '%' }} />
        <b className="eqb-thumb" style={{ top: (12 - g) / 24 * 100 + '%' }} />
      </div>
      <small>{label(f)}</small>
    </div>
  );
}

/** Sound sheet: equalizer + presets, volume normaliser, speed / pitch, crossfade / gapless and the Auto-DJ switch. */
export default function SoundSheet() {
  const p = usePlayer();
  const s = useSound();
  const open = p.soundOpen;

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && p.setSoundOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  if (!open) return null;
  const close = () => p.setSoundOpen(false);
  const pickPreset = (pr) => setSound({ preset: pr.id, gains: pr.g.slice(), eqOn: true });
  const setBand = (i, v) => {
    const g = s.gains.slice();
    g[i] = v;
    setSound({ gains: g, preset: 'custom', eqOn: true });
  };
  const rateIs = (x) => Math.abs(s.rate - x.rate) < 0.001 && s.keepPitch === x.keep;

  return (
    <div className="slp-bg" onClick={close}>
      <div className="slp snd" role="dialog" aria-label="Sound" onClick={(e) => e.stopPropagation()}>
        <button className="slp-x" onClick={close} aria-label="Close"><X size={18} /></button>
        <div className="slp-head">
          <span className="slp-moon on"><SlidersHorizontal size={26} /></span>
          <div>
            <h3>Sound</h3>
            <p>Equalizer, speed, crossfade and more.</p>
          </div>
        </div>

        <div className="slp-label">Equalizer</div>
        <div>
          <Switch on={s.eqOn} onChange={(v) => setSound({ eqOn: v })} title="Equalizer" sub={s.eqOn ? 'On' : 'Off - flat sound'} />
          <div className="snd-presets">
            {PRESETS.map((pr) => (
              <button key={pr.id} className={s.eqOn && s.preset === pr.id ? 'on' : ''} onClick={() => pickPreset(pr)}>{pr.name}</button>
            ))}
            {s.preset === 'custom' && <button className="on" disabled>Custom</button>}
          </div>
          <div className="eqb-grid">
            {EQ_FREQS.map((f, i) => <Band key={f} f={f} g={s.gains[i] || 0} active={s.eqOn} onChange={(v) => setBand(i, v)} />)}
          </div>
          <Switch on={s.norm} onChange={(v) => setSound({ norm: v })} title="Volume normalizer" sub="Loud and quiet songs sound equally loud" />
        </div>

        <div className="slp-label"><Gauge size={13} /> Speed &amp; pitch <small>{s.rate.toFixed(2).replace(/0$/, '')}x</small></div>
        <div className="slp-sounds">
          {SPEEDS.map((x) => (
            <button key={x.id} className={rateIs(x) ? 'on' : ''} onClick={() => setSound({ rate: x.rate, keepPitch: x.keep })}>{x.name}</button>
          ))}
        </div>
        <label className="slp-vol snd-rate">
          <span>0.5x</span>
          <input type="range" min="0.5" max="2" step="0.05" value={s.rate} onChange={(e) => setSound({ rate: parseFloat(e.target.value) })} style={{ '--v': ((s.rate - 0.5) / 1.5) * 100 + '%' }} aria-label="Playback speed" />
          <span>2x</span>
        </label>
        <Switch on={s.keepPitch} onChange={(v) => setSound({ keepPitch: v })} title="Keep the pitch" sub={s.keepPitch ? 'Voices stay natural' : 'Pitch follows the speed (nightcore / slowed)'} />

        <div className="slp-label"><Layers size={13} /> Crossfade <small>{s.crossfade ? s.crossfade + ' s' : 'Off'}</small></div>
        <label className="slp-vol snd-rate">
          <span>Off</span>
          <input type="range" min="0" max="12" step="1" value={s.crossfade} onChange={(e) => setSound({ crossfade: parseInt(e.target.value, 10) })} style={{ '--v': (s.crossfade / 12) * 100 + '%' }} aria-label="Crossfade seconds" />
          <span>12 s</span>
        </label>
        <Switch on={s.gapless} onChange={(v) => setSound({ gapless: v })} title="Gapless playback" sub="No silence between songs (when crossfade is off)" />

        <div className="slp-label"><InfinityIcon size={13} /> Auto-DJ</div>
        <Switch on={s.autoplay} onChange={(v) => setSound({ autoplay: v })} title="Keep the music going" sub="When the queue ends, add similar songs from YouTube" />

        <button className="snd-reset" onClick={resetSound}><RotateCcw size={14} /> Reset sound settings</button>
      </div>
    </div>
  );
}
