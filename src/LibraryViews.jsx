import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowLeft, Clock, Download, FileUp, Folder, FolderOpen, Heart, LayoutGrid, Library as LibraryIcon, Link2, List as ListIcon, ListMusic, Loader2, MoreHorizontal, Pencil, Play, Plus, Search, Shuffle, X } from 'lucide-react';
import { usePlayer } from './store.jsx';
import { api } from './lib/api';
import { isAndroid, isMobile } from './lib/platform';
import { openAddMusic } from './lib/addMusic';
import TrackTable from './components/TrackTable.jsx';
import { Cover } from './components/Cover.jsx';
import Mosaic from './components/Mosaic.jsx';
import { parsePlaylist, playlistToJson, saveTextFile } from './lib/playlistIO';
import { SORTS, countText, downloadedVideoIds, filterTracks, fmtTotal, isDownloaded, isOwnFile, sortTracks, takeWantedPlaylist, totalSeconds } from './lib/library';

const LAYOUT_KEY = 'vm-list-layout';
const useLayout = () => {
  const [layout, setRaw] = useState(() => { try { return localStorage.getItem(LAYOUT_KEY) === 'grid' ? 'grid' : 'list'; } catch { return 'list'; } });
  const set = (v) => { setRaw(v); try { localStorage.setItem(LAYOUT_KEY, v); } catch { /* private mode */ } };
  return [layout, set];
};

/** Search box + sort + list / covers switch used by Library, Downloads and a playlist. */
function Toolbar({ q, setQ, sort, setSort, layout, setLayout, placeholder, sorts = SORTS }) {
  return (
    <div className="lv-bar">
      <label className="lv-find">
        <Search size={16} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        {q && <button type="button" onClick={() => setQ('')} aria-label="Clear"><X size={14} /></button>}
      </label>
      {setSort && (
        <select className="lv-sort" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
          {sorts.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      )}
      {setLayout && (
        <span className="lay-seg" role="group" aria-label="Layout">
          <button className={layout === 'list' ? 'on' : ''} onClick={() => setLayout('list')} aria-label="List" title="List"><ListIcon size={15} /></button>
          <button className={layout === 'grid' ? 'on' : ''} onClick={() => setLayout('grid')} aria-label="Covers" title="Covers"><LayoutGrid size={15} /></button>
        </span>
      )}
    </div>
  );
}

/** The songs as a list (rows, smooth with thousands of songs) or as a grid of covers. */
function TrackView({ tracks, layout, savedIds, onRemove, removeLabel, onReorder, empty }) {
  const p = usePlayer();
  const [limit, setLimit] = useState(240);
  useEffect(() => setLimit(240), [tracks.length === 0]);
  if (layout === 'grid' && tracks.length) {
    return (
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
    );
  }
  return <TrackTable tracks={tracks} savedIds={savedIds} onRemove={onRemove} removeLabel={removeLabel} onReorder={onReorder} empty={empty} />;
}

function Head({ icon, title, sub, children, accent }) {
  return (
    <div className="lv-head">
      <span className="lv-ico" style={accent ? { background: accent } : undefined}>{icon}</span>
      <div className="lv-t">
        <h2>{title}</h2>
        <p>{sub}</p>
      </div>
      <div className="lv-acts">{children}</div>
    </div>
  );
}

const PlayButtons = ({ tracks }) => {
  const p = usePlayer();
  return (
    <>
      <button className="btn primary sm" disabled={!tracks.length} onClick={() => p.playTrack(tracks[0], tracks)}><Play size={14} fill="currentColor" /> Play</button>
      <button className="btn sm" disabled={!tracks.length} onClick={() => p.playRandom(tracks)}><Shuffle size={14} /> Shuffle</button>
      <button className="btn sm" disabled={!tracks.length} onClick={() => p.addToQueue(tracks)}><Plus size={14} /> Queue</button>
    </>
  );
};

/* ------------------------------------------------------------------ Library */

const TABS = [
  ['all', 'All'],
  ['downloaded', 'Downloaded'],
  ['files', 'Your files'],
  ['youtube', 'From YouTube'],
];

export function LibraryView() {
  const p = usePlayer();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('added');
  const [layout, setLayout] = useLayout();
  const [more, setMore] = useState(false);
  const groups = useMemo(() => ({
    all: p.library,
    downloaded: p.library.filter(isDownloaded),
    files: p.library.filter(isOwnFile),
    youtube: p.library.filter((t) => t.kind === 'yt'),
  }), [p.library]);
  const list = useMemo(() => sortTracks(filterTracks(groups[tab], q), sort), [groups, tab, q, sort]);
  const saved = useMemo(() => downloadedVideoIds(p.library), [p.library]);
  const secs = totalSeconds(groups[tab]);
  const empty = q ? `Nothing matches “${q}”.` : tab === 'downloaded' ? 'Songs you download appear here.' : tab === 'files' ? 'Add music files or a folder to see them here.' : tab === 'youtube' ? 'YouTube songs you like or add to a playlist appear here.' : 'Nothing here yet. Add music, or search YouTube.';

  return (
    <div className="lv">
      <Head icon={<LibraryIcon size={24} />} title="Library" sub={[countText(groups[tab].length), fmtTotal(secs)].filter(Boolean).join(' · ')}>
        <PlayButtons tracks={list} />
        <div className="pop-wrap">
          <button className="btn sm sq" aria-label="Add music" onClick={() => setMore(!more)}><MoreHorizontal size={16} /></button>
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
      </Head>
      <div className="lv-chips" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}<b>{groups[id].length.toLocaleString()}</b>
          </button>
        ))}
      </div>
      <Toolbar q={q} setQ={setQ} sort={sort} setSort={setSort} layout={layout} setLayout={setLayout} placeholder="Search your library" />
      <TrackView tracks={list} layout={layout} savedIds={saved} onRemove={(t) => p.removeTrack(t.id)} removeLabel="Remove from library" empty={empty} />
    </div>
  );
}

