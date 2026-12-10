import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, Loader2, Clock, TrendingUp, ArrowUpLeft, Tv, Music2 } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { prettyTitle } from '../lib/titles';

const HIST_KEY = 'cm-search-history';
const TRENDING = ['lofi hip hop', 'arijit singh', 'phonk', 'synthwave', 'bollywood hits', 'anime openings', 'piano focus'];
const HINTS = ['Search songs, artists, albums…', 'Try “lofi hip hop”…', 'Paste a YouTube link…', 'Try “arijit singh”…', 'Search your own library…'];

const loadHist = () => {
  try { return JSON.parse(localStorage.getItem(HIST_KEY) || '[]').slice(0, 8); } catch { return []; }
};
const saveHist = (h) => { try { localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(0, 8))); } catch {} };

/** Typewriter that cycles through HINTS while the box is empty. */
function useTypewriter(active) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (!active) return undefined;
    if (document.documentElement.dataset.anim === 'off') { setText(HINTS[0]); return undefined; }
    let i = 0, n = 0, del = false, t;
    const tick = () => {
      const full = HINTS[i];
      n += del ? -1 : 1;
      setText(full.slice(0, n));
      let wait = del ? 28 : 55;
      if (!del && n === full.length) { del = true; wait = 1600; }
      else if (del && n === 0) { del = false; i = (i + 1) % HINTS.length; wait = 380; }
      t = setTimeout(tick, wait);
    };
    t = setTimeout(tick, 600);
    return () => clearTimeout(t);
  }, [active]);
  return text;
}

/**
 * Animated search box with a suggestion panel (recent searches, trending, quick matches from the library).
 * `loading` = a YouTube search is running.
 */
export default function SearchBox({ query, setQuery, onSubmit, loading, id = 'search-input', className = '', placeholderStatic }) {
  const p = usePlayer();
  const [focus, setFocus] = useState(false);
  const [hist, setHist] = useState(loadHist);
  const [hi, setHi] = useState(-1);
  const boxRef = useRef(null);
  const typed = useTypewriter(!query && !focus && !placeholderStatic);

  const q = query.trim().toLowerCase();
  const libHits = useMemo(
    () => (q.length < 2 ? [] : p.library.filter((t) => [t.title, t.artist].some((s) => (s || '').toLowerCase().includes(q))).slice(0, 4)),
    [q, p.library]
  );
  const histHits = useMemo(() => (q ? hist.filter((h) => h.toLowerCase().includes(q) && h.toLowerCase() !== q).slice(0, 4) : hist), [q, hist]);

  // keyboard-navigable list of suggestions
  const items = useMemo(() => {
    const out = [];
    if (q) out.push({ k: 'yt', label: query.trim() });
    histHits.forEach((h) => out.push({ k: 'hist', label: h }));
    if (!q) TRENDING.forEach((h) => out.push({ k: 'trend', label: h }));
    libHits.forEach((t) => out.push({ k: 'lib', label: t.title, track: t }));
    return out;
  }, [q, query, histHits, libHits]);

  useEffect(() => setHi(-1), [query, focus]);

  useEffect(() => {
    if (!focus) return undefined;
    const away = (e) => boxRef.current && !boxRef.current.contains(e.target) && setFocus(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [focus]);

  const remember = (s) => {
    const v = s.trim();
    if (!v) return;
    const next = [v, ...hist.filter((h) => h.toLowerCase() !== v.toLowerCase())].slice(0, 8);
    setHist(next);
    saveHist(next);
  };

  const run = (s) => {
    setQuery(s);
    remember(s);
    setFocus(false);
    // wait for the query state to land, then search YouTube straight away
    setTimeout(() => onSubmit(s), 0);
    document.activeElement?.blur?.();
  };

  const pick = (it) => {
    if (it.k === 'lib') { p.playTrack(it.track, p.library); setFocus(false); return; }
    run(it.label);
  };

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(items.length - 1, h + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(-1, h - 1)); }
    else if (e.key === 'Escape') { setFocus(false); e.currentTarget.blur(); }
    else if (e.key === 'Enter' && hi >= 0 && items[hi]) { e.preventDefault(); pick(items[hi]); }
  };

  const submit = (e) => {
    e.preventDefault();
    if (query.trim()) run(query.trim());
  };

  const showPanel = focus && (items.length > 0);

  return (
    <div className={'sbox ' + className + (focus ? ' focus' : '') + (loading ? ' loading' : '')} ref={boxRef}>
      <form className="search" onSubmit={submit}>
        <span className="s-ico">{loading ? <Loader2 size={18} className="spin" /> : <Search size={18} />}</span>
        <div className="s-field">
          <input
            id={id}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setFocus(true)}
            onKeyDown={onKey}
            placeholder={focus || placeholderStatic ? 'Search songs, artists, albums or paste a link…' : ''}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          {!query && !focus && !placeholderStatic && <span className="s-ph" aria-hidden="true">{typed}<i /></span>}
        </div>
        {query ? (
          <button type="button" className="clear-q" title="Clear" onClick={() => { setQuery(''); document.getElementById(id)?.focus(); }}><X size={15} /></button>
        ) : (
          <span className="kbd"><kbd>/</kbd></span>
        )}
        <span className="s-bar" aria-hidden="true" />
      </form>

      {showPanel && (
        <div className="s-panel" role="listbox">
          {q && (
            <button className={'s-row yt' + (hi === 0 ? ' hi' : '')} onClick={() => pick(items[0])}>
              <Tv size={17} /> <span>Search YouTube for <b>“{query.trim()}”</b></span> <em>Enter ↵</em>
            </button>
          )}
          {histHits.length > 0 && (
            <>
              <div className="s-h"><Clock size={13} /> {q ? 'Recent' : 'Recent searches'}
                {!q && <button onClick={() => { setHist([]); saveHist([]); }}>Clear</button>}
              </div>
              {histHits.map((h) => {
                const idx = items.findIndex((x) => x.k === 'hist' && x.label === h);
                return (
                  <button key={h} className={'s-row' + (hi === idx ? ' hi' : '')} onClick={() => run(h)}>
                    <Clock size={16} /> <span>{h}</span>
                    <i title="Use this text" onClick={(e) => { e.stopPropagation(); setQuery(h); }}><ArrowUpLeft size={15} /></i>
                  </button>
                );
              })}
            </>
          )}
          {!q && (
            <>
              <div className="s-h"><TrendingUp size={13} /> Try searching</div>
              <div className="s-chips">
                {TRENDING.map((h) => <button key={h} onClick={() => run(h)}>{h}</button>)}
              </div>
            </>
          )}
          {libHits.length > 0 && (
            <>
              <div className="s-h"><Music2 size={13} /> In your music</div>
              {libHits.map((t) => {
                const idx = items.findIndex((x) => x.k === 'lib' && x.track.id === t.id);
                return (
                  <button key={t.id} className={'s-row' + (hi === idx ? ' hi' : '')} onClick={() => p.playTrack(t, p.library) || setFocus(false)}>
                    <Music2 size={16} /> <span>{prettyTitle(t.title)} <small>· {t.artist}</small></span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}
