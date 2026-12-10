import { useEffect, useState } from 'react';
import { Moon, X, Plus, Music2, ListMusic, BellOff, History, CloudRain, ListEnd, AlarmClock } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { SOUNDS } from '../lib/sleepSounds';

const PRESETS = [5, 10, 15, 30, 45, 60, 90, 120];
const FADES = [
  { v: 0, l: 'Off' },
  { v: 10, l: '10 s' },
  { v: 30, l: '30 s' },
  { v: 60, l: '1 min' },
];

export const clock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};

/** Short label for the button badge: "12m", "45s", "3 left", "song". */
export function sleepBadge(p) {
  const s = p.sleep;
  if (!s) return '';
  if (s.mode === 'time') return p.sleepLeft >= 60000 ? Math.ceil(p.sleepLeft / 60000) + 'm' : Math.ceil(p.sleepLeft / 1000) + 's';
  if (s.mode === 'songs') return s.songsLeft + ' left';
  return 'song';
}

const loadLast = () => {
  try {
    const l = JSON.parse(localStorage.getItem('vm-sleep-last'));
    if (!l || !l.mode) return null;
    if (l.mode === 'time' && l.minutes > 0) return { ...l, label: l.minutes >= 60 && l.minutes % 60 === 0 ? l.minutes / 60 + ' h' : l.minutes + ' min' };
    if (l.mode === 'songs' && l.songs > 0) return { ...l, label: l.songs + ' songs' };
    if (l.mode === 'song') return { ...l, label: 'end of song' };
    if (l.mode === 'queue') return { ...l, label: 'end of queue' };
  } catch { /* none saved */ }
  return null;
};

const loadFade = () => {
  try {
    const v = parseInt(localStorage.getItem('vm-sleep-fade'), 10);
    return FADES.some((f) => f.v === v) ? v : 30;
  } catch {
    return 30;
  }
};

/** Sleep timer sheet: pick minutes, "end of this song" or "after N songs", choose the fade-out, extend or turn off. */
export default function SleepTimer() {
  return (
    <>
      <SleepCard />
      <SleepSheet />
    </>
  );
}

/** Appears in the last 30 seconds of a timer: one tap adds time (so you do not have to reach for the phone twice). */
function SleepCard() {
  const p = usePlayer();
  const s = p.sleep;
  if (!s || s.mode !== 'time' || p.sleepOpen || p.sleepLeft > 30000 || p.sleepLeft <= 0) return null;
  return (
    <div className="slp-card" role="alert">
      <span className="slp-card-moon"><Moon size={20} fill="currentColor" /></span>
      <div><b>Sleeping in {clock(p.sleepLeft)}</b><small>Music is fading out</small></div>
      <button onClick={() => p.extendSleep(10)}><Plus size={14} /> 10 min</button>
      <button className="off" onClick={p.cancelSleep} aria-label="Turn off the sleep timer"><X size={16} /></button>
    </div>
  );
}

