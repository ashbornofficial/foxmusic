import { useEffect, useRef, useState } from 'react';
import { AlarmClock, Radio, Heart, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume1, Volume2, VolumeX, Loader2, Music2, Download, Moon, SlidersHorizontal, AudioLines } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { sleepBadge } from './SleepTimer.jsx';
import { fmt } from '../lib/format';
import { Cover } from './Cover.jsx';

const BARS = 150;

// deterministic pseudo-waveform so a track always looks the same
function shape(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  const out = [];
  for (let i = 0; i < BARS; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    const r = (h & 1023) / 1023;
    const env = 0.35 + 0.65 * Math.sin((i / BARS) * Math.PI * (2 + (h % 3)) + (h % 7));
    out.push(0.18 + 0.82 * Math.abs(env) * (0.4 + 0.6 * r));
  }
  return out;
}

function Waveform({ id, progress, onSeek, playing }) {
  const ref = useRef(null);
  const bars = useRef([]);
  const prog = useRef(progress);
  prog.current = progress;
  const drag = useRef(false);

  useEffect(() => {
    bars.current = shape(id || 'idle');
  }, [id]);

  useEffect(() => {
    const canvas = ref.current;
    const c = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let raf;
    const fit = () => {
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);
    const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#8b5cff';
    const draw = (t) => {
      raf = requestAnimationFrame(draw);
      const w = canvas.width, h = canvas.height;
      c.clearRect(0, 0, w, h);
      if (!bars.current.length) bars.current = shape(id || 'idle');
      const step = w / BARS;
      const bw = Math.max(1.5 * dpr, step * 0.52);
      const p = prog.current;
      const col = accent();
      const rest = `rgb(${getComputedStyle(document.documentElement).getPropertyValue('--ov').trim() || '150 130 255'} / .28)`; // unplayed bars: neutral, follows light / dark
      for (let i = 0; i < BARS; i++) {
        const played = i / BARS < p;
        let amp = bars.current[i];
        if (playing && Math.abs(i / BARS - p) < 0.025) amp *= 1 + 0.25 * Math.sin(t / 90 + i); // little pulse at the playhead
        const bh = Math.max(3 * dpr, amp * h * 0.92);
        c.fillStyle = played ? col : rest;
        c.beginPath();
        c.roundRect(i * step + (step - bw) / 2, (h - bh) / 2, bw, bh, bw / 2);
        c.fill();
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [id, playing]);

  const seekAt = (e) => {
    const r = ref.current.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };
  return (
    <canvas
      ref={ref}
      className="wave"
      onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); seekAt(e); }}
      onPointerMove={(e) => drag.current && seekAt(e)}
      onPointerUp={() => (drag.current = false)}
    />
  );
}

