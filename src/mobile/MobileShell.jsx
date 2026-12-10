import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Home, Library, Search as SearchIcon, Compass, X, ChevronDown, Heart, Play, Pause, SkipBack, SkipForward,
  Shuffle, Repeat, Repeat1, Loader2, Music2, Sun, Moon, Settings, MoreHorizontal, ListMusic, Clock, Radio, Mic2, Disc3, Bot, Info, Download, MicVocal, SlidersHorizontal, BarChart3, ArrowDownToLine, Podcast,
} from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { api, bus } from '../lib/api';
import { artistOf, openArtist } from '../lib/artistInfo';
import { useHdCover } from '../lib/cover';
import { isAndroid } from '../lib/platform';
import { asset } from '../lib/assets';
import { fmt } from '../lib/format';
import { Cover } from '../components/Cover.jsx';
import SearchBox from '../components/SearchBox.jsx';
import { Toast } from '../components/Toast.jsx';
import { LyricLine, QueuePanel } from '../components/RightPanel.jsx';
import LyricsView from '../components/LyricsView.jsx';
import SleepTimer, { sleepBadge } from '../components/SleepTimer.jsx';
import SoundSheet from '../components/SoundSheet.jsx';
import AlarmSheet from '../components/AlarmSheet.jsx';
import StreamSheet from '../components/StreamSheet.jsx';
import Visualizer from '../components/Visualizer.jsx';
import './mobile.css';
import ProfileAvatar from '../components/ProfileAvatar.jsx';
import AddMusicSheet from '../components/AddMusicSheet.jsx';

const TABS = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'search', label: 'Search', icon: SearchIcon },
  { id: 'discover', label: 'Discover', icon: Compass },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
];

const MORE = [
  { id: 'liked', label: 'Liked Songs', icon: Heart },
  { id: 'downloads', label: 'Downloaded', icon: ArrowDownToLine },
  { id: 'podcasts', label: 'Podcasts', icon: Podcast },
  { id: 'recent', label: 'Recently Played', icon: Clock },
  { id: 'queue', label: 'Queue', icon: ListMusic },
  { id: 'artists', label: 'Artists', icon: Mic2 },
  { id: 'albums', label: 'Albums', icon: Disc3 },
  { id: 'radio', label: 'Radio', icon: Radio },
  { id: 'aidj', label: 'AI DJ', icon: Bot },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'developer', label: 'About developer', icon: Info },
];

