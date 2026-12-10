// Fast YouTube search for the desktop: the same request the youtube.com search page makes in a browser, instead of starting
// yt-dlp for every search (yt-dlp: ~5 s; this: ~1 s). main.js falls back to yt-dlp whenever this throws or finds nothing, so a
// change on YouTube's side only makes searching slower, never broken. Finding the audio of a song stays with yt-dlp.
// `fetchFn` is Electron's net.fetch (or any fetch with the same shape).
// The raw order of YouTube's page is mixed with videos, reactions, shorts and 10-hour loops, so the results are re-ranked here
// (rank below): a real song by the artist you typed comes first.

const WEB = { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'en' };
const CANDIDATES = 30; // looked at
const KEEP = 20; // handed to the app

async function post(fetchFn, endpoint, body) {
  const r = await fetchFn(`https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error('YouTube answered ' + r.status);
  return r.json();
}

/** "3:21" / "1:02:03" -> seconds (0 for live streams, which have no length). */
function seconds(text) {
  if (!text || typeof text !== 'string') return 0;
  return text.split(':').reduce((acc, p) => acc * 60 + (parseInt(p, 10) || 0), 0);
}

/** "1,234,567 views" / "1.2M views" / "No views" -> a number (0 when unknown). */
function views(text) {
  if (!text || typeof text !== 'string') return 0;
  const m = /([\d.,]+)\s*([KMB])?/i.exec(text);
  if (!m) return 0;
  const n = parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * ({ K: 1e3, M: 1e6, B: 1e9 }[(m[2] || '').toUpperCase()] || 1));
}

const badgeStyles = (v) => ((v && v.ownerBadges) || []).map((b) => (b.metadataBadgeRenderer && b.metadataBadgeRenderer.style) || '');

/** Up to 20 songs, best first: [{ id, title, channel, duration, views, verified, artist }]. */
async function search(query, fetchFn) {
  return rank(await candidates(query, fetchFn), query);
}

/** What the search page answers, in YouTube's own order (up to 30). */
async function candidates(query, fetchFn) {
  const j = await post(fetchFn, 'search', { context: { client: WEB }, query: String(query).slice(0, 200), params: 'EgIQAQ==' });
  const sections = (j && j.contents && j.contents.twoColumnSearchResultsRenderer && j.contents.twoColumnSearchResultsRenderer.primaryContents
    && j.contents.twoColumnSearchResultsRenderer.primaryContents.sectionListRenderer && j.contents.twoColumnSearchResultsRenderer.primaryContents.sectionListRenderer.contents) || [];
  const out = [];
  for (const s of sections) {
    for (const it of (s.itemSectionRenderer && s.itemSectionRenderer.contents) || []) {
      const v = it.videoRenderer;
      if (!v || !/^[\w-]{6,20}$/.test(v.videoId || '')) continue;
      const owner = (v.ownerText && v.ownerText.runs && v.ownerText.runs[0]) || (v.longBylineText && v.longBylineText.runs && v.longBylineText.runs[0]);
      const styles = badgeStyles(v);
      out.push({
        id: v.videoId,
        title: ((v.title && v.title.runs) || []).map((r) => r.text).join('') || 'Unknown',
        channel: owner ? owner.text : '',
        duration: seconds(v.lengthText && v.lengthText.simpleText),
        views: views((v.viewCountText && (v.viewCountText.simpleText || (v.viewCountText.runs || []).map((r) => r.text).join(''))) || (v.shortViewCountText && v.shortViewCountText.simpleText)),
        verified: styles.some((x) => /VERIFIED/.test(x)),
        artist: styles.some((x) => /ARTIST/.test(x)),
        // the page's own pictures (the biggest is 16:9, no black bars): the app uses the last one as the song's cover
        thumbnails: ((v.thumbnail && v.thumbnail.thumbnails) || []).filter((t) => t && /^https:\/\//.test(t.url || '')).map((t) => ({ url: t.url, width: t.width, height: t.height })),
      });
      if (out.length >= CANDIDATES) break;
    }
    if (out.length >= CANDIDATES) break;
  }
  return out;
}

/* ------------------------------------------------------------------ ranking */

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

/** How good a match is this result for what was typed? Higher is better. `idx` is YouTube's own position (0 = first). */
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

  // 6. YouTube's own order is a good hint too
  s += 1.2 * (1 - idx / Math.max(1, n));
  return s;
}

/** Best first. `get` turns an item into { id, title, channel, duration, views, verified, artist } (the default reads those fields). */
function rankBy(list, query, get = (x) => x) {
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
const rank = (list, query) => rankBy(list, query);

/** yt-dlp's flat search entry -> the fields rankBy reads. */
const fromYtdlp = (e) => ({
  id: e.id,
  title: e.title || '',
  channel: e.channel || e.uploader || '',
  duration: e.live_status === 'is_live' ? 0 : Number(e.duration) || 0,
  views: Number(e.view_count) || 0,
  verified: !!e.channel_is_verified,
  artist: false,
});

module.exports = { search, candidates, seconds, views, rank, rankBy, fromYtdlp };