export default function PlayerBar() {
  const p = usePlayer();
  const { current, playing, time, duration } = p;
  const liked = current && p.liked.includes(current.id);
  const dlBusy = !!current && p.downloading.includes(current.id);
  const VolIcon = p.volume === 0 ? VolumeX : p.volume < 0.5 ? Volume1 : Volume2;
  const [tools, setTools] = useState(false); // the "more tools" menu
  const toolsRef = useRef(null);
  useEffect(() => {
    if (!tools) return undefined;
    const away = (e) => { if (toolsRef.current && !toolsRef.current.contains(e.target)) setTools(false); };
    const esc = (e) => e.key === 'Escape' && setTools(false);
    document.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc); };
  }, [tools]);

  return (
    <footer className="bar">
      <div className="bar-left">
        {current ? <Cover track={current} size={54} className="bar-cover" /> : <span className="cover bar-cover" style={{ width: 54, height: 54 }}><Music2 size={22} /></span>}
        <div className="bar-meta">
          <b title={current?.title}>{current ? current.title : 'Nothing playing'}</b>
          <small>{current ? current.artist : 'Pick a song to start'}</small>
        </div>
        <button className={'icon-btn heart' + (liked ? ' on' : '')} disabled={!current} onClick={() => p.toggleLike(current)} title="Like">
          <Heart size={18} fill={liked ? 'currentColor' : 'none'} />
        </button>
        <button className={'icon-btn dl' + (dlBusy ? ' busy' : '')} disabled={!current || dlBusy} onClick={() => p.download(current)} title="Download this song">
          {dlBusy ? <Loader2 size={18} className="spin" /> : <Download size={18} />}
        </button>
      </div>

      <div className="bar-wavebox">
        <Waveform id={current?.id} progress={duration ? time / duration : 0} playing={playing} onSeek={(f) => duration && p.seek(f * duration)} />
        <div className="bar-times"><span>{fmt(time)}</span><span>{fmt(duration)}</span></div>
      </div>

      <div className="bar-ctl">
        <button className={'icon-btn' + (p.shuffle ? ' on' : '')} onClick={() => p.setShuffle(!p.shuffle)} title="Shuffle (S)"><Shuffle size={19} /></button>
        <button className="icon-btn" onClick={p.prev} title="Previous"><SkipBack size={21} fill="currentColor" /></button>
        <button className="play-lg" onClick={p.toggle} title={playing ? 'Pause (Space)' : 'Play (Space)'}>
          {p.loading ? <Loader2 size={24} className="spin" /> : playing ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />}
        </button>
        <button className="icon-btn" onClick={() => p.next(false)} title="Next"><SkipForward size={21} fill="currentColor" /></button>
        <button className={'icon-btn' + (p.repeat !== 'off' ? ' on' : '')} onClick={() => p.setRepeat(p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off')} title={'Repeat: ' + p.repeat}>
          {p.repeat === 'one' ? <Repeat1 size={19} /> : <Repeat size={19} />}
        </button>
        <span className="bar-sep" aria-hidden="true" />
        <button className="icon-btn" onClick={() => p.setVolume(p.volume > 0 ? 0 : 0.8)} title="Mute (M)"><VolIcon size={20} /></button>
        <input type="range" className="vol" min="0" max="1" step="0.01" value={p.volume} onChange={(e) => p.setVolume(parseFloat(e.target.value))} style={{ '--v': p.volume * 100 + '%' }} aria-label="Volume" />
        <span className="bar-tools" ref={toolsRef}>
          <button className={'icon-btn slp-btn' + (tools || p.sleep ? ' on' : '')} onClick={() => setTools(!tools)} title="Sound studio, visualizer, sleep timer, alarm" aria-haspopup="menu" aria-expanded={tools} aria-label="More tools">
            <SlidersHorizontal size={19} />
            {p.sleep && <i className="slp-badge">{sleepBadge(p)}</i>}
          </button>
          {tools && (
            <div className="bar-pop" role="menu">
              {[
                { Icon: SlidersHorizontal, label: 'Sound studio', note: 'Equalizer, speed, crossfade', key: 'E', run: () => p.setSoundOpen(true) },
                { Icon: AudioLines, label: 'Visualizer', note: 'Full screen', key: 'V', run: () => p.setVizOpen(true) },
                { Icon: Moon, label: 'Sleep timer', note: p.sleep ? 'On: ' + sleepBadge(p) : 'Fall asleep to music', key: 'T', run: () => p.setSleepOpen(true) },
                { Icon: AlarmClock, label: 'Wake-up alarm', note: 'Wake up to your music', run: () => p.setAlarmOpen(true) },
                ...(current && current.kind === 'yt' ? [{ Icon: Radio, label: 'Wrong version?', note: 'Pick another video', run: () => p.setStreamOpen(true) }] : []),
              ].map(({ Icon, label, note, key, run }) => (
                <button key={label} role="menuitem" onClick={() => { setTools(false); run(); }}>
                  <Icon size={18} />
                  <span><b>{label}</b><small>{note}</small></span>
                  {key && <kbd>{key}</kbd>}
                </button>
              ))}
            </div>
          )}
        </span>
      </div>
    </footer>
  );
}
