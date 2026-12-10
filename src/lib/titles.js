// Display helpers for song titles / artists coming from YouTube.

const NOISE = /[\(\[\{][^)\]}]*(official|video|audio|lyrics?|lyrical|visuali[sz]er|hd|hq|4k|8k|remaster(?:ed)?|mv|music video|full song|full video|out now)[^)\]}]*[\)\]\}]/gi;

/** "Song Name (Official Video) [4K]" -> "Song Name" (display only; the real title is untouched). */
export function prettyTitle(t) {
  const s = String(t || '')
    .replace(NOISE, '')
    .replace(/\s*[|\-–—]\s*(official.*|lyrics?.*|full (song|video).*)$/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return s || String(t || '');
}

/** "Artist - Topic" / "ArtistVEVO" -> "Artist" */
export function prettyArtist(a) {
  return String(a || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\s*Official(?: Channel)?$/i, '')
    .trim() || String(a || '');
}

/** Rough kind of a YouTube result: a single song, a long mix / album, or a live stream. */
export function ytKind(t) {
  const d = t.duration || 0;
  if (!d) return 'live';
  if (d > 12 * 60) return 'mix';
  return 'song';
}

export function fmtLong(sec) {
  if (!sec || !isFinite(sec)) return '';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * YouTube thumbnail candidates, best first (the UI falls back down the list on error).
 * big: the 1280x720 picture, then 640x480, then the track's own picture. Small spots (rows) use the 320x180 one: it has no
 * black bars, exists for every video and is a quarter of the download.
 */
export function ytThumbs(track, big = true) {
  const id = track.videoId;
  const out = [];
  if (!id) return track.cover ? [track.cover] : [];
  if (big) {
    out.push(`https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, `https://i.ytimg.com/vi/${id}/sddefault.jpg`);
    if (track.cover) out.push(track.cover);
    out.push(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`);
  } else {
    out.push(`https://i.ytimg.com/vi/${id}/mqdefault.jpg`);
    if (track.cover) out.push(track.cover);
  }
  return [...new Set(out)];
}
