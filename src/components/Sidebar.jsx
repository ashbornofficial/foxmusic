import { useState } from 'react';
import { Home, Library, ListMusic, ListOrdered, Compass, Radio, Sparkles, Settings, Pause, Play, MicVocal, BarChart3, Heart, Clock, User, Disc3, Plus, ChevronDown, Music2, Info, ArrowDownToLine, Podcast } from 'lucide-react';
import { askToOpenPlaylist } from '../lib/library';
import { usePlayer } from '../store.jsx';
import { prettyTitle, prettyArtist } from '../lib/titles';
import { Thumb } from './SearchResults.jsx';
import { asset } from '../lib/assets';

const NAV = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'library', label: 'Library', icon: Library },
  { id: 'playlists', label: 'Playlists', icon: ListMusic },
  { id: 'downloads', label: 'Downloads', icon: ArrowDownToLine },
  { id: 'podcasts', label: 'Podcasts', icon: Podcast },
  { id: 'queue', label: 'Queue', icon: ListOrdered },
  { id: 'discover', label: 'Discover', icon: Compass },
  { id: 'radio', label: 'Radio', icon: Radio },
  { id: 'aidj', label: 'AI DJ', icon: Sparkles, badge: 'Beta' },
  { id: 'stats', label: 'Stats', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'developer', label: 'About', icon: Info },
];

const PL_GRADS = [
  'linear-gradient(135deg,#ff9a3d,#e0457b)',
  'linear-gradient(135deg,#ff5e7e,#7a3d9e)',
  'linear-gradient(135deg,#3d8bff,#7a4dff)',
  'linear-gradient(135deg,#7a4dff,#c14dff)',
];

export default function Sidebar({ view, setView }) {
  const p = usePlayer();
  const [openLib, setOpenLib] = useState(true);
  const [openPl, setOpenPl] = useState(true);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');

  const byId = new Map(p.library.map((t) => [t.id, t]));
  const nav = (id) => setView(id);

  const create = (e) => {
    e.preventDefault();
    const pl = p.createPlaylist(name.trim() || 'New Playlist');
    setName('');
    setCreating(false);
    if (pl) askToOpenPlaylist(pl.id);
    setView('playlists');
  };

  return (
    <aside className="side">
      <div className="brand drag">
        <img src={asset('ui/logo.png')} alt="" className="brand-logo" draggable={false} />
        <div>
          <b>Fox Music</b>
          <small>Your Music • Your Vibe</small>
        </div>
      </div>

      <nav className="nav-list">
        {NAV.map(({ id, label, icon: Icon, badge }) => (
          <button key={id} className={'nav' + (view === id ? ' active' : '')} onClick={() => nav(id)}>
            <Icon size={19} strokeWidth={1.8} />
            <span>{label}</span>
            {badge && <em className="beta">{badge}</em>}
          </button>
        ))}
      </nav>

      <div className="side-scroll">
        <button className="sec" onClick={() => setOpenLib(!openLib)}>
          YOUR LIBRARY <ChevronDown size={15} className={openLib ? '' : 'rot'} />
        </button>
        {openLib && (
          <div className="sec-body">
            <button className={'lib-item' + (view === 'liked' ? ' active' : '')} onClick={() => nav('liked')}>
              <Heart size={19} fill="currentColor" className="pink" />
              <span><b>Liked Songs</b><small>{p.liked.length} songs</small></span>
            </button>
            <button className={'lib-item single' + (view === 'recent' ? ' active' : '')} onClick={() => nav('recent')}>
              <Clock size={19} strokeWidth={1.8} /> <b>Recently Played</b>
            </button>
            <button className={'lib-item single' + (view === 'artists' ? ' active' : '')} onClick={() => nav('artists')}>
              <User size={19} strokeWidth={1.8} /> <b>Artists</b>
            </button>
            <button className={'lib-item single' + (view === 'albums' ? ' active' : '')} onClick={() => nav('albums')}>
              <Disc3 size={19} strokeWidth={1.8} /> <b>Albums</b>
            </button>
          </div>
        )}

        <button className="sec" onClick={() => setOpenPl(!openPl)}>
          PLAYLISTS <ChevronDown size={15} className={openPl ? '' : 'rot'} />
        </button>
        {openPl && (
          <div className="sec-body">
            {creating ? (
              <form className="pl-create" onSubmit={create}>
                <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Playlist name" onBlur={() => !name && setCreating(false)} />
              </form>
            ) : (
              <button className="create-pl" onClick={() => setCreating(true)}>
                <Plus size={16} /> Create Playlist <i />
              </button>
            )}
            {p.playlists.map((pl, i) => {
              const first = pl.trackIds.map((id) => byId.get(id)).find((t) => t && t.cover);
              return (
                <button key={pl.id} className={'pl-row' + (p.activePlaylistId === pl.id && view === 'playlists' ? ' active' : '')} onClick={() => { p.setActivePlaylistId(pl.id); askToOpenPlaylist(pl.id); nav('playlists'); }}>
                  <span className="pl-cover" style={first ? { backgroundImage: `url("${first.cover}")` } : { background: PL_GRADS[i % PL_GRADS.length] }}>
                    {!first && <Music2 size={16} />}
                  </span>
                  <span><b>{pl.name}</b><small>{pl.trackIds.length} songs</small></span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="sp-card" onClick={() => p.setLyricsOpen(true)} title="Open lyrics">
        <div className="sp-art">{p.current ? <Thumb track={p.current} /> : <Music2 size={22} />}</div>
        <div className="sp-meta">
          <small>{p.current ? (p.playing ? "Now playing" : "Paused") : "Nothing playing"}</small>
          <b>{p.current ? prettyTitle(p.current.title) : "Pick a song"}</b>
          <span>{p.current ? prettyArtist(p.current.artist) : "Search or open your library"}</span>
        </div>
        <button className="sp-btn" onClick={(e) => { e.stopPropagation(); p.current ? p.toggle() : p.setLyricsOpen(true); }} aria-label="Play or pause">{p.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}</button>
      </div>
    </aside>
  );
}
