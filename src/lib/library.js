// Helpers for the Library, Playlists and Downloads pages.

/** A song saved by the app's own download (or found in its download folder): not a file the user added from elsewhere. */
export const isDownloaded = (t) => !!t && t.kind === 'local' && !!(t.dl || t.album === 'Downloads' || /[\\/](Fox|Vanilla) Music[\\/]/i.test(t.path || ''));

/** A song the user added from their own folders (not a download). */
export const isOwnFile = (t) => !!t && t.kind === 'local' && !isDownloaded(t);

/** YouTube video ids of the songs that were downloaded, so a playlist can show which of its songs are already saved. */
export const downloadedVideoIds = (library) => new Set(library.filter((t) => isDownloaded(t) && t.ytId).map((t) => t.ytId));

export const totalSeconds = (tracks) => tracks.reduce((n, t) => n + (Number(t.duration) > 0 ? Number(t.duration) : 0), 0);

/** 5025 -> "1 h 24 m", 600 -> "10 min", 0 -> "". */
export function fmtTotal(sec) {
  const m = Math.round(sec / 60);
  if (!m) return '';
  if (m < 60) return m + ' min';
  const h = Math.floor(m / 60);
  return h + ' h' + (m % 60 ? ' ' + (m % 60) + ' m' : '');
}

export const countText = (n, one = 'song', many = 'songs') => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const byText = (key) => (a, b) => String(a[key] || '').localeCompare(String(b[key] || ''), undefined, { sensitivity: 'base' });

export const SORTS = [
  { id: 'added', label: 'Recently added' },
  { id: 'title', label: 'Title A-Z' },
  { id: 'artist', label: 'Artist A-Z' },
  { id: 'duration', label: 'Longest first' },
];

/** A sorted copy of `tracks`. 'added' puts the newest first; songs saved before dates were kept follow their order in the library. */
export function sortTracks(tracks, id) {
  const list = tracks.map((t, i) => ({ t, i }));
  if (id === 'title') list.sort((a, b) => byText('title')(a.t, b.t));
  else if (id === 'artist') list.sort((a, b) => byText('artist')(a.t, b.t) || byText('title')(a.t, b.t));
  else if (id === 'duration') list.sort((a, b) => (b.t.duration || 0) - (a.t.duration || 0));
  else list.sort((a, b) => (b.t.added || 0) - (a.t.added || 0) || b.i - a.i);
  return list.map((x) => x.t);
}

/** Songs whose title, artist or album contain every word of `q`. */
export function filterTracks(tracks, q) {
  const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return tracks;
  return tracks.filter((t) => {
    const hay = `${t.title || ''} ${t.artist || ''} ${t.album || ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// the playlist page can be asked to open one playlist (from the sidebar) before it is on screen
let wanted = '';
export const askToOpenPlaylist = (id) => { wanted = id || ''; window.dispatchEvent(new CustomEvent('vm-open-playlist', { detail: wanted })); };
export const takeWantedPlaylist = () => { const w = wanted; wanted = ''; return w; };
