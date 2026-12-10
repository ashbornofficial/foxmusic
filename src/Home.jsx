import { useEffect, useRef, useState } from 'react';
import { Play, Heart, Clock, ListMusic, Music, Sparkles, ChevronLeft, ChevronRight, Loader2, Compass, Radio as RadioIcon, Search, FolderPlus, Shuffle, Zap, Disc3, Flame, Headphones } from 'lucide-react';
import { usePlayer } from './store.jsx';
import { api } from './lib/api';
import { isAndroid, isMobile } from './lib/platform';
import { openAddMusic } from './lib/addMusic';
import { asset, RADIOS, mixesForNow, dayPart } from './lib/assets';
import { fmt } from './lib/format';
import { prettyTitle, prettyArtist } from './lib/titles';
import { cleanTitle } from './lib/lyrics';
import { Cover } from './components/Cover.jsx';
import { Thumb } from './components/SearchResults.jsx';

const greeting = () => {
  const h = new Date().getHours();
  if (h < 5) return 'Night owl mode';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 22) return 'Good evening';
  return 'Late night vibes';
};

/** Header banner: greeting, one-line summary and the two things people do most. */
export function Hero({ go, playRandom }) {
  const p = usePlayer();
  const songs = p.library.length;
  return (
    <section className="hero2">
      <img className="hero-art" src={asset('ui/hero.png')} alt="" draggable={false} />
      <div className="h2-copy">
        <span className="h2-eyebrow">{greeting()}</span>
        <h1>What do you feel{' '}<br />like <em>hearing</em>?</h1>
        <p>{songs ? `${songs.toLocaleString()} songs in your library` : 'Add your music or search YouTube to begin'}
          {p.playlists.length > 0 && <> · {p.playlists.length} playlist{p.playlists.length > 1 ? 's' : ''}</>}
          {p.liked.length > 0 && <> · {p.liked.length} liked</>}</p>
        <div className="h2-btns">
          <button className="hero-btn primary" onClick={playRandom}><Shuffle size={18} /> Shuffle play</button>
          <button className="hero-btn" onClick={() => go('discover')}><Compass size={18} /> Discover</button>
          <button className="hero-btn ghost" onClick={() => document.getElementById('search-input')?.focus()}><Search size={18} /> Search</button>
        </div>
      </div>
    </section>
  );
}

/** Spotify-style quick-pick tiles. */
export function QuickCards({ go }) {
  const p = usePlayer();
  const picks = [
    { id: 'liked', title: 'Liked Songs', n: `${p.liked.length} songs`, icon: Heart, g: 'linear-gradient(135deg,#ff4fa3,#b13dff)', fill: true },
    { id: 'recent', title: 'Recently Played', n: `${p.recent.length} songs`, icon: Clock, g: 'linear-gradient(135deg,#2fa8ff,#3a6bff)' },
    { id: 'playlists', title: 'Your Playlists', n: `${p.playlists.length} playlists`, icon: ListMusic, g: 'linear-gradient(135deg,#1fd6a0,#12a07a)' },
    { id: 'library', title: 'Local Files', n: `${p.library.filter((t) => t.kind === 'local').length.toLocaleString()} files`, icon: Music, g: 'linear-gradient(135deg,#ffb13d,#ff7a1f)' },
    { id: 'discover', title: 'Discover', n: 'Mood mixes', icon: Compass, g: 'linear-gradient(135deg,#8b6cff,#5b3ae6)' },
    { id: 'radio', title: 'Radio', n: 'Live stations', icon: RadioIcon, g: 'linear-gradient(135deg,#ff6b57,#c2307b)' },
  ];
  return (
    <div className="picks">
      {picks.map(({ id, title, n, icon: Icon, g, fill }) => (
        <button key={id} className="pick" onClick={() => go(id)}>
          <span className="pk-ico" style={{ background: g }}><Icon size={22} fill={fill ? 'currentColor' : 'none'} /></span>
          <span className="pk-t"><b>{title}</b><small>{n}</small></span>
          <i className="pk-go"><Play size={15} fill="currentColor" /></i>
        </button>
      ))}
    </div>
  );
}

