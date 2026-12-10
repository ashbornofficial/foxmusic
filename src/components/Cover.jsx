import { Music2 } from 'lucide-react';
import { smallCover, useHdCover } from '../lib/cover';

const hash = (s = '') => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

/** Gradient used when a track has no artwork; stable per track. */
export const fallbackGradient = (key) => {
  const h = hash(key);
  const a = h % 360;
  return `linear-gradient(135deg, hsl(${a} 75% 55%), hsl(${(a + 60) % 360} 70% 38%))`;
};

/** Song picture. Small ones use YouTube's 320x180 (no black bars); from ~96 px up the 1280x720 HD picture is used. */
export function Cover({ track, size = 30, className = '' }) {
  const px = typeof size === 'number' ? size : 120;
  const big = px >= 96;
  const hd = useHdCover(track, big);
  const url = big ? hd : smallCover(track);
  const style = { width: size, height: size };
  if (url) style.backgroundImage = `url("${url}")`;
  else style.background = fallbackGradient(track ? track.id : 'x');
  return (
    <span className={'cover ' + className} style={style}>
      {!url && <Music2 size={Math.max(12, px * 0.4)} />}
    </span>
  );
}