function SleepSheet() {
  const p = usePlayer();
  const [fade, setFade] = useState(loadFade);
  const [custom, setCustom] = useState('');
  const open = p.sleepOpen;

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && p.setSleepOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  if (!open) return null;
  const s = p.sleep;
  const close = () => p.setSleepOpen(false);
  const pickFade = (v) => {
    setFade(v);
    try { localStorage.setItem('vm-sleep-fade', String(v)); } catch { /* private mode */ }
  };
  const start = (o) => {
    p.startSleep({ ...o, fadeSec: fade });
    close();
  };
  const R = 62;
  const C = 2 * Math.PI * R;
  const frac = s && s.mode === 'time' ? Math.max(0, Math.min(1, p.sleepLeft / s.total)) : s && s.mode === 'songs' ? s.songsLeft / s.songsTotal : 1;
  const fading = s && s.mode === 'time' && s.fadeSec && p.sleepLeft < s.fadeSec * 1000;
  const customMin = parseInt(custom, 10);
  const last = loadLast();

  return (
    <div className="slp-bg" onClick={close}>
      <div className="slp" role="dialog" aria-label="Sleep timer" onClick={(e) => e.stopPropagation()}>
        <i className="slp-star a" /><i className="slp-star b" /><i className="slp-star c" />
        <button className="slp-x" onClick={close} aria-label="Close"><X size={18} /></button>

        <div className="slp-head">
          <span className={'slp-moon' + (s ? ' on' : '')}><Moon size={28} fill="currentColor" /></span>
          <div>
            <h3>Sleep timer</h3>
            <p>{s ? (fading ? 'Fading out…' : 'Music will stop by itself') : 'Fall asleep to your music - it stops by itself.'}</p>
          </div>
        </div>

        {s && (
          <div className="slp-live">
            <div className="slp-ring">
              <svg viewBox="0 0 140 140" aria-hidden="true">
                <circle cx="70" cy="70" r={R} className="trk" />
                <circle cx="70" cy="70" r={R} className="val" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} />
              </svg>
              <div className="slp-time">
                {s.mode === 'time' && <><b>{clock(p.sleepLeft)}</b><small>left</small></>}
                {s.mode === 'songs' && <><b>{s.songsLeft}</b><small>{s.songsLeft === 1 ? 'song left' : 'songs left'}</small></>}
                {s.mode === 'song' && <><Music2 size={26} /><small>this song</small></>}
              </div>
            </div>
            <div className="slp-live-btns">
              {s.mode === 'time' && (
                <>
                  <button onClick={() => p.extendSleep(5)}><Plus size={14} /> 5 min</button>
                  <button onClick={() => p.extendSleep(15)}><Plus size={14} /> 15 min</button>
                </>
              )}
              <button className="off" onClick={() => { p.cancelSleep(); close(); }}><BellOff size={15} /> Turn off</button>
            </div>
          </div>
        )}

        {last && (
          <button className="slp-last" onClick={() => start(last)}>
            <History size={16} /> <span>Same as last time</span> <b>{last.label}</b>
          </button>
        )}

        <div className="slp-label">{s ? 'Change timer' : 'Stop after'}</div>
        <div className="slp-grid">
          {PRESETS.map((m) => (
            <button key={m} onClick={() => start({ mode: 'time', minutes: m })}>
              <b>{m >= 60 ? m / 60 : m}</b>
              <small>{m >= 60 ? (m === 60 ? 'hour' : 'hours') : 'min'}</small>
            </button>
          ))}
        </div>

        <div className="slp-row">
          <button className="wide" onClick={() => start({ mode: 'song' })}><Music2 size={17} /> End of this song</button>
          <button className="wide" onClick={() => start({ mode: 'songs', songs: 3 })}><ListMusic size={17} /> After 3 songs</button>
          <button className="wide" onClick={() => start({ mode: 'songs', songs: 5 })}><ListMusic size={17} /> After 5 songs</button>
          <button className="wide" onClick={() => start({ mode: 'queue' })}><ListEnd size={17} /> End of the queue</button>
        </div>

        <form className="slp-custom" onSubmit={(e) => { e.preventDefault(); if (customMin > 0) start({ mode: 'time', minutes: Math.min(customMin, 720) }); }}>
          <input type="number" inputMode="numeric" min="1" max="720" placeholder="Custom minutes" value={custom} onChange={(e) => setCustom(e.target.value)} />
          <button type="submit" disabled={!(customMin > 0)}>Start</button>
        </form>

        <div className="slp-label">Sleep sound <small>plays with your music, offline</small></div>
        <div className="slp-sounds">
          <button className={!p.sleepSound ? 'on' : ''} onClick={() => p.playSleepSound('')}>Off</button>
          {SOUNDS.map((x) => (
            <button key={x.id} className={p.sleepSound === x.id ? 'on' : ''} onClick={() => p.playSleepSound(x.id)}><span>{x.emoji}</span>{x.name}</button>
          ))}
        </div>
        {p.sleepSound && (
          <label className="slp-vol"><CloudRain size={15} /><input type="range" min="0" max="1" step="0.01" value={p.soundVol} onChange={(e) => p.changeSoundVol(parseFloat(e.target.value))} style={{ '--v': p.soundVol * 100 + '%' }} aria-label="Sleep sound volume" /></label>
        )}

        <div className="slp-label">Fade out the volume <small>also fades the last song</small></div>
        <div className="slp-seg">
          {FADES.map((f) => (
            <button key={f.v} className={fade === f.v ? 'on' : ''} onClick={() => pickFade(f.v)}>{f.l}</button>
          ))}
        </div>
        <button className="snd-reset" onClick={() => { close(); p.setAlarmOpen(true); }}><AlarmClock size={14} /> Wake-up alarm</button>
        <p className="slp-hint">The volume slowly lowers during the last seconds, then the music pauses. Your volume is restored for next time.</p>
      </div>
    </div>
  );
}
