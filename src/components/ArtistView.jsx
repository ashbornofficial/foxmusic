import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, Loader2, Play, Disc3, Music2 } from 'lucide-react';
import { api } from '../lib/api';
import { fetchArtist, artistOf } from '../lib/artistInfo';
import { usePlayer } from '../store.jsx';
import TrackTable from './TrackTable.jsx';

const COVER = (id) => `https://coverartarchive.org/release-group/${id}/front-250`;

function Block({ title, icon, children }) {
  return <section className="card art-block"><h3>{icon} {title}</h3>{children}</section>;
}

/** Artist page: photo, short biography, tags, albums, popular songs (YouTube) and the songs you already have. */
export default function ArtistView({ name, onBack }) {
  const p = usePlayer();
  const [info, setInfo] = useState(null); // null = loading
  const [songs, setSongs] = useState({ status: 'loading', tracks: [], error: '' });
  const [album, setAlbum] = useState(null); // { title, status, tracks, error }

  useEffect(() => {
    let alive = true;
    setInfo(null);
    setAlbum(null);
    setSongs({ status: 'loading', tracks: [], error: '' });
    fetchArtist(name).then((r) => alive && setInfo(r));
    api.yt.search(name + ' songs').then((r) => {
      if (!alive) return;
      if (!r.ok) return setSongs({ status: 'error', tracks: [], error: r.error || 'Could not load songs' });
      setSongs({ status: 'done', tracks: r.tracks.filter((t) => !t.duration || (t.duration > 60 && t.duration < 720)).slice(0, 12), error: '' });
    });
    return () => { alive = false; };
  }, [name]);

  const openAlbum = async (a) => {
    setAlbum({ title: a.title, status: 'loading', tracks: [], error: '' });
    const r = await api.yt.search(`${name} ${a.title} full album`);
    setAlbum({ title: a.title, status: r.ok ? 'done' : 'error', tracks: r.ok ? r.tracks.filter((t) => !t.duration || t.duration < 900).slice(0, 15) : [], error: r.error || '' });
  };

  const mine = p.library.filter((t) => artistOf(t).toLowerCase() === name.toLowerCase());
  const meta = info && [info.type, info.country, info.since && (info.type === 'Person' ? 'born ' : 'since ') + info.since].filter(Boolean).join(' · ');

  return (
    <div className="artist-page">
      <button className="btn sm" onClick={onBack}><ArrowLeft size={14} /> Back</button>
      <header className="art-head">
        <span className="art-photo" style={info && info.image ? { backgroundImage: `url("${info.image}")` } : undefined}>{!(info && info.image) && (name[0] || '?').toUpperCase()}</span>
        <div>
          <h1>{(info && info.name) || name}</h1>
          {meta && <p className="art-meta">{meta}</p>}
          {info && info.tags.length > 0 && <p className="art-tags">{info.tags.map((t) => <span key={t}>{t}</span>)}</p>}
          {songs.tracks.length > 0 && <button className="btn primary sm" onClick={() => p.playTrack(songs.tracks[0], songs.tracks)}><Play size={14} fill="currentColor" /> Play songs</button>}
        </div>
      </header>

      {info === null && <p className="hint"><Loader2 size={14} className="spin" /> Looking up {name}…</p>}
      {info && info.bio && (
        <Block title="About">
          <p className="art-bio">{info.bio}</p>
          {info.wikiUrl && <button className="link" onClick={() => api.openExternal(info.wikiUrl)}>Read more on Wikipedia <ExternalLink size={12} /></button>}
        </Block>
      )}
      {info && !info.found && <p className="hint">No details were found for this artist online. Songs are still below.</p>}

      <Block title="Popular songs" icon={<Music2 size={16} />}>
        {songs.status === 'loading' && <p className="hint"><Loader2 size={14} className="spin" /> Loading songs…</p>}
        {songs.status === 'error' && <p className="ctheme-msg bad">{songs.error}</p>}
        {songs.status === 'done' && <TrackTable tracks={songs.tracks} empty="No songs found." />}
      </Block>

      {info && info.albums.length > 0 && (
        <Block title="Albums" icon={<Disc3 size={16} />}>
          <div className="art-albums">
            {info.albums.map((a) => (
              <button key={a.id} className={'art-album' + (album && album.title === a.title ? ' on' : '')} onClick={() => openAlbum(a)} title={`Find songs from ${a.title}`}>
                <span style={{ backgroundImage: `url("${COVER(a.id)}")` }} />
                <b>{a.title}</b><small>{a.year}</small>
              </button>
            ))}
          </div>
          {album && (
            <div className="art-album-songs">
              <h4>{album.title}</h4>
              {album.status === 'loading' && <p className="hint"><Loader2 size={14} className="spin" /> Looking for songs…</p>}
              {album.status === 'error' && <p className="ctheme-msg bad">{album.error || 'Could not search'}</p>}
              {album.status === 'done' && <TrackTable tracks={album.tracks} empty="Nothing found for this album." />}
            </div>
          )}
        </Block>
      )}

      {mine.length > 0 && <Block title={`In your library (${mine.length})`}><TrackTable tracks={mine} /></Block>}
    </div>
  );
}
