// "Wrong version?" fixes: for a YouTube song the user chose a different video to play instead (live, cover, remix ...).
// Remembered on this device by track id: { [trackId]: { videoId, duration } }.
const KEY = 'vm-streampick-v1';
const MAX = 300;

let picks = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && typeof s === 'object') return s;
  } catch { /* none yet */ }
  return {};
})();

export const getPick = (id) => picks[id] || null;

/** Remember `pick` ({ videoId, duration }) for a song, or forget it with null. */
export function setPick(id, pick) {
  if (pick) {
    delete picks[id]; // newest goes last
    picks[id] = pick;
    const keys = Object.keys(picks);
    if (keys.length > MAX) delete picks[keys[0]];
  } else delete picks[id];
  try { localStorage.setItem(KEY, JSON.stringify(picks)); } catch { /* private mode */ }
}
