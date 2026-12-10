import { asset } from '../lib/assets';
import { initialsOf, useProfile } from '../lib/profile';

/** The profile picture: the app's own image (default), a picked photo, an emoji or initials on a colour. `fallback` is the default image for this place. */
export default function ProfileAvatar({ size = 38, fallback = 'ui/avatar.png', className = '' }) {
  const p = useProfile();
  const a = p.avatar;
  const box = { width: size, height: size };
  if (a.type === 'photo' && a.photo) return <img className={'pf-ava ' + className} style={box} src={a.photo} alt="" draggable={false} />;
  if (a.type === 'emoji' || a.type === 'initials') {
    return (
      <span className={'pf-ava pf-txt ' + className} style={{ ...box, background: a.color, fontSize: Math.round(size * (a.type === 'emoji' ? 0.52 : 0.4)) }} aria-hidden="true">
        {a.type === 'emoji' ? a.emoji : initialsOf(p.name)}
      </span>
    );
  }
  return <img className={'pf-ava ' + className} style={box} src={asset(fallback)} alt="" draggable={false} />;
}
