import { useEffect, useRef } from 'react';
import { ArrowDownToLine, ChevronDown, Loader2, MicVocal, Minus, Pause, Play, Plus, SkipBack, SkipForward, Music2, Type } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { useLyrics, activeLine, nudgeOffset, setLyricsPref, useLyricsPrefs } from '../lib/lyrics';
import { prettyTitle, prettyArtist } from '../lib/titles';
import { fmt } from '../lib/format';
import { Thumb } from './SearchResults.jsx';

/** Full-screen lyrics: big synced lines that follow the song (tap a line to jump there), or plain lyrics. */
export default function LyricsView() {
  const p = usePlayer();
  const { current, playing, time, duration } = p;
  const data = useLyrics(current);
  const pr = useLyricsPrefs();
  const off = current ? pr.offsets[current.id] || 0 : 0; // seconds the lyrics are moved earlier (+) or later (-)
  const idx = data && data.synced ? activeLine(data.synced, time + off) : -1;
  const actRef = useRef(null);
  const box = useRef(null);

  useEffect(() => {
    if (!p.lyricsOpen) return undefined;
    const esc = (e) => e.key === 'Escape' && p.setLyricsOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [p.lyricsOpen]);

  useEffect(() => {
    if (p.lyricsOpen && pr.auto && actRef.current) actRef.current.scrollIntoView({ block: 'center', behavior: document.documentElement.dataset.anim === 'off' ? 'auto' : 'smooth' });
  }, [idx, p.lyricsOpen, current?.id, pr.auto]);

  if (!p.lyricsOpen) return null;
  const pct = duration ? (time / duration) * 100 : 0;

  return (
    <div className="lyr-view" role="dialog" aria-label="Lyrics">
      <div className="lyr-bg">{current && <Thumb track={current} />}</div>
      <header className="lyr-top">
        <button className="lyr-x" onClick={() => p.setLyricsOpen(false)} aria-label="Close lyrics"><ChevronDown size={26} /></button>
        <span><MicVocal size={16} /> Lyrics</span>
        <i />
      </header>

      <div className="lyr-main">
        <aside className="lyr-side">
          <div className="lyr-art">{current ? <Thumb track={current} /> : <Music2 size={48} />}</div>
          <h2 title={current?.title}>{current ? prettyTitle(current.title) : 'Nothing playing'}</h2>
          <p>{current ? prettyArtist(current.artist) : 'Pick a song to see its lyrics'}</p>
          <input type="range" className="seek" min="0" max={duration || 0} step="0.1" value={Math.min(time, duration || 0)} onChange={(e) => p.seek(parseFloat(e.target.value))} style={{ '--v': pct + '%' }} aria-label="Seek" />
          <div className="lyr-times"><span>{fmt(time)}</span><span>{fmt(duration)}</span></div>
          <div className="lyr-ctl">
            <button onClick={p.prev} aria-label="Previous"><SkipBack size={26} fill="currentColor" /></button>
            <button className="lyr-play" onClick={p.toggle} aria-label={playing ? 'Pause' : 'Play'}>
              {p.loading ? <Loader2 size={28} className="spin" /> : playing ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" />}
            </button>
            <button onClick={() => p.next(false)} aria-label="Next"><SkipForward size={26} fill="currentColor" /></button>
          </div>
        </aside>

        <section className={'lyr-lines sz' + pr.size} ref={box}>
          {current && data && !data.none && (
            <div className="lyr-tools">
              {data.source && <small>via {data.source}</small>}
              {data.synced && (
                <span className="lyr-grp" title="Lyrics too early or too late? Nudge them for this song">
                  <button onClick={() => nudgeOffset(current.id, -0.5)} aria-label="Lyrics later"><Minus size={14} /></button>
                  <button className="lyr-off" onClick={() => nudgeOffset(current.id, 0)} aria-label="Reset timing">{off > 0 ? '+' : ''}{off.toFixed(1)} s</button>
                  <button onClick={() => nudgeOffset(current.id, 0.5)} aria-label="Lyrics earlier"><Plus size={14} /></button>
                </span>
              )}
              <span className="lyr-grp">
                <button disabled={pr.size === 0} onClick={() => setLyricsPref({ size: pr.size - 1 })} aria-label="Smaller text"><Type size={12} /></button>
                <button disabled={pr.size === 2} onClick={() => setLyricsPref({ size: pr.size + 1 })} aria-label="Larger text"><Type size={18} /></button>
              </span>
              {data.synced && <button className={'lyr-chip' + (pr.auto ? ' on' : '')} onClick={() => setLyricsPref({ auto: !pr.auto })} aria-pressed={pr.auto}><ArrowDownToLine size={14} /> Auto-scroll</button>}
            </div>
          )}
          {!current && <div className="lyr-empty"><MicVocal size={40} /><b>Nothing is playing</b><span>Play a song and its lyrics will appear here.</span></div>}
          {current && data === null && <div className="lyr-empty"><Loader2 size={30} className="spin" /><span>Looking for lyrics…</span></div>}
          {current && data && data.synced && (
            <div className="lyr-sync">
              {data.synced.map((l, i) => (
                <p key={i} ref={i === idx ? actRef : null} className={i === idx ? 'now' : i < idx ? 'past' : 'next'} onClick={() => p.seek(Math.max(0, l.t - off))}>{l.text || '♪'}</p>
              ))}
            </div>
          )}
          {current && data && data.none && <div className="lyr-empty"><MicVocal size={40} /><b>No lyrics found</b><span>We could not find lyrics for this song on LRCLIB.</span></div>}
          {current && data && !data.synced && data.plain && (
            <div className="lyr-plain">{data.plain.map((l, i) => <p key={i}>{l || ' '}</p>)}</div>
          )}
        </section>
      </div>
    </div>
  );
}
