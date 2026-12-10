import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Podcast, BarChart3, Compass, Download, Heart, Home, Info, Library, ListMusic, ListOrdered, Mic2, MicVocal, Moon, Pause, Play, Plus, Radio, Repeat, RefreshCw, Search, Settings, Shuffle, SkipBack, SkipForward, SlidersHorizontal, Sun, Waves } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { api } from '../lib/api';
import { resolveMode, setTheme, getTheme } from '../lib/theme';
import { checkForUpdate } from '../lib/updates';
import { askToOpenPlaylist } from '../lib/library';
import { prettyArtist, prettyTitle } from '../lib/titles';

const rank = (label, words) => {
  const l = label.toLowerCase();
  let s = 0;
  for (const w of words) {
    const i = l.indexOf(w);
    if (i < 0) return -1;
    s += i === 0 ? 3 : l[i - 1] === ' ' ? 2 : 1;
  }
  return s;
};

/**
 * Ctrl+K: one box for everything - search, jump to a page, play a song from the library, open a playlist, or run a command.
 * go(view) changes the page, onSearch(text) runs a YouTube search.
 */
export default function CommandPalette({ open, onClose, go, onSearch }) {
  const p = usePlayer();
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (open) { setQ(''); setAt(0); setTimeout(() => inputRef.current && inputRef.current.focus(), 0); }
  }, [open]);

  const commands = useMemo(() => {
    const page = (id, label, icon, hint) => ({ id: 'go-' + id, group: 'Go to', label, hint, icon, run: () => go(id) });
    const dark = resolveMode(getTheme()) === 'dark';
    return [
      page('home', 'Home', Home),
      page('library', 'Library', Library),
      page('playlists', 'Playlists', ListMusic),
      page('downloads', 'Downloads', ArrowDownToLine),
      page('podcasts', 'Podcasts', Podcast),
      page('liked', 'Liked Songs', Heart),
      page('queue', 'Queue', ListOrdered),
      page('discover', 'Discover', Compass),
      page('radio', 'Radio', Radio),
      page('stats', 'Stats', BarChart3),
      page('settings', 'Settings', Settings),
      page('about', 'About Fox Music', Info),
      { id: 'toggle', group: 'Playback', label: p.playing ? 'Pause' : 'Play', hint: 'Space', icon: p.playing ? Pause : Play, run: () => p.toggle() },
      { id: 'next', group: 'Playback', label: 'Next song', hint: 'Shift →', icon: SkipForward, run: () => p.next(false) },
      { id: 'prev', group: 'Playback', label: 'Previous song', hint: 'Shift ←', icon: SkipBack, run: () => p.prev() },
      { id: 'shuffle', group: 'Playback', label: p.shuffle ? 'Turn shuffle off' : 'Turn shuffle on', hint: 'S', icon: Shuffle, run: () => p.setShuffle(!p.shuffle) },
      { id: 'repeat', group: 'Playback', label: 'Change repeat (off, all, one)', icon: Repeat, run: () => p.setRepeat(p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off') },
      { id: 'like', group: 'Playback', label: 'Like the current song', icon: Heart, run: () => (p.current ? p.toggleLike(p.current) : p.notify('Play a song first')) },
      { id: 'dl', group: 'Playback', label: 'Download the current song', icon: Download, run: () => (p.current ? p.download(p.current) : p.notify('Play a song first')) },
      { id: 'lyrics', group: 'Open', label: 'Lyrics', hint: 'L', icon: MicVocal, run: () => p.setLyricsOpen(true) },
      { id: 'sleep', group: 'Open', label: 'Sleep timer', hint: 'T', icon: Moon, run: () => p.setSleepOpen(true) },
      { id: 'sound', group: 'Open', label: 'Sound studio (equalizer)', hint: 'E', icon: SlidersHorizontal, run: () => p.setSoundOpen(true) },
      { id: 'viz', group: 'Open', label: 'Visualizer', hint: 'V', icon: Waves, run: () => p.setVizOpen(true) },
      { id: 'alarm', group: 'Open', label: 'Wake-up alarm', icon: Mic2, run: () => p.setAlarmOpen(true) },
      ...(api.compact && api.compact.supported && api.compact.open ? [{ id: 'mini', group: 'Open', label: 'Mini player', icon: Library, run: () => api.compact.open() }] : []),
      { id: 'newpl', group: 'Do', label: 'New playlist…', icon: Plus, run: () => { const pl = p.createPlaylist('New Playlist'); if (pl) askToOpenPlaylist(pl.id); go('playlists'); } },
      { id: 'theme', group: 'Do', label: dark ? 'Switch to the light look' : 'Switch to the dark look', icon: dark ? Sun : Moon, run: () => setTheme({ mode: dark ? 'light' : 'dark', palette: 'default' }) },
      {
        id: 'update', group: 'Do', label: 'Check for updates', icon: RefreshCw,
        run: async () => {
          p.notify('Checking for updates…');
          const r = await checkForUpdate({ manual: true });
          if (r.status === 'new') { p.notify('Version ' + r.info.version + ' is available'); window.dispatchEvent(new CustomEvent('vm-update-found', { detail: { info: r.info } })); }
          else p.notify(r.status === 'latest' ? 'You have the latest version' : 'Could not check right now');
        },
      },
    ];
  }, [p.playing, p.shuffle, p.repeat, p.current, go]);

  const items = useMemo(() => {
    const text = q.trim();
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const out = [];
    if (text) out.push({ id: 'search', group: 'Search', label: `Search for “${text}”`, hint: 'Enter', icon: Search, run: () => onSearch(text) });
    const cmds = words.length ? commands.map((c) => ({ c, s: rank(c.label, words) })).filter((x) => x.s >= 0).sort((a, b) => b.s - a.s).map((x) => x.c) : commands;
    if (words.length) {
      const songs = [];
      for (const t of p.library) {
        const label = `${t.title} ${t.artist}`;
        const s = rank(label, words);
        if (s >= 0) { songs.push({ t, s }); if (songs.length > 400) break; }
      }
      songs.sort((a, b) => b.s - a.s);
      for (const { t } of songs.slice(0, 6)) out.push({ id: 'song-' + t.id, group: 'Your music', label: prettyTitle(t.title), hint: prettyArtist(t.artist), icon: Play, run: () => p.playTrack(t, [t]) });
      for (const pl of p.playlists) if (rank(pl.name, words) >= 0) out.push({ id: 'pl-' + pl.id, group: 'Playlists', label: pl.name, hint: `${pl.trackIds.length} songs`, icon: ListMusic, run: () => { askToOpenPlaylist(pl.id); go('playlists'); } });
    }
    return [...out, ...cmds.slice(0, words.length ? 12 : 40)];
  }, [q, commands, p.library, p.playlists, go, onSearch]);

  useEffect(() => { setAt(0); }, [q]);
  useEffect(() => {
    const el = listRef.current && listRef.current.querySelector('[data-on="true"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  }, [at]);

  if (!open) return null;
  const run = (it) => { onClose(); setTimeout(() => it.run(), 0); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[at]) run(items[at]); }
  };

  let lastGroup = '';
  return (
    <div className="cmdk-bg" onMouseDown={onClose}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKey}>
        <div className="cmdk-in">
          <Search size={18} />
          <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search songs, playlists or type a command…" role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-activedescendant={items[at] ? 'cmdk-' + items[at].id : undefined} autoComplete="off" spellCheck={false} />
          <kbd>Esc</kbd>
        </div>
        <ul className="cmdk-list" id="cmdk-list" role="listbox" ref={listRef}>
          {items.length === 0 && <li className="cmdk-none">Nothing found</li>}
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? it.group : '';
            lastGroup = it.group;
            const Icon = it.icon;
            return (
              <li key={it.id} role="presentation">
                {head && <div className="cmdk-grp">{head}</div>}
                <div id={'cmdk-' + it.id} role="option" aria-selected={i === at} data-on={i === at} className={'cmdk-it' + (i === at ? ' on' : '')} onMouseMove={() => setAt(i)} onClick={() => run(it)}>
                  <Icon size={17} />
                  <span className="cmdk-l">{it.label}</span>
                  {it.hint && <span className="cmdk-h">{it.hint}</span>}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> choose</span><span><kbd>Ctrl</kbd>+<kbd>K</kbd> close</span></div>
      </div>
    </div>
  );
}
