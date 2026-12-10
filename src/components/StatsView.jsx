import { useEffect, useState } from 'react';
import { Flame, Clock, Music2, Trash2, Share2, Download, X, BarChart3 } from 'lucide-react';
import { summary, resetStats, useStatsVersion } from '../lib/stats';
import { asset } from '../lib/assets';
import { isAndroid } from '../lib/platform';
import { usePlayer } from '../store.jsx';

const hm = (sec) => {
  const m = Math.round(sec / 60);
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  return h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
};

function Cover({ c, name }) {
  return c ? (
    <span className="st-cover" style={{ backgroundImage: `url("${c}")` }} />
  ) : (
    <span className="st-cover ph">{(name || '?').trim().charAt(0).toUpperCase()}</span>
  );
}

/** Draws the share card (1080 x 1350) with the canvas - no remote images, so it can always be exported. */
async function drawCard(s, accent) {
  const W = 1080, H = 1350;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0c0c10'); bg.addColorStop(1, '#1b0f2e');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const glow = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H); };
  glow(880, 140, 640, accent + '88'); glow(120, 1200, 700, 'rgba(122,77,255,.45)');
  g.fillStyle = 'rgba(255,255,255,.85)';
  for (let i = 0; i < 70; i++) { g.globalAlpha = 0.15 + ((i * 37) % 60) / 100; g.beginPath(); g.arc((i * 211) % W, (i * 389) % 700, 1 + (i % 3), 0, 7); g.fill(); }
  g.globalAlpha = 1;
  try {
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = asset('ui/logo.png'); });
    g.drawImage(img, 70, 70, 96, 96);
  } catch { /* the card still works without the logo */ }
  g.fillStyle = '#fff'; g.font = '800 44px "Segoe UI", system-ui, sans-serif'; g.fillText('Fox Music', 186, 132);
  g.fillStyle = 'rgba(255,255,255,.65)'; g.font = '600 30px "Segoe UI", system-ui, sans-serif'; g.fillText('My listening', 72, 270);
  const big = s.totalSec >= 3600 ? (s.totalSec / 3600).toFixed(1) : String(Math.round(s.totalSec / 60));
  const unit = s.totalSec >= 3600 ? 'hours of music' : 'minutes of music';
  g.fillStyle = accent; g.font = '900 230px "Segoe UI", system-ui, sans-serif'; g.fillText(big, 64, 480);
  g.fillStyle = '#fff'; g.font = '700 46px "Segoe UI", system-ui, sans-serif'; g.fillText(unit, 72, 548);
  g.fillStyle = 'rgba(255,255,255,.7)'; g.font = '600 32px "Segoe UI", system-ui, sans-serif';
  g.fillText(s.plays + ' songs played   ·   ' + s.streak + ' day streak', 72, 612);
  // week bars
  const max = Math.max(1, ...s.week.map((d) => d.sec));
  s.week.forEach((d, i) => {
    const x = 72 + i * 138, h = Math.max(8, (d.sec / max) * 170);
    g.fillStyle = d.sec ? accent : 'rgba(255,255,255,.14)';
    g.beginPath(); g.roundRect(x, 800 - h, 100, h, 16); g.fill();
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '600 26px "Segoe UI", system-ui, sans-serif'; g.fillText(d.label, x + 24, 840);
  });
  // top songs
  g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '700 28px "Segoe UI", system-ui, sans-serif'; g.fillText('TOP SONGS', 72, 930);
  s.topSongs.slice(0, 3).forEach((t, i) => {
    const y = 990 + i * 92;
    g.fillStyle = accent; g.font = '900 44px "Segoe UI", system-ui, sans-serif'; g.fillText(String(i + 1), 72, y + 18);
    g.fillStyle = '#fff'; g.font = '700 38px "Segoe UI", system-ui, sans-serif';
    const title = t.t.length > 30 ? t.t.slice(0, 29) + '…' : t.t;
    g.fillText(title, 140, y + 6);
    g.fillStyle = 'rgba(255,255,255,.6)'; g.font = '500 28px "Segoe UI", system-ui, sans-serif';
    g.fillText((t.a && t.a !== 'Unknown Artist' ? t.a : '') + (t.a ? '  ·  ' : '') + hm(t.s), 140, y + 42);
  });
  g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '600 28px "Segoe UI", system-ui, sans-serif'; g.fillText('foxmusic.in', 72, 1296);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

