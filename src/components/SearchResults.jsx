import { useMemo, useRef, useState } from 'react';
import { Play, Pause, Loader2, Download, Tv, Music2, SearchX, ListPlus, Radio as RadioIcon, Disc3, Shuffle, MoreHorizontal, ChevronDown, ChevronLeft, ChevronRight, Users, Link2, Lightbulb } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { api } from '../lib/api';
import { isMobile } from '../lib/platform';
import { prettyTitle, prettyArtist, ytKind, fmtLong, ytThumbs } from '../lib/titles';
import { Cover } from './Cover.jsx';
import TrackTable, { RowMenu } from './TrackTable.jsx';

/** <img> that walks down a list of candidate URLs (best quality first) until one loads. */
export function Thumb({ track, className = '', alt = '', big = true }) {
  const list = useMemo(() => (track.kind === 'yt' ? ytThumbs(track, big) : track.cover ? [track.cover] : []), [track.id, big]);
  const [i, setI] = useState(0);
  if (!list.length || i >= list.length) return <Cover track={track} size="100%" className={className} />;
  return (
    <img
      className={'thumb ' + className}
      src={list[i]}
      alt={alt}
      loading="lazy"
      draggable={false}
      onLoad={(e) => { if (e.currentTarget.naturalWidth <= 120 && i < list.length - 1) setI(i + 1); }} // YouTube answers 404-ish 120px placeholders
      onError={() => setI(i + 1)}
    />
  );
}

const KIND = { song: 'Song', mix: 'Mix / album', live: 'Live' };
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Remove near-duplicates (same cleaned title + channel). */
function dedupe(list) {
  const seen = new Set();
  return list.filter((t) => {
    const k = norm(prettyTitle(t.title)) + '|' + norm(prettyArtist(t.artist));
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Text with the words of the search picked out, so it is clear why a result matched. */
function Hl({ text, q }) {
  const s = String(text || '');
  const words = useMemo(() => [...new Set(norm(q).split(' ').filter((w) => w.length > 1))].sort((a, b) => b.length - a.length), [q]);
  if (!words.length || !s) return s;
  const re = new RegExp('(' + words.map(esc).join('|') + ')', 'ig');
  const parts = s.split(re);
  if (parts.length < 2) return s;
  return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p));
}

/** Compact result row: art, title, artist, duration, menu. Used for songs and library matches. */
function SongRow({ t, list, n, q }) {
  const p = usePlayer();
  const [menu, setMenu] = useState(null);
  const cur = p.current && p.current.id === t.id;
  const busy = p.loading && cur;
  const play = () => (cur ? p.toggle() : p.playTrack(t, list));
  return (
    <div
      className={'srow' + (cur ? ' cur' : '')}
      style={{ '--i': Math.min(n, 12) }}
      tabIndex={0}
      role="button"
      aria-label={`${cur && p.playing ? 'Pause' : 'Play'} ${prettyTitle(t.title)} by ${prettyArtist(t.artist)}`}
      onClick={play}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); play(); } }}
      onContextMenu={(e) => { e.preventDefault(); setMenu({ right: e.clientX, left: e.clientX, top: e.clientY, bottom: e.clientY }); }}
      onMouseEnter={() => t.kind === 'yt' && api.yt.prefetch([t.videoId])}
      onFocus={() => t.kind === 'yt' && api.yt.prefetch([t.videoId])}
    >
      <span className="sr-art">
        <Thumb track={t} big={false} />
        <span className="sr-ov">
          {busy ? <Loader2 size={20} className="spin" /> : cur && p.playing ? <i className="eq on"><u /><u /><u /></i> : <Play size={20} fill="currentColor" />}
        </span>
      </span>
      <span className="sr-m">
        <b title={t.title}><Hl text={prettyTitle(t.title)} q={q} /></b>
        <small><Hl text={prettyArtist(t.artist)} q={q} /></small>
      </span>
      <span className="sr-d">{t.duration ? fmtLong(t.duration) : ''}</span>
      <span className="sr-acts">
        {!isMobile && <button title="Add to queue" aria-label="Add to queue" onClick={(e) => { e.stopPropagation(); p.addToQueue(t); }}><ListPlus size={18} /></button>}
        {!isMobile && <button title="Download" aria-label="Download" onClick={(e) => { e.stopPropagation(); p.download(t); }}><Download size={18} /></button>}
        <button title="More" aria-label="More" onClick={(e) => { e.stopPropagation(); setMenu(e.currentTarget.getBoundingClientRect()); }}><MoreHorizontal size={20} /></button>
      </span>
      {menu && <RowMenu track={t} anchor={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** Big card for mixes / albums / live streams. */
function MixCard({ t, list, q }) {
  const p = usePlayer();
  const cur = p.current && p.current.id === t.id;
  const kind = ytKind(t);
  const busy = p.loading && cur;
  const play = () => (cur ? p.toggle() : p.playTrack(t, list));
  return (
    <div
      className={'rcard-s' + (cur ? ' cur' : '')}
      tabIndex={0}
      role="button"
      aria-label={`Play ${prettyTitle(t.title)}`}
      onClick={play}
      onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) { e.preventDefault(); play(); } }}
      onMouseEnter={() => api.yt.prefetch([t.videoId])}
    >
      <div className="rc-art">
        <Thumb track={t} />
        <span className="rc-badge">{kind === 'live' ? 'LIVE' : fmtLong(t.duration)}</span>
        <span className="rc-play">{busy ? <Loader2 size={20} className="spin" /> : cur && p.playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</span>
      </div>
      <div className="rc-meta">
        <b title={t.title}><Hl text={prettyTitle(t.title)} q={q} /></b>
        <small><span className="nm">{prettyArtist(t.artist)}</span><em>{KIND[kind]}</em></small>
      </div>
      <div className="rc-acts">
        <button title="Add to queue" aria-label="Add to queue" onClick={(e) => { e.stopPropagation(); p.addToQueue(t); }}><ListPlus size={17} /></button>
        <button title="Download" aria-label="Download" onClick={(e) => { e.stopPropagation(); p.download(t); }}><Download size={17} /></button>
      </div>
    </div>
  );
}

