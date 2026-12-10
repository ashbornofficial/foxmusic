import { useEffect, useState } from 'react';
import { X, Search, Loader2, Check, RotateCcw, Radio } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { api } from '../lib/api';
import { cleanTitle } from '../lib/lyrics';
import { fmt } from '../lib/format';
import { getPick } from '../lib/streamPick';
import { Thumb } from './SearchResults.jsx';

const guess = (t) => {
  const name = t.artist && t.artist !== 'YouTube' && t.artist !== 'Unknown Artist' ? t.artist.replace(/\s*-\s*topic$/i, '') : '';
  const title = cleanTitle(t.title);
  return (name && !title.toLowerCase().includes(name.toLowerCase()) ? name + ' ' : '') + title;
};

/** "Wrong version?" - pick another YouTube result (studio, audio, live, remix ...) to play for the current song. */
export default function StreamSheet() {
  const p = usePlayer();
  const cur = p.current;
  const open = p.streamOpen && !!cur && cur.kind === 'yt';
  const [q, setQ] = useState('');
  const [state, setState] = useState({ status: 'idle', tracks: [], error: '' });

  const run = async (text) => {
    if (!text.trim()) return;
    setState({ status: 'loading', tracks: [], error: '' });
    const r = await api.yt.search(text.trim());
    setState(r.ok ? { status: 'done', tracks: r.tracks, error: '' } : { status: 'error', tracks: [], error: r.error || 'Search failed' });
  };

  useEffect(() => {
    if (!open) return undefined;
    const g = guess(cur);
    setQ(g);
    run(g);
    const esc = (e) => e.key === 'Escape' && p.setStreamOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, cur?.id]);

  if (!open) return null;
  const close = () => p.setStreamOpen(false);
  const pick = getPick(cur.id);
  const playing = (pick || cur).videoId;

  return (
    <div className="slp-bg" onClick={close}>
      <div className="slp stm" role="dialog" aria-label="Choose another version" onClick={(e) => e.stopPropagation()}>
        <button className="slp-x" onClick={close} aria-label="Close"><X size={18} /></button>
        <div className="slp-head">
          <span className="slp-moon on"><Radio size={26} /></span>
          <div>
            <h3>Wrong version?</h3>
            <p>Pick the one you want. Fox Music remembers it for this song.</p>
          </div>
        </div>
        <form className="stm-search" onSubmit={(e) => { e.preventDefault(); run(q); }}>
          <Search size={15} />
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search for another version" />
        </form>
        <div className="stm-list">
          {state.status === 'loading' && <div className="stm-note"><Loader2 size={18} className="spin" /> Looking…</div>}
          {state.status === 'error' && <div className="stm-note">{state.error}</div>}
          {state.status === 'done' && !state.tracks.length && <div className="stm-note">Nothing found. Try other words.</div>}
          {state.tracks.map((t) => {
            const on = t.videoId === playing;
            return (
              <button key={t.videoId} className={'stm-item' + (on ? ' on' : '')} onClick={() => { if (!on) p.chooseStream(t); close(); }}>
                <span className="stm-th"><Thumb track={t} /></span>
                <span className="stm-meta"><b>{t.title}</b><small>{t.artist}{t.duration ? ' · ' + fmt(t.duration) : ''}</small></span>
                {on && <Check size={18} />}
              </button>
            );
          })}
        </div>
        {pick && <button className="btn sm" onClick={() => { p.chooseStream(null); close(); }}><RotateCcw size={14} /> Back to the original</button>}
      </div>
    </div>
  );
}
