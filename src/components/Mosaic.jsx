import { ListMusic } from 'lucide-react';
import { Cover, fallbackGradient } from './Cover.jsx';

/** Cover of a playlist: four song covers in a 2 x 2 grid (one big cover for 1 to 3 songs, a coloured tile when it is empty). */
export default function Mosaic({ tracks, size = 120, seed = 'x', className = '' }) {
  const withArt = tracks.filter((t) => t && (t.cover || t.videoId));
  const px = typeof size === 'number' ? size : 120;
  if (!withArt.length) {
    return (
      <span className={'mosaic empty ' + className} style={{ width: size, height: size, background: fallbackGradient(seed) }}>
        <ListMusic size={Math.round(px * 0.38)} />
      </span>
    );
  }
  if (withArt.length < 4) {
    return (
      <span className={'mosaic ' + className} style={{ width: size, height: size }}>
        <Cover track={withArt[0]} size={px} />
      </span>
    );
  }
  const half = Math.round(px / 2);
  return (
    <span className={'mosaic four ' + className} style={{ width: size, height: size }}>
      {withArt.slice(0, 4).map((t) => <Cover key={t.id} track={t} size={half} />)}
    </span>
  );
}
