import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './lib/api';
import { usePlayer } from './store.jsx';
import Sidebar from './components/Sidebar.jsx';
import TopBar from './components/TopBar.jsx';
import RightPanel from './components/RightPanel.jsx';
import PlayerBar from './components/PlayerBar.jsx';
import LyricsView from './components/LyricsView.jsx';
import SleepTimer from './components/SleepTimer.jsx';
import SoundSheet from './components/SoundSheet.jsx';
import StatsView from './components/StatsView.jsx';
import AlarmSheet from './components/AlarmSheet.jsx';
import StreamSheet from './components/StreamSheet.jsx';
import ArtistView from './components/ArtistView.jsx';
import PluginShelves from './components/PluginShelves.jsx';
import Visualizer from './components/Visualizer.jsx';
import { Toast, DropOverlay } from './components/Toast.jsx';
import { useAccent } from './lib/color';
import { useTheme, setTheme as setThemeMode, resolveMode } from './lib/theme';
import { isMobile } from './lib/platform';
import { actionFor } from './lib/shortcuts';
import { useDiscordPresence } from './lib/discord';
import MobileShell from './mobile/MobileShell.jsx';
import { Hero, QuickCards, MadeForYou, RecentlyPlayed, RadioShelf, TrendingShelf, TrendingIndiaShelf, BecauseYouListened } from './Home.jsx';
import SearchResults from './components/SearchResults.jsx';
import UpdateBanner from './components/UpdateBanner.jsx';
import CommandPalette from './components/CommandPalette.jsx';
import { MusicList, QueueView, DiscoverView, RadioView, AIDJView, GroupView, SettingsView, AboutView } from './Views.jsx';
import { LibraryView, DownloadsView, PlaylistsView } from './LibraryViews.jsx';
import { PodcastsView } from './PodcastViews.jsx';
import { usePodcastProgress } from './lib/podcasts';

