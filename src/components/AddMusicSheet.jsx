import { useEffect, useState } from 'react';
import { FolderPlus, Music, X } from 'lucide-react';
import { api } from '../lib/api';
import { usePlayer } from '../store.jsx';
import { useImport } from '../lib/addMusic';

/** Android: one clear place to add music. A whole folder at once (remembered, scanned again at every start) or single songs, with progress and Cancel. */
export default function AddMusicSheet() {
  const p = usePlayer();
  const imp = useImport();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const on = () => { setMsg(''); setOpen(true); };
    window.addEventListener('fox-add-music', on);
    return () => window.removeEventListener('fox-add-music', on);
  }, []);
  if (!open) return null;

  const folder = async () => {
    setMsg('');
    const tracks = await (api.locations ? api.locations.addFolder() : api.files.pickFolder());
    if (tracks && tracks.length) { p.addTracks(tracks); setOpen(false); }
    else setMsg('No songs were found in that folder.');
  };
  const songs = async () => {
    setMsg('');
    const tracks = await api.files.pick();
    if (tracks && tracks.length) { p.addTracks(tracks); setOpen(false); }
  };
  const pct = imp.total ? Math.round((imp.done / imp.total) * 100) : 0;

  return (
    <div className="am-bg" onClick={() => !imp.busy && setOpen(false)}>
      <div className="am-sheet" role="dialog" aria-label="Add your music" onClick={(e) => e.stopPropagation()}>
        <div className="am-head">
          <h3>Add your music</h3>
          {!imp.busy && <button className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}><X size={20} /></button>}
        </div>
        {imp.busy ? (
          <div className="am-prog">
            <b>Importing {imp.done} / {imp.total || '…'}</b>
            <div className="am-bar"><i style={{ width: pct + '%' }} /></div>
            <small>You can leave this screen: the songs keep coming in.</small>
            <button className="btn" onClick={() => api.files.cancelImport && api.files.cancelImport()}>Stop importing</button>
          </div>
        ) : (
          <>
            <button className="am-opt" onClick={folder}>
              <FolderPlus size={24} />
              <span><b>Pick a folder</b><small>Adds every song inside, subfolders too. Fox Music remembers the folder and picks up new songs next time.</small></span>
            </button>
            <button className="am-opt" onClick={songs}>
              <Music size={24} />
              <span><b>Pick songs</b><small>Choose single songs. Touch and hold a song, then tap more to select many.</small></span>
            </button>
            {msg && <p className="am-msg">{msg}</p>}
            <p className="hint">Songs are copied into Fox Music, so they keep playing even if you move or delete the originals.</p>
          </>
        )}
      </div>
    </div>
  );
}
