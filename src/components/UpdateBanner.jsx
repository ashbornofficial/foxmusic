import { useEffect, useState } from 'react';
import { ArrowUpCircle, Download, RefreshCw } from 'lucide-react';
import { api } from '../lib/api';
import { CURRENT, checkForUpdate, downloadLink, skipVersion } from '../lib/updates';

/** A small card that offers a newer version. It looks a few seconds after the app opens, at most one real look-up a day. */
export default function UpdateBanner() {
  const [info, setInfo] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    const look = async () => {
      const r = await checkForUpdate();
      if (alive && r.status === 'new') { setInfo(r.info); setOpen(true); }
    };
    const first = setTimeout(look, 5000);
    const onFound = (e) => { if (e.detail && e.detail.info) { setInfo(e.detail.info); setOpen(true); } };
    window.addEventListener('vm-update-found', onFound);
    return () => { alive = false; clearTimeout(first); window.removeEventListener('vm-update-found', onFound); };
  }, []);

  if (!info || !open) return null;
  return (
    <aside className="upd" role="dialog" aria-label="Update available">
      <div className="upd-head">
        <span className="upd-ico"><ArrowUpCircle size={22} /></span>
        <div>
          <b>Update available</b>
          <small>Fox Music {info.version} is ready. You have {CURRENT}.</small>
        </div>
      </div>
      {info.notes.length > 0 && (
        <ul className="upd-notes">{info.notes.slice(0, 3).map((n, i) => <li key={i}>{n}</li>)}</ul>
      )}
      <div className="upd-acts">
        <button className="upd-go" onClick={() => { api.openExternal(downloadLink(info)); setOpen(false); }}><Download size={16} /> Download update</button>
        <button className="upd-later" onClick={() => setOpen(false)}>Later</button>
        <button className="upd-skip" onClick={() => { skipVersion(info.version); setOpen(false); }}>Skip this version</button>
      </div>
    </aside>
  );
}

/** "Check for updates" button with a one-line answer, for the About page. */
export function UpdateCheck() {
  const [state, setState] = useState({ busy: false, text: '' });
  const run = async () => {
    setState({ busy: true, text: 'Checking…' });
    const r = await checkForUpdate({ manual: true });
    if (r.status === 'new') {
      window.dispatchEvent(new CustomEvent('vm-update-found', { detail: { info: r.info } }));
      setState({ busy: false, text: 'Version ' + r.info.version + ' is available.' });
    } else if (r.status === 'latest') setState({ busy: false, text: 'You have the latest version (' + CURRENT + ').' });
    else setState({ busy: false, text: 'Could not check. Please check your internet connection.' });
  };
  return (
    <div className="ab-upd">
      <button className="dv-btn" onClick={run} disabled={state.busy}><RefreshCw size={16} className={state.busy ? 'spin' : ''} /> Check for updates</button>
      {state.text && <span role="status">{state.text}</span>}
    </div>
  );
}