export default function App() {
  const p = usePlayer();
  const [view, setViewRaw] = useState('home');
  const [prevView, setPrevView] = useState('home');
  const [query, setQueryRaw] = useState('');
  const [yt, setYt] = useState({ status: 'idle', results: { tracks: [] } });
  const [ytState, setYtState] = useState({ ready: false, version: '', fast: false, installing: false });
  const [dragging, setDragging] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const th = useTheme();
  const theme = resolveMode(th);
  const setThemeState = (m) => setThemeMode({ mode: m, palette: 'default' });
  const searchId = useRef(0);
  const [artistName, setArtistName] = useState('');
  const artistFrom = useRef('home');
  const viewRef = useRef('home');
  viewRef.current = view;
  // any "artist" link in the app asks for the artist page with a window event (see lib/artistInfo.js)
  useEffect(() => {
    const open = (e) => {
      if (viewRef.current !== 'artist') artistFrom.current = viewRef.current === 'search' ? 'home' : viewRef.current;
      setArtistName(e.detail);
      setViewRaw('artist');
      setQueryRaw('');
    };
    window.addEventListener('vm-open-artist', open);
    return () => window.removeEventListener('vm-open-artist', open);
  }, []);

  useAccent(p.current?.cover, th.albumAccent);
  useDiscordPresence(p);
  usePodcastProgress(p);
  useEffect(() => { document.documentElement.dataset.platform = api.platform || 'web'; }, []);

  // ---- keyboard shortcuts (ignored while typing) -------------------------------------------
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o); // Ctrl+K: the command palette (search, pages, songs, commands)
        return;
      }
      if (typing && !(e.target.type === 'range' && e.key === ' ')) return;
      if (document.body.dataset.recordKey) return; // Settings is recording a new shortcut
      const act = actionFor(e);
      if (!act) return;
      if (act === 'toggle') { e.preventDefault(); p.toggle(); }
      else if (act === 'seekFwd') { e.preventDefault(); p.seek(Math.min(p.duration, p.time + 5)); }
      else if (act === 'seekBack') { e.preventDefault(); p.seek(Math.max(0, p.time - 5)); }
      else if (act === 'next') { e.preventDefault(); p.next(false); }
      else if (act === 'prev') { e.preventDefault(); p.prev(); }
      else if (act === 'volUp') { e.preventDefault(); p.setVolume(p.volume + 0.05); }
      else if (act === 'volDown') { e.preventDefault(); p.setVolume(p.volume - 0.05); }
      else if (act === 'mute') p.setVolume(p.volume > 0 ? 0 : 0.8);
      else if (act === 'shuffle') p.setShuffle(!p.shuffle);
      else if (act === 'lyrics') p.setLyricsOpen(!p.lyricsOpen);
      else if (act === 'sleep') p.setSleepOpen(!p.sleepOpen);
      else if (act === 'sound') p.setSoundOpen(!p.soundOpen);
      else if (act === 'viz') p.setVizOpen(!p.vizOpen);
      else if (act === 'search') { e.preventDefault(); document.getElementById('search-input')?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p]);

  // ---- drag & drop files / folders --------------------------------------------------------------
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
    const enter = (e) => { if (hasFiles(e)) { depth++; setDragging(true); } };
    const leave = (e) => { if (hasFiles(e) && --depth <= 0) { depth = 0; setDragging(false); } };
    const over = (e) => hasFiles(e) && e.preventDefault();
    const drop = async (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const tracks = await api.files.readDropped(e.dataTransfer.files);
      if (tracks.length) p.addTracks(tracks);
      else p.notify('No supported audio files found');
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [p.addTracks, p.notify]);

  // ---- yt-dlp -------------------------------------------------------------------------------------------
  const refreshYt = useCallback(async () => {
    const r = await api.yt.status();
    setYtState((s) => ({ ...s, ready: !!r.ok, version: r.version || '', fast: !!r.fast }));
    return r;
  }, []);
  useEffect(() => { refreshYt(); }, [refreshYt]);

  const install = async () => {
    setYtState((s) => ({ ...s, installing: true }));
    const r = await api.yt.install();
    setYtState((s) => ({ ...s, installing: false }));
    if (r.ok) await refreshYt();
    else {
      setYt({ status: 'error', results: { tracks: [], error: r.error } });
      p.notify(r.error || 'Could not install yt-dlp');
    }
  };

  // ---- navigation / search ----------------------------------------------------------------------------------
  const setView = (v) => {
    setViewRaw(v);
    if (v !== 'search') setQueryRaw('');
  };

  const setQuery = (q) => {
    setQueryRaw(q);
    if (q.trim()) {
      if (view !== 'search') setPrevView(view);
      setViewRaw('search');
      setYt((s) => (s.status === 'idle' ? s : { status: 'idle', results: { tracks: [] } })); // new text -> old YouTube results are stale
    } else if (view === 'search') setViewRaw(prevView);
  };

  const searchYt = async (override) => {
    const q = (typeof override === 'string' ? override : query).trim();
    if (!q) return;
    setYt({ status: 'loading', results: { tracks: [] } });
    const id = ++searchId.current;
    const r = await api.yt.search(q);
    if (id !== searchId.current) return; // a newer search superseded this one
    setYt(r.ok ? { status: 'done', results: r } : { status: 'error', results: r });
    if (r.ok) api.yt.prefetch(r.tracks.slice(0, 5).map((t) => t.videoId)); // top hits start instantly
    else refreshYt();
  };

  // one tap on an artist chip: put the name in the search box and look it up
  const searchFor = (name) => { setQuery(name); searchYt(name); };

  // mood mixes / radio stations = a YouTube search that starts playing the first hit
  const playMix = async (mix) => {
    if (!ytState.ready) {
      p.notify('Install yt-dlp first (Settings → YouTube)');
      setViewRaw('settings');
      return;
    }
    p.notify(`Loading ${mix.title}…`);
    const r = await api.yt.search(mix.q);
    if (!r.ok || !r.tracks.length) return p.notify(r.error || 'Could not load this mix');
    p.playTrack(r.tracks[0], r.tracks);
    api.yt.prefetch(r.tracks.slice(1, 3).map((t) => t.videoId));
  };

  // search as you type: after a short pause, look the text up on YouTube (a result list is much nicer than an empty page)
  const queryRef = useRef('');
  queryRef.current = query;
  useEffect(() => {
    const q = query.trim();
    if (view !== 'search' || q.length < 3 || !ytState.ready || yt.status !== 'idle') return undefined;
    const t = setTimeout(() => queryRef.current.trim() === q && searchYt(q), 250);
    return () => clearTimeout(t);
  }, [query, view, ytState.ready, yt.status]);

  const playRandom = () => {
    if (!p.playRandom()) {
      if (ytState.ready) playMix(MIXES0);
      else p.notify('Your library is empty. Add music files or install yt-dlp for YouTube mixes.');
    }
  };

  const byId = new Map(p.library.map((t) => [t.id, t]));
  const likedTracks = p.liked.map((id) => byId.get(id)).filter(Boolean);

  let body;
  switch (view) {
    case 'search': body = <SearchResults query={query} yt={yt} ytReady={ytState.ready} onInstall={install} installing={ytState.installing} onYt={searchYt} onSearch={searchFor} />; break;
    case 'library': body = <LibraryView />; break;
    case 'downloads': body = <DownloadsView go={setView} />; break;
    case 'podcasts': body = <PodcastsView />; break;
    case 'liked': body = <MusicList title="Liked Songs" tracks={likedTracks} empty="Tap the ♡ on a song to add it here." />; break;
    case 'recent': body = <MusicList title="Recently Played" tracks={p.recent} empty="Nothing played yet." />; break;
    case 'artists': body = <GroupView kind="artists" />; break;
    case 'albums': body = <GroupView kind="albums" />; break;
    case 'playlists': body = <PlaylistsView go={setView} />; break;
    case 'queue': body = <QueueView />; break;
    case 'discover': body = <DiscoverView onPlay={playMix} />; break;
    case 'radio': body = <RadioView onPlay={playMix} />; break;
    case 'aidj': body = <AIDJView />; break;
    case 'stats': body = <StatsView />; break;
    case 'artist': body = <ArtistView name={artistName} onBack={() => setView(artistFrom.current)} />; break;
    case 'settings': body = <SettingsView ytReady={ytState.ready} ytFast={ytState.fast} ytVersion={ytState.version} onInstall={install} installing={ytState.installing} />; break;
    case 'about':
    case 'developer': body = <AboutView />; break;
    default:
      body = (
        <>
          <Hero go={setView} playRandom={playRandom} />
          <QuickCards go={setView} />
          <RecentlyPlayed go={setView} />
          <BecauseYouListened ready={ytState.ready} />
          <TrendingShelf ready={ytState.ready} />
          <MadeForYou onPlay={playMix} go={setView} />
          <TrendingIndiaShelf ready={ytState.ready} />
          <RadioShelf onPlay={playMix} go={setView} />
          <PluginShelves />
        </>
      );
  }

  if (isMobile) {
    return (
      <>
        <MobileShell view={view} setView={setView} query={query} setQuery={setQuery} onSubmit={searchYt} loading={yt.status === 'loading'} body={body} theme={theme} setTheme={setThemeState} />
        <UpdateBanner />
      </>
    );
  }

  return (
    <div className="shell">
      <Sidebar view={view} setView={setView} />
      <TopBar query={query} setQuery={setQuery} onSubmit={searchYt} loading={yt.status === 'loading'} theme={theme} setTheme={setThemeState} onSettings={() => setView('settings')} />
      <main className="main">
        <div className="view" key={view}>{body}</div>
      </main>
      <RightPanel />
      <PlayerBar />
      <LyricsView />
      <SleepTimer />
      <SoundSheet />
      <AlarmSheet />
      <StreamSheet />
      <Visualizer />
      <Toast />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} go={setView} onSearch={searchFor} />
      <UpdateBanner />
      <DropOverlay show={dragging} />
    </div>
  );
}

const MIXES0 = { title: 'a random mix', q: 'top hits mix' };
