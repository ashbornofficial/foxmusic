import { useRef, useState } from 'react';
import { Puzzle, FileUp, Link as LinkIcon, Trash2, X, ShieldAlert, Play, Sparkles } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { PERMISSIONS, installPlugin, parsePluginText, removePlugin, setEnabled, sha256, usePlugins } from '../lib/plugins';
import { downloadPluginText, runCommand } from '../lib/pluginHost';
import dailyMixes from '../../plugins/examples/daily-mixes.js?raw';
import artistCounter from '../../plugins/examples/artist-counter.js?raw';
import lrclibLyrics from '../../plugins/examples/lrclib-lyrics.js?raw';

const EXAMPLES = [
  { name: 'Daily Mixes', note: 'A Home row of mood mixes', text: dailyMixes },
  { name: 'Artist Counter', note: 'Counts your artists, shows the top three', text: artistCounter },
  { name: 'LRCLIB Lyrics', note: 'A lyrics source (needs internet)', text: lrclibLyrics },
];

const STATE = { off: 'Off', starting: 'Starting…', running: 'Running', error: 'Problem' };

/** Settings card: install, switch on/off and remove plugins. Installing always asks first and lists what the plugin may do. */
export default function PluginsCard() {
  const p = usePlayer();
  const { plugins, commands } = usePlugins();
  const file = useRef(null);
  const [ask, setAsk] = useState(null); // { parsed, sha, old }
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [showEx, setShowEx] = useState(false);

  const review = async (text) => {
    setErr('');
    const parsed = parsePluginText(text);
    if (!parsed.ok) return setErr(parsed.error);
    setAsk({ parsed, sha: await sha256(parsed.code), old: plugins.find((x) => x.id === parsed.manifest.id) || null });
  };
  const pickFile = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) review(await f.text());
  };
  const fromLink = async () => {
    setBusy(true);
    setErr('');
    try { await review(await downloadPluginText(link)); setLink(''); } catch (e) { setErr(e.message || 'Could not download the plugin.'); }
    setBusy(false);
  };
  const confirm = () => {
    const e = installPlugin(ask.parsed, ask.sha);
    if (e) setErr(e);
    else p.notify(`${ask.old ? 'Updated' : 'Installed'} ${ask.parsed.manifest.name}`);
    setAsk(null);
  };

  return (
    <div className="card plg">
      <h3><Puzzle size={16} /> Plugins <small className="beta">beta</small></h3>
      <p className="hint">Plugins add new things to Fox Music: lyrics sources, Home rows, buttons. Each one runs in a locked box and can only do what it asked for, but a plugin is still someone else's code. Only install plugins from people you trust.</p>

      <div className="ctheme-btns">
        <button className="btn sm" onClick={() => file.current && file.current.click()}><FileUp size={14} /> Install from file</button>
        <button className="btn sm" onClick={() => setShowEx(!showEx)}><Sparkles size={14} /> Examples</button>
        <input ref={file} type="file" accept=".js,.json,text/javascript,application/json" hidden onChange={pickFile} />
      </div>
      <div className="conn-field">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="…or paste a link to a plugin (https://…)" aria-label="Plugin link" />
        <button className="btn sm" disabled={busy || !/^https:\/\//i.test(link.trim())} onClick={fromLink}><LinkIcon size={14} /> {busy ? 'Loading…' : 'Install'}</button>
      </div>
      {showEx && (
        <div className="plg-ex">
          {EXAMPLES.map((x) => (
            <button key={x.name} className="plg-ex-item" onClick={() => review(x.text)}><b>{x.name}</b><small>{x.note}</small></button>
          ))}
        </div>
      )}
      {err && <p className="ctheme-msg bad">{err}</p>}

      {plugins.length === 0 && <p className="hint">No plugins yet.</p>}
      {plugins.map((pl) => (
        <div className="plg-item" key={pl.id}>
          <div className="tog-row">
            <button className={'tog' + (pl.enabled ? ' on' : '')} role="switch" aria-checked={pl.enabled} aria-label={'Turn ' + pl.name + ' on or off'} onClick={() => setEnabled(pl.id, !pl.enabled)} />
            <div>
              <b>{pl.name} <small>v{pl.version}</small> <em className={'plg-st ' + pl.status.state}>{STATE[pl.status.state]}</em></b>
              <small>{pl.description || 'No description.'}{pl.author ? ' · ' + pl.author : ''}</small>
            </div>
            <button className="btn sm sq" title="Remove this plugin" aria-label={'Remove ' + pl.name} onClick={() => window.confirm(`Remove ${pl.name}? Its saved notes are deleted too.`) && removePlugin(pl.id)}><Trash2 size={14} /></button>
          </div>
          <p className="plg-perms">{pl.permissions.length ? pl.permissions.map((x) => <span key={x} title={PERMISSIONS[x]}>{x}</span>) : <span>no permissions</span>}{pl.hosts.map((h) => <span key={h} className="net">{h}</span>)}</p>
          {pl.status.error && <p className="ctheme-msg bad">{pl.status.error}</p>}
          {commands.filter((c) => c.pluginId === pl.id).map((c) => (
            <button key={c.id} className="btn sm" onClick={() => runCommand(pl.id, c.id).catch((e) => p.notify(e.message))}><Play size={13} /> {c.label}</button>
          ))}
        </div>
      ))}

      {ask && (
        <div className="slp-bg" onClick={() => setAsk(null)}>
          <div className="slp plg-ask" role="dialog" aria-label="Install plugin" onClick={(e) => e.stopPropagation()}>
            <button className="slp-x" onClick={() => setAsk(null)} aria-label="Close"><X size={18} /></button>
            <div className="slp-head">
              <span className="slp-moon on"><Puzzle size={26} /></span>
              <div>
                <h3>{ask.old ? 'Update' : 'Install'} {ask.parsed.manifest.name}</h3>
                <p>v{ask.parsed.manifest.version}{ask.parsed.manifest.author ? ' · by ' + ask.parsed.manifest.author : ''}{ask.old ? ` (now v${ask.old.version})` : ''}</p>
              </div>
            </div>
            {ask.parsed.manifest.description && <p className="hint">{ask.parsed.manifest.description}</p>}
            <div className="slp-label">This plugin wants to</div>
            <ul className="plg-wants">
              {ask.parsed.manifest.permissions.length === 0 && <li>Nothing special. It cannot use your music, the internet or your files.</li>}
              {ask.parsed.manifest.permissions.map((x) => <li key={x}>{PERMISSIONS[x]}{x === 'network' ? ': ' + ask.parsed.manifest.hosts.join(', ') : ''}</li>)}
            </ul>
            <p className="plg-warn"><ShieldAlert size={15} /> Install only if you trust where this file came from.{ask.sha ? ' Fingerprint: ' + ask.sha.slice(0, 16) : ''}</p>
            <div className="ctheme-btns">
              <button className="btn primary sm" onClick={confirm}>{ask.old ? 'Update' : 'Install'}</button>
              <button className="btn sm" onClick={() => setAsk(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