/** Listening stats: time listened, a 7-day chart, top songs and artists, and a shareable card. */
export default function StatsView() {
  const p = usePlayer();
  const ver = useStatsVersion();
  const [s, setS] = useState(summary);
  const [card, setCard] = useState(null); // { url, blob }
  useEffect(() => {
    setS(summary());
    const id = setInterval(() => setS(summary()), 4000);
    return () => clearInterval(id);
  }, [ver]);

  const share = async () => {
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#ff8a2b';
    const blob = await drawCard(s, accent);
    if (!blob) return p.notify('Could not make the card');
    const file = new File([blob], 'vanilla-music-stats.png', { type: 'image/png' });
    if (isAndroid && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'My Fox Music stats' }); return; } catch { /* cancelled: show the preview instead */ }
    }
    setCard({ url: URL.createObjectURL(blob), blob });
  };
  const save = () => {
    const a = document.createElement('a');
    a.href = card.url; a.download = 'vanilla-music-stats.png';
    document.body.appendChild(a); a.click(); a.remove();
    p.notify('Card saved to your downloads');
  };
  const maxDay = Math.max(1, ...s.week.map((d) => d.sec));
  const maxHour = Math.max(0, ...s.hours);
  const maxWd = Math.max(1, ...s.weekdays.map((d) => d.sec));
  // calendar shade 0..4 from minutes listened that day
  const level = (sec) => (sec < 30 ? 0 : sec < 900 ? 1 : sec < 2700 ? 2 : sec < 6300 ? 3 : 4);

  return (
    <div className="stats-page">
      <div className="st-head">
        <h2><BarChart3 size={22} className="accent" /> Your stats</h2>
        <div className="st-btns">
          <button className="btn sm primary" onClick={share} disabled={s.empty}><Share2 size={15} /> Share card</button>
          <button className="btn sm" onClick={() => window.confirm('Delete all listening stats?') && resetStats()}><Trash2 size={14} /> Reset</button>
        </div>
      </div>

      {s.empty ? (
        <div className="st-empty"><Music2 size={34} /><b>Nothing to show yet</b><span>Play some songs - your stats build up as you listen. Everything stays on this device.</span></div>
      ) : (
        <>
          <section className="st-hero">
            <div className="st-big"><b>{s.totalSec >= 3600 ? (s.totalSec / 3600).toFixed(1) : Math.round(s.totalSec / 60)}</b><span>{s.totalSec >= 3600 ? 'hours listened' : 'minutes listened'}</span></div>
            <div className="st-kpis">
              <div><Music2 size={18} /><b>{s.plays}</b><small>songs played</small></div>
              <div><Flame size={18} /><b>{s.streak}</b><small>day streak</small></div>
              <div><Clock size={18} /><b>{hm(s.weekSec)}</b><small>this week</small></div>
            </div>
          </section>

          <section className="card st-week">
            <h3>Last 7 days {s.bestDay && <small>best day: {s.bestDay}</small>}</h3>
            <div className="st-bars">
              {s.week.map((d, i) => (
                <div key={d.key} className="st-bar" style={{ '--i': i }} title={hm(d.sec)}>
                  <i style={{ height: Math.max(4, (d.sec / maxDay) * 100) + '%' }} />
                  <small>{d.label}</small>
                </div>
              ))}
            </div>
          </section>

          <div className="st-cols">
            <section className="card">
              <h3>Time of day {maxHour === 0 && <small>fills in as you listen</small>}</h3>
              <div className="st-hours" role="img" aria-label="Listening time by hour of day">
                {s.hours.map((sec, h) => (
                  <i key={h} style={{ height: Math.max(3, (sec / (maxHour || 1)) * 100) + '%' }} className={sec === maxHour && maxHour > 0 ? 'top' : ''} title={`${String(h).padStart(2, '0')}:00 · ${hm(sec)}`} />
                ))}
              </div>
              <div className="st-hours-ax"><small>12 am</small><small>6 am</small><small>12 pm</small><small>6 pm</small><small>11 pm</small></div>
            </section>
            <section className="card">
              <h3>Average per weekday</h3>
              <div className="st-bars st-wd">
                {s.weekdays.map((d, i) => (
                  <div key={d.label} className="st-bar" style={{ '--i': i }} title={hm(d.sec)}>
                    <i style={{ height: Math.max(4, (d.sec / maxWd) * 100) + '%' }} />
                    <small>{d.label}</small>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="card">
            <h3>Last 12 months <small>darker = more listening</small></h3>
            <div className="st-cal" role="img" aria-label="Listening calendar">
              {s.calendar.map((col, c) => (
                <div key={c}>
                  {col.map((d, r) => (d ? <i key={r} style={{ '--l': level(d.sec) }} title={`${d.key} · ${hm(d.sec)}`} /> : <i key={r} className="none" />))}
                </div>
              ))}
            </div>
          </section>

          <div className="st-cols">
            <section className="card">
              <h3>Top songs</h3>
              {s.topSongs.length === 0 && <p className="hint">Keep listening...</p>}
              {s.topSongs.map((t, i) => (
                <div key={t.id} className="st-row" style={{ '--i': i }}>
                  <em>{i + 1}</em><Cover c={t.c} name={t.t} />
                  <span><b>{t.t}</b><small>{t.a}</small></span>
                  <i>{hm(t.s)}</i>
                </div>
              ))}
            </section>
            <section className="card">
              <h3>Top artists</h3>
              {s.topArtists.length === 0 && <p className="hint">Artists show up when songs have artist names.</p>}
              {s.topArtists.map((a, i) => (
                <div key={a.name} className="st-row" style={{ '--i': i }}>
                  <em>{i + 1}</em><Cover c={a.c} name={a.name} />
                  <span><b>{a.name}</b><small>{a.n} plays</small></span>
                  <i>{hm(a.s)}</i>
                </div>
              ))}
            </section>
          </div>
        </>
      )}

      {card && (
        <div className="slp-bg" onClick={() => setCard(null)}>
          <div className="slp st-share" onClick={(e) => e.stopPropagation()}>
            <button className="slp-x" onClick={() => setCard(null)} aria-label="Close"><X size={18} /></button>
            <img src={card.url} alt="Your stats card" />
            <button className="btn primary" onClick={save}><Download size={16} /> Save image</button>
          </div>
        </div>
      )}
    </div>
  );
}