/** Row header with optional arrows for a horizontal shelf. */
function ShelfHead({ icon: Icon, title, sub, action, onAction, scroller }) {
  const by = (dir) => scroller.current && scroller.current.scrollBy({ left: dir * scroller.current.clientWidth * 0.85, behavior: 'smooth' });
  return (
    <div className="shelf-head">
      <div>
        <h2><Icon size={19} className="accent" /> {title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      <div className="sh-r">
        {action && <button className="link" onClick={onAction}>{action}</button>}
        {!isMobile && (
          <>
            <button className="arrow" aria-label="Scroll left" onClick={() => by(-1)}><ChevronLeft size={17} /></button>
            <button className="arrow" aria-label="Scroll right" onClick={() => by(1)}><ChevronRight size={17} /></button>
          </>
        )}
      </div>
    </div>
  );
}

/** A mood mix: square cover art, a label, a glow in the mix's colour and a play button that shows progress while it loads. */
export function MoodCard({ mix, onPlay }) {
  const [busy, setBusy] = useState(false);
  const start = async () => {
    if (busy) return;
    setBusy(true);
    try { await onPlay(mix); } finally { setBusy(false); }
  };
  return (
    <button type="button" className={'mx' + (busy ? ' busy' : '')} style={{ '--c': mix.c || '#8b6cff' }} onClick={start} aria-label={'Play ' + mix.title}>
      <span className="mx-art" style={mix.img ? { backgroundImage: `url("${asset(mix.img)}")` } : { background: mix.grad }}>
        {mix.tag && <span className="mx-tag">{mix.tag}</span>}
        {mix.now && <span className="mx-now"><Sparkles size={11} /> For now</span>}
        <span className="mx-play">{busy ? <Loader2 size={18} className="spin" /> : <Play size={18} fill="currentColor" />}</span>
      </span>
      <span className="mx-cap"><b>{mix.title}</b><small>{mix.sub}</small></span>
    </button>
  );
}

const PART_LABEL = { morning: 'this morning', afternoon: 'this afternoon', evening: 'this evening', night: 'tonight' };

export function MadeForYou({ onPlay, go }) {
  const ref = useRef(null);
  const mixes = mixesForNow();
  return (
    <section className="block shelf">
      <ShelfHead icon={Sparkles} title="Made for you" sub={`Mood mixes picked for ${PART_LABEL[dayPart()]} - one tap and they play`} action="See all" onAction={() => go('discover')} scroller={ref} />
      <div className="mxs scroller" ref={ref}>
        {mixes.map((m) => <MoodCard key={m.id} mix={m} onPlay={onPlay} />)}
      </div>
    </section>
  );
}

export function RadioShelf({ onPlay, go }) {
  const ref = useRef(null);
  return (
    <section className="block shelf">
      <ShelfHead icon={RadioIcon} title="Live radio" sub="Endless streams, no thinking required" action="All stations" onAction={() => go('radio')} scroller={ref} />
      <div className="stations-row scroller" ref={ref}>
        {RADIOS.map((r) => (
          <button key={r.id} className="station2" style={{ background: r.grad }} onClick={() => onPlay(r)}>
            <RadioIcon size={22} />
            <span><b>{r.title}</b><small>{r.sub}</small></span>
            <i><Play size={15} fill="currentColor" /></i>
          </button>
        ))}
      </div>
    </section>
  );
}

/** "Jump back in": big square cards for what you played recently (or a friendly starter when there is nothing yet). */
export function RecentlyPlayed({ go }) {
  const p = usePlayer();
  const ref = useRef(null);
  const base = p.recent.length ? p.recent : p.library;
  const items = base.slice(0, 12);

  if (!items.length) {
    return (
      <section className="block shelf">
        <div className="shelf-head"><div><h2><Clock size={19} className="accent" /> Jump back in</h2><p>Songs you play will show up here.</p></div></div>
        <div className="starter">
          <button onClick={async () => (isAndroid ? openAddMusic() : p.addTracks(await api.files.pick()))}><FolderPlus size={26} /><b>Add your music</b><small>{isAndroid ? 'A whole folder or single songs' : 'Pick songs from this device'}</small></button>
          <button onClick={() => document.getElementById('search-input')?.focus()}><Search size={26} /><b>Search YouTube</b><small>Any song, artist or link</small></button>
          <button onClick={() => go && go('discover')}><Disc3 size={26} /><b>Try a mood mix</b><small>Chill, focus, gaming…</small></button>
        </div>
      </section>
    );
  }
  return (
    <section className="block shelf">
      <ShelfHead icon={Clock} title={p.recent.length ? 'Jump back in' : 'From your library'} sub={p.recent.length ? 'Pick up where you left off' : 'A few songs to start with'} action={p.recent.length ? 'See all' : 'Open library'} onAction={() => go && go(p.recent.length ? 'recent' : 'library')} scroller={ref} />
      <div className="tiles scroller" ref={ref}>
        {items.map((t) => {
          const cur = p.current && p.current.id === t.id;
          return (
            <div key={t.id} className={'tile' + (cur ? ' cur' : '')} onClick={() => p.playTrack(t, base)}>
              <div className="tile-art">
                <Thumb track={t} />
                <button className="tile-play" aria-label="Play" onClick={(e) => { e.stopPropagation(); cur ? p.toggle() : p.playTrack(t, base); }}><Play size={18} fill="currentColor" /></button>
                {t.duration ? <span className="tile-dur">{fmt(t.duration)}</span> : null}
              </div>
              <b title={t.title}>{prettyTitle(t.title)}</b>
              <small>{prettyArtist(t.artist)}</small>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ---- YouTube shelves (trending, "because you listened") -----------------------------------------------------
const SHELF_TTL = 6 * 3600 * 1000;

function useShelf(key, query, enabled) {
  const [tracks, setTracks] = useState(() => {
    try {
      const c = JSON.parse(localStorage.getItem('vm-shelf-' + key));
      return c && c.tracks ? c.tracks : null;
    } catch {
      return null;
    }
  });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || !query) return undefined;
    let alive = true;
    try {
      const c = JSON.parse(localStorage.getItem('vm-shelf-' + key));
      if (c && c.q === query && Date.now() - c.t < SHELF_TTL) { setTracks(c.tracks); return undefined; }
    } catch { /* no cache */ }
    setFailed(false);
    api.yt.search(query).then((r) => {
      if (!alive) return;
      if (r.ok && r.tracks && r.tracks.length) {
        const list = r.tracks.slice(0, 14);
        setTracks(list);
        try { localStorage.setItem('vm-shelf-' + key, JSON.stringify({ q: query, t: Date.now(), tracks: list })); } catch { /* storage full */ }
      } else setFailed(true);
    }).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, [key, query, enabled]);
  return { tracks, failed };
}

function YtShelf({ shelfKey, query, icon, title, sub, ready }) {
  const p = usePlayer();
  const ref = useRef(null);
  const { tracks, failed } = useShelf(shelfKey, query, ready);
  if (!ready || (failed && !tracks)) return null;
  return (
    <section className="block shelf">
      <ShelfHead icon={icon} title={title} sub={sub} scroller={ref} />
      <div className="tiles scroller" ref={ref}>
        {!tracks && Array.from({ length: 7 }, (_, i) => <div key={i} className="tile sk"><div className="tile-art" /><b>&nbsp;</b><small>&nbsp;</small></div>)}
        {tracks && tracks.map((t) => {
          const cur = p.current && p.current.id === t.id;
          return (
            <div key={t.id} className={'tile' + (cur ? ' cur' : '')} onClick={() => p.playTrack(t, tracks)}>
              <div className="tile-art">
                <Thumb track={t} />
                <button className="tile-play" aria-label="Play" onClick={(e) => { e.stopPropagation(); cur ? p.toggle() : p.playTrack(t, tracks); }}><Play size={18} fill="currentColor" /></button>
                {t.duration ? <span className="tile-dur">{fmt(t.duration)}</span> : null}
              </div>
              <b title={t.title}>{prettyTitle(t.title)}</b>
              <small>{prettyArtist(t.artist)}</small>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function TrendingShelf({ ready }) {
  return <YtShelf shelfKey="trending" query="trending songs this week official audio" icon={Flame} title="Trending now" sub="What everyone is playing on YouTube this week" ready={ready} />;
}

export function TrendingIndiaShelf({ ready }) {
  return <YtShelf shelfKey="trending-in" query="top hindi songs 2026 new bollywood hits" icon={Flame} title="Hot in India" sub="New Hindi & Bollywood hits" ready={ready} />;
}

/** Recommendations seeded by the last song you played or liked. */
export function BecauseYouListened({ ready }) {
  const p = usePlayer();
  const seed = p.recent[0] || p.library.find((t) => p.liked.includes(t.id)) || null;
  if (!seed) return null;
  const artist = seed.artist && !['YouTube', 'Unknown Artist'].includes(seed.artist) ? cleanTitle(seed.artist) : '';
  const q = artist ? `${artist} best songs` : `songs like ${cleanTitle(seed.title)}`;
  return <YtShelf shelfKey={'because-' + seed.id} query={q} icon={Headphones} title="Because you listened" sub={artist ? `More from ${artist}` : `Similar to ${prettyTitle(seed.title)}`} ready={ready} />;
}