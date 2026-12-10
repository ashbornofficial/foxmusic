import { useState } from 'react';
import { ListStart, Heart, MoreHorizontal, Pause, Play, Plus, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, ListOrdered, Loader2, X, Download, Radio } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { api } from '../lib/api';
import { asset } from '../lib/assets';
import { fmt } from '../lib/format';
import { useLyrics, activeLine, offsetOf } from '../lib/lyrics';
import { artistOf, openArtist } from '../lib/artistInfo';
import { Cover } from './Cover.jsx';
import { useHdCover } from '../lib/cover';

export function LyricLine({ track, time }) {
  const data = useLyrics(track);
  if (!data || !data.synced) return null;
  const i = activeLine(data.synced, time + offsetOf(track.id));
  const text = i >= 0 ? data.synced[i].text : '';
  return text ? <p className="lyric-line" key={i}>♪ {text}</p> : null;
}

export function NowPlayingCard() {
  const p = usePlayer();
  const { current, playing, time, duration } = p;
  const liked = current && p.liked.includes(current.id);
  const pct = duration ? (time / duration) * 100 : 0;
  const hdArt = useHdCover(current);
  const art = current && hdArt ? hdArt : null;
  const dlBusy = !!current && p.downloading.includes(current.id);

  return (
    <section className="npc">
      <div className="npc-art" style={{ backgroundImage: `url("${art || asset('ui/cover.png')}")` }}>
        <span className="pill">Now Playing</span>
        {!current && <div className="npc-idle">Nothing playing</div>}
      </div>
      <div className="npc-body">
        <div className="npc-title">
          <div>
            <h3 title={current?.title}>{current ? current.title : 'Pick a song'}</h3>
            {current && artistOf(current) ? <p><button className="art-link" onClick={() => openArtist(artistOf(current))} title="Open artist page">{current.artist}</button></p> : <p>{current ? current.artist : 'Add music or search YouTube'}</p>}
          </div>
          <div className="npc-acts">
            <button className={'icon-btn heart' + (liked ? ' on' : '')} disabled={!current} onClick={() => p.toggleLike(current)}>
              <Heart size={19} fill={liked ? 'currentColor' : 'none'} />
            </button>
            {current && current.kind === 'yt' && (
              <button className="icon-btn" onClick={() => p.setStreamOpen(true)} title="Wrong version? Pick another" aria-label="Choose another version"><Radio size={19} /></button>
            )}
            <button className={'icon-btn dl' + (dlBusy ? ' busy' : '')} disabled={!current || dlBusy} onClick={() => p.download(current)} title="Download this song">
              {dlBusy ? <Loader2 size={19} className="spin" /> : <Download size={19} />}
            </button>
          </div>
        </div>
        {p.loading && <p className="fetching"><Loader2 size={13} className="spin" /> Fetching audio from YouTube…</p>}
        {p.error && <p className="np-err">{p.error} <button onClick={() => p.setError(null)}><X size={12} /></button></p>}
        <LyricLine track={current} time={time} />
        <input type="range" className="seek" min="0" max={duration || 0} step="0.1" value={Math.min(time, duration || 0)} onChange={(e) => p.seek(parseFloat(e.target.value))} style={{ '--v': pct + '%' }} />
        <div className="seek-times"><span>{fmt(time)}</span><span>{fmt(duration)}</span></div>
        <div className="npc-ctl">
          <button className={'icon-btn' + (p.shuffle ? ' on' : '')} onClick={() => p.setShuffle(!p.shuffle)}><Shuffle size={20} /></button>
          <button className="icon-btn" onClick={p.prev}><SkipBack size={23} fill="currentColor" /></button>
          <button className="play-lg xl" onClick={p.toggle}>
            {playing ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" />}
          </button>
          <button className="icon-btn" onClick={() => p.next(false)}><SkipForward size={23} fill="currentColor" /></button>
          <button className={'icon-btn' + (p.repeat !== 'off' ? ' on' : '')} onClick={() => p.setRepeat(p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off')}>
            {p.repeat === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
          </button>
        </div>
      </div>
    </section>
  );
}

export function QueuePanel() {
  const p = usePlayer();
  const [drag, setDrag] = useState(null); // index of the row being dragged
  const [over, setOver] = useState(null); // row it is hovering over
  const addFiles = async () => {
    const tracks = await api.files.pick();
    if (tracks.length) {
      p.addTracks(tracks);
      p.addToQueue(tracks);
    }
  };
  return (
    <section className="queue">
      <div className="queue-head">
        <h3><ListOrdered size={18} /> Queue ({p.queue.length})</h3>
        <span className="queue-links">
          <button className="link" onClick={p.saveQueueAsPlaylist} disabled={!p.queue.length} title="Save this queue as a playlist">Save</button>
          <button className="link" onClick={p.clearQueue} disabled={p.queue.length < 2}>Clear</button>
        </span>
      </div>
      <div className="queue-list">
        {p.queue.length === 0 && <div className="empty-note sm">Your queue is empty. Double-click a song to start.</div>}
        {p.queue.map((t, i) => (
          <div
            key={t.id + ':' + i}
            className={'q-item' + (i === p.index ? ' active' : '') + (drag != null && over === i && drag !== i ? (drag < i ? ' drop-after' : ' drop-before') : '')}
            onClick={() => p.playAt(i)}
            draggable
            onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; }}
            onDragOver={(e) => { if (drag == null) return; e.preventDefault(); if (over !== i) setOver(i); }}
            onDrop={(e) => { e.preventDefault(); if (drag != null && drag !== i) p.moveInQueue(drag, i); setDrag(null); setOver(null); }}
            onDragEnd={() => { setDrag(null); setOver(null); }}
          >
            <span className="q-n">{i + 1}.</span>
            <Cover track={t} size={40} />
            <span className="q-meta"><b>{t.title}</b><small>{t.artist}</small></span>
            <span className="q-d">{t.duration ? fmt(t.duration) : ''}</span>
            {i !== p.index && i !== p.index + 1 && (
              <button className="q-nx" title="Play next" onClick={(e) => { e.stopPropagation(); p.queueToNext(i); }}><ListStart size={14} /></button>
            )}
            {i !== p.index && (
              <button className="q-x" title="Remove" onClick={(e) => { e.stopPropagation(); p.removeFromQueue(i); }}><X size={14} /></button>
            )}
          </div>
        ))}
      </div>
      <button className="add-queue" onClick={addFiles}><Plus size={18} /> Add to Queue</button>
    </section>
  );
}

export default function RightPanel() {
  return (
    <aside className="right">
      <NowPlayingCard />
      <QueuePanel />
    </aside>
  );
}
