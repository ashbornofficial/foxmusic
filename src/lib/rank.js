// Ranks YouTube search results so a real song by the artist you typed comes first, and reactions, shorts, loops and parodies
// come last. The Windows app does the same in electron/youtube.js (keep the two in step); this copy is used for the phone, where
// the search itself runs in the Android part of the app.

const KEEP = 20;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').trim();
// words people add to a search that songs do not carry in their titles: they say nothing about which song is meant
const FILLER = new Set(['song', 'songs', 'video', 'videos', 'audio', 'mp3', 'full', 'new', 'latest', 'best', 'top', 'hd', 'download', 'official', 'music', 'by']);

// [pattern, penalty, a word in the search that makes this kind of result wanted]
const JUNK = [
  [/\b(reaction|reacts?|reacting|reviews?)\b/, 5, /react|review/],
  [/\bshorts?\b|#shorts/, 6, /short/],
  [/\b(parody|spoof|satire|roast)\b/, 4, /parody|spoof|satire|roast/],
  [/\bkaraoke\b/, 4, /karaoke/],
  [/\b(tutorial|lesson|how to|learn to|chords?|guitar cover)\b/, 4, /tutorial|lesson|how|learn|chord/],
  [/\b(status|whatsapp)\b/, 3, /status|whatsapp/],
  [/\b(slowed|reverb|sped up|speed up|nightcore|8d|bass boosted|bass boost|daycore)\b/, 3, /slow|reverb|sped|speed|nightcore|8d|bass|daycore/],
  [/\b(trailer|teaser|promo|behind the scenes|making of|bts)\b/, 3, /trailer|teaser|promo|making|bts/],
  [/\b(\d+\s*hours?|1 hr|nonstop|non stop|loop|jukebox|mashup|back to back|playlist)\b/, 2.5, /hour|hr|nonstop|non stop|loop|jukebox|mashup|back to back|playlist/],
  [/\b(cover|covered by)\b/, 2.2, /cover/],
  [/\binstrumental\b/, 2, /instrumental/],
  [/\b(live|concert|performance|performs)\b/, 1.4, /live|concert|perform/],
  [/\bremix\b/, 1.4, /remix/],
  [/\b(dance mix|club mix|extended mix|film version)\b/, 1.2, /mix|film|version|extended|club|dance/],
];

/** How good a match is this result for what was typed? Higher is better. `idx` is the position it came in (0 = first). */
function score(c, qn, tokens, idx, n) {
  const title = norm(c.title);
  const chan = norm(c.channel);
  const hay = title + ' ' + chan;
  let s = 0;

  // 1. does it contain what was asked for (the words that matter, in the title or the channel name)
  const real = tokens.filter((t) => !FILLER.has(t));
  if (real.length) {
    const hit = real.filter((t) => hay.includes(t)).length;
    s += (hit / real.length) * 6;
    if (hit === real.length) s += 1.5;
    const phrase = real.join(' ');
    if (real.length > 1 && (title.includes(phrase) || (chan + ' ' + title).includes(phrase))) s += 1.5;
    if (real.some((t) => chan.includes(t))) s += 1; // the channel is the artist that was asked for
  } else {
    s += 3;
  }

  // 2. what kind of video: a song of normal length beats shorts, loops and hour-long mixes
  const d = c.duration || 0;
  // some searches are for long things on purpose: moods and genres (lofi, study, sleep...), radio, mixes, albums, podcasts
  const wantsLong = /hour|hr|mix|album|full|podcast|jukebox|live|stream|radio|playlist|lofi|lo fi|study|sleep|relax|chill|ambient|meditat|focus|rain|noise|calm|workout|gym|party|asmr|nonstop|non stop/.test(qn);
  if (d === 0) s -= wantsLong ? 0 : 3; // a live stream
  else if (d <= 60) s -= 5;
  else if (d < 120) s -= 1;
  else if (d <= 420) s += 1.2;
  else if (d <= 600) s += 0.2;
  else if (d <= 900) s -= wantsLong ? 0 : 1;
  else s -= wantsLong ? 0 : 2.5;

  // 3. things that are usually not the song itself, unless the search asked for them
  const raw = String(c.title || '').toLowerCase();
  for (const [re, pen, wanted] of JUNK) if (re.test(raw) && !wanted.test(qn)) s -= pen;

  // 4. signs that this is the original: auto-generated "Topic" channels, artist / verified badges, VEVO, "official audio"
  if (/\s-\s*topic$/i.test(c.channel || '')) s += 2.2;
  if (c.artist) s += 2;
  else if (c.verified) s += 1;
  if (/vevo$/i.test(c.channel || '')) s += 0.3;
  if (/official\s*(audio|video|music video|lyric)/i.test(c.title || '')) s += 0.2;

  // 5. the version most people play: 1,000 views counts for nothing, a hundred million for nearly everything
  if (c.views > 0) s += Math.max(0, Math.min(1, (Math.log10(c.views + 1) - 3) / 5.5)) * 4;

  // 6. the order the search gave is a good hint too
  s += 1.2 * (1 - idx / Math.max(1, n));
  return s;
}

/** Best first (at most 20). `get` turns an item into { id, title, channel, duration, views, verified, artist }. */
export function rankBy(list, query, get = (x) => x) {
  const qn = norm(query);
  const tokens = qn.split(' ').filter(Boolean);
  const seen = new Set();
  const rows = [];
  list.forEach((item, i) => {
    const c = get(item);
    if (!c || (c.id && seen.has(c.id))) return;
    if (c.id) seen.add(c.id);
    rows.push({ item, i, s: score(c, qn, tokens, i, list.length) });
  });
  rows.sort((a, b) => b.s - a.s || a.i - b.i);
  return rows.slice(0, KEEP).map((r) => r.item);
}

/** App tracks ({ videoId, title, artist, duration, views?, verified? }) from a search, best first. */
export const rankTracks = (tracks, query) => rankBy(tracks, query, (t) => ({
  id: t.videoId || t.id,
  title: t.title,
  channel: t.artist === 'YouTube' ? '' : t.artist,
  duration: t.duration,
  views: Number(t.views) > 0 ? Number(t.views) : 0,
  verified: !!t.verified,
  artist: false,
}));
