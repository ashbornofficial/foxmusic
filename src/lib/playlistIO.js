// Playlist files (.json) - save a playlist to share or back up, and read one back in.
// { app: 'vanilla-music', version: 1, name, folder, tracks: [{ id, kind, videoId, title, artist, album, duration, cover, path, src }] }

const MAX_TRACKS = 5000;
const str = (v, n = 300) => (typeof v === 'string' ? v.slice(0, n) : '');

const slim = (t) => ({
  id: t.id,
  kind: t.kind,
  videoId: t.videoId,
  title: t.title,
  artist: t.artist,
  album: t.album,
  duration: t.duration,
  cover: typeof t.cover === 'string' && /^https?:/.test(t.cover) ? t.cover : null, // inline / blob images are not saved
  path: t.path,
  src: t.kind === 'local' && typeof t.src === 'string' && !t.src.startsWith('blob:') ? t.src : undefined,
});

/** The JSON text of a playlist. */
export function playlistToJson(pl, tracks) {
  return JSON.stringify({ app: 'vanilla-music', version: 1, name: pl.name, folder: pl.folder || '', tracks: tracks.map(slim) }, null, 2);
}

/** Saves text as a file (desktop / browser download). */
export function saveTextFile(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Reads a playlist file. Returns { ok, name, folder, tracks } or { ok: false, error }. Unusable songs are skipped. */
export function parsePlaylist(text) {
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not a playlist (not valid JSON).' };
  }
  if (!j || typeof j !== 'object' || !Array.isArray(j.tracks)) return { ok: false, error: 'This file has no songs in it.' };
  const tracks = [];
  for (const t of j.tracks.slice(0, MAX_TRACKS)) {
    if (!t || typeof t !== 'object' || !str(t.title)) continue;
    if (t.kind === 'yt' && /^[\w-]{6,20}$/.test(str(t.videoId, 20))) {
      tracks.push({ id: 'y_' + t.videoId, kind: 'yt', videoId: t.videoId, title: str(t.title), artist: str(t.artist, 120) || 'YouTube', album: str(t.album, 120) || 'YouTube', duration: Number(t.duration) || 0, cover: /^https?:/.test(str(t.cover, 500)) ? t.cover : `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg` });
    } else if (t.kind === 'local' && str(t.id)) {
      // Only the id is kept: a file path from someone else's playlist is never trusted. The app links the song only if
      // the same song (same id) is already in this library (see importPlaylist in store.jsx).
      tracks.push({ id: str(t.id), kind: 'local', title: str(t.title), artist: str(t.artist, 120) || 'Unknown Artist', album: str(t.album, 120) || 'Unknown Album', duration: Number(t.duration) || 0, cover: null });
    }
  }
  if (!tracks.length) return { ok: false, error: 'No songs in this file can be played here.' };
  return { ok: true, name: str(j.name, 80).trim() || 'Imported playlist', folder: str(j.folder, 60).trim(), tracks, skipped: j.tracks.length - tracks.length };
}
