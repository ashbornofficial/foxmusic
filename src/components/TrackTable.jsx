import { useEffect, useRef, useState } from 'react';
import { ArrowDownCircle, MoreHorizontal, Music2, Pause, Play } from 'lucide-react';
import { isDownloaded } from '../lib/library';
import { usePlayer } from '../store.jsx';
import { api } from '../lib/api';
import { isMobile } from '../lib/platform';
import { Cover } from './Cover.jsx';
import { fmt } from '../lib/format';
import { artistOf, openArtist } from '../lib/artistInfo';

export { Cover };

export function RowMenu({ track, anchor, onClose, onRemove, removeLabel }) {
  const p = usePlayer();
  const ref = useRef(null);

  useEffect(() => {
    const away = (e) => ref.current && !ref.current.contains(e.target) && onClose();
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [onClose]);

  const left = Math.max(8, Math.min(window.innerWidth - 216, anchor.right - 208));
  const top = anchor.bottom + 4 + 260 > window.innerHeight ? Math.max(8, anchor.top - 260) : anchor.bottom + 4;
  const act = (fn) => () => {
    fn();
    onClose();
  };

  return (
    <div className="menu" ref={ref} style={{ left, top }}>
      <button onClick={act(() => p.playTrack(track))}>Play now</button>
      <button onClick={act(() => p.playNext(track))}>Play next</button>
      <button onClick={act(() => p.addToQueue(track))}>Add to queue</button>
      <button onClick={act(() => p.download(track))}>Download</button>
      <div className="menu-sep">Add to playlist</div>
      {p.playlists.map((pl) => (
        <button key={pl.id} className="sub" onClick={act(() => p.addToPlaylist(pl.id, track))}>
          {pl.name}
        </button>
      ))}
      {onRemove && (
        <>
          <div className="menu-sep" />
          <button className="danger" onClick={act(onRemove)}>{removeLabel || 'Remove'}</button>
        </>
      )}
    </div>
  );
}

const VIRTUAL_FROM = 120; // lists longer than this only render the rows that are on screen (smooth with thousands of songs)

/** First / last row to render for a long list, from the scroll position of the nearest scrolling parent. */
function useWindow(count, bodyRef) {
  const [range, setRange] = useState({ a: 0, b: 40, h: 48 });
  const on = count > VIRTUAL_FROM;
  useEffect(() => {
    if (!on) return undefined;
    let raf = 0;
    // the element that really scrolls this list (re-checked on every pass: layouts differ between desktop and phone)
    const scroller = () => {
      let e = bodyRef.current && bodyRef.current.parentElement;
      while (e && e !== document.body) {
        if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1) return e;
        e = e.parentElement;
      }
      return null;
    };
    const calc = () => {
      raf = 0;
      if (!bodyRef.current) return;
      const sp = scroller();
      const first = bodyRef.current.querySelector('.tr');
      const h = (first && first.offsetHeight) || 48;
      const top = bodyRef.current.getBoundingClientRect().top;
      const viewH = sp ? sp.getBoundingClientRect().height : window.innerHeight;
      const viewTop = sp ? sp.getBoundingClientRect().top : 0;
      const hidden = Math.max(0, viewTop - top); // pixels of the list already scrolled past
      const a = Math.max(0, Math.floor(hidden / h) - 12);
      const b = Math.min(count, Math.ceil((hidden + viewH) / h) + 12);
      setRange((r) => (r.a === a && r.b === b && r.h === h ? r : { a, b, h }));
    };    const onScroll = () => { if (!raf) raf = setTimeout(calc, 16); };
    calc();
    document.addEventListener('scroll', onScroll, { capture: true, passive: true }); // scroll events do not bubble: capture them
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onScroll);
      if (raf) clearTimeout(raf);
    };
  }, [on, count]);
  return on ? range : { a: 0, b: count, h: 48 };
}

/**
 * tracks: the rows. onReorder(from, to) turns on drag-and-drop ordering (playlists). savedIds: YouTube ids that are already
 * downloaded - their rows get a small "saved on this device" mark (downloaded files always get it).
 */