/* ---------------------------------------------------------------- Downloads */

export function DownloadsView({ go }) {
  const p = usePlayer();
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('added');
  const [layout, setLayout] = useLayout();
  const mine = useMemo(() => p.library.filter(isDownloaded), [p.library]);
  const list = useMemo(() => sortTracks(filterTracks(mine, q), sort), [mine, q, sort]);
  const busy = p.downloadingList || [];
  const first = mine.find((t) => t.path);

  return (
    <div className="lv">
      <Head icon={<ArrowDownToLine size={24} />} title="Downloaded" sub={mine.length ? [countText(mine.length), fmtTotal(totalSeconds(mine)), 'plays without internet'].filter(Boolean).join(' · ') : 'Songs saved on this device'} accent="linear-gradient(135deg, #1ed760, #0f8f6a)">
        <PlayButtons tracks={list} />
        {!isMobile && first && api.track.reveal && <button className="btn sm" onClick={() => api.track.reveal(first.path)}><FolderOpen size={14} /> Open folder</button>}
      </Head>

      {busy.length > 0 && (
        <section className="dl-busy" aria-label="Downloading now">
          <h3><Loader2 size={16} className="spin" /> Downloading {busy.length}</h3>
          {busy.map((t) => (
            <div className="dl-row" key={t.id}>
              <Cover track={t} size={40} />
              <span><b>{t.title}</b><small>{t.artist}</small></span>
              <i className="dl-bar" aria-hidden="true" />
            </div>
          ))}
        </section>
      )}

      {mine.length === 0 && busy.length === 0 ? (
        <div className="empty-big lv-empty">
          <ArrowDownToLine size={40} />
          <h3>No downloads yet</h3>
          <p>Open the “…” menu on any song and choose <b>Download</b>, or press the download button in the player. Saved songs play without internet.</p>
          <button className="btn primary" onClick={() => go && go('search')}><Search size={14} /> Find songs</button>
        </div>
      ) : (
        <>
          <Toolbar q={q} setQ={setQ} sort={sort} setSort={setSort} layout={layout} setLayout={setLayout} placeholder="Search downloads" />
          <TrackView tracks={list} layout={layout} onRemove={(t) => p.removeTrack(t.id)} removeLabel="Delete from this device" empty={q ? `Nothing matches “${q}”.` : 'Nothing here.'} />
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Playlists */

function CardMenu({ pl, tracks, onOpen, onExport, onDelete }) {
  const p = usePlayer();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    window.addEventListener('mousedown', away);
    return () => window.removeEventListener('mousedown', away);
  }, [open]);
  const act = (fn) => (e) => { e.stopPropagation(); setOpen(false); fn(); };
  return (
    <span className="plc-menu pop-wrap" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button className="plc-more" aria-label={`More for ${pl.name}`} onClick={() => setOpen(!open)}><MoreHorizontal size={17} /></button>
      {open && (
        <div className="menu pop">
          <button disabled={!tracks.length} onClick={act(() => p.playTrack(tracks[0], tracks))}>Play</button>
          <button disabled={!tracks.length} onClick={act(() => p.playRandom(tracks))}>Shuffle</button>
          <button disabled={!tracks.length} onClick={act(() => p.addToQueue(tracks))}>Add to queue</button>
          <button onClick={act(onOpen)}>Open and rename</button>
          <button disabled={!tracks.length} onClick={act(onExport)}>Save as a file</button>
          <div className="menu-sep" />
          <button className="danger" onClick={act(onDelete)}>Delete playlist</button>
        </div>
      )}
    </span>
  );
}

function PlaylistCard({ pl, tracks, onOpen, onExport, onDelete }) {
  const p = usePlayer();
  const secs = totalSeconds(tracks);
  return (
    <div className="plc" role="button" tabIndex={0} aria-label={`Open ${pl.name}`} onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }}>
      <div className="plc-art">
        <Mosaic tracks={tracks} size="100%" seed={pl.id} />
        <button className="plc-play" aria-label={`Play ${pl.name}`} disabled={!tracks.length} onClick={(e) => { e.stopPropagation(); p.playTrack(tracks[0], tracks); }}><Play size={20} fill="currentColor" /></button>
      </div>
      <b title={pl.name}>{pl.name}</b>
      <small>{[countText(tracks.length), fmtTotal(secs)].filter(Boolean).join(' · ')}</small>
      <CardMenu pl={pl} tracks={tracks} onOpen={onOpen} onExport={onExport} onDelete={onDelete} />
    </div>
  );
}