function MiniPlayer({ onOpen }) {
  const p = usePlayer();
  const { current, playing, time, duration } = p;
  if (!current) return null;
  const pct = duration ? Math.min(100, (time / duration) * 100) : 0;
  return (
    <div className="mini-player" onClick={onOpen}>
      <Cover track={current} size={42} />
      <span className="mp-meta">
        <b>{current.title}</b>
        <small>{p.loading ? 'Loading from YouTube…' : current.artist}</small>
      </span>
      <button onClick={(e) => { e.stopPropagation(); p.toggle(); }} className="mp-play" aria-label={playing ? 'Pause' : 'Play'}>
        {p.loading ? <Loader2 size={20} className="spin" /> : playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
      </button>
      <button onClick={(e) => { e.stopPropagation(); p.next(false); }} aria-label="Next"><SkipForward size={20} fill="currentColor" /></button>
      <i className="mp-prog" style={{ width: pct + '%' }} />
    </div>
  );
}

function NowPlayingSheet({ onClose }) {
  const p = usePlayer();
  const { current, playing, time, duration } = p;
  const liked = current && p.liked.includes(current.id);
  const pct = duration ? (time / duration) * 100 : 0;
  const dlBusy = !!current && p.downloading.includes(current.id);
  const hdArt = useHdCover(current);
  const art = current && hdArt ? hdArt : asset('ui/cover.png');
  return (
    <div className="np-sheet">
      <div className="np-bg" style={{ backgroundImage: `url("${art}")` }} />
      <div className="np-top">
        <button onClick={onClose} aria-label="Close"><ChevronDown size={28} /></button>
        <span>Now Playing</span>
        <button onClick={() => p.setLyricsOpen(true)} aria-label="Lyrics" className="np-lyr"><MicVocal size={22} /></button>
      </div>
      <div className="np-scroll">
        <div className="np-art" style={{ backgroundImage: `url("${art}")` }}>{!current && <em>Nothing playing</em>}</div>
        <div className="np-panel">
        <div className="np-title">
          <div>
            <h2>{current ? current.title : 'Pick a song'}</h2>
            {current && artistOf(current) ? <p><button className="art-link" onClick={() => { openArtist(artistOf(current)); onClose(); }}>{current.artist}</button></p> : <p>{current ? current.artist : 'Add music or search YouTube'}</p>}
          </div>
          <span className="np-acts">
            <button className="icon-btn" onClick={() => p.setSoundOpen(true)} aria-label="Sound"><SlidersHorizontal size={24} /></button>
            {current && current.kind === 'yt' && <button className="icon-btn" onClick={() => p.setStreamOpen(true)} aria-label="Choose another version"><Radio size={24} /></button>}
            <button className="icon-btn" onClick={() => p.setVizOpen(true)} aria-label="Visualizer"><BarChart3 size={24} /></button>
            <button className={'icon-btn slp-btn' + (p.sleep ? ' on' : '')} onClick={() => p.setSleepOpen(true)} aria-label="Sleep timer">
              <Moon size={24} fill={p.sleep ? 'currentColor' : 'none'} />
              {p.sleep && <i className="slp-badge">{sleepBadge(p)}</i>}
            </button>
            <button className={'icon-btn' + (dlBusy ? ' busy' : '')} disabled={!current || dlBusy} onClick={() => p.download(current)} aria-label="Download">
              {dlBusy ? <Loader2 size={24} className="spin" /> : <Download size={24} />}
            </button>
            <button className={'icon-btn heart' + (liked ? ' on' : '')} disabled={!current} onClick={() => p.toggleLike(current)} aria-label="Like">
              <Heart size={26} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </span>
        </div>
        {p.loading && <p className="fetching"><Loader2 size={13} className="spin" /> Fetching audio from YouTube…</p>}
        {p.error && <p className="np-err">{p.error} <button onClick={() => p.setError(null)}><X size={12} /></button></p>}
        <LyricLine track={current} time={time} />
        <input type="range" className="seek" min="0" max={duration || 0} step="0.1" value={Math.min(time, duration || 0)}
          onChange={(e) => p.seek(parseFloat(e.target.value))} style={{ '--v': pct + '%' }} />
        <div className="seek-times"><span>{fmt(time)}</span><span>{fmt(duration)}</span></div>
        <div className="np-ctl">
          <button className={'icon-btn' + (p.shuffle ? ' on' : '')} onClick={() => p.setShuffle(!p.shuffle)}><Shuffle size={22} /></button>
          <button className="icon-btn" onClick={p.prev}><SkipBack size={30} fill="currentColor" /></button>
          <button className="play-lg xl" onClick={p.toggle}>
            {p.loading ? <Loader2 size={32} className="spin" /> : playing ? <Pause size={32} fill="currentColor" /> : <Play size={32} fill="currentColor" />}
          </button>
          <button className="icon-btn" onClick={() => p.next(false)}><SkipForward size={30} fill="currentColor" /></button>
          <button className={'icon-btn' + (p.repeat !== 'off' ? ' on' : '')} onClick={() => p.setRepeat(p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off')}>
            {p.repeat === 'one' ? <Repeat1 size={22} /> : <Repeat size={22} />}
          </button>
        </div>
        </div>
        <QueuePanel />
      </div>
    </div>
  );
}

export default function MobileShell({ view, setView, query, setQuery, onSubmit, loading, body, theme, setTheme }) {
  const p = usePlayer();
  const [sheet, setSheet] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (p.error) p.notify(p.error);
  }, [p.error]);
  const R = useRef({});
  R.current = { sheet, more, view, lyrics: p.lyricsOpen };

  useEffect(() => bus.onNav((v) => setView(v)), [setView]);

  // status bar + hardware back button
  useEffect(() => {
    if (!isAndroid) return;
    let off = () => {};
    (async () => {
      try {
        const { App: CapApp } = await import('@capacitor/app');
        const h = await CapApp.addListener('backButton', () => {
          const s = R.current;
          if (s.lyrics) p.setLyricsOpen(false);
          else if (s.sheet) setSheet(false);
          else if (s.more) setMore(false);
          else if (s.view !== 'home') setView('home');
          else CapApp.minimizeApp();
        });
        // app shortcuts (long-press the icon): vanillamusic://developer , vanillamusic://search
        const go = (url) => {
          if (!url) return;
          if (/alarm/.test(url)) bus.player.sendCommand({ cmd: 'media', value: 'alarm' });
          else if (/developer/.test(url)) setView('developer');
          else if (/search/.test(url)) { setView('search'); setTimeout(() => document.getElementById('search-input')?.focus(), 250); }
        };
        try { const l = await CapApp.getLaunchUrl(); if (l && l.url) go(l.url); } catch {}
        const u = await CapApp.addListener('appUrlOpen', (e) => go(e.url));
        off = () => { h.remove(); u.remove(); };
      } catch {}
      try {
        const { SplashScreen } = await import('@capacitor/splash-screen');
        SplashScreen.hide();
      } catch {}
    })();
    return () => off();
  }, [setView]);

  // status-bar icons: dark on the light theme, light on the dark theme (Android)
  useEffect(() => {
    if (!isAndroid) return;
    import('@capacitor/core').then(({ SystemBars }) => SystemBars && SystemBars.setStyle({ style: theme === 'light' ? 'LIGHT' : 'DARK' })).catch(() => {});
  }, [theme]);

  const goTab = (id) => {
    setMore(false);
    if (id === 'search') {
      setView('search');
      setTimeout(() => document.getElementById('search-input')?.focus(), 50);
    } else setView(id);
  };
  const activeTab = TABS.some((t) => t.id === view) ? view : more ? '' : '';

  return (
    <div className={'mshell' + (sheet ? ' sheet-open' : '')}>
      <header className="m-top">
        <ProfileAvatar size={40} fallback="ui/logo.png" className="m-logo" />
        <SearchBox className="m-sbox" query={query} setQuery={setQuery} onSubmit={onSubmit} loading={loading} />
        <button className="m-ico" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Theme">
          {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>
        <button className={'m-ico' + (more ? ' on' : '')} onClick={() => setMore(!more)} aria-label="More"><MoreHorizontal size={22} /></button>
      </header>

      <main className="m-main">
        <div className="view" key={view}>{body}</div>
      </main>

      <MiniPlayer onOpen={() => setSheet(true)} />

      <nav className="m-tabs">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} className={activeTab === id ? 'on' : ''} onClick={() => goTab(id)}>
            <Icon size={22} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {more && (
        <div className="m-more-bg" onClick={() => setMore(false)}>
          <div className="m-more" onClick={(e) => e.stopPropagation()}>
            {MORE.map(({ id, label, icon: Icon }) => (
              <button key={id} onClick={() => { setMore(false); setView(id); }}>
                <Icon size={20} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {sheet && <NowPlayingSheet onClose={() => setSheet(false)} />}
      <LyricsView />
      <SleepTimer />
      <SoundSheet />
      <AlarmSheet />
      <StreamSheet />
      <AddMusicSheet />
      <Visualizer />
      <Toast />
    </div>
  );
}