export default function TrackTable({ tracks, onRemove, removeLabel, selected, onSelect, empty, onReorder, savedIds }) {
  const p = usePlayer();
  const [menu, setMenu] = useState(null);
  const [dragOver, setDragOver] = useState(-1);
  const dragFrom = useRef(-1);
  const bodyRef = useRef(null);
  const win = useWindow(tracks.length, bodyRef);
  const virtual = tracks.length > VIRTUAL_FROM;

  if (!tracks.length) return <div className="empty-note">{empty || 'No tracks yet.'}</div>;

  return (
    <div className="table">
      <div className="tr th">
        <span className="c-n">#</span>
        <span className="c-t">Title</span>
        <span className="c-a">Artist</span>
        <span className="c-al">Album</span>
        <span className="c-d">Duration</span>
        <span className="c-m" />
      </div>
      <div className={'tbody' + (virtual ? ' virt' : '')} ref={bodyRef} style={virtual ? { paddingTop: win.a * win.h, paddingBottom: (tracks.length - win.b) * win.h } : undefined}>
        {tracks.slice(win.a, win.b).map((t, k) => {
          const i = win.a + k;
          const isCur = p.current && p.current.id === t.id;
          return (
            <div
              key={t.id + ':' + i}
              className={'tr' + (isCur ? ' cur' : '') + (selected === t.id ? ' sel' : '') + (dragOver === i ? ' drop' : '')}
              onClick={() => (isMobile ? p.playTrack(t, tracks) : onSelect && onSelect(t.id))}
              onDoubleClick={() => p.playTrack(t, tracks)}
              onMouseEnter={() => t.kind === 'yt' && api.yt.prefetch([t.videoId])}
              draggable={!!onReorder && !isMobile}
              onDragStart={onReorder ? (e) => { dragFrom.current = i; e.dataTransfer.effectAllowed = 'move'; } : undefined}
              onDragOver={onReorder ? (e) => { if (dragFrom.current >= 0) { e.preventDefault(); setDragOver(i); } } : undefined}
              onDragLeave={onReorder ? () => setDragOver((d) => (d === i ? -1 : d)) : undefined}
              onDrop={onReorder ? (e) => { e.preventDefault(); const from = dragFrom.current; dragFrom.current = -1; setDragOver(-1); if (from >= 0 && from !== i) onReorder(from, i); } : undefined}
              onDragEnd={onReorder ? () => { dragFrom.current = -1; setDragOver(-1); } : undefined}
            >
              <span className="c-n">
                <em>{i + 1}</em>
                <button className="rowplay" title="Play" onClick={(e) => { e.stopPropagation(); p.playTrack(t, tracks); }}>
                  {isCur && p.playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
                </button>
              </span>
              <span className="c-t">
                <Cover track={t} />
                <b title={t.title}>{t.title}</b>
                {(isDownloaded(t) || (savedIds && t.kind === 'yt' && savedIds.has(t.videoId))) && <span className="dl-mark" title="Saved on this device"><ArrowDownCircle size={14} /></span>}
              </span>
              <span className="c-a" title={t.artist} onClick={artistOf(t) ? (e) => { e.stopPropagation(); openArtist(artistOf(t)); } : undefined}>{t.artist}</span>
              <span className="c-al" title={t.album}>{t.album}</span>
              <span className="c-d">
                {t.duration ? fmt(t.duration) : '--:--'}
                {isCur && (
                  <i className={'eq' + (p.playing ? ' on' : '')}>
                    <u /><u /><u />
                  </i>
                )}
              </span>
              <span className="c-m">
                <button
                  className="more"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenu({ track: t, anchor: e.currentTarget.getBoundingClientRect() });
                  }}
                >
                  <MoreHorizontal size={16} />
                </button>
              </span>
            </div>
          );
        })}
      </div>
      {menu && (
        <RowMenu
          track={menu.track}
          anchor={menu.anchor}
          onClose={() => setMenu(null)}
          onRemove={onRemove ? () => onRemove(menu.track) : null}
          removeLabel={removeLabel}
        />
      )}
    </div>
  );
}
