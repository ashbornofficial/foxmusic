import { useEffect, useRef, useState } from 'react';
import { X, CircleDot, BarChart3 } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { getBins } from '../lib/engine';
import { prettyArtist, prettyTitle } from '../lib/titles';
import { useHdCover } from '../lib/cover';

const N = 64; // bars
const STYLE_KEY = 'vm-viz-style';

/** Full-screen visualizer: real spectrum for songs that are files on this device; moving "mood" visuals for YouTube songs
 * (the browser does not let an app listen into a YouTube stream, so there is nothing real to draw). */
export default function Visualizer() {
  const p = usePlayer();
  const open = p.vizOpen;
  const canvas = useRef(null);
  const live = useRef({ playing: false });
  const [style, setStyle] = useState(() => { try { return localStorage.getItem(STYLE_KEY) || 'ring'; } catch { return 'ring'; } });
  const [real, setReal] = useState(false);
  live.current.playing = !!p.playing;

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && p.setVizOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const cv = canvas.current;
    const g = cv.getContext('2d');
    const vals = new Float32Array(N); // smoothed bar heights, 0..1
    let raf = 0;
    let energy = 0; // 0 when paused, rises to 1 while playing
    let usedReal = false;
    const fit = () => {
      const r = cv.getBoundingClientRect();
      const d = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(r.width * d);
      cv.height = Math.round(r.height * d);
      g.setTransform(d, 0, 0, d, 0, 0);
    };
    fit();
    window.addEventListener('resize', fit);

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      const t = now / 1000;
      energy += ((live.current.playing ? 1 : 0.0) - energy) * 0.04;
      const bins = live.current.playing ? getBins() : null;
      if (!!bins !== usedReal) { usedReal = !!bins; setReal(!!bins); }
      for (let i = 0; i < N; i++) {
        let target;
        if (bins) {
          // a log-ish spread over the lower 70% of the spectrum so the bass and voices fill the picture
          const a = Math.floor(Math.pow(i / N, 1.7) * bins.length * 0.7);
          const b = Math.max(a + 1, Math.floor(Math.pow((i + 1) / N, 1.7) * bins.length * 0.7));
          let s = 0;
          for (let k = a; k < b; k++) s += bins[k];
          target = Math.min(1, (s / (b - a) / 255) * 1.35);
        } else {
          const x = i / N;
          const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
          target = energy * (0.18 + 0.32 * (1 - x) * (0.6 + 0.4 * pulse)
            + 0.22 * Math.abs(Math.sin(t * 1.7 + i * 0.55)) * (0.4 + 0.6 * Math.sin(t * 0.9 + i * 0.21) ** 2));
        }
        vals[i] += (target - vals[i]) * (target > vals[i] ? 0.45 : 0.14);
      }
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff8a2b';
      g.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      let bass = 0;
      for (let i = 0; i < 6; i++) bass += vals[i];
      bass /= 6;

      if (style === 'ring') {
        const r0 = Math.min(w, h) * (0.2 + bass * 0.03);
        const len = Math.min(w, h) * 0.24;
        g.lineCap = 'round';
        g.lineWidth = Math.max(3, Math.min(w, h) * 0.008);
        for (let i = 0; i < N * 2; i++) {
          const v = vals[i < N ? i : N * 2 - 1 - i];
          const ang = (i / (N * 2)) * Math.PI * 2 - Math.PI / 2;
          const r1 = r0 + 6 + v * len;
          g.strokeStyle = accent;
          g.globalAlpha = 0.35 + v * 0.65;
          g.beginPath();
          g.moveTo(cx + Math.cos(ang) * (r0 + 6), cy + Math.sin(ang) * (r0 + 6));
          g.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
          g.stroke();
        }
        g.globalAlpha = 0.18 + bass * 0.3;
        const grad = g.createRadialGradient(cx, cy, r0 * 0.6, cx, cy, r0 * 2.4);
        grad.addColorStop(0, accent);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(cx, cy, r0 * 2.4, 0, Math.PI * 2);
        g.fill();
      } else {
        const gap = w / N;
        const base = h * 0.82;
        g.fillStyle = accent;
        for (let i = 0; i < N; i++) {
          const bh = 6 + vals[i] * h * 0.55;
          g.globalAlpha = 0.4 + vals[i] * 0.6;
          g.beginPath();
          g.roundRect(i * gap + gap * 0.18, base - bh, gap * 0.64, bh, gap * 0.3);
          g.fill();
          g.globalAlpha = 0.12;
          g.beginPath();
          g.roundRect(i * gap + gap * 0.18, base + 6, gap * 0.64, bh * 0.35, gap * 0.3);
          g.fill();
        }
      }
      g.globalAlpha = 1;
      const art = document.getElementById('viz-art');
      if (art && style === 'ring') art.style.transform = `scale(${1 + bass * 0.06})`;
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', fit); };
  }, [open, style]);

  const hdc = useHdCover(p.current, open);
  if (!open) return null;
  const c = p.current;
  const pick = (s) => { setStyle(s); try { localStorage.setItem(STYLE_KEY, s); } catch { /* private mode */ } };

  return (
    <div className="viz" role="dialog" aria-label="Visualizer">
      {c && hdc && <div className="viz-bg" style={{ backgroundImage: `url("${hdc}")` }} />}
      <canvas ref={canvas} className="viz-canvas" />
      {style === 'ring' && c && hdc && <div id="viz-art" className="viz-art" style={{ backgroundImage: `url("${hdc}")` }} />}
      <div className="viz-top">
        <span className="viz-seg" role="group" aria-label="Style">
          <button className={style === 'ring' ? 'on' : ''} onClick={() => pick('ring')} aria-label="Ring"><CircleDot size={16} /></button>
          <button className={style === 'bars' ? 'on' : ''} onClick={() => pick('bars')} aria-label="Bars"><BarChart3 size={16} /></button>
        </span>
        <button className="viz-x" onClick={() => p.setVizOpen(false)} aria-label="Close visualizer"><X size={22} /></button>
      </div>
      <div className="viz-info">
        <b>{c ? prettyTitle(c.title) : 'Nothing playing'}</b>
        <span>{c ? prettyArtist(c.artist) : 'Play a song to see it move'}</span>
        {c && !real && p.playing && <small>Moving visuals (the real sound of YouTube songs cannot be read by apps)</small>}
      </div>
    </div>
  );
}