function Skeletons({ n = 7 }) {
  return (
    <div className="srows" aria-busy="true" aria-label="Loading results">
      {Array.from({ length: n }, (_, i) => (
        <div className="srow sk" key={i} style={{ animationDelay: i * 70 + 'ms' }}>
          <span className="sr-art" />
          <span className="sr-m"><b /><small /></span>
        </div>
      ))}
    </div>
  );
}

function TopSkeleton() {
  return (
    <div className="top-res sk" aria-hidden="true">
      <div className="tr-art" />
      <div className="tr-meta"><span className="tr-line w1" /><span className="tr-line w2" /><span className="tr-line w3" /></div>
    </div>
  );
}

function TopResult({ t, list, q }) {
  const p = usePlayer();
  const cur = p.current && p.current.id === t.id;
  const bg = useMemo(() => (t.kind === 'yt' ? ytThumbs(t)[0] : t.cover) || '', [t.id]);
  const play = () => (cur ? p.toggle() : p.playTrack(t, list));
  return (
    <div className="top-res" onClick={play}>
      {bg && !/^data:/.test(bg) && <span className="tr-bg" aria-hidden="true" style={{ backgroundImage: `url("${bg.replace(/"/g, '%22')}")` }} />}
      <div className="tr-art"><Thumb track={t} /></div>
      <div className="tr-meta">
        <span className="tr-tag">Top result</span>
        <h3 title={t.title}><Hl text={prettyTitle(t.title)} q={q} /></h3>
        <p>{prettyArtist(t.artist)} <i>•</i> {t.kind === 'yt' ? 'YouTube' : 'Your music'}{t.duration ? <> <i>•</i> {fmtLong(t.duration)}</> : null}</p>
        <div className="tr-btns">
          <button className="btn primary" onClick={(e) => { e.stopPropagation(); play(); }}>
            {cur && p.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />} {cur && p.playing ? 'Pause' : 'Play'}
          </button>
          <button className="btn" onClick={(e) => { e.stopPropagation(); p.addToQueue(t); }}><ListPlus size={16} /> Queue</button>
          <button className="btn" onClick={(e) => { e.stopPropagation(); p.download(t); }}><Download size={16} /> Download</button>
        </div>
      </div>
    </div>
  );
}

