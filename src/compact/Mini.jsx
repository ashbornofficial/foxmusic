import { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, Volume2, VolumeX, X, Maximize2, Pin, PinOff, Music2, Heart } from 'lucide-react';
import { api } from '../lib/api';
import { fmt } from '../lib/format';
import { prettyTitle, prettyArtist } from '../lib/titles';
import { useHdCover } from '../lib/cover';

const idle = { track: null, playing: false, time: 0, duration: 0, volume: 0.8, loading: false, liked: false };

/** Small always-on-top player window (Windows / macOS): cover, title, seek bar and the basic controls. */
export default function Mini() {
  const [st, setSt] = useState(idle);
  const [pinned, setPinned] = useState(true);
  const drag = useRef(null);
  const down = (e) => {
    if (e.button !== 0 || e.target.closest('button, input')) return;
    drag.current = { dx: e.screenX - window.screenX, dy: e.screenY - window.screenY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    if (drag.current) api.compact.moveTo(e.screenX - drag.current.dx, e.screenY - drag.current.dy);
  };
  const up = () => { drag.current = null; };

  useEffect(() => api.player.onState((s) => setSt((p) => ({ ...p, ...s }))), []);
  useEffect(() => {
    api.player.sendCommand({ cmd: 'resync' });
  }, []);

  const cmd = (cmd, value) => api.player.sendCommand({ cmd, value });
  const pct = st.duration ? Math.min(100, (st.time / st.duration) * 100) : 0;
  const t = st.track;
  const hd = useHdCover(t); // the main window sends the HD picture when it already knows it; this also checks it here
  const togglePin = () => {
    api.compact.pin(!pinned);
    setPinned(!pinned);
  };

  return (
    <div className="mini" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="mini-bg" style={hd ? { backgroundImage: `url("${hd}")` } : undefined} />
      <div className="mini-tools">
        <button title={pinned ? 'Unpin from top' : 'Keep on top'} onClick={togglePin}>{pinned ? <Pin size={14} /> : <PinOff size={14} />}</button>
        <button title="Back to the full player" onClick={() => api.compact.close()}><Maximize2 size={14} /></button>
        <button title="Close" className="x" onClick={() => api.compact.close()}><X size={15} /></button>
      </div>
      <div className="mini-row">
        <div className="mini-cover" style={hd ? { backgroundImage: `url("${hd}")` } : undefined}>
          {!hd && <Music2 size={30} />}
        </div>
        <div className="mini-body">
          <div className="mini-meta">
            <b title={t ? t.title : ''}>{t ? prettyTitle(t.title) : 'Nothing playing'}</b>
            <span>{st.loading ? 'Loading…' : t ? prettyArtist(t.artist) : 'Pick a song in the player'}</span>
          </div>
          <div className="mini-seek">
            <span className="tm">{fmt(st.time)}</span>
            <input
              type="range"
              min="0"
              max={st.duration || 0}
              step="0.1"
              value={Math.min(st.time, st.duration || 0)}
              onChange={(e) => cmd('seek', parseFloat(e.target.value))}
              style={{ '--v': pct + '%' }}
              aria-label="Seek"
            />
            <span className="tm">{fmt(st.duration)}</span>
          </div>
          <div className="mini-ctl">
            <button onClick={() => cmd('prev')} title="Previous"><SkipBack size={19} fill="currentColor" /></button>
            <button className="mini-play" onClick={() => cmd('toggle')} title={st.playing ? 'Pause' : 'Play'}>
              {st.playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
            </button>
            <button onClick={() => cmd('next')} title="Next"><SkipForward size={19} fill="currentColor" /></button>
            <span className="grow" />
            <button onClick={() => cmd('volume', st.volume > 0 ? 0 : 0.8)} title="Mute">{st.volume > 0 ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
            <input className="vol" type="range" min="0" max="1" step="0.01" value={st.volume} onChange={(e) => cmd('volume', parseFloat(e.target.value))} style={{ '--v': st.volume * 100 + '%' }} aria-label="Volume" />
          </div>
        </div>
      </div>
    </div>
  );
}
