import { useEffect, useMemo, useState } from 'react';
import { Smartphone, Bot, Copy, RefreshCw } from 'lucide-react';
import qrcode from 'qrcode-generator';
import { api } from '../lib/api';
import { usePlayer } from '../store.jsx';

function Qr({ text }) {
  const svg = useMemo(() => {
    try {
      const q = qrcode(0, 'M');
      q.addData(text);
      q.make();
      return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    } catch { return ''; }
  }, [text]);
  return svg ? <div className="rem-qr" role="img" aria-label="QR code of the remote link" dangerouslySetInnerHTML={{ __html: svg }} /> : null;
}

/** Settings card (desktop): phone remote, HTTP API and MCP server for AI assistants. */
export default function RemoteCard() {
  const p = usePlayer();
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.remote.status().then(setS).catch(() => {}); }, []);
  if (!s) return null;

  const set = async (patch) => {
    const r = await api.remote.set(patch);
    setS(r);
    setErr(r.error || '');
  };
  const copy = async (text, what) => {
    try { await navigator.clipboard.writeText(text); p.notify(what + ' copied'); } catch { p.notify('Could not copy'); }
  };
  const mcpJson = s.mcp.on ? JSON.stringify({ mcpServers: { 'vanilla-music': { type: 'http', url: s.mcp.url } } }, null, 2) : '';

  return (
    <div className="card rem">
      <h3><Smartphone size={16} /> Remote &amp; AI</h3>

      <div className="conn-block">
        <div className="tog-row">
          <button className={'tog' + (s.jam.on ? ' on' : '')} role="switch" aria-checked={s.jam.on} aria-label="Phone remote" onClick={() => set({ jam: !s.jam.on })} />
          <div><b>Phone remote</b><small>Control Fox Music from your phone's browser, on the same Wi-Fi. Also gives you a small HTTP API.</small></div>
        </div>
        {s.jam.on && (
          <>
            <Qr text={s.jam.url} />
            <div className="conn-field"><input readOnly value={s.jam.url} aria-label="Remote link" onFocus={(e) => e.target.select()} /><button className="btn sm" onClick={() => copy(s.jam.url, 'Link')}><Copy size={14} /> Copy</button></div>
            <div className="row"><span className="hint">Scan with your phone camera. The link has a secret key, so only people who have it can control the player.</span><button className="btn sm" onClick={() => set({ regenKey: true })}><RefreshCw size={14} /> New key</button></div>
            {!s.jam.onLan && <p className="ctheme-msg bad">No home network was found, so the remote only works on this computer.</p>}
            <p className="hint">Windows may ask to allow Fox Music through the firewall: choose "Private networks". HTTP API: send <code>POST /api/next</code> (also play, pause, toggle, prev, seek, volume, shuffle, repeat) with the header <code>X-Key</code>; read <code>GET /api/state</code>.</p>
          </>
        )}
      </div>

      <div className="conn-block">
        <div className="tog-row">
          <button className={'tog' + (s.mcp.on ? ' on' : '')} role="switch" aria-checked={s.mcp.on} aria-label="MCP server" onClick={() => set({ mcp: !s.mcp.on })} />
          <div><b><Bot size={14} /> MCP server (for AI assistants)</b><small>Lets an AI assistant like Claude play songs, search and manage the queue. Works on this computer only.</small></div>
        </div>
        {s.mcp.on && (
          <>
            <div className="conn-field"><input readOnly value={s.mcp.url} aria-label="MCP server address" onFocus={(e) => e.target.select()} /><button className="btn sm" onClick={() => copy(s.mcp.url, 'Address')}><Copy size={14} /> Copy</button></div>
            <div className="row"><span className="hint">Add this to your AI app's MCP settings:</span><button className="btn sm" onClick={() => copy(mcpJson, 'Settings')}><Copy size={14} /> Copy settings</button></div>
            <p className="hint">There is no password: any program on this computer can control the player while this is on. Web pages cannot. Turn it off when you do not use it.</p>
          </>
        )}
      </div>
      {err && <p className="ctheme-msg bad">{err}</p>}
    </div>
  );
}