function Collection({ icon, title, sub, grad, onClick }) {
  return (
    <button className="coll" onClick={onClick}>
      <span className="coll-ico" style={{ background: grad }}>{icon}</span>
      <span><b>{title}</b><small>{sub}</small></span>
    </button>
  );
}

function PlaylistDetail({ pl, byId, folders, onBack, onExport }) {
  const p = usePlayer();
  const [q, setQ] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(pl.name);
  const [newFolder, setNewFolder] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [more, setMore] = useState(false);
  const [layout, setLayout] = useLayout();
  const tracks = useMemo(() => pl.trackIds.map((id) => byId.get(id)).filter(Boolean), [pl.trackIds, byId]);
  const view = useMemo(() => filterTracks(tracks, q), [tracks, q]);
  const saved = useMemo(() => downloadedVideoIds(p.library), [p.library]);
  const todo = tracks.filter((t) => t.kind === 'yt' && !saved.has(t.videoId) && !p.downloading.includes(t.id));
  const secs = totalSeconds(tracks);

  const saveName = () => { p.renamePlaylist(pl.id, name); setRenaming(false); };
  const downloadAll = async () => {
    if (!todo.length) return p.notify('Everything here is already saved');
    if (todo.length > 20 && !window.confirm(`Download ${todo.length} songs? This can take a while.`)) return;
    p.notify(`Downloading ${todo.length} song${todo.length === 1 ? '' : 's'}…`);
    let i = 0;
    const worker = async () => { while (i < todo.length) { const t = todo[i++]; await p.download(t); } };
    await Promise.all([worker(), worker()]); // two at a time
  };
  const remove = () => { if (window.confirm(`Delete “${pl.name}”? The songs stay in your library.`)) { p.deletePlaylist(pl.id); onBack(); } };
  const moveTo = (v) => { if (v === '__new') { setNewFolder(true); setFolderName(''); } else p.setPlaylistFolder(pl.id, v); };

  return (
    <div className="lv pl-detail">
      <button className="btn sm back" onClick={onBack}><ArrowLeft size={14} /> All playlists</button>
      <div className="pl-hero">
        <Mosaic tracks={tracks} size={isMobile ? 132 : 176} seed={pl.id} className="pl-hero-art" />
        <div className="pl-hero-t">
          <span className="kicker">Playlist{pl.folder ? ` · ${pl.folder}` : ''}</span>
          {renaming ? (
            <form onSubmit={(e) => { e.preventDefault(); saveName(); }} className="pl-rename">
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Playlist name" onKeyDown={(e) => e.key === 'Escape' && setRenaming(false)} />
              <button className="btn primary sm">Save</button>
            </form>
          ) : (
            <h2 title="Click to rename" onClick={() => { setName(pl.name); setRenaming(true); }}>{pl.name} <Pencil size={15} className="pen" /></h2>
          )}
          <p>{[countText(tracks.length), fmtTotal(secs)].filter(Boolean).join(' · ') || 'Empty'}</p>
          <div className="pl-hero-btns">
            <PlayButtons tracks={tracks} />
            <button className="btn sm" disabled={!todo.length} onClick={downloadAll} title={todo.length ? `Save ${todo.length} songs on this device` : 'Everything is saved'}>
              <Download size={14} /> {todo.length ? `Download all (${todo.length})` : 'All saved'}
            </button>
            <div className="pop-wrap">
              <button className="btn sm sq" aria-label="More" onClick={() => setMore(!more)}><MoreHorizontal size={16} /></button>
              {more && (
                <div className="menu pop" onMouseLeave={() => setMore(false)}>
                  <button onClick={() => { setMore(false); setName(pl.name); setRenaming(true); }}>Rename</button>
                  <button disabled={!tracks.length} onClick={() => { setMore(false); onExport(); }}>Save as a file</button>
                  <div className="menu-sep">Folder</div>
                  <button className="sub" onClick={() => { setMore(false); moveTo(''); }}>{pl.folder ? 'No folder' : '✓ No folder'}</button>
                  {folders.map((f) => <button key={f} className="sub" onClick={() => { setMore(false); moveTo(f); }}>{pl.folder === f ? '✓ ' : ''}{f}</button>)}
                  <button className="sub" onClick={() => { setMore(false); moveTo('__new'); }}>New folder…</button>
                  <div className="menu-sep" />
                  <button className="danger" onClick={() => { setMore(false); remove(); }}>Delete playlist</button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {newFolder && (
        <form className="create wide" onSubmit={(e) => { e.preventDefault(); p.setPlaylistFolder(pl.id, folderName); setNewFolder(false); }}>
          <input autoFocus value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="Folder name" maxLength={40} />
          <button className="btn primary sm">Create folder</button>
          <button type="button" className="btn sm" onClick={() => setNewFolder(false)}>Cancel</button>
        </form>
      )}
      {tracks.length > 0 && <Toolbar q={q} setQ={setQ} layout={layout} setLayout={setLayout} placeholder="Search this playlist" />}
      {!q && tracks.length > 1 && layout === 'list' && !isMobile && <p className="lv-hint">Drag songs to change their order.</p>}
      <TrackView
        tracks={view}
        layout={layout}
        savedIds={saved}
        onRemove={(t) => p.removeFromPlaylist(pl.id, t.id)}
        removeLabel="Remove from playlist"
        onReorder={q ? undefined : (from, to) => p.movePlaylistTrack(pl.id, from, to)}
        empty={q ? `Nothing matches “${q}”.` : 'Empty playlist. Use the “…” menu on a song and choose “Add to playlist”.'}
      />
    </div>
  );
}

const PL_SORTS = [
  { id: 'recent', label: 'Newest first' },
  { id: 'name', label: 'Name A-Z' },
  { id: 'size', label: 'Most songs' },
];

export function PlaylistsView({ go }) {
  const p = usePlayer();
  const [open, setOpen] = useState(() => takeWantedPlaylist() || '');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('recent');
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [importing, setImporting] = useState(false);
  const [ytLink, setYtLink] = useState('');
  const [ytBusy, setYtBusy] = useState(false);
  const [ytMsg, setYtMsg] = useState('');
  const fileRef = useRef(null);
  const byId = useMemo(() => new Map(p.library.map((t) => [t.id, t])), [p.library]);

  useEffect(() => {
    const ask = (e) => e.detail && setOpen(e.detail);
    window.addEventListener('vm-open-playlist', ask);
    return () => window.removeEventListener('vm-open-playlist', ask);
  }, []);

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = p.playlists.map((pl, i) => ({ pl, i })).filter(({ pl }) => words.every((w) => pl.name.toLowerCase().includes(w)));
    if (sort === 'name') list.sort((a, b) => a.pl.name.localeCompare(b.pl.name, undefined, { sensitivity: 'base' }));
    else if (sort === 'size') list.sort((a, b) => b.pl.trackIds.length - a.pl.trackIds.length);
    else list.sort((a, b) => b.i - a.i);
    return list.map((x) => x.pl);
  }, [p.playlists, q, sort]);

  const tracksOf = (pl) => pl.trackIds.map((id) => byId.get(id)).filter(Boolean);
  const folders = [...new Set(p.playlists.map((pl) => pl.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const exportPl = (pl) => { saveTextFile((pl.name.replace(/[^\w -]+/g, '').trim() || 'playlist') + '.json', playlistToJson(pl, tracksOf(pl))); p.notify('Playlist saved as a file'); };

  const current = p.playlists.find((pl) => pl.id === open);
  if (open && current) return <PlaylistDetail pl={current} byId={byId} folders={folders} onBack={() => setOpen('')} onExport={() => exportPl(current)} />;

  const create = (e) => {
    e.preventDefault();
    const pl = p.createPlaylist(name.trim() || 'New Playlist');
    setName('');
    setNaming(false);
    if (pl && pl.id) setOpen(pl.id);
  };
  const doImport = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const r = parsePlaylist(await f.text());
    if (!r.ok) return p.notify(r.error);
    p.importPlaylist(r);
  };
  const importYt = async (e) => {
    e.preventDefault();
    setYtBusy(true);
    setYtMsg('');
    const r = await api.yt.playlist(ytLink);
    setYtBusy(false);
    if (!r.ok) return setYtMsg(r.error || 'Could not import this playlist.');
    p.importPlaylist({ name: r.title, folder: '', tracks: r.tracks, skipped: 0 });
    setYtLink('');
    setImporting(false);
  };
  const del = (pl) => { if (window.confirm(`Delete “${pl.name}”? The songs stay in your library.`)) p.deletePlaylist(pl.id); };

  const card = (pl) => <PlaylistCard key={pl.id} pl={pl} tracks={tracksOf(pl)} onOpen={() => setOpen(pl.id)} onExport={() => exportPl(pl)} onDelete={() => del(pl)} />;
  const loose = shown.filter((pl) => !pl.folder);
  const dlCount = p.library.filter(isDownloaded).length;

  return (
    <div className="lv">
      <Head icon={<ListMusic size={24} />} title="Playlists" sub={countText(p.playlists.length, 'playlist', 'playlists')}>
        <button className="btn primary sm" onClick={() => setNaming(!naming)}><Plus size={14} /> New playlist</button>
        <button className="btn sm" onClick={() => setImporting(!importing)}><FileUp size={14} /> Import</button>
      </Head>

      {naming && (
        <form className="create wide" onSubmit={create}>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Name your playlist" maxLength={60} aria-label="Playlist name" />
          <button className="btn primary sm">Create</button>
          <button type="button" className="btn sm" onClick={() => setNaming(false)}>Cancel</button>
        </form>
      )}
      {importing && (
        <div className="lv-import">
          <button className="btn sm" onClick={() => fileRef.current && fileRef.current.click()}><FileUp size={14} /> From a file (.json)</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={doImport} />
          <form className="create" onSubmit={importYt}>
            <Link2 size={15} />
            <input value={ytLink} onChange={(e) => setYtLink(e.target.value)} placeholder="Paste a YouTube playlist link" aria-label="YouTube playlist link" />
            <button className="btn sm" disabled={ytBusy || !/^https:\/\//i.test(ytLink.trim())}>{ytBusy ? 'Importing…' : 'Import'}</button>
          </form>
          {ytMsg && <p className="ctheme-msg bad">{ytMsg}</p>}
        </div>
      )}

      <div className="coll-row">
        <Collection icon={<Heart size={20} fill="currentColor" />} title="Liked Songs" sub={countText(p.liked.length)} grad="linear-gradient(135deg,#ff5e9d,#a14dff)" onClick={() => go && go('liked')} />
        <Collection icon={<ArrowDownToLine size={20} />} title="Downloaded" sub={countText(dlCount)} grad="linear-gradient(135deg,#1ed760,#0f8f6a)" onClick={() => go && go('downloads')} />
        <Collection icon={<Clock size={20} />} title="Recently played" sub={countText(p.recent.length)} grad="linear-gradient(135deg,#3d8bff,#4d4dff)" onClick={() => go && go('recent')} />
      </div>

      {p.playlists.length > 3 && <Toolbar q={q} setQ={setQ} sort={sort} setSort={setSort} sorts={PL_SORTS} placeholder="Search playlists" />}

      {shown.length === 0 ? (
        <div className="empty-big lv-empty">
          <ListMusic size={40} />
          <h3>{q ? 'No playlist matches' : 'No playlists yet'}</h3>
          <p>{q ? 'Try another name.' : 'Make one for a mood, a trip or a workout, then add songs from any “…” menu.'}</p>
          {!q && <button className="btn primary" onClick={() => setNaming(true)}><Plus size={14} /> New playlist</button>}
        </div>
      ) : (
        <>
          {loose.length > 0 && <div className="plc-grid">{loose.map(card)}</div>}
          {folders.map((f) => {
            const inside = shown.filter((pl) => pl.folder === f);
            if (!inside.length) return null;
            return (
              <details key={f} className="pl-folder" open>
                <summary><Folder size={16} /> {f} <small>{countText(inside.length, 'playlist', 'playlists')}</small></summary>
                <div className="plc-grid">{inside.map(card)}</div>
              </details>
            );
          })}
        </>
      )}
    </div>
  );
}
