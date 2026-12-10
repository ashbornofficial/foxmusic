import { useEffect, useRef, useState } from 'react';
import { parsePlaylist, playlistToJson, saveTextFile } from './lib/playlistIO';
import { LayoutGrid, List as ListIcon, Plug, Keyboard, Plus, Folder, FileUp, FileDown, FolderPlus, Music2, MoreHorizontal, Download, Trash2, Loader2, Radio, Play, Sparkles, ArrowLeft, Tv, Mic2, PictureInPicture2, Palette, Smartphone, MessageCircle, Code2, Gift, SlidersHorizontal, Cast, Puzzle, Globe, ExternalLink, Star } from 'lucide-react';
import { api } from './lib/api';
import { isAndroid, isMobile } from './lib/platform';
import { usePlayer } from './store.jsx';
import { loadSettings, saveSettings } from './lib/format';
import { RADIOS, mixesForNow, dayPart, asset } from './lib/assets';
import TrackTable from './components/TrackTable.jsx';
import { Cover } from './components/Cover.jsx';
import { MoodCard } from './Home.jsx';
import ThemesCard from './components/ThemesCard.jsx';
import ProfileCard from './components/ProfileCard.jsx';
import LocationsCard from './components/LocationsCard.jsx';
import { openAddMusic } from './lib/addMusic';
import ShortcutsCard from './components/ShortcutsCard.jsx';
import CustomThemeCard from './components/CustomThemeCard.jsx';
import ConnectionsCard from './components/ConnectionsCard.jsx';
import RemoteCard from './components/RemoteCard.jsx';
import PluginsCard from './components/PluginsCard.jsx';
import BackupCard from './components/BackupCard.jsx';
import { UpdateCheck } from './components/UpdateBanner.jsx';

function Section({ title, actions, children, icon }) {
  return (
    <section className="sect">
      <div className="sect-head">
        <h2>{icon || <Music2 size={19} className="accent" />} {title}</h2>
        <div className="sect-actions">{actions}</div>
      </div>
      {children}
    </section>
  );
}

