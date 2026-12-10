/*!vm-plugin
{
  "id": "lrclib-lyrics",
  "name": "LRCLIB Lyrics",
  "version": "1.0.0",
  "author": "Fox Music",
  "description": "A lyrics source that asks lrclib.net. A template for your own lyrics plugin.",
  "permissions": ["lyrics", "network"],
  "hosts": ["lrclib.net"]
}
*/
// A lyrics provider returns { synced: [{ t: seconds, text }] } or { plain: [lines] }, or null when it has nothing.
// api.http.fetch() only reaches the websites listed in "hosts" above.
function parse(lrc) {
  const out = [];
  for (const raw of lrc.split('\n')) {
    const m = /^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/.exec(raw);
    if (m) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text: m[3] });
  }
  return out;
}

api.lyrics.register({
  id: 'lrclib',
  name: 'LRCLIB (plugin)',
  run: async (track) => {
    const q = new URLSearchParams({ track_name: track.title, artist_name: track.artist });
    const r = await api.http.fetch('https://lrclib.net/api/search?' + q);
    if (r.status !== 200) return null;
    const list = JSON.parse(r.body);
    const best = list.find((x) => x.syncedLyrics) || list.find((x) => x.plainLyrics);
    if (!best) return null;
    if (best.syncedLyrics) return { synced: parse(best.syncedLyrics) };
    return { plain: best.plainLyrics.split('\n') };
  },
});
