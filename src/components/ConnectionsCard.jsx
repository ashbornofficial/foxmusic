import { useState } from 'react';
import { Link2, Check, Loader2 } from 'lucide-react';
import { api } from '../lib/api';
import { checkToken, pendingCount, setScrobble, useScrobble } from '../lib/scrobble';
import { discordAvailable, setDiscord, useDiscord, useDiscordInfo } from '../lib/discord';

const discordNote = (i) => {
  if (i.status === 'connected') return i.user ? `Connected to Discord as ${i.user}. Your profile shows what you play.` : 'Connected to Discord. Your profile shows what you play.';
  if (i.status === 'noid') return 'Discord status is not set up in this build.';
  if (i.status === 'badid') return 'Discord did not accept this app. Update Fox Music and try again.';
  return 'Looking for Discord… Open the Discord app on this computer and it connects by itself.';
};

/** Settings card: send your listening to ListenBrainz and show it in Discord. */
export default function ConnectionsCard() {
  const sc = useScrobble();
  const dc = useDiscord();
  const di = useDiscordInfo();
  const [token, setToken] = useState(sc.token);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const connect = async () => {
    setBusy(true);
    setMsg('');
    const r = await checkToken(token);
    setBusy(false);
    if (r.ok) { setScrobble({ token: token.trim(), user: r.user, on: true }); setMsg(''); }
    else setMsg(r.error);
  };
  const disconnect = () => { setScrobble({ token: '', user: '', on: false }); setToken(''); setMsg(''); };

  return (
    <div className="card conn">
      <h3><Link2 size={16} /> Connections</h3>

      <div className="conn-block">
        <div className="tog-row">
          <button className={'tog' + (sc.on && sc.token ? ' on' : '')} role="switch" aria-checked={sc.on && !!sc.token} aria-label="Send my listening to ListenBrainz" disabled={!sc.token} onClick={() => setScrobble({ on: !sc.on })} />
          <div><b>ListenBrainz</b><small>{sc.token ? `Connected${sc.user ? ' as ' + sc.user : ''}. Songs you really listen to are sent there.` : 'Free and open. Keeps your listening history online.'}</small></div>
        </div>
        {sc.token ? (
          <div className="row"><span className="hint">{pendingCount() ? `${pendingCount()} listens waiting to be sent` : 'Nothing waiting'}</span><button className="btn sm" onClick={disconnect}>Disconnect</button></div>
        ) : (
          <>
            <div className="conn-field">
              <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste your user token" aria-label="ListenBrainz user token" autoComplete="off" />
              <button className="btn primary sm" disabled={busy || token.trim().length < 8} onClick={connect}>{busy ? <Loader2 size={14} className="spin" /> : <Check size={14} />} Connect</button>
            </div>
            <p className="hint">Get the token at listenbrainz.org → Settings → "User token". It stays on this device and goes only to ListenBrainz. <button className="link" onClick={() => api.openExternal('https://listenbrainz.org/settings/')}>Open the page</button></p>
            {msg && <p className="ctheme-msg bad">{msg}</p>}
          </>
        )}
      </div>

      {discordAvailable() && (
        <div className="conn-block">
          <div className="tog-row">
            <button className={'tog' + (dc.on ? ' on' : '')} role="switch" aria-checked={dc.on} aria-label="Show what I play in Discord" onClick={() => setDiscord({ on: !dc.on })} />
            <div><b>Discord status</b><small>Shows "Listening to Fox Music" and the song on your Discord profile. Nothing to set up: just keep Discord open on this computer.</small></div>
          </div>
          {dc.on && <p className={'hint' + (di.status === 'connected' ? ' ok' : '')} role="status">{discordNote(di)}</p>}
        </div>
      )}
    </div>
  );
}
