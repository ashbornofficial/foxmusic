import { useRef, useState } from 'react';
import { Archive, Download, Upload } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { inspectBackup, restoreBackup, saveBackup } from '../lib/backup';

/** Settings card: one file with your library, playlists, liked songs and settings - save it, or put it back (also on a new laptop). */
export default function BackupCard() {
  const p = usePlayer();
  const file = useRef(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setMsg('');
    try {
      const r = await saveBackup();
      p.notify(`Backup saved (${r.songs} songs)`);
    } catch (e) { setMsg('Could not make the backup: ' + e.message); }
    setBusy(false);
  };

  const pick = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setMsg('');
    const info = inspectBackup(await f.text());
    if (!info.ok) return setMsg(info.error);
    const when = info.createdAt ? ' from ' + new Date(info.createdAt).toLocaleString() : '';
    const ok = window.confirm(`Restore this backup${when}?\n\n${info.songs} songs, ${info.playlists} playlists, ${info.settings} settings.\n\nThis REPLACES your current library, playlists and settings. Only restore a file you made yourself.`);
    if (!ok) return;
    setBusy(true);
    try { await restoreBackup(info); } catch (err) { setMsg('Could not restore: ' + err.message); setBusy(false); }
  };

  return (
    <div className="card">
      <h3><Archive size={16} /> Backup &amp; restore</h3>
      <p className="hint">Saves your library, playlists, liked songs, stats and settings in one file. Songs that are files on this computer are saved as links, so the files must still be there (copy your music folder too when you move to a new laptop). Plugins and the ListenBrainz token are not included.</p>
      <div className="ctheme-btns">
        <button className="btn sm" disabled={busy} onClick={save}><Download size={14} /> Save backup file</button>
        <button className="btn sm" disabled={busy} onClick={() => file.current && file.current.click()}><Upload size={14} /> Restore from file</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={pick} />
      </div>
      {msg && <p className="ctheme-msg bad">{msg}</p>}
    </div>
  );
}