/** The channels / artists that show up most in the results: one tap searches for just them. */
function ArtistChips({ tracks, onPick }) {
  const list = useMemo(() => {
    const by = new Map();
    for (const t of tracks) {
      const name = prettyArtist(t.artist);
      if (!name || name === 'YouTube' || /^unknown/i.test(name)) continue;
      const k = norm(name);
      const e = by.get(k) || { name, n: 0, t };
      e.n += 1;
      by.set(k, e);
    }
    return [...by.values()].sort((a, b) => b.n - a.n).slice(0, 10);
  }, [tracks]);
  if (list.length < 2) return null;
  return (
    <section className="res-sec">
      <div className="sec-h"><h3><Users size={18} className="accent" /> Artists &amp; channels <small>{list.length}</small></h3></div>
      <div className="artist-chips scroller">
        {list.map((a) => (
          <button key={a.name} className="ach" title={`Search for ${a.name}`} onClick={() => onPick(a.name)}>
            <span className="ach-art"><Thumb track={a.t} /></span>
            <span className="ach-t"><b>{a.name}</b><small>{a.n} result{a.n === 1 ? '' : 's'}</small></span>
          </button>
        ))}
      </div>
    </section>
  );
}

const FILTERS = [
  ['all', 'All'],
  ['songs', 'Songs'],
  ['mixes', 'Mixes & live'],
  ['mine', 'Your music'],
];
const SHOW = 8;

/** Arrow keys move through the song rows, Home / End jump to the ends. */
function rowKeys(e) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  const rows = [...e.currentTarget.querySelectorAll('.srow:not(.sk)')];
  if (!rows.length) return;
  const at = rows.indexOf(document.activeElement);
  let next = at;
  if (e.key === 'ArrowDown') next = Math.min(rows.length - 1, at + 1);
  else if (e.key === 'ArrowUp') next = Math.max(0, at - 1);
  else if (e.key === 'Home') next = 0;
  else next = rows.length - 1;
  if (at === -1 && e.key === 'ArrowUp') next = 0;
  e.preventDefault();
  rows[next].focus({ preventScroll: false });
}

