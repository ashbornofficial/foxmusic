import { useEffect, useState, useSyncExternalStore } from 'react';
import { api } from './api';
import { callLyricsProviders } from './plugins';

const cache = new Map();

function parseLrc(text) {
  const lines = [];
  for (const raw of String(text || '').split('\n')) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const txt = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) lines.push({ t: parseInt(m[1], 10) * 60 + parseFloat(m[2]), text: txt });
  }
  return lines.sort((a, b) => a.t - b.t);
}

const DEMO = typeof location !== 'undefined' && /[?&]demo=1/.test(location.search);
const DEMO_LINES = ['Under the city lights tonight', 'We keep the music turned up loud', 'Every beat is a heartbeat now', 'Dancing in the glow of the crowd', 'Hold on, we are only getting started', 'Neon in the rain, nobody sleeps', 'Sing it back to me', 'One more time, let it play'];

// ---------- title cleaning ----------
const NOISE = /\b(official|music video|video song|lyrical video|lyric video|lyrics?|lyrical|audio|visuali[sz]er|full song|full video|hd|hq|4k|1080p|720p|remaster(ed)?|mv|m\/v|with lyrics|video|song)\b/gi;

/** Strips the clutter YouTube titles carry: (Official Video), [HD], feat. xyz, emoji, quotes ... */
export function cleanTitle(s) {
  let t = String(s || '');
  t = t.replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ');
  t = t.replace(/【[^】]*】|「[^」]*」|\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, ' '); // anything in brackets
  t = t.replace(/\b(feat\.?|ft\.?|featuring|prod\.?|with)\b.*$/i, ' ');
  t = t.replace(/\s*[|/]{1,2}\s*.*$/, ' '); // "Title | Channel" / "Title // x"
  t = t.replace(NOISE, ' ');
  t = t.replace(/["“”'`~*_#]+/g, ' ').replace(/\s*-\s*topic\s*$/i, ' ');
  return t.replace(/\s+/g, ' ').replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, '').trim();
}

const cleanChannel = (c) =>
  String(c || '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(/\b(vevo|official|music|records|recordings|entertainment|channel)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Possible [artist, title] pairs for a track, best guess first. */
export function candidates(track) {
  const out = [];
  const seen = new Set();
  const add = (a, t) => {
    a = cleanTitle(a);
    t = cleanTitle(t);
    if (!t) return;
    const k = (a + '|' + t).toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push([a, t]);
  };
  const raw = track.title || '';
  const channel = cleanChannel(track.artist === 'YouTube' || track.artist === 'Unknown Artist' ? '' : track.artist);
  const parts = raw.split(/\s[-–—]\s/);
  if (track.kind !== 'yt' && track.artist && track.artist !== 'Unknown Artist') add(track.artist, raw);
  if (parts.length >= 2) {
    add(parts[0], parts.slice(1).join(' - ')); // "Artist - Title"
    add(parts.slice(1).join(' - '), parts[0]); // "Title - Artist"
    add(channel, parts.slice(1).join(' - '));
  }
  add(channel, raw);
  add('', raw);
  // "Title | Artist" and "Artist : Title" styles
  const bar = raw.split(/\s*\|\s*/);
  if (bar.length >= 2) { add(bar[1], bar[0]); add(bar[0], bar[1]); }
  return out.slice(0, 5);
}

// ---------- sources ----------
const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

async function getJson(url, ms = 7000) {
  const res = await timeout(api.net && api.net.get ? api.net.get(url) : fetch(url).then(async (r) => ({ status: r.status, body: await r.text() })), ms);
  if (!res || res.status < 200 || res.status >= 300) return null;
  try {
    return JSON.parse(res.body);
  } catch {
    return null;
  }
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const overlap = (a, b) => {
  const x = new Set(norm(a).split(' ').filter(Boolean));
  const y = new Set(norm(b).split(' ').filter(Boolean));
  if (!x.size || !y.size) return 0;
  let n = 0;
  x.forEach((w) => y.has(w) && n++);
  return n / Math.min(x.size, y.size);
};

const fromLrclib = (j) => {
  if (j && j.syncedLyrics) {
    const synced = parseLrc(j.syncedLyrics);
    if (synced.length > 2) return { synced, source: 'LRCLIB' };
  }
  if (j && j.plainLyrics) return { plain: j.plainLyrics.split('\n'), source: 'LRCLIB' };
  return null;
};

async function lrclib(artist, title, track) {
  const base = 'https://lrclib.net/api';
  if (artist && track.duration) {
    const q = new URLSearchParams({ track_name: title, artist_name: artist, duration: String(Math.round(track.duration)) });
    const hit = fromLrclib(await getJson(`${base}/get?${q}`).catch(() => null));
    if (hit) return hit;
  }
  const q = new URLSearchParams(artist ? { track_name: title, artist_name: artist } : { q: title });
  const list = await getJson(`${base}/search?${q}`).catch(() => null);
  if (Array.isArray(list) && list.length) {
    // prefer synced lyrics from a result whose title really matches and whose length is close
    const ranked = list
      .map((x) => ({ x, s: overlap(title, x.trackName) * 2 + (artist ? overlap(artist, x.artistName) : 0) + (x.syncedLyrics ? 1 : 0) - (track.duration && x.duration ? Math.min(1, Math.abs(x.duration - track.duration) / 30) : 0) }))
      .filter((r) => r.s > 1.2)
      .sort((a, b) => b.s - a.s);
    for (const { x } of ranked) {
      const hit = fromLrclib(x);
      if (hit) return hit;
    }
  }
  return null;
}

async function netease(artist, title, track) {
  const s = encodeURIComponent((artist + ' ' + title).trim());
  const found = await getJson(`https://music.163.com/api/search/get?s=${s}&type=1&limit=6&offset=0`).catch(() => null);
  const songs = found && found.result && found.result.songs;
  if (!songs || !songs.length) return null;
  const ranked = songs
    .map((x) => {
      const names = (x.artists || []).map((a) => a.name).join(' ');
      const dur = x.duration ? x.duration / 1000 : 0;
      const durOk = track.duration && dur ? Math.abs(dur - track.duration) < 12 : true;
      return { x, ok: durOk, s: overlap(title, x.name) * 2 + (artist ? overlap(artist, names) : 0.5) + (durOk ? 0.5 : -1) };
    })
    .filter((r) => r.s > 1.4 && r.ok)
    .sort((a, b) => b.s - a.s);
  for (const { x } of ranked.slice(0, 2)) {
    const j = await getJson(`https://music.163.com/api/song/lyric?id=${x.id}&lv=1&kv=1&tv=-1`).catch(() => null);
    const lrc = j && j.lrc && j.lrc.lyric;
    if (lrc) {
      const synced = parseLrc(lrc);
      if (synced.length > 2) return { synced, source: 'NetEase' };
      const plain = lrc.split('\n').map((l) => l.replace(/\[[^\]]*\]/g, '').trim()).filter(Boolean);
      if (plain.length > 3) return { plain, source: 'NetEase' };
    }
  }
  return null;
}

async function lyricsOvh(artist, title) {
  if (!artist || !title) return null;
  const j = await getJson(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`).catch(() => null);
  if (j && j.lyrics && j.lyrics.trim().length > 30) return { plain: j.lyrics.replace(/\r/g, '').split('\n'), source: 'lyrics.ovh' };
  return null;
}

export async function fetchLyrics(track) {
  if (DEMO) return { synced: DEMO_LINES.map((text, i) => ({ t: i * 4, text })) };
  const pairs = candidates(track);
  // 1) LRCLIB (synced) with every guess  2) NetEase (synced, big catalogue)  3) lyrics.ovh (plain text)
  let plainFallback = null;
  const tryAll = async (fn) => {
    for (const [a, t] of pairs) {
      let hit = null;
      try {
        hit = await fn(a, t, track);
      } catch {
        hit = null;
      }
      if (hit && hit.synced) return hit;
      if (hit && hit.plain && !plainFallback) plainFallback = hit;
    }
    return null;
  };
  const s1 = await tryAll(lrclib);
  if (s1) return s1;
  const s2 = await tryAll(netease);
  if (s2) return s2;
  // lyrics plugins (Settings > Plugins) get a turn after the built-in sources
  const fromPlugin = await callLyricsProviders(track).catch(() => null);
  if (fromPlugin && fromPlugin.synced) return fromPlugin;
  if (fromPlugin && fromPlugin.plain && !plainFallback) plainFallback = fromPlugin;
  if (plainFallback) return plainFallback;
  for (const [a, t] of pairs) {
    const p = await lyricsOvh(a, t).catch(() => null);
    if (p) return p;
  }
  return { none: true };
}

export function useLyrics(track) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!track) return setData(null);
    if (cache.has(track.id)) return setData(cache.get(track.id));
    setData(null);
    let alive = true;
    fetchLyrics(track).then((d) => {
      if (!d.none) cache.set(track.id, d); // "not found" is not remembered, so it is tried again next time
      if (alive) setData(d);
    });
    return () => {
      alive = false;
    };
  }, [track?.id]);
  return data;
}

// ---------- display prefs: timing offset per song, text size, auto-scroll ----------
const PK = 'vm-lyr-v1';
let prefs = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(PK));
    if (s) return { size: 1, auto: true, offsets: {}, ...s };
  } catch { /* defaults */ }
  return { size: 1, auto: true, offsets: {} }; // size 0 small, 1 normal, 2 large
})();
const psubs = new Set();
const setPrefs = (patch) => {
  prefs = { ...prefs, ...patch };
  try { localStorage.setItem(PK, JSON.stringify(prefs)); } catch { /* private mode */ }
  psubs.forEach((f) => f());
};
export const setLyricsPref = setPrefs;
/** Moves one song's lyrics earlier (+) or later (-) by `delta` seconds; 0 resets. */
export function nudgeOffset(id, delta) {
  const offsets = { ...prefs.offsets };
  const v = delta === 0 ? 0 : Math.round(((offsets[id] || 0) + delta) * 10) / 10;
  if (v === 0) delete offsets[id];
  else offsets[id] = v;
  const keys = Object.keys(offsets);
  if (keys.length > 300) delete offsets[keys[0]];
  setPrefs({ offsets });
}
export const offsetOf = (id) => prefs.offsets[id] || 0;
export function useLyricsPrefs() {
  return useSyncExternalStore((f) => { psubs.add(f); return () => psubs.delete(f); }, () => prefs, () => prefs);
}

/** Index of the synced line active at `time`, or -1. */
export function activeLine(synced, time) {
  let lo = 0;
  let hi = synced.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (synced[mid].t <= time) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
