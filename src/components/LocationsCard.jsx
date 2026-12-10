import { useEffect, useState } from 'react';
import { FolderOpen, FolderPlus, RefreshCw, Trash2, RotateCcw } from 'lucide-react';
import { api } from '../lib/api';
import { usePlayer } from '../store.jsx';
import { isAndroid } from '../lib/platform';

/** Settings -> Library: where downloaded songs go, and the music folders Fox Music remembers and scans again at every start. */
export default function LocationsCard() {
  const p = usePlayer();
  const L = api.locations;
  const [st, setSt] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [missing, setMissing] = useState([]); // library songs whose file is gone

  const load = () => { if (L) L.get().then(setSt).catch(() => {}); };
  useEffect(load, []);
  if (!L) return null;

  const run = async (name, fn) => {
    setBusy(name); setMsg('');
    try { await fn(); } catch (e) { setMsg(String((e && e.message) || e)); }
    setBusy('');
  };
  const changeDownloads = () => run('dl', async () => {
    const r = await L.pickDownloadDir();
    if (r && r.error) setMsg(r.error);
    else if (r && !r.canceled && r.downloadDir !== undefined) setSt(r);
    load();
  });
  const resetDownloads = () => run('dl', async () => { setSt(await L.resetDownloadDir()); load(); });
  const addFolder = () => run('add', async () => {
    const tracks = await L.addFolder();
    if (tracks && tracks.length) p.addTracks(tracks);
    else setMsg('No songs were found in that folder.');
    load();
  });
  const removeFolder = (f) => run('rm', async () => { setSt(await L.removeFolder(f.path || f.uri)); load(); });
  const scan = () => run('scan', async () => {
    const known = p.library.map((t) => t.path).filter(Boolean);
    const r = await L.rescan(known);
    const n = r && r.tracks ? r.tracks.length : 0;
    if (n) p.addTracks(r.tracks, true);
    const gone = p.library.filter((t) => t.path && (r.missing || []).includes(t.path));
    setMissing(gone);
    const bits = [n ? `Found ${n} new song${n > 1 ? 's' : ''}.` : 'No new songs.'];
    if (r && r.offline) bits.push(`${r.offline} folder${r.offline > 1 ? 's are' : ' is'} not connected right now.`);
    if (gone.length) bits.push(`${gone.length} song${gone.length > 1 ? 's are' : ' is'} no longer in ${gone.length > 1 ? 'their' : 'its'} folder.`);
    setMsg(bits.join(' '));
    load();
  });
  const dropMissing = () => { missing.forEach((t) => p.removeTrack(t.id)); setMissing([]); setMsg('Removed from your library.'); };

  const folders = st ? st.folders || [] : [];
  return (
    <div className="card loc-card">
      <h3>Downloads</h3>
      <div className="loc-path">
        <FolderOpen size={16} />
        <span title={st ? st.downloadDir : ''}>{st ? st.downloadDir || 'Music / Fox Music' : '…'}</span>
        {st && st.isDefault && <em>default</em>}
      </div>
      {st && st.unusable && <p className="hint loc-warn">The folder you chose cannot be written to right now (is the drive connected?). The default folder is used until it is back.</p>}
      <div className="row loc-btns">
        <button className="btn sm" disabled={!!busy} onClick={changeDownloads}><FolderOpen size={14} /> Change folder</button>
        {st && !st.isDefault && <button className="btn sm" disabled={!!busy} onClick={resetDownloads}><RotateCcw size={14} /> Use default</button>}
        {!isAndroid && L.openDownloadDir && <button className="btn sm" onClick={() => L.openDownloadDir()}>Open folder</button>}
      </div>
      <p className="hint">{isAndroid ? 'Songs you download are saved in this folder (visible in your music apps and the Files app) and also kept inside Fox Music so they play offline.' : 'Songs you download from YouTube are saved here and added to Library → Downloaded.'}</p>

      <h3 className="loc-h">Music folders</h3>
      {folders.length === 0 && <p className="hint">No folders yet. Add one and Fox Music remembers it: songs you put there later show up on their own the next time the app starts.</p>}
      {folders.map((f) => (
        <div className="loc-folder" key={f.path || f.uri}>
          <FolderOpen size={16} />
          <span title={f.path || f.name}>{f.path || f.name}</span>
          {f.exists === false && <em className="bad">not found</em>}
          <button className="icon-btn" aria-label={'Forget ' + (f.path || f.name)} disabled={!!busy} onClick={() => removeFolder(f)}><Trash2 size={15} /></button>
        </div>
      ))}
      <div className="row loc-btns">
        <button className="btn sm" disabled={!!busy} onClick={addFolder}><FolderPlus size={14} /> {busy === 'add' ? 'Adding…' : 'Add folder'}</button>
        {folders.length > 0 && <button className="btn sm" disabled={!!busy} onClick={scan}><RefreshCw size={14} className={busy === 'scan' ? 'spin' : ''} /> {busy === 'scan' ? 'Scanning…' : 'Scan folders now'}</button>}
      </div>
      {isAndroid && <p className="hint">Songs from a folder are copied into Fox Music so they keep playing even if the file moves. Forgetting a folder does not delete the songs already added.</p>}
      {msg && <p className="hint loc-msg">{msg}</p>}
      {missing.length > 0 && <div className="row loc-btns"><button className="btn sm" onClick={dropMissing}><Trash2 size={14} /> Remove {missing.length} missing song{missing.length > 1 ? 's' : ''}</button></div>}
    </div>
  );
}