export default function SearchResults({ query, yt, ytReady, onInstall, installing, onYt, onSearch }) {
  const p = usePlayer();
  const [filter, setFilter] = useState('all');
  const [more, setMore] = useState(false);
  const scroller = useRef(null);
  const q = query.trim().toLowerCase();
  const mine = useMemo(() => p.library.filter((t) => [t.title, t.artist, t.album].some((s) => (s || '').toLowerCase().includes(q))), [p.library, q]);
  const all = useMemo(() => (yt.status === 'done' ? dedupe(yt.results.tracks) : []), [yt]);
  const songs = all.filter((t) => ytKind(t) === 'song');
  const mixes = all.filter((t) => ytKind(t) !== 'song');
  const top = mine[0] || songs[0] || all[0];
  const loading = yt.status === 'loading';
  const total = mine.length + all.length;

  const showMine = filter === 'all' || filter === 'mine';
  const showSongs = filter === 'all' || filter === 'songs';
  const showMixes = filter === 'all' || filter === 'mixes';
  const nothing = yt.status === 'done' && !all.length && !mine.length;
  const visibleSongs = filter === 'songs' || more ? songs : songs.slice(0, SHOW);
  const scrollBy = (d) => scroller.current && scroller.current.scrollBy({ left: d * scroller.current.clientWidth * 0.85, behavior: 'smooth' });
  const pickArtist = (name) => (onSearch ? onSearch(name) : onYt(name));

  return (
    <div className="results">
      <div className="res-head">
        <h2>Results for <em>“{query}”</em></h2>
        <span className="res-count" role="status" aria-live="polite">
          {loading ? 'Searching…' : yt.status === 'done' ? `${total} result${total === 1 ? '' : 's'}` : ''}
        </span>
      </div>
      <div className="chips-bar">
        <div className="chips" role="tablist">
          {FILTERS.map(([id, label]) => (
            <button key={id} className={filter === id ? 'on' : ''} onClick={() => setFilter(id)} role="tab" aria-selected={filter === id}>
              {label}
              {id === 'songs' && songs.length > 0 && <b>{songs.length}</b>}
              {id === 'mixes' && mixes.length > 0 && <b>{mixes.length}</b>}
              {id === 'mine' && mine.length > 0 && <b>{mine.length}</b>}
            </button>
          ))}
        </div>
      </div>

      {filter === 'all' && loading && !top && <TopSkeleton />}
      {filter === 'all' && top && <TopResult t={top} list={top.kind === 'yt' ? (songs.length ? songs : all) : mine} q={query} />}

      {filter === 'all' && yt.status === 'done' && <ArtistChips tracks={all} onPick={pickArtist} />}

      {showMine && mine.length > 0 && (
        <section className="res-sec">
          <h3><Music2 size={18} className="accent" /> Your music <small>{mine.length}</small></h3>
          <TrackTable tracks={mine} empty="No matches in your library." />
        </section>
      )}

      {(showSongs || showMixes) && (
        <section className="res-sec">
          {yt.status === 'idle' && ytReady && (
            <button className="yt-cta" onClick={() => onYt()}>
              <Tv size={20} /> Search YouTube for “{query}” <span>Enter ↵</span>
            </button>
          )}
          {yt.status === 'idle' && !ytReady && (
            <div className="empty-note">
              YouTube search needs the helper (yt-dlp).
              <div><button className="btn primary" onClick={onInstall} disabled={installing}><Download size={14} /> {installing ? 'Downloading yt-dlp…' : 'Install yt-dlp'}</button></div>
            </div>
          )}
          {loading && <Skeletons />}
          {yt.status === 'error' && (
            <div className="empty-note">
              {yt.results.error || 'Search failed.'}
              {!ytReady && <div><button className="btn primary" onClick={onInstall} disabled={installing}><Download size={14} /> {installing ? 'Downloading yt-dlp…' : 'Install yt-dlp'}</button></div>}
              {ytReady && <div><button className="btn" onClick={() => onYt()}>Try again</button></div>}
            </div>
          )}
          {yt.status === 'done' && (
            <>
              {showSongs && songs.length > 0 && (
                <>
                  <div className="sec-h">
                    <h3><Disc3 size={18} className="accent" /> Songs <small>{songs.length}</small></h3>
                    <div className="sec-btns">
                      <button className="btn sm primary" onClick={() => p.playTrack(songs[0], songs)}><Play size={14} fill="currentColor" /> Play all</button>
                      <button className="btn sm" onClick={() => p.playRandom(songs)}><Shuffle size={14} /> Shuffle</button>
                    </div>
                  </div>
                  <div className="srows" onKeyDown={rowKeys}>{visibleSongs.map((t, i) => <SongRow key={t.id} t={t} list={songs} n={i + 1} q={query} />)}</div>
                  {filter === 'all' && songs.length > SHOW && (
                    <button className="more-btn" onClick={() => setMore(!more)}>
                      {more ? 'Show fewer songs' : `Show all ${songs.length} songs`} <ChevronDown size={16} style={{ transform: more ? 'rotate(180deg)' : 'none' }} />
                    </button>
                  )}
                </>
              )}
              {showMixes && mixes.length > 0 && (
                <>
                  <div className="sec-h">
                    <h3><RadioIcon size={18} className="accent" /> Mixes, albums &amp; live <small>{mixes.length}</small></h3>
                    {!isMobile && filter === 'all' && (
                      <div className="sec-btns">
                        <button className="arrow" aria-label="Scroll left" onClick={() => scrollBy(-1)}><ChevronLeft size={17} /></button>
                        <button className="arrow" aria-label="Scroll right" onClick={() => scrollBy(1)}><ChevronRight size={17} /></button>
                      </div>
                    )}
                  </div>
                  <div className={filter === 'mixes' ? 'rgrid' : 'mixes scroller'} ref={scroller}>
                    {mixes.map((t) => <MixCard key={t.id} t={t} list={mixes} q={query} />)}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}

      {nothing && (
        <div className="empty-big">
          <SearchX size={40} />
          <h3>Nothing found for “{query}”</h3>
          <p>Here is what usually helps:</p>
          <ul>
            <li><Lightbulb size={15} /> Check the spelling, or use fewer words</li>
            <li><Music2 size={15} /> Try the artist or the song on its own</li>
            <li><Link2 size={15} /> Paste a YouTube link to play it directly</li>
          </ul>
          {ytReady && <button className="btn" onClick={() => onYt()}>Search again</button>}
        </div>
      )}
    </div>
  );
}
