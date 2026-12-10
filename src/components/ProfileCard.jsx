import { useRef, useState } from 'react';
import { Crown, ImagePlus, RotateCcw } from 'lucide-react';
import { AVATAR_COLORS, AVATAR_EMOJIS, PROFILE_DEFAULTS, photoFromFile, resetProfile, setProfile, useProfile } from '../lib/profile';
import ProfileAvatar from './ProfileAvatar.jsx';

/** Settings -> Look: the name, the line under it and the picture shown at the top right (and the logo slot on the phone). */
export default function ProfileCard() {
  const p = useProfile();
  const file = useRef(null);
  const [err, setErr] = useState('');
  const a = p.avatar;
  const isDefault = p.name === PROFILE_DEFAULTS.name && p.line === PROFILE_DEFAULTS.line && p.star === PROFILE_DEFAULTS.star && a.type === 'default';

  const pick = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setErr('');
    try { setProfile({ avatar: { type: 'photo', photo: await photoFromFile(f) } }); } catch (x) { setErr(String(x.message || x)); }
  };

  const TYPES = [['default', 'Default'], ['photo', 'Photo'], ['emoji', 'Emoji'], ['initials', 'Initials']];

  return (
    <div className="card profile-card">
      <div>
        <h2>Profile</h2>
        <p className="sub">The name and picture at the top right. Only you see them; nothing is uploaded.</p>
      </div>

      <div className="pf-preview">
        <ProfileAvatar size={52} />
        <span className="pf-who">
          <b>{p.name.trim() || ' '}</b>
          {p.line.trim() ? <small>{p.star && <Crown size={12} fill="currentColor" />} {p.line}</small> : null}
        </span>
      </div>

      <div className="pf-fields">
        <label>
          <span>Name</span>
          <input type="text" value={p.name} maxLength={24} placeholder={PROFILE_DEFAULTS.name} onChange={(e) => setProfile({ name: e.target.value })} />
        </label>
        <label>
          <span>Line under the name</span>
          <input type="text" value={p.line} maxLength={28} placeholder="Leave empty to hide" onChange={(e) => setProfile({ line: e.target.value })} />
        </label>
      </div>

      <div className="tog-row">
        <button className={'tog' + (p.star ? ' on' : '')} role="switch" aria-checked={p.star} aria-label="Show the crown" onClick={() => setProfile({ star: !p.star })} />
        <div><b>Show the crown</b><small>The small crown icon before the line.</small></div>
      </div>

      <div>
        <label className="t">Picture</label>
        <div className="mode-seg" role="tablist" aria-label="Picture type">
          {TYPES.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={a.type === id} className={a.type === id ? 'on' : ''}
              onClick={() => (id === 'photo' && !a.photo ? file.current && file.current.click() : setProfile({ avatar: { type: id } }))}>{label}</button>
          ))}
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={pick} />

        {a.type === 'photo' && (
          <div className="pf-row">
            <button className="btn sm" onClick={() => file.current && file.current.click()}><ImagePlus size={14} /> Choose another photo</button>
          </div>
        )}
        {a.type === 'emoji' && (
          <div className="pf-row pf-emojis">
            {AVATAR_EMOJIS.map((e) => <button key={e} className={a.emoji === e ? 'on' : ''} aria-label={'Use ' + e} onClick={() => setProfile({ avatar: { emoji: e } })}>{e}</button>)}
            <input type="text" value={a.emoji} maxLength={4} aria-label="Any emoji" onChange={(e) => setProfile({ avatar: { emoji: e.target.value || '🎧' } })} />
          </div>
        )}
        {(a.type === 'emoji' || a.type === 'initials') && (
          <div className="pf-row pf-colors" role="group" aria-label="Background colour">
            {AVATAR_COLORS.map((c) => <button key={c} className={a.color === c ? 'on' : ''} style={{ background: c }} aria-label={'Colour ' + c} onClick={() => setProfile({ avatar: { color: c } })} />)}
          </div>
        )}
        {err && <p className="pf-err">{err}</p>}
      </div>

      <div className="pf-row">
        <button className="btn sm" disabled={isDefault} onClick={() => { setErr(''); resetProfile(); }}><RotateCcw size={14} /> Back to default</button>
      </div>
    </div>
  );
}