export function MusicList({ title = 'My Music', tracks, empty, icon }) {
  const p = usePlayer();
  const [sel, setSel] = useState(null);
  const [more, setMore] = useState(false);
  const [layout, setLayoutRaw] = useState(() => { try { return localStorage.getItem('vm-list-layout') === 'grid' ? 'grid' : 'list'; } catch { return 'list'; } });
  const [limit, setLimit] = useState(240); // the cover grid draws this many at first (a big library is not drawn all at once)
  const setLayout = (v) => { setLayoutRaw(v); try { localStorage.setItem('vm-list-layout', v); } catch { /* private mode */ } };

  const addQueue = () => {
    const t = tracks.find((x) => x.id === sel);
    p.addToQueue(t ? t : tracks);
  };
  return (
    <Section
      title={title}
      icon={icon}
      actions={
        <>
          <span className="lay-seg" role="group" aria-label="Layout">
            <button className={layout === 'list' ? 'on' : ''} onClick={() => setLayout('list')} aria-label="List" title="List"><ListIcon size={15} /></button>
            <button className={layout === 'grid' ? 'on' : ''} onClick={() => setLayout('grid')} aria-label="Covers" title="Covers"><LayoutGrid size={15} /></button>
          </span>
          <button className="btn sm" onClick={() => p.playRandom(tracks)} disabled={!tracks.length}><Play size={14} /> Shuffle</button>
          <button className="btn sm" onClick={addQueue} disabled={!tracks.length}><Plus size={14} /> Add to Queue</button>
          <div className="pop-wrap">
            <button className="btn sm sq" onClick={() => setMore(!more)}><MoreHorizontal size={16} /></button>
            {more && (
              <div className="menu pop" onMouseLeave={() => setMore(false)}>
                {isAndroid ? (
                  <button onClick={() => { setMore(false); openAddMusic(); }}>Add music…</button>
                ) : (
                  <>
                    <button onClick={async () => { setMore(false); p.addTracks(await api.files.pick()); }}>Add music files…</button>
                    <button onClick={async () => { setMore(false); p.addTracks(await api.files.pickFolder()); }}>Add music folder…</button>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      }
    >
      {layout === 'grid' && tracks.length > 0 ? (
        <>
          <div className="tiles lib-grid">
            {tracks.slice(0, limit).map((t) => {
              const cur = p.current && p.current.id === t.id;
              return (
                <div key={t.id} className={'tile' + (cur ? ' cur' : '')} onClick={() => (cur ? p.toggle() : p.playTrack(t, tracks))}>
                  <div className="tile-art">
                    <Cover track={t} size={160} />
                    <button className="tile-play" aria-label={'Play ' + t.title} onClick={(e) => { e.stopPropagation(); cur ? p.toggle() : p.playTrack(t, tracks); }}><Play size={18} fill="currentColor" /></button>
                  </div>
                  <b title={t.title}>{t.title}</b>
                  <small>{t.artist}</small>
                </div>
              );
            })}
          </div>
          {tracks.length > limit && <button className="btn sm lib-more" onClick={() => setLimit(limit + 240)}>Show more ({tracks.length - limit} left)</button>}
        </>
      ) : (
        <TrackTable
          tracks={tracks}
          selected={sel}
          onSelect={setSel}
          onRemove={(t) => p.removeTrack(t.id)}
          removeLabel="Remove from library"
          empty={empty || 'Nothing here yet. Add music with the “Add to Queue” button or drop files into the window.'}
        />
      )}
    </Section>
  );
}

export function SearchView({ query, yt, ytReady, onInstall, installing, onYt }) {
  const p = usePlayer();
  const q = query.trim().toLowerCase();
  const list = p.library.filter((t) => [t.title, t.artist, t.album].some((s) => (s || '').toLowerCase().includes(q)));
  return (
    <div className="stack">
      <MusicList title={`Your music — “${query}”`} tracks={list} empty="No matches in your library." />
      <Section title="YouTube" icon={<Tv size={19} className="accent" />}>
        {yt.status === 'idle' && (
          <button className="yt-cta" onClick={onYt}>
            <Tv size={20} /> Search YouTube for “{query}” <span>Enter ↵</span>
          </button>
        )}
        {yt.status === 'loading' && <div className="empty-note"><Loader2 className="spin" size={18} /> Searching YouTube…</div>}
        {yt.status === 'error' && (
          <div className="empty-note">
            {yt.results.error || 'Search failed.'}
            {!ytReady && (
              <div><button className="btn primary" onClick={onInstall} disabled={installing}><Download size={14} /> {installing ? 'Downloading yt-dlp…' : 'Install yt-dlp'}</button></div>
            )}
          </div>
        )}
        {yt.status === 'done' && <TrackTable tracks={yt.results.tracks} empty="No results." />}
      </Section>
    </div>
  );
}

export function PlaylistsView() {
  const p = usePlayer();
  const [name, setName] = useState('');
  const [newFolderFor, setNewFolderFor] = useState(null); // playlist id that is being put in a new folder
  const [folderName, setFolderName] = useState('');
  const fileRef = useRef(null);
  const [ytLink, setYtLink] = useState('');
  const [ytBusy, setYtBusy] = useState(false);
  const [ytMsg, setYtMsg] = useState('');
  const byId = new Map(p.library.map((t) => [t.id, t]));
  const importYt = async (e) => {
    e.preventDefault();
    setYtBusy(true);
    setYtMsg('');
    const r = await api.yt.playlist(ytLink);
    setYtBusy(false);
    if (!r.ok) return setYtMsg(r.error || 'Could not import this playlist.');
    p.importPlaylist({ name: r.title, folder: '', tracks: r.tracks, skipped: 0 });
    setYtLink('');
  };
  const folders = [...new Set(p.playlists.map((pl) => pl.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));

  const doImport = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const r = parsePlaylist(await f.text());
    if (!r.ok) return p.notify(r.error);
    p.importPlaylist(r);
  };
  const doExport = (pl, tracks) => {
    saveTextFile((pl.name.replace(/[^\w -]+/g, '').trim() || 'playlist') + '.json', playlistToJson(pl, tracks));
    p.notify('Playlist saved as a file');
  };
  const moveTo = (pl, v) => {
    if (v === '__new') { setNewFolderFor(pl.id); setFolderName(''); return; }
    p.setPlaylistFolder(pl.id, v);
  };

  const card = (pl) => {
    const tracks = pl.trackIds.map((id) => byId.get(id)).filter(Boolean);
    return (
      <Section
        key={pl.id}
        title={`${pl.name} (${tracks.length})`}
        actions={
          <>
            <button className="btn sm" disabled={!tracks.length} onClick={() => p.playTrack(tracks[0], tracks)}><Play size={14} /> Play</button>
            <select className="pl-folder-sel" value={pl.folder || ''} onChange={(e) => moveTo(pl, e.target.value)} aria-label={`Folder of ${pl.name}`}>
              <option value="">No folder</option>
              {folders.map((f) => <option key={f} value={f}>{f}</option>)}
              <option value="__new">New folder…</option>
            </select>
            <button className="btn sm sq" title="Save as a file" disabled={!tracks.length} onClick={() => doExport(pl, tracks)}><FileDown size={14} /></button>
            <button className="btn sm sq" title="Delete playlist" onClick={() => p.deletePlaylist(pl.id)}><Trash2 size={14} /></button>
          </>
        }
      >
        {newFolderFor === pl.id && (
          <form className="create wide" onSubmit={(e) => { e.preventDefault(); p.setPlaylistFolder(pl.id, folderName); setNewFolderFor(null); }}>
            <input autoFocus value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="Folder name" maxLength={40} />
            <button className="btn primary sm">Create folder</button>
            <button type="button" className="btn sm" onClick={() => setNewFolderFor(null)}>Cancel</button>
          </form>
        )}
        <TrackTable tracks={tracks} onRemove={(t) => p.removeFromPlaylist(pl.id, t.id)} removeLabel="Remove from playlist" empty="Empty playlist. Use the “…” menu on a song to add it here." />
      </Section>
    );
  };

  return (
    <div className="stack">
      <form className="create wide" onSubmit={(e) => { e.preventDefault(); p.createPlaylist(name.trim() || 'New Playlist'); setName(''); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New playlist name" />
        <button className="btn primary sm"><Plus size={14} /> Create</button>
        <button type="button" className="btn sm" onClick={() => fileRef.current && fileRef.current.click()}><FileUp size={14} /> Import file</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={doImport} />
      </form>
      <form className="create wide" onSubmit={importYt}>
        <input value={ytLink} onChange={(e) => setYtLink(e.target.value)} placeholder="Import a YouTube playlist: paste its link" aria-label="YouTube playlist link" />
        <button className="btn sm" disabled={ytBusy || !/^https:\/\//i.test(ytLink.trim())}>{ytBusy ? 'Importing…' : 'Import from YouTube'}</button>
      </form>
      {ytMsg && <p className="ctheme-msg bad">{ytMsg}</p>}
      {p.playlists.filter((pl) => !pl.folder).map(card)}
      {folders.map((f) => (
        <details key={f} className="pl-folder" open>
          <summary><Folder size={16} /> {f} <small>{p.playlists.filter((pl) => pl.folder === f).length} playlists</small></summary>
          {p.playlists.filter((pl) => pl.folder === f).map(card)}
        </details>
      ))}
    </div>
  );
}

export function QueueView() {
  const p = usePlayer();
  return (
    <Section title={`Queue (${p.queue.length})`} actions={<><button className="btn sm" disabled={!p.queue.length} onClick={p.saveQueueAsPlaylist}>Save as playlist</button><button className="btn sm" onClick={p.clearQueue}>Clear</button></>}>
      <TrackTable tracks={p.queue} empty="Queue is empty." />
    </Section>
  );
}

export function DiscoverView({ onPlay }) {
  const mixes = mixesForNow();
  const now = mixes.filter((m) => m.now);
  const rest = mixes.filter((m) => !m.now);
  return (
    <Section title="Discover" icon={<Sparkles size={19} className="accent" />}>
      <p className="hint lead">Mood mixes streamed from YouTube. Tap one and it starts playing.</p>
      {now.length > 0 && (
        <>
          <h3 className="mx-h">For {dayPart() === 'night' ? 'tonight' : 'this ' + dayPart()}</h3>
          <div className="mxs wrap">{now.map((m) => <MoodCard key={m.id} mix={m} onPlay={onPlay} />)}</div>
        </>
      )}
      <h3 className="mx-h">{now.length ? 'More moods' : 'All moods'}</h3>
      <div className="mxs wrap">{rest.map((m) => <MoodCard key={m.id} mix={m} onPlay={onPlay} />)}</div>
    </Section>
  );
}

export function RadioView({ onPlay }) {
  return (
    <Section title="Radio" icon={<Radio size={19} className="accent" />}>
      <p className="hint lead">Live stations and endless mixes.</p>
      <div className="stations">
        {RADIOS.map((r) => (
          <button key={r.id} className="station" style={{ background: r.grad }} onClick={() => onPlay(r)}>
            <Radio size={26} />
            <span><b>{r.title}</b><small>{r.sub}</small></span>
            <i><Play size={16} fill="currentColor" /></i>
          </button>
        ))}
      </div>
    </Section>
  );
}

export function AIDJView() {
  const p = usePlayer();
  const start = () => {
    // weighted pool: liked songs count 3x, recently played 2x, everything else 1x
    const byId = new Map();
    const add = (t, w) => byId.set(t.id, { t, w: (byId.get(t.id)?.w || 0) + w });
    p.library.forEach((t) => add(t, 1));
    p.recent.forEach((t) => add(t, 2));
    p.library.filter((t) => p.liked.includes(t.id)).forEach((t) => add(t, 3));
    const pool = [...byId.values()].map(({ t, w }) => ({ t, k: Math.random() ** (1 / w) })).sort((a, b) => b.k - a.k).map((x) => x.t);
    if (!pool.length) return p.notify('Add some music first, then the AI DJ can mix it for you');
    p.playRandom(pool);
    p.notify('AI DJ is mixing your favourites ✨');
  };
  return (
    <Section title="AI DJ" icon={<Sparkles size={19} className="accent" />} actions={<span className="beta">Beta</span>}>
      <div className="aidj">
        <Sparkles size={44} />
        <h3>Let the DJ pick</h3>
        <p>Builds a never-boring mix from your library, weighting songs you liked and played recently.</p>
        <button className="btn primary" onClick={start}><Play size={16} fill="currentColor" /> Start AI DJ</button>
        <small>{p.library.length} songs • {p.liked.length} liked • {p.recent.length} recent</small>
      </div>
    </Section>
  );
}

export function GroupView({ kind }) {
  const p = usePlayer();
  const [open, setOpen] = useState(null);
  const key = kind === 'artists' ? 'artist' : 'album';
  const groups = new Map();
  p.library.forEach((t) => {
    const g = t[key] || 'Unknown';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(t);
  });
  if (open && groups.has(open)) {
    return (
      <div className="stack">
        <button className="btn sm back" onClick={() => setOpen(null)}><ArrowLeft size={14} /> All {kind}</button>
        <MusicList title={open} tracks={groups.get(open)} />
      </div>
    );
  }
  return (
    <Section title={kind === 'artists' ? 'Artists' : 'Albums'}>
      {groups.size === 0 ? (
        <div className="empty-note">Add music to see your {kind}.</div>
      ) : (
        <div className="groups">
          {[...groups.entries()].map(([name, tracks]) => (
            <button key={name} className="group" onClick={() => setOpen(name)}>
              <Cover track={tracks[0]} size={120} className={kind === 'artists' ? 'round' : ''} />
              <b>{name}</b>
              <small>{tracks.length} song{tracks.length > 1 ? 's' : ''}</small>
            </button>
          ))}
        </div>
      )}
    </Section>
  );
}

/** Android: lets the user exempt the app from battery optimisation so background playback is not killed. */
function BackgroundCard() {
  const [ok, setOk] = useState(null);
  const refresh = () => api.power && api.power.status().then((r) => setOk(!!r.unrestricted)).catch(() => {});
  useEffect(() => {
    refresh();
    const f = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  if (!api.power) return null;
  return (
    <div className="card">
      <h3>Background play</h3>
      <div className="row">
        <span>{ok ? 'Unrestricted - music keeps playing with the screen off' : 'Battery saver can stop the music when the screen turns off'}</span>
        <button className="btn sm" disabled={!!ok} onClick={() => api.power.request()}>{ok ? 'Allowed' : 'Allow'}</button>
      </div>
      <p className="hint">Tap Allow and choose "Allow" / "Unrestricted" so Android does not put Fox Music to sleep. On some phones (Xiaomi, Oppo, Vivo, Samsung) also set Battery to "No restrictions" in the app's settings.</p>
    </div>
  );
}

export function SettingsView({ ytReady, ytFast, onInstall, installing, ytVersion }) {
  const p = usePlayer();
  const [s, setS] = useState(loadSettings);
  const update = (patch) => {
    const n = { ...s, ...patch };
    setS(n);
    saveSettings(n);
  };
  // the settings are grouped in tabs (the last one used is remembered)
  const TABS = [
    { id: 'look', label: 'Appearance', Icon: Palette },
    { id: 'library', label: 'Library', Icon: Music2 },
    { id: 'connect', label: 'Connections', Icon: Plug },
    ...(!isMobile ? [{ id: 'keys', label: 'Shortcuts', Icon: Keyboard }] : []),
  ];
  const [tab, setTabRaw] = useState(() => {
    try { const t = localStorage.getItem('vm-settings-tab'); return TABS.some((x) => x.id === t) ? t : 'look'; } catch { return 'look'; }
  });
  const setTab = (t) => { setTabRaw(t); try { localStorage.setItem('vm-settings-tab', t); } catch { /* private mode */ } };

  return (
    <div className="settings">
      <div className="set-tabs" role="tablist" aria-label="Settings">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}><Icon size={16} /> {label}</button>
        ))}
      </div>

      <div className="set-body" role="tabpanel" key={tab}>
        {tab === 'look' && (
          <>
            <ProfileCard />
            <ThemesCard />
            <CustomThemeCard />
            <BackgroundCard />
          </>
        )}
        {tab === 'library' && (
          <>
            <div className="card">
              <h3>Library</h3>
              <div className="row">
                <span>{p.library.length} tracks</span>
                <button className="btn sm" onClick={async () => (isAndroid ? openAddMusic() : p.addTracks(await api.files.pickFolder()))}><FolderPlus size={14} /> {isAndroid ? 'Add music' : 'Add folder'}</button>
              </div>
            </div>
            <LocationsCard />
            {isAndroid ? (
              <div className="card">
                <h3>YouTube</h3>
                <p className="hint">Built in — YouTube search and streaming run inside the app (NewPipe extractor), nothing to install. Use for personal listening and respect YouTube’s terms.</p>
              </div>
            ) : (
              <div className="card">
                <h3>YouTube (yt-dlp)</h3>
                <div className="row">
                  <span>{ytReady ? `Installed (${ytVersion})${ytFast ? '' : ' — slower single-file build'}` : 'Not installed — needed for YouTube playback'}</span>
                  {(!ytReady || !ytFast) && (
                    <button className="btn primary sm" onClick={onInstall} disabled={installing}>
                      <Download size={14} /> {installing ? 'Downloading (~23 MB)…' : ytReady ? 'Upgrade (faster)' : 'Install'}
                    </button>
                  )}
                </div>
                <p className="hint">Downloads the official yt-dlp build from GitHub into the app’s data folder. Use for personal listening and respect YouTube’s terms.</p>
              </div>
            )}
            <BackupCard />
          </>
        )}
        {tab === 'connect' && (
          <>
            <ConnectionsCard />
            {api.remote && <RemoteCard />}
            <PluginsCard />
          </>
        )}
        {tab === 'keys' && !isMobile && <ShortcutsCard />}
      </div>
    </div>
  );
}

const CREDITS = ['React', 'Electron', 'Capacitor', 'NewPipe Extractor', 'yt-dlp', 'LRCLIB lyrics', 'Lucide icons'];
const ROLES = ['Creator of Fox Music', 'Full-stack developer', 'Music lover'];
const MADE = [
  { icon: Mic2, t: 'Full-screen lyrics', d: 'Big synced lines that follow the song.' },
  { icon: PictureInPicture2, t: 'Mini player', d: 'A tiny always-on-top player for desktop.' },
  { icon: Tv, t: 'YouTube built in', d: 'Search and play any song, no ads.' },
  { icon: Gift, t: 'Made for you', d: 'Mood mixes picked for the time of day.' },
  { icon: SlidersHorizontal, t: 'Sound studio', d: 'Equalizer, bass boost, crossfade, speed.' },
  { icon: Cast, t: 'Phone remote', d: 'Control the player from your phone.' },
  { icon: Puzzle, t: 'Plugins', d: 'Add lyrics sources, rows and buttons.' },
  { icon: Palette, t: '17 looks', d: 'Dark, light and many accent colours.' },
  { icon: Smartphone, t: 'Android, Windows, Mac', d: 'One app, three platforms.' },
];
const LINKS = [
  { icon: MessageCircle, t: 'Discord', d: 'Chat, ideas and help', url: 'https://discord.gg/weRFDT6Ppf', cls: 'dc' },
  { icon: Code2, t: 'GitHub', d: 'ashbornofficial/foxmusic', url: 'https://github.com/ashbornofficial/foxmusic', cls: 'gh' },
  { icon: Globe, t: 'Website', d: 'foxmusic.in', url: 'https://foxmusic.in', cls: 'web' },
];
const STORY = [
  { t: 'Companion Music', d: 'The first version: a small desktop music companion.' },
  { t: 'Starlight FM', d: 'A new name and a lot more features.' },
  { t: 'Vanilla Music', d: 'Android, themes, plugins, phone remote and the Aurora glass look.' },
  { t: 'Fox Music', d: 'The fox era: new name and logo, tray icon, smarter queue, Android equalizer.', now: true },
];

/** Counts from 0 up to `to` once the page is shown. */
function CountUp({ to, suffix = '' }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const step = (t) => {
      const u = Math.max(0, Math.min(1, (t - t0) / 1100)); // the frame time can be a hair older than t0: never count below 0
      setN(Math.round(to * (1 - Math.pow(1 - u, 3))));
      if (u < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{n}{suffix}</>;
}

/** Types the role words one after another. */
function Typer({ words }) {
  const [i, setI] = useState(0);
  const [len, setLen] = useState(0);
  const [del, setDel] = useState(false);
  useEffect(() => {
    const w = words[i];
    const id = setTimeout(() => {
      if (!del && len < w.length) setLen(len + 1);
      else if (!del) setDel(true);
      else if (len > 0) setLen(len - 1);
      else { setDel(false); setI((i + 1) % words.length); }
    }, !del && len === w.length ? 1500 : del ? 28 : 55);
    return () => clearTimeout(id);
  }, [len, del, i, words]);
  return <span className="typer">{words[i].slice(0, len)}<i /></span>;
}

/** "About developer": a short story, what the app offers, links and open-source credits. */
export function AboutView() {
  const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
  return (
    <div className="settings dev-page ab-page">
      <section className="ab-hero">
        <div className="ab-banner" style={{ backgroundImage: `url("${asset('ui/logo.png')}")` }} />
        <div className="ab-card">
          <div className="ab-ava"><span className="ring" /><img src={asset('ui/logo.png')} alt="Fox Music" draggable={false} /></div>
          <div className="ab-id">
            <h2 className="ab-name">Ashborn</h2>
            <p className="ab-handle">@ashbornofficial</p>
            <p className="ab-role"><Typer words={ROLES} /></p>
          </div>
          <div className="ab-ver">{version ? 'Fox Music v' + version : 'Fox Music'}</div>
        </div>
        <p className="ab-bio">
          Hi, I'm Ashborn - I build the apps I want to use every day. Fox Music began as a small side project: a music player that is fast,
          good-looking and never gets in your way. Today it plays your own library and YouTube, sings along with full-screen synced lyrics,
          shrinks into a mini player and comes with you on Android.
        </p>
        <UpdateCheck />
      </section>

      <div className="ab-links">
        {LINKS.map(({ icon: Icon, t, d, url, cls }) => (
          <button key={t} className={'ab-link ' + cls} onClick={() => api.openExternal(url)}>
            <span className="ico"><Icon size={20} /></span>
            <span className="tx"><b>{t}</b><small>{d}</small></span>
            <ExternalLink size={15} className="go" />
          </button>
        ))}
      </div>

      <div className="ab-stats">
        <div><b><CountUp to={3} /></b><span>Platforms</span></div>
        <div><b><CountUp to={17} /></b><span>Looks</span></div>
        <div><b><CountUp to={0} /></b><span>Ads</span></div>
        <div><b><CountUp to={100} suffix="%" /></b><span>Free</span></div>
      </div>

      <div className="card ab-sec">
        <h3><Sparkles size={17} className="accent" /> What it can do</h3>
        <div className="ab-grid">
          {MADE.map(({ icon: Icon, t, d }, i) => (
            <div key={t} className="ab-feat" style={{ '--i': i }}>
              <span><Icon size={19} /></span>
              <b>{t}</b>
              <small>{d}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="card ab-sec">
        <h3><Star size={17} className="accent" /> The story so far</h3>
        <ol className="ab-story">
          {STORY.map((s) => (
            <li key={s.t} className={s.now ? 'now' : ''}>
              <i />
              <b>{s.t}{s.now && <em>now</em>}</b>
              <small>{s.d}</small>
            </li>
          ))}
        </ol>
      </div>

      <div className="card ab-sec">
        <h3><Code2 size={17} className="accent" /> Built with</h3>
        <p className="hint">Fox Music stands on the shoulders of these open-source projects and free services:</p>
        <div className="dev-chips">{CREDITS.map((c) => <span key={c}>{c}</span>)}</div>
        <p className="hint">YouTube is a trademark of Google LLC. Fox Music is not affiliated with, endorsed by or sponsored by YouTube or Google.</p>
      </div>
      <p className="hint dev-foot">Made with <span className="beat">♥</span> by Ashborn · © {new Date().getFullYear()} All rights reserved.</p>
    </div>
  );
}